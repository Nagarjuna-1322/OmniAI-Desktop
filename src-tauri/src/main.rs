#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use base64::Engine;
use reqwest::{
    multipart::{Form, Part},
    Url,
};
use serde_json::Value;
use std::{sync::Mutex, time::Duration};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    Emitter, PhysicalPosition, PhysicalSize, WebviewWindow,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use tauri_plugin_opener::OpenerExt;
type Result<T> = std::result::Result<T, String>;
fn err(e: impl ToString) -> String {
    e.to_string()
}

#[tauri::command]
fn layout(window: WebviewWindow, width: u32, height: u32, editing: bool, left: bool) -> Result<()> {
    if height == 0 {
        return window.hide().map_err(err);
    }
    // Show the initial window even if monitor geometry cannot be resolved.
    window.show().map_err(err)?;
    if let Some(m) = window.primary_monitor().map_err(err)? {
        let a = m.work_area();
        let scale = m.scale_factor();
        let margin = (16. * scale) as u32;
        let w = ((width.clamp(220, 820) as f64 * scale) as u32)
            .min(a.size.width.saturating_sub(2 * margin));
        let h = ((height.clamp(64, 780) as f64 * scale) as u32)
            .min(a.size.height.saturating_sub(2 * margin));
        window.set_size(PhysicalSize::new(w, h)).map_err(err)?;
        let x = if left { a.position.x + margin as i32 } else {
            a.position.x + a.size.width.saturating_sub(w + margin) as i32
        };
        let _ = window.set_position(PhysicalPosition::new(
            x,
            a.position.y + a.size.height.saturating_sub(h + margin) as i32,
        ));
    }
    let _ = window.set_always_on_top(width <= 406);
    #[cfg(any(target_os = "windows", target_os = "linux"))]
    let _ = window.set_skip_taskbar(width <= 406);
    let _ = window.set_focusable(editing);
    window.show().map_err(err)?;
    if editing {
        let _ = window.set_focus();
    }
    // CI-only acknowledgment after React reaches native layout successfully.
    #[cfg(target_os = "windows")]
    if std::env::args().any(|arg| arg == "--ci-smoke") {
        if let Some(path) = std::env::var_os("KEYBOT_CI_SMOKE_FILE") {
            use std::io::Write;
            if let Ok(mut file) = std::fs::OpenOptions::new().write(true).create_new(true).open(path) {
                let _ = file.write_all(b"keybot-native-layout-ready");
            }
        }
    }
    Ok(())
}
#[tauri::command]
fn bind(
    app: tauri::AppHandle,
    keys: String,
    current: tauri::State<Mutex<Option<Shortcut>>>,
) -> Result<()> {
    let next = keys.parse::<Shortcut>().map_err(err)?;
    let mut old = current.lock().map_err(err)?;
    if *old == Some(next) {
        return Ok(());
    }
    let service = app.global_shortcut();
    service.register(next).map_err(err)?;
    if let Some(prev) = *old {
        if let Err(e) = service.unregister(prev) {
            let _ = service.unregister(next);
            return Err(err(e));
        }
    }
    *old = Some(next);
    Ok(())
}
fn endpoint(base: &str) -> Result<Url> {
    let u = Url::parse(base).map_err(err)?;
    if !(u.scheme() == "https"
        || (u.scheme() == "http" && matches!(u.host_str(), Some("127.0.0.1" | "localhost"))))
        || u.host_str().is_none()
        || u.password().is_some()
        || !u.username().is_empty()
        || u.query().is_some()
        || u.fragment().is_some()
        || !u.path().ends_with("/webhook/omniai/")
    {
        return Err("Use HTTPS or localhost and end with /webhook/omniai/".into());
    }
    Ok(u)
}
fn vault(url: &Url) -> Result<keyring::Entry> {
    keyring::Entry::new("dev.omniai.voice", url.as_str()).map_err(err)
}
fn personal(base: &str) -> bool {
    matches!(base, "groq" | "openai")
}
fn entry_for(base: &str) -> Result<keyring::Entry> {
    if personal(base) || base == "tavily" {
        keyring::Entry::new("dev.omniai.voice.provider", base).map_err(err)
    } else {
        vault(&endpoint(base)?)
    }
}
fn api(base: &str) -> Result<&'static str> {
    match base {
        "groq" => Ok("https://api.groq.com/openai/v1"),
        "openai" => Ok("https://api.openai.com/v1"),
        _ => Err("Choose an AI provider".into()),
    }
}
fn http() -> Result<reqwest::Client> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(90))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(err)
}
async fn response(req: reqwest::RequestBuilder) -> Result<Value> {
    let res = req
        .send()
        .await
        .map_err(|_| "Connection failed. Check the server address and network.")?;
    if !res.status().is_success() {
        return Err(match res.status().as_u16() {
            401 | 403 => "Access denied. Check the key for the selected service.",
            422 => "This model cannot process screen context. Try copied text.",
            429 => "Usage limit reached. Check provider quota or retry later.",
            503 => "The server needs provider credentials. Check Supabase Secrets.",
            502 => "Upstream request failed. Check model availability, provider keys and credit.",
            _ => "Request failed. Check server address, model and workflow configuration.",
        }
        .into());
    }
    res.json()
        .await
        .map_err(|_| "Expected a JSON response.".into())
}
#[tauri::command]
async fn credentials(base: String, token: String, forget: bool) -> Result<()> {
    let entry = entry_for(&base)?;
    if forget {
        return match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(err(e)),
        };
    }
    let value = if token.is_empty() {
        entry
            .get_password()
            .map_err(|_| "Enter the key for this connection.")?
    } else {
        token.clone()
    };
    if personal(&base) {
        let result = response(
            http()?
                .get(format!("{}/models", api(&base)?))
                .bearer_auth(&value),
        )
        .await?;
        if !result["data"].is_array() {
            return Err("Cannot verify AI provider".into());
        }
    } else if base == "https://kqlqwlifpxpjogkwikrg.supabase.co/functions/v1/omniai/webhook/omniai/"
    {
        let status = response(
            http()?
                .post(format!("{}check", base))
                .header("X-Omni-Key", &value),
        )
        .await?;
        if status["ready"] != true {
            return Err(
                "Cloud AI keys are missing. Configure Supabase or choose personal keys.".into(),
            );
        }
    }
    if !token.is_empty() {
        entry.set_password(&value).map_err(err)?
    }
    Ok(())
}
#[tauri::command]
async fn request(base: String, audio: Option<String>, payload: Option<Value>) -> Result<Value> {
    let direct = personal(&base);
    let search = base == "tavily";
    let token = entry_for(&base)?.get_password().map_err(|_| {
        if search {
            "Add your Tavily key in Settings to search."
        } else {
            "Check your keychain and access token."
        }
    })?;
    let client = http()?;
    let path = if audio.is_some() { "listen" } else { "ask" };
    let req = if direct {
        let route = if audio.is_some() {
            "audio/transcriptions"
        } else {
            "chat/completions"
        };
        client
            .post(format!("{}/{}", api(&base)?, route))
            .bearer_auth(token)
    } else if search {
        client
            .post("https://api.tavily.com/search")
            .bearer_auth(token)
    } else {
        client
            .post(endpoint(&base)?.join(path).map_err(err)?)
            .header("X-Omni-Key", token)
    };
    if let Some(data) = audio {
        if search {
            return Err("Invalid audio destination".into());
        }
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(data)
            .map_err(err)?;
        if bytes.len() > 4000000 {
            return Err("Recording too long".into());
        }
        let part = Part::bytes(bytes)
            .file_name("question.wav")
            .mime_str("audio/wav")
            .map_err(err)?;
        let mut form = Form::new().part("file", part);
        if direct {
            form = form.text(
                "model",
                if base == "groq" {
                    "whisper-large-v3-turbo"
                } else {
                    "whisper-1"
                },
            );
        }
        response(req.multipart(form)).await
    } else {
        response(req.json(&payload.ok_or("Missing question")?)).await
    }
}
#[tauri::command]
fn source(app: tauri::AppHandle, url: String) -> Result<()> {
    let u = Url::parse(&url).map_err(err)?;
    if u.scheme() != "https" || u.host_str().is_none() || !u.username().is_empty() || u.password().is_some() {
        return Err("Invalid source".into());
    }
    app.opener().open_url(u.as_str(), None::<&str>).map_err(err)
}
fn main() {
    tauri::Builder::default()
        .manage(Mutex::new(None::<Shortcut>))
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _, event| {
                    let _ = app.emit("shortcut", event.state() == ShortcutState::Pressed);
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            layout,
            bind,
            credentials,
            request,
            source
        ])
        .setup(|app| {
            let open = MenuItem::with_id(app, "open", "Open Keybot workspace", true, None::<&str>)?;
            let ask = MenuItem::with_id(app, "ask", "Ask Keybot", true, None::<&str>)?;
            let exit = MenuItem::with_id(app, "exit", "Quit", true, None::<&str>)?;
            let show = MenuItem::with_id(app, "show", "Show bubble", true, None::<&str>)?;
            let hide = MenuItem::with_id(app, "hide", "Hide bubble", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&ask, &show, &hide, &open, &exit])?;
            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "exit" => app.exit(0),
                    "ask" => {
                        let _ = app.emit("ask", ());
                    }
                    "show" => {
                        let _ = app.emit("show", ());
                    }
                    "hide" => {
                        let _ = app.emit("hide", ());
                    }
                    _ => {
                        let _ = app.emit("dashboard", ());
                    }
                })
                .build(app)?;
            Ok(())
        })
        .on_window_event(|w, e| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = e {
                api.prevent_close();
                let _ = w.emit("dismiss", ());
            }
        })
        .run(tauri::generate_context!())
        .expect("Cannot start Keybot")
}


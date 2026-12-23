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
fn layout(window: WebviewWindow, height: u32, editing: bool) -> Result<()> {
    if height == 0 {
        return window.hide().map_err(err);
    }
    if let Some(m) = window.primary_monitor().map_err(err)? {
        let a = m.work_area();
        let scale = m.scale_factor();
        let w = ((406. * scale) as u32).min(a.size.width.saturating_sub(32));
        let h =
            ((height.clamp(100, 780) as f64 * scale) as u32).min(a.size.height.saturating_sub(32));
        window.set_size(PhysicalSize::new(w, h)).map_err(err)?;
        let _ = window.set_position(PhysicalPosition::new(
            a.position.x + (a.size.width - w) as i32 - 16,
            a.position.y + (a.size.height - h) as i32 - 16,
        ));
    }
    let _ = window.set_focusable(editing);
    window.show().map_err(err)?;
    if editing {
        let _ = window.set_focus();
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
#[tauri::command]
async fn credentials(base: String, token: String, forget: bool) -> Result<()> {
    let entry = vault(&endpoint(&base)?)?;
    if forget {
        return entry.delete_credential().map_err(err);
    }
    if token.is_empty() {
        entry
            .get_password()
            .map_err(|_| "Enter a token for this endpoint")?;
    } else {
        entry.set_password(&token).map_err(err)?;
    }
    Ok(())
}
#[tauri::command]
async fn request(base: String, audio: Option<String>, payload: Option<Value>) -> Result<Value> {
    let url = endpoint(&base)?;
    let token = vault(&url)?
        .get_password()
        .map_err(|_| "Check your keychain and access token")?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(95))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(err)?;
    let req = if let Some(data) = audio {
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
        client
            .post(url.join("listen").map_err(err)?)
            .multipart(Form::new().part("file", part))
    } else {
        client
            .post(url.join("ask").map_err(err)?)
            .json(&payload.ok_or("Missing question")?)
    };
    let res = req
        .header("X-Omni-Key", token)
        .send()
        .await
        .map_err(|_| "Cannot reach n8n. Check the address and network.")?;
    if !res.status().is_success() {
        return Err(format!(
            "n8n returned {}. Check credentials and published workflows.",
            res.status()
        ));
    }
    res.json()
        .await
        .map_err(|_| "Expected JSON from n8n".into())
}
#[tauri::command]
fn source(app: tauri::AppHandle, url: String) -> Result<()> {
    let u = Url::parse(&url).map_err(err)?;
    if u.scheme() != "https" || u.host_str().is_none() {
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
            let open = MenuItem::with_id(app, "open", "Settings", true, None::<&str>)?;
            let ask = MenuItem::with_id(app, "ask", "Ask OmniAI", true, None::<&str>)?;
            let exit = MenuItem::with_id(app, "exit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&ask, &open, &exit])?;
            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "exit" => app.exit(0),
                    "ask" => {
                        let _ = app.emit("ask", ());
                    }
                    _ => {
                        let _ = app.emit("settings", ());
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
        .expect("Cannot start OmniAI")
}

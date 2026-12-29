# Keybot Desktop · private preview

Keybot is a native Tauri desktop assistant with a compact edge indicator and an expanded workspace. After connecting a private AI workflow or personal AI provider, ask questions by voice or text. Answers appear on the desktop, including source links for researched questions. The browser page is a read-only introduction, not a native assistant.

- **Hold the shortcut** (default Ctrl + Shift + Space) for longer than a brief tap and release to submit.
- **Double-tap** to lock voice recording, then tap once more to submit. The first short tap cancels its capture immediately; the second begins locked recording. Brief taps are at most 180 ms; the second press must be within 350 ms of release.
- Click the microphone for locked recording, or the indicator's text button to type. Press Stop to submit or collapse to cancel.
- Open the workspace from the indicator's workspace icon or tray. Change shortcut, connection, docking and privacy controls in Settings. Local history is off by default.
- General questions are answered directly; current or research questions use web evidence. The Supabase direct backend can optionally query independent Tavily and Brave indexes (see below).

**Personal setup:** Select Groq or OpenAI and enter your own provider key in the desktop settings, plus a Tavily key if you want web results. Provider usage may incur costs. Keys are stored in the operating system credential vault, not in frontend assets.

**Hosted setup:** New installs default to the private n8n Cloud connection. See [N8N-CLOUD.md](N8N-CLOUD.md) and [CLOUD.md](CLOUD.md) for the existing private endpoints. The legacy endpoint and vault identifiers are preserved so existing users keep their configuration.

**Multi-provider research (Supabase direct backend only):** Set `TAVILY_API_KEY` and optionally `BRAVE_SEARCH_API_KEY` in the deployed Edge Function secrets, with an AI provider configured. Both are server-only and the new backend code must be deployed separately. When both search keys are configured, both indexes receive the bounded public search terms. Partial failures are disclosed; total failure stops synthesis. n8n-delegated and personal modes currently use Tavily alone. Never send provider keys in chat or commit secrets.

**Release status:** Private preview, not a public account system. Public registration/login, scoped user quotas, live service verification, native Windows/macOS testing and signing remain release gates. See [KEYBOT-REBUILD.md](KEYBOT-REBUILD.md).

## 1. Choose your connection

**Your own keys.** Run n8n on your machine with Docker Desktop or Docker Engine and Compose. In this extracted folder run `docker compose up -d`. Visit http://localhost:5678 and create the local owner account. The Compose service binds to loopback and uses a named volume. Stop it with `docker compose stop`. Do not delete its volume unless you intend to erase the installation. Keep the n8n data directory, including its encryption key, private and backed up.

**Managed connection.** An operator can configure the same workflows on a private hosted n8n server. Use the production URL and access token they supply and skip to step 3. The included configuration targets one trusted user or team per instance. For a public service, add per-user authentication, quotas, request size and rate limits, usage controls and TLS at a gateway. Keep the n8n editor private. Never distribute a shared provider key to clients.

## 2. Configure n8n once

Create three **Header Auth** credentials. The name column is the credential display name. Type the actual secret in the value field without angle brackets.

| Name | Header name | Value |
|---|---|---|
| OmniAI Access | X-Omni-Key | A unique, random 32-byte token you generate |
| OmniAI OpenAI | Authorization | Bearer <OpenAI API key> |
| OmniAI Tavily | Authorization | Bearer <Tavily API key> |

Generate the first value with a password manager or `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Do not use a provider key here. Obtain API access at https://platform.openai.com/api-keys and https://app.tavily.com/. Provider usage may incur charges.

Use **Import from File** twice, once for each JSON file in workflows/. Imported IDs are placeholders. Explicitly select credentials in the following nodes before saving and publishing both workflows.

| Workflow | Nodes and credentials |
|---|---|
| Listen.json | Receive → OmniAI Access, Transcribe → OmniAI OpenAI |
| Answer.json | Receive → OmniAI Access, Decide or answer and Compose → OmniAI OpenAI, Tavily → OmniAI Tavily |

Check both production URLs. They should end in `/webhook/omniai/listen` and `/webhook/omniai/ask`. The desktop app takes only the common prefix, including the final slash. Configure proxy timeouts above 95 seconds. Keep success, error and manual execution saving disabled. Use test inputs with no private information when inspecting executions.

## 3. Start the app

1. On x64 Windows 10/11 with WebView2 Runtime, run the installer produced by the desktop build, then launch Keybot from Start. This is an **unsigned developer preview**, not suitable for distribution to systems enforcing Smart App Control or organization application control. See [WINDOWS-RELEASE.md](WINDOWS-RELEASE.md) for the Microsoft Store signing path; do not turn off Windows security to install it.
2. In Settings choose Custom n8n server and use **http://127.0.0.1:5678/webhook/omniai/** or the HTTPS equivalent provided by your operator. Paste only the **OmniAI Access** value in Access token. Choose a shortcut and save. A blank token reuses the vault entry for that URL.
3. Click **Ask by voice** once and grant microphone access. Ask “Explain a Python class in two sentences.” For locked recording, press the shortcut or Stop to finish. For push-to-talk, hold the shortcut and release. Recordings stop at 60 seconds. X cancels the display and stops capture. A request already sent may still run and be billed.
4. Ask “What changed in Python this week?” to trigger web retrieval. Try “Deep research, compare React and Vue for a student project.” Check the references. Only clicking a reference opens your default browser.
5. Ask a follow-up with the shortcut. The plus button starts a new session. Dismissing the overlay preserves the session. Use the tray icon for Settings or Quit.
6. The desktop UI does not capture clipboard or screen content. Avoid entering secrets or private data into questions. A previously sent request cannot be recalled.

## 4. Diagnose problems

- **403** — match X-Omni-Key on both Receive nodes and in the app. Use Save connection to update the endpoint token.
- **404** — publish both workflows, verify the prefix and avoid the test URL.
- **500** — inspect node configuration, account quota, model access and JS runner availability. The app never displays raw provider error bodies.
- **Shortcut unavailable** — change it in Settings or use Ask Keybot from the tray. Wayland window placement and shortcuts depend on the compositor. Some systems need X11. Linux requires an unlocked Secret Service keychain.
- **No speech** — check OS microphone permissions and the default device. Check that the microphone is ready before releasing the shortcut. A blocked WebView permission requires a supported runtime.
- **Delete data** — use Clear in History, start a new session and use Disconnect & clear local data or Forget key for each endpoint before uninstall. Remove provider credentials separately in n8n. The Windows uninstaller leaves application data intact.

## Build from source

Install Node 24, Rust stable and the platform prerequisites at https://v2.tauri.app/start/prerequisites/. Run `npm ci`, `npm test`, `npm run test:ui` (mocked native IPC and mic), then `npm run tauri dev`. Use `npm run tauri build` on each target OS for native packages. A manual GitHub Actions matrix is included. The Windows preview used a Linux MinGW cross-build with `cargo build --release --target x86_64-pc-windows-gnu --features tauri/custom-protocol` in src-tauri after `npm run build`, followed by `makensis windows.nsi` at the project root.

See SPEC.md for architecture, limitations and validation.


## Trusted Windows distribution

The Windows build now checks that the native app starts and that the frontend reaches its native layout command. The separate **Keybot Microsoft Store submission** workflow packages an unsigned MSIX using the exact Partner Center app identity; the Store signs the certified package. The CI validation package is not published. See [WINDOWS-RELEASE.md](WINDOWS-RELEASE.md).



### Interactive offline preview

Run `npm ci` and `npm run preview:offline`, then open
`Keybot-Interactive-Preview.html` in a modern desktop browser. The Windows CI
also publishes a separate browser-preview artifact. This shows the actual React
workspace, floating bubble, questions, answers and keyboard gestures, with
deterministic example responses and a simulated waveform. Try the capital of
India or a question about AI research. Ctrl+Shift+Space works while the tab is
focused, not globally. No account, microphone, OS credential storage, live
search, AI requests or persistent browser history are used in this preview.
Settings are memory-only, password fields are absent, and the standalone file
blocks network connections via Content Security Policy. This is separate from
the native installer and does not certify Windows compatibility.

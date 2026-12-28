# OmniAI Desktop · 0.2.0

OmniAI answers questions by text or voice. Click **Type a question** in the desktop bubble and press Enter to ask, or click the microphone or press **Ctrl + Shift + Space** to speak. Ask follow-ups in the same session. Use **New session** to clear the conversation. OmniAI answers general questions directly and can search the web for current information with linked sources. The panel expands for the answer; the chevron collapses back to the bubble. Choose the left or right bottom corner in Settings. Hide the bubble from its eye icon or tray, and show it again from the tray or use the shortcut. The browser build is an explicitly read-only preview, not a working native assistant. The app runs in the tray and connects directly to an AI provider, Supabase or n8n. You can close your browser after setup. No provider credentials are included.

**Personal setup** — install the Windows preview or build from source. In Settings choose Groq or OpenAI with a personal key. Enter your provider API key, plus a Tavily key for web research. Save connection checks the AI provider's model listing. No Supabase access token or local n8n server is required in this mode. Provider usage can incur charges. Secrets go in the OS credential vault. Both personal modes share the same Tavily key. Forget each provider key separately. Choose OpenAI for screenshots. A successful connection check cannot verify transcription or model quota.

**Hosted setup:** New installs select **OmniAI · n8n Cloud (Groq)** by default. See [N8N-CLOUD.md](N8N-CLOUD.md) for the published private connection and [CLOUD.md](CLOUD.md) for the Supabase alternative. Existing saved connections stay unchanged. No local Docker server is needed for either hosted option.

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

1. On x64 Windows 10/11 with WebView2 Runtime, run OmniAI-Setup-x64.exe, then launch OmniAI from Start. This is an unsigned preview build. If your organization requires trusted signatures, build and sign it with your own release process.
2. In Settings choose Custom n8n server and use **http://127.0.0.1:5678/webhook/omniai/** or the HTTPS equivalent provided by your operator. Paste only the **OmniAI Access** value in Access token. Choose a shortcut and save. A blank token reuses the vault entry for that URL.
3. Click **Ask by voice** once and grant microphone access. Ask “Explain a Python class in two sentences.” In Toggle mode press the shortcut or square to finish. Hold mode records until release. Auto mode stops after about 1.45 seconds of quiet. Recordings stop at 60 seconds. X cancels the display and stops capture. A request already sent may still run and be billed.
4. Ask “What changed in Python this week?” to trigger web retrieval. Try “Deep research, compare React and Vue for a student project.” Check the references. Only clicking a reference opens your default browser.
5. Ask a follow-up with the shortcut. The plus button starts a new session. Dismissing the overlay preserves the session. Use the tray icon for Settings or Quit.
6. For context, copy selected text yourself, open **Attach context** or the plus view, choose **Copied text** and check its preview. Alternatively select **Screen** and choose a window or display in the system picker. The next question sends one attachment. The app does not monitor the screen. Clipboard and screen APIs depend on the WebView and OS. Avoid passwords, private messages and proprietary files.

## 4. Diagnose problems

- **403** — match X-Omni-Key on both Receive nodes and in the app. Use Save connection to update the endpoint token.
- **404** — publish both workflows, verify the prefix and avoid the test URL.
- **500** — inspect node configuration, account quota, model access and JS runner availability. The app never displays raw provider error bodies.
- **Shortcut unavailable** — change it in Settings or use Ask OmniAI from the tray. Wayland window placement and shortcuts depend on the compositor. Some systems need X11. Linux requires an unlocked Secret Service keychain.
- **No speech** — check OS microphone permissions and the default device. Use Toggle in noisy rooms. A blocked WebView permission or unavailable screen picker requires a supported runtime.
- **Delete data** — use Clear in History, start a new session and use Forget token for each endpoint before uninstall. Remove provider credentials separately in n8n. The Windows uninstaller leaves application data intact.

## Build from source

Install Node 24, Rust stable and the platform prerequisites at https://v2.tauri.app/start/prerequisites/. Run `npm ci`, `npm test`, then `npm run tauri dev`. Use `npm run tauri build` on each target OS for native packages. A manual GitHub Actions matrix is included. The Windows preview used a Linux MinGW cross-build with `cargo build --release --target x86_64-pc-windows-gnu --features tauri/custom-protocol` in src-tauri after `npm run build`, followed by `makensis windows.nsi` at the project root.

See SPEC.md for architecture, limitations and validation.

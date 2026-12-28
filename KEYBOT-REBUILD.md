# Keybot rebuild

## Implemented in this private-preview iteration
- Original graphite/lilac Keybot workspace, expanded settings/history, and compact edge indicator.
- Integrated unified global shortcut: hold/release, double-tap lock, next tap stop; ignore repeats, cancel on short tap, and abort microphone acquisition when released before readiness.
- Voice and typed questions, direct AI and AI-routed research, linked evidence, follow-ups, privacy-by-default local history.
- Optional independent Brave search alongside Tavily in the Supabase direct backend. Requires server-side configuration and deployment. Existing n8n and personal connections remain compatible and use Tavily.
- Provider response schema validation, HTTPS source checks, explicit disconnect and local history deletion, no clipboard/screen capture in the desktop UI.
- Existing private access token and OS vault setup preserved; no provider secrets distributed with the app.
- Deterministic unit and mocked frontend integration tests; no actual OS mic or provider calls in the tests.

## Verification
Run `npm ci`, `npm test`, `npm run test:ui`, and `npm audit`. Test UI evaluates only the locally built trusted app bundle with mocked native IPC and microphone in a DOM environment; it is not a substitute for a native build, actual microphone, or browser layout inspection.

## Remaining release gates
- Native Windows installer build and manual smoke test with real keyboard, microphone, credential vault and HTTP connection; macOS build deliberately deferred.
- Public sign-up/login across desktop and website with independent user sessions, secure session refresh and revocation, per-user and global rate limits, abuse protection, and account/data deletion. The current shared-token private connections must not be distributed publicly.
- Deploy and verify the new search backend using server-side secrets, not desktop configuration or committed .env values.
- Microsoft Store MSIX submission pipeline is prepared; actual Partner Center identity, certification and Store signing remain required. Signed installers, OS permissions review, production privacy/terms policies, accessibility and end-to-end verification on supported devices.
- Cross-platform packaging and rollback before declaring a production release.

# Engineering notes

## Version 0.2.0 routes

The personal modes send audio and model requests from Rust to fixed OpenAI or Groq addresses, with shared n8n logic running inside the bundled client. Search requests use Tavily. No personal provider secret is written to web storage. Managed Supabase mode checks the access token on save and proxies to n8n only when configured. Custom n8n preserves the original two-webhook protocol. The cloud test in supabase/handler_test.ts uses stubbed outbound requests.

## Data path

- React, TypeScript, Tailwind and Framer Motion render a single resizable Tauri window. Rust positions it inside the primary work area, attempts non-focusable listening and answer views, registers shortcuts, owns the tray, validates endpoints and opens only HTTPS source links. Settings and attachment views can take focus. Hiding removes the window from the interaction path.
- Web Audio captures mono PCM, applies an energy threshold and trims leading and trailing silence with 250 ms padding. The desktop converts samples to 16 kHz WAV in memory. This is simple energy gating, not neural VAD. The ScriptProcessor implementation needs WebView testing before migration to AudioWorklet.
- Rust sends a multipart POST with field file to listen. The Listen webhook validates MIME type and forwards the binary to OpenAI whisper-1. It returns {text}. Both workflows require X-Omni-Key. Rust stores this endpoint-specific token via keyring, rejects remote HTTP and disallows redirects.
- The second POST to ask carries {question, history, selection, screen}. History is up to four recent question and answer pairs. The workflow caps selection at 5,000 characters and accepts one JPEG data URL. The last 40 answers may be kept in local WebView storage, off by default. Attachments are not stored as history fields, but answers can quote them.
- GPT-4o-mini returns a direct response or generates public search terms. Explicit freshness phrases force retrieval. Deep requests use up to two distinct advanced Tavily searches with up to five results each. The Tavily HTTP node is the adapter. A replacement should map results to an array of {title,url,content} under results. Change model identifiers inside the workflow generator and regenerate with node workflows/build.mjs, then reassign credentials and publish. Regeneration changes node IDs.
- The evidence node deduplicates HTTPS links and limits excerpt lengths. The final code node drops unknown numeric citations, renumbers references and withholds a research answer without valid IDs. This verifies ID membership only. It cannot establish factual correctness. Direct answers have no sources. The response is {answer, mode, tokens, searches, sources:[{title,url}]}. Counts cover LLM usage and search requests, excluding speech fees. Answers arrive as a complete response.
- Audio, question text and optional context leave the device for cloud processing even with local n8n. Search queries are generated from the prompt. Instructions discourage private terms but cannot guarantee redaction. Treat all remote services as recipients. The local volume, host logs, service retention and operator access require separate review.

## Validation boundary

Eleven Node tests cover waveform serialization, graph connectivity, auth configuration, input validation, three routes and citation handling. The frontend passed TypeScript and Vite production builds. Windows x64 Rust passed cargo check and release cross-compilation. NSIS packaged the unsigned executable. Native UI behavior, installation, audio permissions and OS vault access have not been exercised on Windows. macOS and Linux builds are unverified. Signing, macOS notarization and Linux Wayland portal fallback remain release work.

The integration run imported and published temporary copies into n8n 2.50.18 with local mock HTTP targets and dummy Header Auth credentials. An unauthenticated request returned 403. Direct, fresh and deep requests returned 200 with zero, one and two search calls. A multipart fixture reached the transcription mock with the specified model and audio bytes and returned 200. See tests/webhook-results.txt. No paid API, real microphone or private n8n workspace was used. tests/mock.mjs is a local development helper for disposable Linux environments, not a deployment workflow.

## Before public distribution

Check product name and identifier availability. Review provider terms, attribution, data retention and regional requirements. Provide your own privacy notice, terms, contact, effective date and account deletion process if managed accounts are added. Audit third-party dependencies and any app-store privacy declarations before submission. Set spending ceilings and review rate limiting. This is a private MVP, with no hosted login, billing, streaming answers, automatic selection reading or guaranteed latency.

## Floating overlay preview

After setup, the app starts as a 230 × 64 logical-pixel microphone pill, anchored to the selected bottom edge of the primary monitor. The listening, processing and answer layouts expand to 406 logical pixels in width; the answer height is content-aware and bounded. Collapse retains the current session but clears pending context. Hide removes the overlay until the tray or shortcut is used. Native window focus is reserved for settings, ready and history views; behavior on each OS still needs a native smoke test. Browser builds show an inert preview and never request a key. The existing provider and webhook logic is unchanged.

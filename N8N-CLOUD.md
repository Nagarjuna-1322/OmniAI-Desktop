# OmniAI · n8n Cloud (Groq)

The private n8n workflow is published in Nagarjuna's workspace:
https://keytobai.app.n8n.cloud/workflow/Mt0i4j95MWvqolDj

## Connect the desktop app

1. Install the Windows floating build from this repository's Actions artifacts.
2. Open the native application and select **OmniAI · n8n Cloud (Groq)**. No URL entry is necessary.
3. Enter the private access token that was supplied to the n8n Header Auth credential for `X-Omni-Key`. The desktop stores it in the operating system credential vault. Never use the Groq or Tavily provider key in this field.
4. Save the connection. This saves the token and shortcut; it does not prove provider access.
5. Grant microphone permission. Press Ctrl+Shift+Space, speak, press again. Ask a stable question first, then a fresh question with sources to test Tavily.

Older app versions can use **Custom n8n server** with this production prefix:
`https://keytobai.app.n8n.cloud/webhook/omniai/` (keep the trailing slash).

- POST `listen`: multipart WAV in field `file`, returns `{"text":"…"}`.
- POST `ask`: JSON question, up to four recent turns, optional copied text; returns answer, mode, token/search counts, source links.
- Both use the same private `X-Omni-Key` header. Groq/Tavily credentials stay inside n8n.
- Groq is configured for text chat plus Whisper speech-to-text. Screenshots are not supported with this preset; copied text is supported. Supabase and personal provider choices remain available.
- n8n execution-payload saving is disabled for the published workflow for successful, failed and manual executions. Provider processing and retention remain separate. Cloud plan quotas, expiration and provider costs apply.
- [OmniAI-Groq-Cloud.json](workflows/OmniAI-Groq-Cloud.json) is a portable logic template based on the two repository workflows. It contains no access token, API keys, live credential IDs or pinned data. Configure **Header Auth** with X-Omni-Key on both triggers, choose a Groq predefined credential for each Groq HTTP node, and a different Header Auth credential for Tavily (`Authorization: Bearer …`). Disable execution payload saving; publish only after both webhooks have valid authentication. Do not import over the live workflow without reviewing differences.

## Validation boundary

On 23 December 2026 the workspace showed the new backend published; both production webhook URLs and separate provider/header credential selections were verified. No authenticated request, paid provider call, live microphone or installed Windows session was tested by the author. Test those before treating it as ready for daily use. Keep the access token private.

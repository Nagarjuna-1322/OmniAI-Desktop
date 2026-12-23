# Connect OmniAI to Supabase

This is a private desktop deployment. Select **OmniAI Cloud · Supabase** on version 0.2.0. No local Docker instance is required for this connection.

## First-time setup

1. Visit [Supabase Edge Function secrets](https://supabase.com/dashboard/project/kqlqwlifpxpjogkwikrg/functions/secrets) as the project owner.
2. Add **OMNI_ACCESS_TOKEN**. Use a new, random, 32–256 character ASCII token from a password manager. Keep your copy for the desktop app. Never use your database password or Supabase service role key.
3. Add either **GROQ_API_KEY** from [Groq](https://console.groq.com/keys) or **OPENAI_API_KEY** from [OpenAI](https://platform.openai.com/api-keys). Use an account with available API quota. Add **TAVILY_API_KEY** from [Tavily](https://app.tavily.com/) for research. Paste values without a Bearer prefix. Set provider spending limits before use.
4. Check [health](https://kqlqwlifpxpjogkwikrg.supabase.co/functions/v1/omniai/health). The configured flag indicates required values exist. It cannot tell whether keys work or have remaining credit.
5. On Windows x64 with WebView2, install OmniAI-Setup-x64.exe and open OmniAI from Start. This unsigned installer adds a desktop shortcut and opens OmniAI when interactive setup finishes. In Settings select OmniAI Cloud. The URL below is built in. Enter only your OMNI_ACCESS_TOKEN in the access token field, then save. The endpoint-specific token goes in the OS keychain.

```text
https://kqlqwlifpxpjogkwikrg.supabase.co/functions/v1/omniai/webhook/omniai/
```

6. Allow microphone access. Press Ctrl + Shift + Space, say “Explain a Python class,” then press again. Ask “Search for recent Python releases” to check sources. For deeper retrieval, begin with “Deep research”. AI usage and search can incur separate charges.

## Operational details

- Default hosted execution runs code generated from the n8n workflow on Supabase Edge Functions. A separate n8n process is optional. The access token is shared by this single private installation. Rotate it by changing the Supabase secret and the stored desktop value. Do not ship it in public builds.
- To use the real n8n runtime, publish both workflows on your own HTTPS n8n server as described in README.md. Set N8N_BASE_URL to the production prefix ending in /webhook/omniai/ and N8N_ACCESS_TOKEN to that server's X-Omni-Key value. Use a separate credential for the desktop. This mode bypasses the direct providers. Removing both n8n secrets switches back.
- Direct mode defaults to OpenAI when both keys exist. Set OMNI_PROVIDER to groq to prefer Groq. Defaults are whisper-1 and gpt-4o-mini for OpenAI, whisper-large-v3-turbo and openai/gpt-oss-20b for Groq. OMNI_CHAT_MODEL overrides chat. Groq screenshots require a compatible OMNI_VISION_MODEL. No automatic fallback sends requests to another provider.
- The service accepts 12 requests per UTC minute and 100 per UTC day across this deployment. A voice question usually takes two requests. This is not a billing cap. Only aggregate counters go to Postgres. The audio and prompts are sent to external providers. Context can influence search terms. Avoid sensitive content. The desktop can optionally save answers locally.
- A 401 indicates an incorrect or missing token. A 429 indicates a quota limit. For 503 check secrets. For 502 check provider access, credit, model availability or n8n. Saving the managed connection verifies the access token and checks for AI configuration without sending a recording.
- Run the SQL migration once per new project. Regenerate nodes.js after editing Answer.json with `node supabase/generate.mjs`. Run `deno test --node-modules-dir=none --allow-env supabase/handler_test.ts` and `npm test`. Deploy the omniai function with the included config. Its own X-Omni-Key authentication protects both POST routes. Only GET health is public. The private counter table uses RLS without client policies intentionally.
- This project has no public account registration or automatic billing. A free hosting plan does not guarantee uninterrupted uptime. Windows installation and real microphone behavior still require native validation. The Windows package includes no API keys.

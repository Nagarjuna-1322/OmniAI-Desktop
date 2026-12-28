# Keybot rebuild baseline

Status: planning started; application rebuild and testing are not yet complete.

## Implementation scope
- Preserve useful Tauri 2, React, and TypeScript components.
- Rebuild floating desktop overlay, tray controls, onboarding, settings, authentication, typed questions, voice capture, follow-ups, and history.
- Unified hotkey: hold to record and release to submit; double-tap to lock recording, then tap to submit. Test edge cases and cancellation.
- Route AI questions and verified web research through authenticated backend services; present source links.
- Build Windows installer first, then verify Linux and macOS.

## Mandatory security gates
- Never commit `.env`, credentials, provider keys, or access tokens. Keep `.env.example` blank.
- Keep shared AI provider secrets server-side, not in distributed desktop assets.
- Use scoped authentication, TLS, rate limits, quotas, input limits and redacted logs.
- Store client session secrets in OS credential storage; require explicit microphone and screen permissions.
- Review Tauri capabilities, dependencies and CI permissions.
- Test functionality, security, packaging and rollback before declaring release-ready.

This file documents rebuild requirements, not completed functionality.
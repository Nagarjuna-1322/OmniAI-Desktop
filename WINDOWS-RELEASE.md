# Keybot: trusted Windows installation

## Diagnosis

The original `Keybot-windows-latest` artifact from run 52303474956 contained an unsigned NSIS EXE and MSI. A successful compilation does not mean Windows trusts the publisher. Smart App Control may block unsigned or unknown programs; organization-managed Windows systems can additionally enforce their own policies.

Do not disable Smart App Control, Defender, device policy, or install an arbitrary root certificate. Do not install the unsigned MSIX generated below; it is an upload package for certification, not a trusted download. If your PC is managed by a college/company, its IT administrator may still need to authorize the Store app.

## Free Microsoft Store signing route

1. Register as an individual developer at https://storedeveloper.microsoft.com/ and finish Microsoft's identity verification in its own portal. Never share your ID, password or verification code in chat.
2. In [Partner Center](https://partner.microsoft.com/dashboard), reserve the Keybot name (or another available app name). Open the app's **Product identity** page.
3. Supply the exact **Package identity name**, **Publisher** distinguished name, **Publisher display name**, and **reserved app display name**. These are public package metadata, not account credentials.
4. The registered public package identity is recorded in `store-identity.json` (no secrets). In [GitHub Actions](https://github.com/Nagarjuna-1322/OmniAI-Desktop/actions/workflows/store.yml), run **Keybot Microsoft Store submission**; it automatically reads that metadata. A push changing the identity file also triggers a submission build. The initial independent Store package version is `1.0.0.0`; increase it to a higher Store-accepted version before updating an existing submission. The reserved Store display name is **KEYTOB AI**, matching Partner Center exactly.
5. The workflow builds the native x64 app, runs unit and UI integration tests, checks that the Windows process reaches the native IPC layout, packages an unsigned MSIX, unpacks it and checks its executable hash and manifest identity. Download the `Keybot-Store-submission-UNSIGNED` artifact and upload the contained MSIX to Partner Center.
6. Because Keybot is currently a private preview, use Microsoft's restricted/private audience option while testing and leave public distribution disabled. Complete required app listing, privacy/data handling disclosures, restricted capability justification, and testing instructions. Do not present a shared private backend token as public account authentication.
7. Submit for certification. Microsoft signs the accepted MSIX; install Keybot through the resulting Microsoft Store listing using an authorized test account. On an organization-managed device, follow the administrator's policies.

Microsoft documentation:
- [Free individual developer registration](https://learn.microsoft.com/windows/apps/publish/whats-new-individual-developer)
- [MSIX code signing options](https://learn.microsoft.com/windows/apps/package-and-deploy/code-signing-options)
- [MSIX Store readiness checklist](https://learn.microsoft.com/windows/apps/publish/store-readiness-checklist)
- [Private audience options](https://learn.microsoft.com/windows/apps/publish/publish-your-app/msix/visibility-options)

## Package and app details

- Full-trust desktop capability is necessary for native Tauri/Win32 operation, tray and global shortcut. Microphone access is used only when the user activates recording; the app still respects Windows permission controls.
- WebView2 is a required runtime. The manifest declares the external dependency for App Installer; that mechanism does not cover every Store installation context. Verify the Evergreen WebView2 Runtime on supported Windows devices.
- Native launch smoke testing in CI validates process execution and frontend IPC, not Smart App Control reputation, actual OS microphone/hotkey behavior, signed Store install, or real-device policy enforcement.
- The Store package remains unsigned until Microsoft's certification/signing process. No code-signing keys are generated or stored by this repository.
- The current Windows legacy installer embeds the WebView2 bootstrapper and defaults to per-user NSIS setup. Its output is explicitly labeled **unsigned preview**, and it cannot resolve a trusted-publisher policy block.

## Alternative

If distributing directly outside the Store, sign both installed executable and installer with an Authenticode certificate trusted by Windows, using the signing provider's approved hardware/cloud service. Organizational application-control policy may require a separate administrator approval. Never redistribute unsigned builds as signed releases.

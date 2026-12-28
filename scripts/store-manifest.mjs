// Microsoft Store package metadata. No signing credentials belong here.
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

function xml(value) {
  return value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char]);
}
function text(value, field, max) {
  if (typeof value !== "string" || !value.trim() || value.length > max ||
      /[\u0000-\u001f\u007f]/u.test(value) || /\b(?:PLACEHOLDER|REPLACE_ME|YOUR_PUBLISHER)\b/i.test(value))
    throw new Error("Missing or invalid " + field);
  return xml(value.trim());
}
export function storeManifest({ identityName, publisher, publisherDisplayName, displayName = "Keybot", version }) {
  if (typeof identityName !== "string" || !/^[A-Za-z0-9][A-Za-z0-9.-]{2,49}$/.test(identityName))
    throw new Error("Use the package identity name from Partner Center");
  if (typeof publisher !== "string" || !/^(?:CN|O|OU|C|L|S|ST)=/i.test(publisher))
    throw new Error("Use the exact Publisher distinguished name from Partner Center");
  if (typeof version !== "string" || !/^[1-9]\d*\.\d+\.\d+\.0$/.test(version) ||
      version.split(".").some(n => Number(n) > 65535))
    throw new Error("Store version must be MAJOR.MINOR.BUILD.0 with nonzero major and each part <=65535");
  const name = text(displayName, "reserved app display name", 256);
  const pub = text(publisher, "Publisher", 8192);
  const pubDisplay = text(publisherDisplayName, "PublisherDisplayName", 256);
  return `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
 xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
 xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
 xmlns:win32dependencies="http://schemas.microsoft.com/appx/manifest/externaldependencies"
 IgnorableNamespaces="uap rescap win32dependencies">
  <Identity Name="${xml(identityName)}" Publisher="${pub}" Version="${version}" ProcessorArchitecture="x64"/>
  <Properties>
    <DisplayName>${name}</DisplayName>
    <PublisherDisplayName>${pubDisplay}</PublisherDisplayName>
    <Logo>Assets\\StoreLogo.png</Logo>
  </Properties>
  <Resources><Resource Language="en-us"/></Resources>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.26100.0"/>
    <win32dependencies:ExternalDependency Name="Microsoft.WebView2" Publisher="CN=Microsoft Windows, O=Microsoft Corporation, L=Redmond, S=Washington, C=US" MinVersion="1.0.0.0" Optional="false"/>
  </Dependencies>
  <Applications>
    <Application Id="Keybot" Executable="Keybot.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="${name}" Description="Desktop AI assistant for voice and text questions"
        BackgroundColor="#201D29" Square150x150Logo="Assets\\Square150x150Logo.png" Square44x44Logo="Assets\\Square44x44Logo.png"/>
    </Application>
  </Applications>
  <Capabilities>
    <Capability Name="internetClient"/>
    <rescap:Capability Name="runFullTrust"/>
    <DeviceCapability Name="microphone"/>
  </Capabilities>
</Package>
`;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [output, identityName, publisher, publisherDisplayName, displayName, version] = process.argv.slice(2);
  if (!output) throw new Error("Manifest output path required");
  writeFileSync(output, storeManifest({ identityName, publisher, publisherDisplayName, displayName, version }), { flag: "wx" });
}

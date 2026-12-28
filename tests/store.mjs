import test from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import { storeManifest } from "../scripts/store-manifest.mjs";
const data = {
  identityName: "Keybot.CIValidation",
  publisher: "CN=Keybot CI Validation",
  publisherDisplayName: 'Test & Development "Team"',
  displayName: "Keybot",
  version: "1.0.0.0",
};
test("Store manifest preserves identity and declares full-trust desktop entry", () => {
  const { DOMParser } = new Window();
  const document = new DOMParser().parseFromString(storeManifest(data),"application/xml");
  assert.equal(document.querySelector("parsererror"),null);
  const identity = document.querySelector("Identity");
  assert.equal(identity.getAttribute("Name"),data.identityName);
  assert.equal(identity.getAttribute("Publisher"),data.publisher);
  assert.equal(identity.getAttribute("Version"),data.version);
  assert.equal(document.querySelector("PublisherDisplayName").textContent,data.publisherDisplayName);
  assert.equal(document.querySelector("Application").getAttribute("Executable"),"Keybot.exe");
  assert.equal(document.querySelector("Application").getAttribute("EntryPoint"),"Windows.FullTrustApplication");
  assert.match(storeManifest(data),/Name="runFullTrust"/);
  assert.match(storeManifest(data),/Name="Microsoft.WebView2"/);
});
test("Store manifest rejects invalid or missing package identity and versions", () => {
  for (const bad of [{identityName:""},{identityName:"a/b"},{publisher:""},{publisher:"https://example.com"},{publisherDisplayName:"REPLACE_ME"},{version:"0.2.1.0"},{version:"1.0.0.1"},{version:"1.70000.0.0"}])
    assert.throws(()=>storeManifest({...data,...bad}));
});
test("Store identity metadata is escaped rather than parsed as XML", () => {
  const payload = 'CN=Test & <bad>"';
  const output = storeManifest({...data,publisher:payload});
  assert.match(output,/CN=Test &amp; &lt;bad&gt;&quot;/);
  assert.ok(!output.includes("<bad>"));
});

test("registered Partner Center identity generates the exact Store manifest", async () => {
  const { readFile } = await import("node:fs/promises");
  const metadata = JSON.parse(await readFile(new URL("../store-identity.json", import.meta.url), "utf8"));
  const { DOMParser } = new Window();
  const document = new DOMParser().parseFromString(storeManifest(metadata), "application/xml");
  assert.equal(document.querySelector("parsererror"), null);
  const identity = document.querySelector("Identity");
  assert.equal(identity.getAttribute("Name"), metadata.identityName);
  assert.equal(identity.getAttribute("Publisher"), metadata.publisher);
  assert.equal(identity.getAttribute("Version"), metadata.version);
  assert.equal(document.querySelector("PublisherDisplayName").textContent, metadata.publisherDisplayName);
  assert.equal(document.querySelector("Properties DisplayName").textContent, metadata.displayName);
  assert.equal(document.querySelector("Application").getAttribute("Executable"), "Keybot.exe");
});

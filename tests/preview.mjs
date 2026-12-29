import { Window } from "happy-dom";
import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
const window = new Window({url: "http://localhost", settings:{enableJavaScriptEvaluation:true}});
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function wait(phrase) {
  for (let i=0; i<150; i++) {
    if (window.document.body.textContent.includes(phrase)) return;
    await pause(30);
  }
  throw Error("Missing: " + phrase + "\n" + window.document.body.textContent);
}
function click(label) {
  const button = [...window.document.querySelectorAll("button")].find(b => [b.textContent.trim(),b.title,b.getAttribute("aria-label")].includes(label));
  assert.ok(button, label); button.click();
}
try {
  window.document.body.innerHTML = '<div id="root"></div>';
  window.localStorage.setItem("config", '{"base":"openai","keys":"Unsafe"}');
  window.fetch = () => { throw Error("Network access attempted"); };
  Object.defineProperty(window.navigator, "mediaDevices", {value:{getUserMedia(){throw Error("Microphone access attempted");}}});
  const files = await readdir("dist/assets");
  window.eval(await readFile("dist/assets/" + files.find(f => f.endsWith(".js")), "utf8"));
  await wait("Make a little space for answers.");
  await wait("simulated AI and microphone");
  click("Manage settings");
  await wait("Demo preferences only");
  assert.equal(window.document.querySelector('input[type=password]'),null);
  assert.equal(window.document.querySelector('input[value="Ctrl+Shift+Space"]').disabled,true);
  window.document.querySelector('input[type=checkbox]').click();
  click("Save demo preferences");
  await wait("Ask anything");
  const q = window.document.querySelector('[name=question]');
  q.value="What is the capital of India?";
  q.form.requestSubmit();
  await wait("New Delhi is the capital of India.");
  click("Collapse to bubble");
  await wait("Type a question");
  click("Ask Keybot by voice");
  await wait("Recording locked");
  await pause(200);
  click("Stop");
  await wait("New Delhi is the capital of India.");
  click("Collapse to bubble");
  const key = (type) => window.dispatchEvent(new window.KeyboardEvent(type, {code:"Space", ctrlKey:true, shiftKey:true}));
  key("keydown");
  await wait("Recording · release");
  await pause(220);
  key("keyup");
  await wait("New Delhi is the capital of India.");
  click("Collapse to bubble");
  await wait("Type a question");
  key("keydown"); key("keyup");
  await pause(30);
  key("keydown"); key("keyup");
  await wait("Recording locked");
  key("keydown"); key("keyup");
  await wait("New Delhi is the capital of India.");
  click("Collapse to bubble");
  await wait("Type a question");
  click("Workspace");
  await wait("Recent questions");
  assert.equal(window.localStorage.getItem("config"),'{"base":"openai","keys":"Unsafe"}');
  assert.equal(window.localStorage.getItem("turns"),null);
  console.log("Preview passed: real UI, isolated settings, typed and simulated voice answers, no network or microphone.");
} finally { await window.happyDOM.close(); }

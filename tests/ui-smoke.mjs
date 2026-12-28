// Local DOM integration test of the production bundle. Native IPC and audio are mocked.
import { Window } from "happy-dom";
import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
const delay = ms => new Promise(r => setTimeout(r, ms));
async function poll(fn, label = "condition") {
  const until = Date.now() + 5000;
  while (Date.now() < until) {
    if (await fn()) return;
    await delay(30);
  }
  throw Error("Timed out waiting for " + label + ": " + window.document.body.textContent);
}
const window = new Window({url:"http://localhost",settings:{enableJavaScriptEvaluation:true}});
window.document.body.innerHTML = '<div id="root"></div>';
const evaluate = async expression => window.eval(expression);
try {
  window.eval(`
    window.isTauri = true;
    const callbacks = new Map(), events = new Map();
    window.calls = []; window.activeMics = 0;
    window.emitShortcut = (payload) => callbacks.get(events.get("shortcut"))({payload});
    window.__TAURI_INTERNALS__ = {
      transformCallback(fn) { const id = callbacks.size+1; callbacks.set(id,fn); return id; },
      async invoke(cmd,args) {
        calls.push({cmd,args});
        if(cmd==="plugin:event|listen") { events.set(args.event,args.handler); return args.handler; }
        if(cmd==="request") {
          if(args.audio) return {text:"Voice question"};
          return {answer:"Mocked answer [1]",mode:"web",sources:[{title:"Example source",url:"https://example.org/"}],tokens:12,searches:1};
        }
      }
    };
    Object.defineProperty(navigator,"mediaDevices",{value:{
      async getUserMedia(){ activeMics++; let ended=false; return {getTracks:()=>[{stop(){if(!ended){ended=true; activeMics--;}}}]}; }
    }});
    window.AudioContext = class {
      sampleRate=48000;
      async resume(){}
      createMediaStreamSource(){return {connect(){}};}
      createScriptProcessor(){
        const p={connect(){},onaudioprocess:null};
        this.timer=setInterval(()=>p.onaudioprocess?.({inputBuffer:{getChannelData:()=>new Float32Array(2048).fill(.04)}}),30);
        return p;
      }
      async close(){clearInterval(this.timer);}
    };
`);
  const files = await readdir("dist/assets");
  window.eval(await readFile("dist/assets/"+files.find(x=>x.endsWith(".js")), "utf8"));
  const has = text => evaluate("document.body.textContent.includes("+JSON.stringify(text)+")");
  const waitText = text => poll(()=>has(text), text);
  const click = title => evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==="+JSON.stringify(title)+"||b.getAttribute('title')==="+JSON.stringify(title)+")?.click()");
  await waitText("Welcome to Keybot");
  await click("Save connection");
  await waitText("Ask anything");
  await evaluate(`var q=document.querySelector('[name=question]'); q.value="Capital of India"; q.form.requestSubmit();`);
  await waitText("Mocked answer");
  assert.equal(await evaluate("calls.filter(c=>c.cmd==='request' && c.args.payload).length"),1);
  await click("Collapse to bubble");
  await waitText("Type a question");
  await evaluate("emitShortcut(true)");
  await waitText("Recording · release");
  await delay(350);
  await evaluate("emitShortcut(false)");
  await waitText("Voice question");
  assert.equal(await evaluate("activeMics"),0);
  await click("Collapse to bubble");
  // A quick single tap stops capture, and a second tap locks it.
  await evaluate("emitShortcut(true); emitShortcut(false);");
  await poll(async()=>await evaluate("activeMics")===0);
  await evaluate("emitShortcut(true); emitShortcut(false);");
  await waitText("Recording locked");
  await delay(350);
  await evaluate("emitShortcut(true); emitShortcut(false);");
  await waitText("Mocked answer");
  assert.equal(await evaluate("activeMics"),0);
  await click("Collapse to bubble");
  await click("Workspace");
  await waitText("Make a little space for answers.");
  await click("Manage settings");
  await waitText("Make Keybot yours");
  assert.equal(await evaluate("document.body.textContent.includes('Copied text')"),false);
  assert.equal(await evaluate("calls.filter(c=>c.cmd==='request' && c.args.audio).length"),2);
  console.log("UI smoke passed: onboarding, typed answer, hold-to-talk, double-tap lock, microphone cleanup, dashboard and settings.");
} finally {
  await window.happyDOM.close();
}

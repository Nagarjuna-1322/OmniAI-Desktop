import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { wav } from "../src/audio.ts";
function load(name) {
  return JSON.parse(readFileSync("workflows/" + name + ".json"));
}
function run(name, json, refs = {}, items = [{ json }]) {
  const node = load(
    name === "Validate recording" ? "Listen" : "Answer",
  ).nodes.find((n) => n.name === name);
  return Function(
    "$json",
    "$",
    "$input",
    node.parameters.jsCode,
  )(json, (k) => ({ first: () => ({ json: refs[k] }) }), {
    first: () => items[0],
    all: () => items,
  });
}
test("both workflows require header auth and all edges resolve", () => {
  for (const w of [load("Listen"), load("Answer")]) {
    assert.equal(w.nodes[0].parameters.authentication, "headerAuth");
    for (const edge of Object.values(w.connections).flatMap((x) =>
      x.main.flat(),
    ))
      assert(w.nodes.some((n) => n.name === edge.node));
  }
});
test("16 kHz mono WAV header and length", () => {
  const b = Buffer.from(wav([new Float32Array(48000)], 48000), "base64");
  assert.equal(b.toString("ascii", 0, 4), "RIFF");
  assert.equal(b.readUInt32LE(24), 16000);
  assert.equal(b.length, 32044);
});
test("reject empty or invalid input", () => {
  assert.throws(() => run("Validate recording", {}));
  assert.throws(() => run("Prepare", { body: { question: "" } }));
  assert.throws(() =>
    run("Prepare", { body: { question: "Q", screen: "bad" } }),
  );
});
const response = {
  choices: [
    {
      message: {
        content: JSON.stringify({
          mode: "direct",
          answer: "OK",
          queries: ["first", "second"],
        }),
      },
    },
  ],
};
for (const [question, mode, count] of [
  ["Explain loops", "direct", 1],
  ["Price today", "web", 1],
  ["Deep research", "deep", 2],
])
  test(question, () => {
    const Prepare = run("Prepare", { body: { question } })[0].json;
    const out = run("Route", response, { Prepare });
    assert.equal(out[0].json.mode, mode);
    assert.equal(out.length, count);
  });
test("deduplicate evidence, remove fake link and unknown citation", () => {
  const refs = {
    Prepare: { q: "test", request: { messages: [{}, {}] } },
    Route: { mode: "web", tokens: 5 },
  };
  const results = [
    "javascript:1",
    "https://example.org",
    "https://example.org#ref",
  ].map((url) => ({ url, content: "sample" }));
  const ev = run("Collect evidence", { results }, refs)[0].json;
  assert.equal(ev.sources.length, 1);
  const checked = run(
    "Check citations",
    { choices: [{ message: { content: "ok [1] [77]" } }] },
    { "Collect evidence": ev },
  )[0].json;
  assert.equal(checked.answer, "ok [1] ");
  assert.equal(checked.sources.length, 1);
});

import { answer, cloud, n8nCloud, supportsScreen } from "../src/direct.ts";
for (const provider of ["groq", "openai"])
  test(provider + " personal route, citations and isolation", async () => {
    const calls = [];
    const send = async (base, data) => {
      calls.push(base);
      if (base === "tavily")
        return {
          results: [{ url: "https://example.org", content: "fixture" }],
        };
      assert.equal(base, provider);
      assert.equal(
        data.model,
        provider === "groq" ? "openai/gpt-oss-20b" : "gpt-4o-mini",
      );
      return {
        choices: [
          {
            message: {
              content: data.response_format
                ? JSON.stringify({
                    mode: "direct",
                    answer: "hello",
                    queries: ["one", "two"],
                  })
                : "current [1]",
            },
          },
        ],
      };
    };
    const { signal } = new AbortController();
    assert.equal(
      (await answer(provider, { question: "hi" }, send, signal)).answer,
      "hello",
    );
    assert.deepEqual(calls, [provider]);
    const deep = await answer(
      provider,
      { question: "deep research" },
      send,
      signal,
    );
    assert.equal(deep.sources.length, 1);
    assert.deepEqual(calls, [provider, provider, "tavily", "tavily", provider]);
  });
test("cloud uses the configured address only", async () => {
  const payload = { question: "hi" };
  await answer(
    cloud,
    payload,
    async (base, data) => {
      assert.equal(base, cloud);
      assert.equal(data, payload);
    },
    new AbortController().signal,
  );
});
test("cancelled personal requests and unsupported screen inputs do not upload", async () => {
  let calls = 0;
  const send = () => {
    calls++;
  };
  await assert.rejects(
    answer(
      "groq",
      { question: "what", screen: "data" },
      send,
      new AbortController().signal,
    ),
  );
  await assert.rejects(
    answer("openai", { question: "stop" }, send, AbortSignal.abort()),
  );
  assert.equal(calls, 0);
});

import { bindStartupShortcut, captureContext, overlayLayout } from "../src/overlay.ts";
test("idle is a compact, unfocused desktop pill; hide is truly hidden", () => {
  assert.deepEqual(overlayLayout("Idle"), { width: 230, height: 64, editing: false });
  assert.equal(overlayLayout("Hidden").height, 0);
});
test("voice capture and answer expand while settings accept focus", () => {
  assert.equal(overlayLayout("Listening").width, 406);
  assert.equal(overlayLayout("Answer", 100000, 20).height, 680);
  assert.equal(overlayLayout("Answer").editing, false);
  assert.equal(overlayLayout("Settings").editing, true);
  assert.equal(overlayLayout("Ready").editing, true);
});

test("n8n Cloud forwards only to the managed webhook prefix", async () => {
  const payload = { question: "Explain a class" };
  const result = await answer(n8nCloud, payload, async (base, input) => {
    assert.equal(base, "https://keytobai.app.n8n.cloud/webhook/omniai/");
    assert.equal(input, payload);
    return { answer: "fixture", mode: "direct", sources: [] };
  }, new AbortController().signal);
  assert.equal(result.answer, "fixture");
});
test("Groq-backed n8n connection does not send screenshots", async () => {
  assert.equal(supportsScreen(n8nCloud), false);
  assert.equal(supportsScreen(cloud), true);
  let calls = 0;
  await assert.rejects(answer(n8nCloud, { question: "what", screen: "data" }, async () => { calls++; }, new AbortController().signal));
  assert.equal(calls, 0);
});

test("portable n8n Cloud template has two protected triggers and no credential IDs", () => {
  const w = load("OmniAI-Groq-Cloud");
  const webhooks = w.nodes.filter(n => n.type.endsWith(".webhook"));
  assert.deepEqual(webhooks.map(n => n.parameters.path).sort(), ["omniai/ask","omniai/listen"]);
  for (const n of webhooks) assert.equal(n.parameters.authentication,"headerAuth");
  for (const n of w.nodes) {
    for (const cred of Object.values(n.credentials || {})) assert.equal(cred.id, undefined);
    if (n.parameters.url?.includes("api.groq.com")) assert.equal(n.parameters.nodeCredentialType,"groqApi");
  }
  for (const name of Object.keys(w.connections)) {
    assert(w.nodes.some(n => n.name===name));
    for (const edge of w.connections[name].main.flat()) assert(w.nodes.some(n=>n.name===edge.node));
  }
  const prepare = w.nodes.find(n=>n.name==="Prepare");
  const out=Function("$json", prepare.parameters.jsCode)({body:{question:"Explain a class"}})[0].json;
  assert.equal(out.request.model,"openai/gpt-oss-20b");
  assert.equal(typeof out.request.messages[1].content,"string");
});

test("startup shortcut conflicts open Settings with an actionable error", async () => {
  const state = { current: "Idle" };
  let alert = "";
  const go = (page) => { state.current = page; };
  const note = (message) => { alert = message; };
  await bindStartupShortcut(Promise.resolve(), state, go, note);
  assert.equal(state.current, "Idle");
  assert.equal(alert, "");
  await bindStartupShortcut(Promise.reject("already taken"), state, go, note);
  assert.equal(state.current, "Settings");
  assert.match(alert, /Choose another.*already taken/);
});

test("reset discards pending clipboard and screen captures and stops tracks", async (t) => {
  const stopped = t.mock.fn();
  const attach = t.mock.fn();
  const note = t.mock.fn();
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      clipboard: { readText: async () => "private text" },
      mediaDevices: {
        getDisplayMedia: async () => ({ getTracks: () => [{ stop: stopped }] }),
      },
    },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "navigator", original);
    else delete globalThis.navigator;
  });
  const controller = new AbortController();
  const pending = [false, true].map((screen) =>
    captureContext(screen, controller.signal, attach, note),
  );
  controller.abort();
  await Promise.all(pending);
  assert.equal(attach.mock.callCount(), 0);
  assert.equal(note.mock.callCount(), 0);
  assert.equal(stopped.mock.callCount(), 1);

  await captureContext(false, new AbortController().signal, attach, note);
  assert.deepEqual(attach.mock.calls[0].arguments[0], {
    screen: "", selection: "private text",
  });
});

for (const workflow of ["Answer", "OmniAI-Groq-Cloud"])
  test(workflow + " never substitutes the question for missing search terms", () => {
    const nodes = load(workflow).nodes;
    const code = (name) => nodes.find((n) => n.name === name).parameters.jsCode;
    const prepared = Function("$json", code("Prepare"))({
      body: { question: "Check the current price for private account 1234" },
    })[0];
    const route = Function("$json", "$", code("Route"));
    const plan = (queries) => route(
      { choices: [{ message: { content: JSON.stringify({ queries }) } }] },
      () => ({ first: () => prepared }),
    );
    for (const queries of [undefined, [], [" ", null, 42]])
      assert.throws(() => plan(queries), /public search terms/);
    assert.equal(plan([" price index "])[0].json.request.query, "price index");
  });

test("personal search stops before Tavily when the model omits queries", async () => {
  const calls = [];
  const send = async (base) => {
    calls.push(base);
    return { choices: [{ message: { content: '{"mode":"deep"}' } }] };
  };
  await assert.rejects(
    answer("groq", { question: "Deep research on private account 1234" }, send, new AbortController().signal),
    /public search terms/,
  );
  assert.deepEqual(calls, ["groq"]);
});

for (const workflow of ["Answer", "OmniAI-Groq-Cloud"])
  test(workflow + " keeps general follow-ups direct and searches for fresh facts", () => {
    const nodes = load(workflow).nodes;
    const prepare = Function("$json", nodes.find(n => n.name === "Prepare").parameters.jsCode);
    const history = [{ question: "What is a sorted array?", answer: "An ordered list." }];
    const question = "How does binary search work on it?";
    const data = prepare({ body: { question, history } })[0].json;
    const content = data.request.messages[1].content;
    const input = JSON.parse(typeof content === "string" ? content : content[0].text);
    assert.equal(input.question, question);
    assert.deepEqual(input.history, [[history[0].question, history[0].answer]]);
    assert.equal(data.fresh, false);
    const route = Function("$json", "$", nodes.find(n => n.name === "Route").parameters.jsCode);
    const reply = { choices: [{ message: { content: '{"mode":"direct","answer":"Halve the range."}' } }] };
    const result = route(reply, () => ({ first: () => ({ json: data }) }))[0].json;
    assert.equal(result.answer, "Halve the range.");
    assert.equal(result.searches, 0);
    for (const q of ["What is electric current?", "What are renewable energy sources?"])
      assert.equal(prepare({ body: { question: q } })[0].json.fresh, false);
    for (const q of ["Search the web for Python releases", "What changed today?"])
      assert.equal(prepare({ body: { question: q } })[0].json.fresh, true);
  });


import { initialShortcutState, shortcutTransition } from "../src/shortcut.ts";
import { validateTurn } from "../src/turn.ts";
function gestureSequence(events) {
  let state = initialShortcutState();
  const actions = [];
  for (const [down, timestamp] of events) {
    const next = shortcutTransition(state, down, timestamp);
    state = next.state;
    actions.push(next.action);
  }
  return { state, actions };
}
test("hold records on keydown, ignores repeat, submits immediately on release", () => {
  const { state, actions } = gestureSequence([[true, 0], [true, 20], [false, 800], [false, 900]]);
  assert.deepEqual(actions, ["start", "none", "finish", "none"]);
  assert.deepEqual(state, initialShortcutState());
});
test("single quick tap stops the mic; no lingering recording while waiting", () => {
  const { state, actions } = gestureSequence([[true, 0], [false, 90]]);
  assert.deepEqual(actions, ["start", "discard"]);
  assert.equal(state.recording, false);
  assert.equal(state.locked, false);
});
test("double tap locks, subsequent tap submits once, repeat and release ignored", () => {
  const { state, actions } = gestureSequence([[true, 0], [false, 90], [true, 250], [false, 300], [true, 1300], [true, 1330], [false, 1400]]);
  assert.deepEqual(actions, ["start", "discard", "lock", "none", "finish", "none", "none"]);
  assert.deepEqual(state, initialShortcutState());
});
test("expired tap does not lock; hold after expiry submits", () => {
  const { actions } = gestureSequence([[true, 0], [false, 70], [true, 500], [false, 1000]]);
  assert.deepEqual(actions, ["start", "discard", "start", "finish"]);
});
test("cancel while physically held suppresses key repeats and release", () => {
  const state = initialShortcutState(true);
  assert.equal(shortcutTransition(state, true, 500).action, "none");
  assert.equal(shortcutTransition(state, false, 600).action, "none");
});
test("dashboard is full workspace; indicator stays compact", () => {
  assert.deepEqual(overlayLayout("Dashboard"), { width: 820, height: 630, editing: true });
  assert.equal(overlayLayout("Settings").width, 820);
  assert.equal(overlayLayout("Idle").width, 230);
});
test("provider response validation preserves valid citations and rejects malformed sources", () => {
  const answer = { answer: "Verified [1]", mode: "web", tokens: 10, searches: 1, sources: [{ title: "Reference", url: "https://example.org/ref" }] };
  assert.equal(validateTurn(answer, "Question").sources[0].url, "https://example.org/ref");
  for (const url of ["javascript:alert(1)", "http://example.org", "https://user:pass@example.org", "invalid"]) {
    assert.throws(() => validateTurn({ ...answer, sources: [{ title: "Bad", url }] }, "Question"));
  }
  assert.throws(() => validateTurn({ ...answer, sources: [null] }, "Question"));
});

import { braveResults, searchEvidence } from "../supabase/functions/omniai/research.js";
test("independent search providers receive only bounded public query requests", async () => {
  const seen = [];
  const adapter = name => async request => {
    seen.push([name, request.query]);
    return { results: [{ url: "https://example.org/" + name, content: name }] };
  };
  const response = await searchEvidence([{ query: "public topic" }, { query: "another angle" }], [adapter("tavily"), adapter("brave")]);
  assert.equal(response.successful, 4);
  assert.equal(response.attempted, 4);
  assert.deepEqual(seen, [["tavily", "public topic"], ["brave", "public topic"], ["tavily", "another angle"], ["brave", "another angle"]]);
  await assert.rejects(searchEvidence([{ query: "" }], [adapter("unexpected")]));
});
test("partial search provider failure preserves evidence; all failures stop synthesis", async () => {
  const fail = async () => { throw Error("Unavailable"); };
  const ok = async () => ({ results: [] });
  const partial = await searchEvidence([{ query: "public" }], [fail, ok]);
  assert.equal(partial.successful, 1);
  assert.equal(partial.attempted, 2);
  await assert.rejects(searchEvidence([{ query: "public" }], [fail, fail]), /All search providers failed/);
});
test("Brave search response normalizes excerpts without HTML", () => {
  assert.deepEqual(braveResults({ web: { results: [{ url: "https://example.org", title: "Example", description: "<b>Evidence</b>" }] } }), { results: [{ url: "https://example.org", title: "Example", content: " Evidence " }] });
});
test("cancelled hosted request does not send data", async () => {
  const control = new AbortController();
  control.abort();
  let calls = 0;
  await assert.rejects(answer(cloud, { question: "private" }, async () => { calls++; }, control.signal));
  assert.equal(calls, 0);
});

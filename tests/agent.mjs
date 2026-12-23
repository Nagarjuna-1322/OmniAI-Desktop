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

import { overlayLayout } from "../src/overlay.ts";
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

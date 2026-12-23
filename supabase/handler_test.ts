import { handler } from "./functions/omniai/handler.ts";
const base = "https://test.invalid/functions/v1/omniai/";
const token = "test".repeat(10);
function check(x: unknown) {
  if (!x) throw Error("check failed");
}
Deno.test("Cloud access, quotas, voice, provider routing and n8n delegation", async () => {
  const nativeFetch = globalThis.fetch;
  const env: Record<string, string> = {
    OMNI_ACCESS_TOKEN: token,
    SUPABASE_SERVICE_ROLE_KEY: "server",
    SUPABASE_URL: "https://database.invalid",
    GROQ_API_KEY: "test-groq",
    TAVILY_API_KEY: "test-search",
    OPENAI_API_KEY: "",
    SUPABASE_SECRET_KEYS: "",
    N8N_BASE_URL: "",
    N8N_ACCESS_TOKEN: "",
    OMNI_CHAT_MODEL: "",
    OMNI_PROVIDER: "",
    OMNI_VISION_MODEL: "",
  };
  const backup = Object.fromEntries(
    Object.keys(env).map((k) => [k, Deno.env.get(k)]),
  );
  for (const k in env) Deno.env.set(k, env[k]);
  let allowed = true, calls = 0, searches = 0;
  globalThis.fetch = async (input, init) => {
    calls++;
    const url = String(input), headers = new Headers(init?.headers);
    check(!headers.has("X-Omni-Key") || url.startsWith("https://n8n.invalid"));
    if (url.endsWith("/rpc/omniai_take_slot")) {
      check(headers.get("apikey") === "server");
      return Response.json(allowed);
    }
    if (url.startsWith("https://n8n.invalid/")) {
      check(headers.get("X-Omni-Key") === "workflow");
      return Response.json({ answer: "delegated", sources: [] });
    }
    if (url.endsWith("/audio/transcriptions")) {
      const data = init?.body as FormData;
      check(data.get("model") === "whisper-large-v3-turbo");
      check(data.get("file") instanceof File);
      return Response.json({ text: "Speech" });
    }
    if (url.endsWith("/search")) {
      searches++;
      return Response.json({
        results: [{ url: "https://example.org/" + searches, content: "test" }],
      });
    }
    check(url.endsWith("/chat/completions"));
    const data = JSON.parse(String(init?.body));
    check(headers.get("Authorization") === "Bearer test-groq");
    return Response.json({
      choices: [{
        message: {
          content: data.response_format
            ? JSON.stringify({
              mode: "direct",
              answer: "Direct",
              queries: ["one", "two"],
            })
            : "Evidence [1] [999]",
        },
      }],
    });
  };
  const post = (question: string, key = token) =>
    handler(
      new Request(base + "webhook/omniai/ask", {
        method: "POST",
        headers: { "X-Omni-Key": key },
        body: JSON.stringify({ question }),
      }),
    );
  try {
    const health = async () =>
      (await handler(new Request(base + "health"))).json();
    const flags = await health();
    check(flags.configured && !JSON.stringify(flags).includes(token));
    Deno.env.delete("TAVILY_API_KEY");
    const partial = await health();
    check(
      !partial.configured && !partial.setup.research && partial.setup.voice &&
        partial.setup.access,
    );
    Deno.env.set("TAVILY_API_KEY", "test-search");
    check((await post("Hi", "wrong")).status === 401);
    check((await post("")).status === 400);
    const verify = (key: string) =>
      handler(
        new Request(base + "webhook/omniai/check", {
          method: "POST",
          headers: { "X-Omni-Key": key },
        }),
      );
    check((await verify("wrong")).status === 401);
    check((await (await verify(token)).json()).ready);
    Deno.env.delete("GROQ_API_KEY");
    check(!(await (await verify(token)).json()).ready);
    Deno.env.set("GROQ_API_KEY", "test-groq");
    check(calls === 0);
    allowed = false;
    check((await post("Hi")).status === 429);
    allowed = true;
    check((await (await post("Hi")).json()).answer === "Direct");
    check(searches === 0);
    const deep = await (await post("deep research on algorithms")).json();
    check(
      deep.mode === "deep" && deep.sources.length === 1 &&
        !deep.answer.includes("999") && searches === 2,
    );
    const audio = new FormData();
    audio.set(
      "file",
      new Blob(["RIFF0000WAVE" + "a".repeat(80)]),
      "question.wav",
    );
    const listen = await handler(
      new Request(base + "webhook/omniai/listen", {
        method: "POST",
        headers: { "X-Omni-Key": token },
        body: audio,
      }),
    );
    check((await listen.json()).text === "Speech");
    Deno.env.set("N8N_BASE_URL", "https://n8n.invalid/webhook/omniai/");
    Deno.env.set("N8N_ACCESS_TOKEN", "workflow");
    check((await (await post("Hi")).json()).answer === "delegated");
  } finally {
    globalThis.fetch = nativeFetch;
    for (const [key, value] of Object.entries(backup)) {
      if (value === undefined) Deno.env.delete(key);
      else Deno.env.set(key, value);
    }
  }
});

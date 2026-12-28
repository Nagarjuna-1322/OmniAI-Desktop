import { timingSafeEqual } from "node:crypto";
import { cite, collect, prepare, route } from "./nodes.js";
import { braveResults, searchEvidence } from "./research.js";

const get = (key: string) => Deno.env.get(key)?.trim() || "";
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });
class Problem extends Error {
  constructor(public status: number, reason: string) {
    super(reason);
  }
}
const bytes = new TextEncoder();
function allowed(key: string) {
  const expected = get("OMNI_ACCESS_TOKEN");
  if (expected.length < 32 || expected.length > 256 || !key) return false;
  const a = bytes.encode(expected), b = bytes.encode(key);
  return a.length === b.length && timingSafeEqual(a, b);
}
async function send(
  url: string,
  headers: Record<string, string>,
  body: BodyInit,
  ms = 22000,
) {
  const res = await fetch(url, {
    method: "POST",
    headers,
    body,
    redirect: "error",
    signal: AbortSignal.timeout(ms),
  });
  if (!res.ok) {
    throw new Problem(
      res.status === 429 ? 429 : 502,
      "Upstream service unavailable",
    );
  }
  return await res.json();
}
async function slot() {
  const legacy = get("SUPABASE_SERVICE_ROLE_KEY");
  const secret = JSON.parse(get("SUPABASE_SECRET_KEYS") || "{}").default ||
    legacy;
  if (!secret) throw new Problem(503, "Quota service unavailable");
  const headers: Record<string, string> = {
    apikey: secret,
    "Content-Type": "application/json",
  };
  if (secret === legacy) headers.Authorization = "Bearer " + legacy;
  if (
    await send(
      get("SUPABASE_URL") + "/rest/v1/rpc/omniai_take_slot",
      headers,
      "{}",
      5000,
    ) !== true
  ) throw new Problem(429, "Try later");
}
function providers() {
  const groq = get("GROQ_API_KEY"), openai = get("OPENAI_API_KEY");
  const useGroq = !!groq && (!openai || get("OMNI_PROVIDER") === "groq");
  const key = useGroq ? groq : openai;
  if (!key) throw new Problem(503, "Configure an AI provider");
  return {
    useGroq,
    base: useGroq
      ? "https://api.groq.com/openai/v1"
      : "https://api.openai.com/v1",
    headers: { Authorization: "Bearer " + key },
  };
}
async function listen(form: FormData) {
  const { useGroq, base, headers } = providers();
  form.set("model", useGroq ? "whisper-large-v3-turbo" : "whisper-1");
  const data = await send(base + "/audio/transcriptions", headers, form);
  if (typeof data.text !== "string") {
    throw new Problem(502, "Transcription unavailable");
  }
  return { text: data.text.trim().slice(0, 3000) };
}
async function ask(body: Record<string, unknown>) {
  const { useGroq, base, headers } = providers();
  if (useGroq && body.screen && !get("OMNI_VISION_MODEL")) {
    throw new Problem(422, "Groq screen input needs a vision model");
  }
  const chat = (
    request: { model: string; messages: { content: unknown }[] },
  ) => {
    request.model = ((!!body.screen) && get("OMNI_VISION_MODEL")) ||
      get("OMNI_CHAT_MODEL") ||
      (useGroq ? "openai/gpt-oss-20b" : "gpt-4o-mini");
    if (useGroq && !body.screen) {
      for (const message of request.messages) {
        if (Array.isArray(message.content)) {
          message.content = message.content[0].text;
        }
      }
    }
    return send(base + "/chat/completions", {
      ...headers,
      "Content-Type": "application/json",
    }, JSON.stringify(request));
  };
  const start = prepare({ body })[0].json;
  const plan = route(await chat(start.request), { Prepare: start });
  if (plan[0].json.mode === "direct") return plan[0].json;
  const tavily = get("TAVILY_API_KEY"), brave = get("BRAVE_SEARCH_API_KEY");
  if (!tavily && !brave) throw new Problem(503, "Search provider is missing");
  const adapters = [];
  if (tavily) adapters.push((request: { query: string }) =>
    send("https://api.tavily.com/search", {
      Authorization: "Bearer " + tavily,
      "Content-Type": "application/json",
    }, JSON.stringify(request), 16000)
  );
  if (brave) adapters.push(async (request: { query: string }) => {
    const url = new URL("https://api.search.brave.com/res/v1/web/search");
    url.searchParams.set("q", request.query);
    url.searchParams.set("count", "5");
    url.searchParams.set("country", "ALL");
    const res = await fetch(url, {
      headers: { "X-Subscription-Token": brave, Accept: "application/json" },
      redirect: "error", signal: AbortSignal.timeout(16000),
    });
    if (!res.ok) throw Error("Search unavailable");
    return braveResults(await res.json());
  });
  let search;
  try {
    search = await searchEvidence(
      plan.map(({ json }) => "request" in json ? json.request : null), adapters
    );
  } catch {
    throw new Problem(502, "Search service unavailable");
  }
  const evidence =
    collect({}, { Prepare: start, Route: plan[0].json }, search.results)[0].json;
  const result = cite(await chat(evidence.request), { "Collect evidence": evidence })[0].json;
  return {
    ...result,
    answer: search.successful < search.attempted
      ? result.answer + "\n\nSome search requests were unavailable; coverage may be incomplete."
      : result.answer,
  };
}
async function readInput(req: Request, audio: boolean) {
  const max = audio ? 4050000 : 2500000;
  if (Number(req.headers.get("content-length")) > max) {
    throw new Problem(413, "Too large");
  }
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  if (req.body) {
    for await (const chunk of req.body) {
      size += chunk.byteLength;
      if (size > max) throw new Problem(413, "Too large");
      chunks.push(new Uint8Array(chunk));
    }
  }
  const bounded = new Response(new Blob(chunks), {
    headers: { "Content-Type": req.headers.get("content-type") || "" },
  });
  if (audio) {
    const file = (await bounded.formData()).get("file");
    if (!(file instanceof File) || file.size < 45 || file.size > 4000000) {
      throw Error();
    }
    const prefix = await file.slice(0, 12).text();
    if (!prefix.startsWith("RIFF") || !prefix.endsWith("WAVE")) throw Error();
    const form = new FormData();
    form.set("file", new Blob([file], { type: "audio/wav" }), "question.wav");
    return form;
  }
  const b = await bounded.json();
  if (
    typeof b?.question !== "string" || !b.question.trim() ||
    b.question.length > 3000
  ) throw Error();
  if (
    b.history !== undefined &&
    (!Array.isArray(b.history) || b.history.length > 4 ||
      b.history.some((t: unknown) => !t || typeof t !== "object"))
  ) throw Error();
  if (
    b.screen &&
    (typeof b.screen !== "string" ||
      !/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(b.screen) ||
      b.screen.length > 2400000)
  ) throw Error();
  return {
    question: b.question,
    selection: String(b.selection || "").slice(0, 5000),
    history: b.history || [],
    screen: b.screen || "",
  };
}
export async function handler(req: Request) {
  try {
    const path = new URL(req.url).pathname;
    if (req.method === "GET" && path.endsWith("/omniai/health")) {
      // Report only capability flags, never keys, lengths, or user data.
      const access = /^[!-~]{32,256}$/.test(get("OMNI_ACCESS_TOKEN"));
      const delegated = !!get("N8N_BASE_URL");
      const voice = delegated
        ? !!get("N8N_ACCESS_TOKEN")
        : !!(get("GROQ_API_KEY") || get("OPENAI_API_KEY"));
      const research = delegated ? voice : !!(get("TAVILY_API_KEY") || get("BRAVE_SEARCH_API_KEY"));
      return reply({
        service: "OmniAI",
        status: "online",
        configured: access && voice && research,
        setup: { access, voice, research },
        version: 4,
      });
    }
    const action = path.match(/\/omniai\/webhook\/omniai\/(ask|listen|check)$/)
      ?.[1];
    if (!action) return reply({ error: "Unknown route" }, 404);
    if (req.method !== "POST") return reply({ error: "POST required" }, 405);
    if (!allowed(req.headers.get("X-Omni-Key") || "")) {
      return reply({ error: "Unauthorized" }, 401);
    }
    if (action === "check") {
      const delegated = !!get("N8N_BASE_URL");
      return reply({
        ready: delegated
          ? !!get("N8N_ACCESS_TOKEN")
          : !!(get("GROQ_API_KEY") || get("OPENAI_API_KEY")),
        search: delegated ? null : !!(get("TAVILY_API_KEY") || get("BRAVE_SEARCH_API_KEY")),
      });
    }
    let input;
    try {
      input = await readInput(req, action === "listen");
    } catch (e) {
      if (e instanceof Problem) throw e;
      return reply({ error: "Invalid request" }, 400);
    }
    await slot();
    const n8n = get("N8N_BASE_URL");
    if (n8n) {
      const url = new URL(n8n);
      if (
        url.protocol !== "https:" || url.username || url.password ||
        url.search || url.hash || !url.pathname.endsWith("/webhook/omniai/") ||
        !get("N8N_ACCESS_TOKEN")
      ) throw new Problem(503, "Check workflow configuration");
      const headers: Record<string, string> = {
        "X-Omni-Key": get("N8N_ACCESS_TOKEN"),
      };
      if (!(input instanceof FormData)) {
        headers["Content-Type"] = "application/json";
      }
      const result = await send(
        n8n + action,
        headers,
        input instanceof FormData ? input : JSON.stringify(input),
        82000,
      );
      if (
        action === "listen"
          ? typeof result.text !== "string"
          : typeof result.answer !== "string" || !Array.isArray(result.sources)
      ) throw Error();
      return reply(result);
    }
    return reply(
      input instanceof FormData ? await listen(input) : await ask(input),
    );
  } catch (e) {
    if (e instanceof Problem) return reply({ error: e.message }, e.status);
    return reply({ error: "Request failed" }, 502);
  }
}


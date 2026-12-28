import {
  prepare,
  collect,
  route,
  cite,
} from "../supabase/functions/omniai/nodes.js";
export const cloud =
  "https://kqlqwlifpxpjogkwikrg.supabase.co/functions/v1/omniai/webhook/omniai/";
// Public HTTPS route only. Authentication is supplied separately from the OS vault.
export const n8nCloud = "https://keytobai.app.n8n.cloud/webhook/omniai/";
export function supportsScreen(base: string) {
  return base !== "groq" && base !== n8nCloud;
}
export function personal(base: string) {
  return base === "groq" || base === "openai";
}
type Send = (base: string, payload: object) => Promise<unknown>;
export async function answer(
  base: string,
  body: { question: string; screen?: string },
  send: Send,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  if (!supportsScreen(base) && body.screen)
    throw Error("Use OpenAI or a vision-enabled connection for screenshots, or attach copied text.");
  if (!personal(base)) return send(base, body);
  const chat = (request: {
    model: string;
    messages: { content: unknown }[];
  }) => {
    signal.throwIfAborted();
    if (base === "groq") {
      request.model = "openai/gpt-oss-20b";
      for (const message of request.messages)
        if (Array.isArray(message.content))
          message.content = message.content[0].text;
    }
    return send(base, request);
  };
  const start = prepare({ body })[0].json;
  const plan = route(await chat(start.request), { Prepare: start });
  if (plan[0].json.mode === "direct") return plan[0].json;
  signal.throwIfAborted();
  const hits = await Promise.all(
    plan.map(async ({ json }) => {
      if (!("request" in json)) throw Error("Missing search terms");
      return { json: await send("tavily", json.request) };
    }),
  );
  const evidence = collect({}, { Prepare: start, Route: plan[0].json }, hits)[0]
    .json;
  return cite(await chat(evidence.request), { "Collect evidence": evidence })[0]
    .json;
}


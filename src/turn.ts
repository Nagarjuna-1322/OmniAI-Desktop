/** Check untrusted provider responses before displaying, persisting or reusing them. */
export type Turn = {
  question: string;
  answer: string;
  mode: string;
  tokens: number;
  searches: number;
  sources: { title: string; url: string }[];
};
export function validateTurn(value: unknown, question: unknown): Turn {
  if (typeof question !== "string" || !question.trim() || !value || typeof value !== "object")
    throw Error("Invalid answer from workflow.");
  const r = value as Record<string, unknown>;
  if (typeof r.answer !== "string" || !r.answer.trim() || !Array.isArray(r.sources))
    throw Error("Invalid answer from workflow.");
  if (r.sources.length > 20) throw Error("Too many sources in answer.");
  const sources = r.sources.map((s: unknown) => {
    if (!s || typeof s !== "object") throw Error("Invalid source in answer.");
    const { title, url } = s as Record<string, unknown>;
    if (typeof title !== "string" || typeof url !== "string" || url.length > 2048)
      throw Error("Invalid source in answer.");
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password)
      throw Error("Invalid source in answer.");
    return { title: title.slice(0, 150), url: parsed.href };
  });
  const count = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  return {
    question: question.trim().slice(0, 3000),
    answer: r.answer.slice(0, 24000),
    mode: ["direct", "web", "deep"].includes(String(r.mode)) ? String(r.mode) : "answer",
    tokens: count(r.tokens), searches: count(r.searches), sources,
  };
}

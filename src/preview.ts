// Browser-only fixtures. No fetch, real microphone, persistent storage or secrets.
type Handler = (event: { payload: unknown }) => void;
const handlers = new Map<string, Set<Handler>>();
export const previewStorage = new Map<string, string>();
export const demoQuestion = "What is the capital of India?";
export function emitPreview(event: string, payload?: unknown) {
  handlers.get(event)?.forEach(fn => fn({ payload }));
}
export async function previewListen<T>(event: string, callback: (event: { payload: T }) => void) {
  const set = handlers.get(event) || new Set<Handler>();
  const handler = callback as Handler;
  set.add(handler);
  handlers.set(event, set);
  return () => { set.delete(handler); };
}
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export async function previewInvoke<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  if (command === "layout") {
    const root = document.getElementById("root")!;
    root.style.setProperty("--demo-width", String(args.width) + "px");
    root.style.setProperty("--demo-height", String(args.height) + "px");
    root.dataset.dock = args.left ? "left" : "right";
    root.dataset.hidden = String(args.height === 0);
  } else if (command === "request") {
    await pause(450);
    if (args.audio) return { text: demoQuestion } as T;
    const question = String((args.payload as { question?: string })?.question || "");
    const capital = /capital.*india|india.*capital/i.test(question);
    const research = /research|source|how.*ai|artificial intelligence/i.test(question);
    return {
      answer: capital ? "New Delhi is the capital of India."
        : research ? "Example research workflow: Keybot identifies the question, searches relevant sources and synthesizes an answer with citations. In this preview, no search was performed."
        : "This is a demonstration response. In the installed app, your configured AI connection would answer this question.",
      mode: research && !capital ? "web" : "direct",
      tokens: 0, searches: 0,
      sources: research && !capital ? [{ title: "Example citation (not a live result)", url: "https://example.org/" }] : [],
    } as T;
  } else if (command === "source") {
    throw Error("Example citation only. No pages are opened in preview.");
  } else if (command !== "bind" && command !== "credentials") {
    throw Error("Unavailable in preview.");
  }
  return undefined as T;
}
export async function previewRecord(signal: AbortSignal, _auto: boolean, level: (x: number) => void, finish: () => void) {
  signal.throwIfAborted();
  let n = 0;
  const timer = setInterval(() => level(.2 + .7 * Math.abs(Math.sin(++n * 1.13))), 70);
  const timeout = setTimeout(finish, 60000);
  const close = () => { clearInterval(timer); clearTimeout(timeout); };
  signal.addEventListener("abort", close, { once: true });
  return () => {
    signal.removeEventListener("abort", close);
    close();
    return "demo-audio-not-real";
  };
}

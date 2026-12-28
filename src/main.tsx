import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { motion } from "framer-motion";
import {
  Mic,
  Keyboard,
  Settings,
  X,
  AudioLines,
  History,
  Plus,
  ArrowUpRight,
  Square,
  Clipboard,
  Monitor,
  Trash2,
  ChevronDown,
  EyeOff,
} from "lucide-react";
import { record } from "./audio";
import "./style.css";
import { answer, cloud, n8nCloud, personal, supportsScreen } from "./direct";
import { bindStartupShortcut, captureContext, overlayLayout, type State } from "./overlay";
type Turn = {
  question: string;
  answer: string;
  mode: string;
  tokens: number;
  searches: number;
  sources: { title: string; url: string }[];
};
const initial = {
  base: n8nCloud,
  keys: "Ctrl+Shift+Space",
  mode: "Toggle",

  save: false,
  dock: "Right",
};
let configured = false;
let config = initial;
let history: Turn[] = [];
try {
  const saved = JSON.parse(localStorage.config || "null");
  if (saved && typeof saved.base === "string" && typeof saved.keys === "string") {
    configured = true;
    config = { ...initial, ...saved };
  }
  const turns = JSON.parse(localStorage.turns || "[]");
  if (Array.isArray(turns)) history = turns;
} catch {
  // A damaged local preference must not prevent the assistant from opening.
}
let thread: Turn[] = [],
  controller = new AbortController(),
  stop: (() => string) | undefined,
  pressed = false,
  pending = false;
function App() {
  const [page, setPage] = useState<State>(configured ? "Idle" : "Settings"),
    [draft, setDraft] = useState(config),
    [token, setToken] = useState(""),
    [searchKey, setSearchKey] = useState(""),
    [saving, setSaving] = useState(false),
    [msg, note] = useState(""),
    [turn, show] = useState<Turn>(),
    [levels, plot] = useState<number[]>([]),
    [attachment, attach] = useState({ screen: "", selection: "" });
  const captured = useRef(attachment);
  const state = useRef(page),
    actions = useRef({
      start: () => {},
      finish: () => {},
      close: () => {},
      hide: () => {},
      reveal: () => {},
      settings: () => {},
    });
  const busy = ["Listening", "Transcribing", "Finding an answer"].includes(
    page,
  );
  const go = (p: State) => {
    state.current = p;
    setPage(p);
  };
  function reset() {
    controller.abort();
    controller = new AbortController();
    captured.current = { screen: "", selection: "" };
    pending = false;
    stop = undefined;
    note("");
    setToken("");
    setSearchKey("");
    attach({ screen: "", selection: "" });
  }
  function close() {
    reset();
    go(configured ? "Idle" : "Hidden");
  }
  function hide() {
    reset();
    go("Hidden");
  }
  function reveal() {
    reset();
    go(configured ? "Idle" : "Settings");
  }
  function settings() {
    reset();
    setDraft(config);
    go("Settings");
  }
  function fail(e: unknown) {
    reset();
    note(String(e));
    go("Error");
  }
  useEffect(() => {
    const layout = overlayLayout(page, turn?.answer.length, turn?.sources.length);
    void invoke("layout", {
      ...layout,
      left: config.dock === "Left",
    }).catch((e) => note(String(e)));
  }, [page, turn]);
  useEffect(() => {
    const shortcut = listen<boolean>("shortcut", ({ payload }) => {
      if (pressed === payload) return;
      pressed = payload;
      if (payload) {
        if (state.current === "Listening") {
          if (config.mode !== "Hold") actions.current.finish();
        } else actions.current.start();
      } else if (config.mode === "Hold" && state.current === "Listening")
        actions.current.finish();
    });
    const events = [
      shortcut,
      listen("ask", () => actions.current.start()),
      listen("settings", () => actions.current.settings()),
      listen("dismiss", () => actions.current.close()),
      listen("hide", () => actions.current.hide()),
      listen("show", () => { if (state.current === "Hidden") actions.current.reveal(); }),
    ];
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") actions.current.close();
    };
    window.addEventListener("keydown", esc);
    void bindStartupShortcut(invoke("bind", { keys: config.keys }), state, go, note);
    return () => {
      events.forEach(async (x) => (await x)());
      window.removeEventListener("keydown", esc);
    };
  }, []);
  async function start() {
    if (
      ["Listening", "Transcribing", "Finding an answer"].includes(state.current)
    )
      return;
    if (saving) return;
    if (!configured) {
      note("Save your connection before recording.");
      go("Settings");
      return;
    }
    const selected = attachment;
    reset();
    captured.current = selected;
    plot([]);
    go("Listening");
    const signal = controller.signal;
    try {
      const end = await record(
        signal,
        config.mode === "Auto",
        (x) => plot((xs) => [...xs.slice(-29), x]),
        () => {
          if (!signal.aborted) finish();
        },
      );
      if (signal.aborted) return;
      stop = end;
      if (pending) finish();
    } catch (e) {
      if (!signal.aborted) fail(e);
    }
  }
  async function finish() {
    if (state.current !== "Listening") return;
    if (!stop) {
      pending = true;
      return;
    }
    const signal = controller.signal,
      base = config.base;
    try {
      const contextData = captured.current;
      captured.current = { screen: "", selection: "" };
      const audio = stop();
      stop = undefined;
      go("Transcribing");
      const { text } = await invoke<{ text: string }>("request", {
        base,
        audio,
      });
      if (signal.aborted) return;
      if (!text) throw Error("No words recognized.");
      await ask(text, contextData, signal, base);
    } catch (e) {
      if (!signal.aborted) fail(e);
    }
  }
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.current !== "Ready") return;
    const text = String(new FormData(event.currentTarget).get("question") || "").trim();
    if (!text) return;
    if (!configured) {
      settings();
      note("Save your connection before asking a question.");
      return;
    }
    reset();
    void ask(text, attachment, controller.signal, config.base);
  }
  async function ask(
    text: string,
    contextData: typeof attachment,
    signal: AbortSignal,
    base: string,
  ) {
    try {
      go("Finding an answer");
      const payload = {
        question: text,
        history: thread
          .slice(-4)
          .map(({ question, answer }) => ({ question, answer })),
        ...contextData,
      };
      const result = (await answer(
        base,
        payload,
        (target, input) => invoke("request", { base: target, payload: input }),
        signal,
      )) as Turn;
      if (signal.aborted) return;
      if (typeof result.answer !== "string" || !Array.isArray(result.sources))
        throw Error("Invalid answer from workflow");
      const t = { ...result, question: text };
      thread = [...thread.slice(-3), t];
      if (config.save) {
        history = [t, ...history].slice(0, 40);
        localStorage.turns = JSON.stringify(history);
      }
      show(t);
      go("Answer");
    } catch (e) {
      if (!signal.aborted) fail(e);
    }
  }
  actions.current = { start, finish, close, hide, reveal, settings };
  async function save() {
    if (saving) return;
    setSaving(true);
    note("");
    try {
      await invoke("credentials", {
        base: draft.base,
        token: token.trim(),
        forget: false,
      });
      if (personal(draft.base) && searchKey.trim())
        await invoke("credentials", {
          base: "tavily",
          token: searchKey.trim(),
          forget: false,
        });
      if (state.current !== "Settings") return;
      await invoke("bind", { keys: draft.keys });
      if (config.base !== draft.base || !draft.save) {
        history = [];
        localStorage.removeItem("turns");
      }
      config = draft;
      localStorage.config = JSON.stringify(config);
      configured = true;
      thread = [];
      reset();
      go("Ready");
    } catch (e) {
      note(String(e));
    } finally {
      setSaving(false);
    }
  }
  function context(screen: boolean) {
    return captureContext(screen, controller.signal, attach, note);
  }
  const ready = () => {
    reset();
    go("Ready");
  };
  if (page === "Idle") {
    return (
      <main className="bubble" aria-label="OmniAI floating assistant">
        <button className="bubble-mic" onClick={start} aria-label="Ask OmniAI by voice" title={config.keys}>
          <Mic />
        </button>
        <button className="bubble-ask" onClick={ready} aria-label="Type a question">
          <span className="bubble-label">OmniAI<small>Type a question</small></span>
        </button>
        <button className="bubble-icon" onClick={settings} aria-label="Settings" title="Settings"><Settings /></button>
        <button className="bubble-icon" onClick={hide} aria-label="Hide bubble" title="Hide until shortcut or tray"><EyeOff /></button>
      </main>
    );
  }
  return (
    <motion.main initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
      <header>
        <AudioLines color="#72efcc" />
        <b>OmniAI</b>
        <small className="mr-auto">{page}</small>
        {!busy && (
          <>
            <button
              title="New session"
              onClick={() => {
                thread = [];
                ready();
              }}
            >
              <Plus />
            </button>
            <button
              title="History"
              onClick={() => {
                reset();
                go("History");
              }}
            >
              <History />
            </button>
            <button title="Settings" onClick={settings}>
              <Settings />
            </button>
          </>
        )}
        <button title={configured ? "Collapse to bubble" : "Dismiss"} aria-label={configured ? "Collapse to bubble" : "Dismiss"} onClick={close}>
          {configured ? <ChevronDown /> : <X />}
        </button>
      </header>
      <section>
        {msg && <p role="alert">{msg}</p>}
        {page === "Settings" && (
          <>
            <h1>Voice workspace</h1>
            <label>
              Connection
              <select
                disabled={saving}
                value={
                  draft.base === n8nCloud
                    ? "n8ncloud"
                    : draft.base === cloud
                      ? "cloud"
                      : personal(draft.base)
                        ? draft.base
                        : "custom"
                }
                onChange={(e) => {
                  const choice = e.target.value;
                  setDraft({
                    ...draft,
                    base:
                      choice === "n8ncloud"
                        ? n8nCloud
                        : choice === "cloud"
                          ? cloud
                          : choice === "custom"
                            ? "http://127.0.0.1:5678/webhook/omniai/"
                            : choice,
                  });
                  setToken("");
                  setSearchKey("");
                  note("");
                }}
              >
                <option value="n8ncloud">OmniAI · n8n Cloud (Groq)</option>
                <option value="cloud">OmniAI Cloud · Supabase</option>
                <option value="groq">Groq · personal key</option>
                <option value="openai">OpenAI · personal key</option>
                <option value="custom">Custom n8n server</option>
              </select>
            </label>
            {!personal(draft.base) && draft.base !== cloud && draft.base !== n8nCloud && (
              <label>
                n8n production URL
                <input
                  value={draft.base}
                  onChange={(e) => (
                    setToken(""),
                    setDraft({ ...draft, base: e.target.value.trim() })
                  )}
                />
              </label>
            )}
            {draft.base === n8nCloud && (
              <p>
                Uses your published n8n Cloud workflow with Groq and Tavily.
                Enter the separate X-Omni-Key you set in n8n, not a provider API key.
                Save stores the connection; test voice to verify it. Screenshots
                are unavailable in this text-model mode.
              </p>
            )}
            <label>
              {personal(draft.base)
                ? "Personal AI API key"
                : "Access token · X-Omni-Key"}
              <input
                type="password"
                autoComplete="off"
                placeholder="Leave empty to use stored token"
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
            </label>
            {personal(draft.base) && (
              <label>
                Tavily API key · optional for web search
                <input
                  autoComplete="off"
                  type="password"
                  value={searchKey}
                  onChange={(e) => setSearchKey(e.target.value)}
                  placeholder="Shared across personal modes"
                />
              </label>
            )}
            <div className="grid grid-cols-2 gap-3">
              <label>
                Shortcut
                <input
                  value={draft.keys}
                  onChange={(e) => setDraft({ ...draft, keys: e.target.value })}
                />
              </label>
              <label>
                Recording
                <select
                  value={draft.mode}
                  onChange={(e) => setDraft({ ...draft, mode: e.target.value })}
                >
                  <option>Toggle</option>
                  <option>Hold</option>
                  <option>Auto</option>
                </select>
              </label>
            </div>
            <label>
              Bubble position
              <select value={draft.dock} onChange={(e) => setDraft({ ...draft, dock: e.target.value })}>
                <option>Right</option>
                <option>Left</option>
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                checked={draft.save}
                onChange={(e) => setDraft({ ...draft, save: e.target.checked })}
              />{" "}
              Keep 40 answers locally (plain text)
            </label>
            <p>
              {personal(draft.base)
                ? "Audio and context go directly to your selected provider."
                : "Audio and attached context go to the server and its AI providers."}
              Public queries may go to Tavily. Saving a different URL or
              disabling history clears saved answers.
            </p>
            <button className="primary" disabled={saving} onClick={save}>
              {saving ? "Checking…" : "Save connection"}
            </button>
            <button
              onClick={() =>
                invoke("credentials", {
                  base: draft.base,
                  token: "",
                  forget: true,
                })
                  .then(() => note("Token removed."))
                  .catch((e) => note(String(e)))
              }
            >
              Forget key
            </button>
            {personal(draft.base) && (
              <button
                onClick={() =>
                  invoke("credentials", {
                    base: "tavily",
                    token: "",
                    forget: true,
                  })
                    .then(() => {
                      setSearchKey("");
                      note("Search key removed.");
                    })
                    .catch((e) => note(String(e)))
                }
              >
                Forget Tavily
              </button>
            )}
          </>
        )}
        {busy && (
          <div className="flex items-center justify-between">
            <div className="flex gap-1 items-center h-14">
              {Array.from({ length: 30 }, (_, i) => (
                <i
                  key={i}
                  style={{ height: 5 + 46 * (levels[i] || 0) }}
                  className={page === "Listening" ? "" : "animate-pulse"}
                />
              ))}
            </div>
            {page === "Listening" ? (
              <button className="primary" title="Send" onClick={finish}>
                <Square />
              </button>
            ) : (
              <button onClick={close}>Cancel</button>
            )}
          </div>
        )}
        {page === "Ready" && (
          <>
            <h1>
              {thread.length ? "Ask a follow-up" : "Ask anything"}
            </h1>
            <form className="flex gap-2 mb-2" onSubmit={submit}>
              <input
                key={thread.length}
                autoFocus
                name="question"
                aria-label="Question"
                placeholder="Type your question"
                autoComplete="off"
                maxLength={3000}
                required
                pattern=".*\S.*"
              />
              <button type="submit" className="primary">Ask</button>
            </form>
            <p>
              {config.keys} · {config.mode} · 60 s max
            </p>
            <div className="flex gap-2 my-2">
              <button onClick={() => context(false)}>
                <Clipboard />
                Copied text
              </button>
              {supportsScreen(config.base) && (
                <button onClick={() => context(true)}>
                  <Monitor />
                  Screen
                </button>
              )}
            </div>
            {(attachment.screen || attachment.selection) && (
              <button onClick={ready}>
                Send once · {attachment.selection.slice(0, 25) || "Screenshot"}{" "}
                <X />
              </button>
            )}
          </>
        )}
        {page === "Answer" && turn && (
          <>
            <small>
              {turn.mode} · {turn.tokens} tokens · {turn.searches} searches
            </small>
            <h1>{turn.question}</h1>
            <article>{turn.answer}</article>
            {turn.sources.map((s, i) => (
              <button
                className="link"
                key={s.url}
                title={s.url}
                onClick={() =>
                  invoke("source", { url: s.url }).catch((e) => note(String(e)))
                }
              >
                [{i + 1}] <span className="truncate">{s.title}</span>
                <ArrowUpRight />
              </button>
            ))}
          </>
        )}
        {page === "History" && (
          <>
            <h1>Recent answers</h1>
            {!history.length && <p>No saved conversations.</p>}
            {history.map((t, i) => (
              <button
                className="link"
                key={i}
                onClick={() => {
                  thread = [t];
                  show(t);
                  go("Answer");
                }}
              >
                {t.question}
              </button>
            ))}
            <button
              onClick={() => {
                history = [];
                thread = [];
                localStorage.removeItem("turns");
                ready();
              }}
            >
              <Trash2 />
              Clear
            </button>
          </>
        )}
      </section>
      {["Ready", "Answer", "Error"].includes(page) && (
        <footer>
          <button className="primary" onClick={start}>
            <Mic />
            {thread.length ? "Follow up" : "Ask by voice"}
          </button>
          {page !== "Ready" && (
            <button onClick={ready}><Keyboard /> Type or attach</button>
          )}
        </footer>
      )}
    </motion.main>
  );
}
function DesktopPreview() {
  return (
    <div className="desktop-preview">
      <div className="preview-card">
        <small>DESKTOP APP PREVIEW</small>
        <h1>Ask OmniAI anything</h1>
        <p>Type or speak a question. Get a direct answer, check sources for current information, and ask follow-ups. This browser preview does not record audio, connect to your AI account, or accept secrets.</p>
        <p>Install the native desktop build, then choose a connection in Settings.</p>
        <a href="https://github.com/Nagarjuna-1322/OmniAI-Desktop/actions">Open desktop builds ↗</a>
        <div className="bubble preview-bubble" aria-label="Illustration of the OmniAI desktop bubble">
          <span className="bubble-mic"><Mic /></span>
          <span className="bubble-label">OmniAI<small>Type a question</small></span>
          <Settings />
        </div>
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(isTauri() ? <App /> : <DesktopPreview />);

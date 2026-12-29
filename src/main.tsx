import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { invoke as nativeInvoke, isTauri } from "@tauri-apps/api/core";
import { listen as nativeListen } from "@tauri-apps/api/event";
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
  LayoutDashboard,
  ShieldCheck,
  Trash2,
  ChevronDown,
  EyeOff,
} from "lucide-react";
import { record as nativeRecord } from "./audio";
import "./style.css";
import { answer, cloud, n8nCloud, personal } from "./direct";
import { bindStartupShortcut, overlayLayout, type State } from "./overlay";
import { initialShortcutState, shortcutTransition } from "./shortcut";
import { validateTurn, type Turn } from "./turn";
import { demoQuestion, emitPreview, previewInvoke, previewListen, previewRecord, previewStorage } from "./preview";
const demo = !isTauri();
const invoke = demo ? previewInvoke : nativeInvoke;
const listen = demo ? previewListen : nativeListen;
const record = demo ? previewRecord : nativeRecord;
const storage = {
  get: (key: string) => demo ? previewStorage.get(key) : localStorage.getItem(key),
  set: (key: string, value: string) => demo ? previewStorage.set(key, value) : localStorage.setItem(key, value),
  remove: (key: string) => demo ? previewStorage.delete(key) : localStorage.removeItem(key),
};
const initial = {
  base: n8nCloud,
  keys: "Ctrl+Shift+Space",

  save: false,
  dock: "Right",
};
let configured = demo;
let config = initial;
let history: Turn[] = [];
try {
  const saved = JSON.parse(storage.get("config") || "null");
  if (saved && typeof saved.base === "string" && typeof saved.keys === "string") {
    configured = true;
    config = { base: saved.base, keys: saved.keys, save: saved.save === true, dock: saved.dock === "Left" ? "Left" : "Right" };
  }
  const turns = JSON.parse(storage.get("turns") || "[]");
  if (config.save && Array.isArray(turns)) history = turns.slice(0, 40).flatMap(t => { try { return [validateTurn(t, t.question)]; } catch { return []; } });
  else storage.remove("turns");
} catch {
  // A damaged local preference must not prevent the assistant from opening.
}
let thread: Turn[] = [],
  controller = new AbortController(),
  stop: (() => string) | undefined,
  gesture = initialShortcutState();
function App() {
  const [page, setPage] = useState<State>(demo ? "Dashboard" : configured ? "Idle" : "Settings"),
    [draft, setDraft] = useState(config),
    [token, setToken] = useState(""),
    [searchKey, setSearchKey] = useState(""),
    [saving, setSaving] = useState(false),
    [msg, note] = useState(""),
    [turn, show] = useState<Turn>(),
    [levels, plot] = useState<number[]>([]),
    [locked, setLocked] = useState(false);
  const savingRef = useRef(false);
  const state = useRef(page),
    actions = useRef({
      start: () => {},
      finish: () => {},
      close: () => {},
      hide: () => {},
      reveal: () => {},
      settings: () => {},
      discard: () => {},
      hotkeyStart: (_locked: boolean) => {},
      dashboard: () => {},
    });
  const busy = ["Listening", "Transcribing", "Finding an answer"].includes(
    page,
  );
  const go = (p: State) => {
    state.current = p;
    setPage(p);
  };
  function reset(keepGesture = false) {
    controller.abort();
    controller = new AbortController();
    if (!keepGesture) gesture = initialShortcutState(gesture.pressed);
    setLocked(false);
    stop = undefined;
    note("");
    setToken("");
    setSearchKey("");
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
  function discard() {
    reset(true);
    go(configured ? "Idle" : "Settings");
  }
  function dashboard() {
    reset();
    go(configured ? "Dashboard" : "Settings");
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
      const next = shortcutTransition(gesture, payload, performance.now());
      gesture = next.state;
      if (next.action === "finish") actions.current.finish();
      else if (next.action === "discard") actions.current.discard();
      else if (next.action === "start" || next.action === "lock") {
        if (!configured || savingRef.current || ["Listening", "Transcribing", "Finding an answer"].includes(state.current)) {
          gesture = initialShortcutState(gesture.pressed);
          if (!configured) actions.current.settings();
          return;
        }
        actions.current.hotkeyStart(next.action === "lock");
      }
    });
    const events = [
      shortcut,
      listen("ask", () => actions.current.start()),
      listen("settings", () => actions.current.settings()),
      listen("dashboard", () => actions.current.dashboard()),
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
  function start() {
    if (savingRef.current || ["Listening", "Transcribing", "Finding an answer"].includes(state.current)) return;
    if (!configured) { settings(); return; }
    gesture = { ...initialShortcutState(gesture.pressed), recording: true, locked: true };
    void hotkeyStart(true);
  }
  async function hotkeyStart(isLocked: boolean) {
    if (
      ["Listening", "Transcribing", "Finding an answer"].includes(state.current)
    )
      return;
    if (savingRef.current) return;
    if (!configured) {
      note("Save your connection before recording.");
      go("Settings");
      return;
    }
    reset(true);
    setLocked(isLocked);
    plot([]);
    go("Listening");
    const signal = controller.signal;
    try {
      const end = await record(
        signal,
        false,
        (x) => { if (!signal.aborted) plot((xs) => [...xs.slice(-29), x]); },
        () => {
          if (!signal.aborted) finish();
        },
      );
      if (signal.aborted) return;
      stop = end;
    } catch (e) {
      if (!signal.aborted) fail(e);
    }
  }
  async function finish() {
    if (state.current !== "Listening") return;
    if (!stop) {
      fail("Microphone was not ready. Allow microphone access and hold the shortcut again.");
      return;
    }
    const signal = controller.signal,
      base = config.base;
    try {
      gesture = initialShortcutState(gesture.pressed);
      setLocked(false);
      const audio = stop();
      stop = undefined;
      go("Transcribing");
      const { text } = await invoke<{ text: string }>("request", {
        base,
        audio,
      });
      if (signal.aborted) return;
      if (typeof text !== "string" || !text.trim()) throw Error("No words recognized.");
      await ask(text.trim().slice(0, 3000), signal, base);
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
    void ask(text, controller.signal, config.base);
  }
  async function ask(
    text: string,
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
      };
      const result = await answer(
        base,
        payload,
        (target, input) => invoke("request", { base: target, payload: input }),
        signal,
      );
      if (signal.aborted) return;
      const t = validateTurn(result, text);
      thread = [...thread.slice(-3), t];
      if (config.save) {
        history = [t, ...history].slice(0, 40);
        storage.set("turns", JSON.stringify(history));
      }
      show(t);
      go("Answer");
    } catch (e) {
      if (!signal.aborted) fail(e);
    }
  }
  actions.current = { start, finish, close, hide, reveal, settings, discard, hotkeyStart, dashboard };
  async function save() {
    if (savingRef.current) return;
    savingRef.current = true;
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
      if (state.current !== "Settings") return;
      if (config.base !== draft.base || !draft.save) {
        history = [];
        storage.remove("turns");
      }
      config = draft;
      storage.set("config", JSON.stringify(config));
      configured = true;
      thread = [];
      reset();
      go("Ready");
    } catch (e) {
      note(String(e));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  async function forgetConnection() {
    if (savingRef.current) return;
    try {
      await invoke("credentials", { base: draft.base, token: "", forget: true });
      setToken("");
      if (draft.base === config.base) {
        reset();
        configured = false;
        history = [];
        thread = [];
        show(undefined);
        storage.remove("config");
        storage.remove("turns");
        go("Settings");
        note("Connection removed and local conversations cleared.");
      } else {
        note("Key removed.");
      }
    } catch (e) { note(String(e)); }
  }
  const ready = () => {
    reset();
    go("Ready");
  };
  if (page === "Idle") {
    return (
      <main className="bubble" aria-label="Keybot floating assistant">
        <button className="bubble-mic" onClick={start} aria-label="Ask Keybot by voice" title={config.keys}>
          <Mic />
        </button>
        <button className="bubble-ask" onClick={ready} aria-label="Type a question">
          <span className="bubble-label">Keybot<small>Type a question</small></span>
        </button>
        <button className="bubble-icon" onClick={dashboard} aria-label="Workspace" title="Workspace"><LayoutDashboard /></button>
        <button className="bubble-icon" onClick={hide} aria-label="Hide bubble" title="Hide until shortcut or tray"><EyeOff /></button>
      </main>
    );
  }
  return (
    <main className={["Dashboard", "Settings", "History"].includes(page) ? "workspace-shell" : "overlay-shell"}>
      <header>
        {!busy && <button className="brand-mark" title="Workspace" aria-label="Open workspace" onClick={dashboard}><LayoutDashboard /></button>}
        {busy && <AudioLines color="#dbb3ff" />}
        <b>Keybot</b>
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
            <span className="eyebrow">{configured ? "WORKSPACE SETTINGS" : "FIRST-TIME SETUP"}</span>
            <h1>{configured ? "Make Keybot yours" : "Welcome to Keybot"}</h1>
            {demo ? <p>Demo preferences only. No account or credentials are collected. Public account registration is not enabled.</p> : <>
            <p>Connect your private AI workflow or personal provider. Public account registration is not enabled in this build.</p>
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
                <option value="n8ncloud">Private n8n workflow (Groq)</option>
                <option value="cloud">Private Supabase workflow</option>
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
                Save stores the connection; ask a test question to verify the workflow.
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
            </>}
            <div className="grid grid-cols-2 gap-3">
              <label>
                Shortcut
                <input
                  value={draft.keys}
                  disabled={demo}
                  onChange={(e) => setDraft({ ...draft, keys: e.target.value })}
                />
              </label>
              <div className="gesture-help">
                <b>One shortcut, two ways</b>
                <p>Hold and release to send. Double-tap to lock, then tap again to send.</p>
              </div>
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
            {demo ? <p>Preferences and answers exist only in memory and reset on reload.</p> : <p>
              {personal(draft.base)
                ? "Audio and questions go directly to your selected provider."
                : "Audio and questions go to the server and its AI providers."}
              Public queries may go to Tavily. Saving a different URL or
              disabling history clears saved answers.
            </p>}
            <button className="primary" disabled={saving} onClick={save}>
              {saving ? "Checking…" : demo ? "Save demo preferences" : "Save connection"}
            </button>
            {!demo && <button disabled={saving} onClick={forgetConnection}>
              {draft.base === config.base && configured ? "Disconnect & clear local data" : "Forget key"}
            </button>}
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
          <div className="recording-panel">
            <p className="recording-status" role="status">{page === "Listening" ? (locked ? "Recording locked · tap shortcut or Stop to send" : "Recording · release shortcut to send") : page === "Transcribing" ? "Converting speech to text…" : "Preparing your answer…"}</p>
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
                <Square /> Stop
              </button>
            ) : (
              <button onClick={close}>Cancel</button>
            )}
          </div>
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
            <p>{config.keys} · Hold to talk · Double-tap to lock · 60 s max</p>
            <p>{demo ? "Try “What is the capital of India?” or “How does AI research work?” No text leaves this preview." : "Only the question you type or record is submitted. No screen or clipboard capture."}</p>
          </>
        )}
        {page === "Answer" && turn && (
          <>
            <small>
              {demo ? "Example · " : ""}{turn.mode} · {turn.tokens} tokens · {turn.searches} searches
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
        {page === "Dashboard" && (
          <div className="workspace">
            <div className="workspace-intro">
              <span className="eyebrow">YOUR DESKTOP ASSISTANT</span>
              <h1>Make a little space for answers.</h1>
              <p>Ask from anywhere. Keybot stays on the edge of your desktop until you need it.</p>
              <div className="workspace-actions">
                <button className="primary" onClick={start}><Mic /> Ask by voice</button>
                <button className="secondary" onClick={ready}><Keyboard /> Type question</button>
              </div>
            </div>
            <div className="workspace-grid">
              <div className="workspace-tile">
                <Keyboard /><h2>Global shortcut</h2><kbd>{config.keys}</kbd>
                <p>Hold to record, release to send. Double-tap to lock and tap once to send.</p>
                <button onClick={settings}>Change shortcut <ArrowUpRight /></button>
              </div>
              <div className="workspace-tile">
                <ShieldCheck /><h2>Privacy controls</h2>
                <p>Microphone off until activated. No screen or clipboard capture.</p>
                <p>Local history {config.save ? "on" : "off"} · {demo ? "Demo memory only" : "Keys in device credential storage"}.</p>
                <button onClick={settings}>Manage settings <ArrowUpRight /></button>
              </div>
            </div>
            <div className="workspace-tile recent">
              <div className="flex justify-between items-center"><h2>Recent questions</h2><button onClick={() => go("History")}><History /> View history</button></div>
              {history.length ? history.slice(0, 3).map((t, i) => <button key={i} className="link" onClick={() => { thread = [t]; show(t); go("Answer"); }}>{t.question}<ArrowUpRight /></button>) : <p>No saved questions. You can enable local history in Settings.</p>}
            </div>
          </div>
        )}
        {page === "History" && (
          <>
            <h1>Recent answers</h1>
            <p>{demo ? "Demo history resets on reload." : "Stored on this device only when history is enabled."}</p>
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
                storage.remove("turns");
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
            <button onClick={ready}><Keyboard /> Type question</button>
          )}
        </footer>
      )}
    </main>
  );
}
function DesktopPreview() {
  useEffect(() => {
    const combo = (e: KeyboardEvent) => e.code === "Space" && e.ctrlKey && e.shiftKey;
    let held = false;
    const down = (e: KeyboardEvent) => {
      if (combo(e)) { e.preventDefault(); if (!held && !e.repeat) { held = true; emitPreview("shortcut", true); } }
    };
    const up = (e: KeyboardEvent) => {
      if (held && ["Space", "ControlLeft", "ControlRight", "ShiftLeft", "ShiftRight"].includes(e.code)) {
        e.preventDefault(); held = false; emitPreview("shortcut", false);
      }
    };
    const blur = () => { if (held) { held = false; emitPreview("dismiss"); emitPreview("shortcut", false); } };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur);
    };
  }, []);
  return <>
    <aside className="demo-guide" aria-label="Preview controls">
      <span className="eyebrow">KEYBOT / INTERACTIVE DEMO</span>
      <h1>Your desktop, with Keybot.</h1>
      <p>Same desktop interface, simulated AI and microphone. No real recording, account, network requests or saved secrets.</p>
      <div className="demo-controls">
        <button className="secondary" onClick={() => emitPreview("dashboard")}>Open workspace</button>
        <button className="secondary" onClick={() => emitPreview("dismiss")}>Show floating bubble</button>
      </div>
      <p>Try the mic button, then Stop. Sample speech: “{demoQuestion}”</p>
      <p><kbd>Ctrl + Shift + Space</kbd> · Hold and release, or double tap and tap again. Works only in this browser tab.</p>
    </aside>
    <div className="demo-window"><App /></div>
  </>;
}
document.documentElement.classList.toggle("demo-mode", demo);
createRoot(document.getElementById("root")!).render(demo ? <DesktopPreview /> : <App />);

import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { motion } from "framer-motion";
import {
  Mic,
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
} from "lucide-react";
import { record } from "./audio";
import "./style.css";
type Turn = {
  question: string;
  answer: string;
  mode: string;
  tokens: number;
  searches: number;
  sources: { title: string; url: string }[];
};
type State =
  | "Hidden"
  | "Settings"
  | "Ready"
  | "Listening"
  | "Transcribing"
  | "Finding an answer"
  | "Answer"
  | "History"
  | "Error";
const initial = {
  base: "http://127.0.0.1:5678/webhook/omniai/",
  keys: "Ctrl+Shift+Space",
  mode: "Toggle",
  save: false,
};
let config: typeof initial =
  JSON.parse(localStorage.config || "null") || initial;
let history: Turn[] = JSON.parse(localStorage.turns || "[]");
let thread: Turn[] = [],
  controller = new AbortController(),
  stop: (() => string) | undefined,
  pressed = false,
  pending = false;
function App() {
  const [page, setPage] = useState<State>("Settings"),
    [draft, setDraft] = useState(config),
    [token, setToken] = useState(""),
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
    captured.current = { screen: "", selection: "" };
    pending = false;
    stop = undefined;
    note("");
    setToken("");
    attach({ screen: "", selection: "" });
  }
  function close() {
    reset();
    go("Hidden");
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
    const height =
      page === "Hidden"
        ? 0
        : page === "Settings"
          ? 670
          : page === "History"
            ? 540
            : page === "Answer"
              ? Math.min(
                  680,
                  268 +
                    Math.ceil((turn?.answer.length || 0) / 43) * 21 +
                    (turn?.sources.length || 0) * 34,
                )
              : busy
                ? 152
                : 310;
    void invoke("layout", {
      height,
      editing: page === "Settings" || page === "Ready",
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
    ];
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") actions.current.close();
    };
    window.addEventListener("keydown", esc);
    invoke("bind", { keys: config.keys }).catch((e) =>
      note("Shortcut unavailable. Choose another. " + e),
    );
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
    if (!localStorage.config) {
      note("Save your connection before recording.");
      go("Settings");
      return;
    }
    const selected = attachment;
    reset();
    captured.current = selected;
    plot([]);
    go("Listening");
    controller = new AbortController();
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
      go("Finding an answer");
      const result = await invoke<Turn>("request", {
        base,
        payload: {
          question: text,
          history: thread
            .slice(-4)
            .map(({ question, answer }) => ({ question, answer })),
          ...contextData,
        },
      });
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
  actions.current = { start, finish, close, settings };
  async function save() {
    try {
      await invoke("credentials", {
        base: draft.base,
        token: token.trim(),
        forget: false,
      });
      await invoke("bind", { keys: draft.keys });
      if (config.base !== draft.base || !draft.save) {
        history = [];
        localStorage.removeItem("turns");
      }
      config = draft;
      localStorage.config = JSON.stringify(config);
      thread = [];
      reset();
      go("Ready");
    } catch (e) {
      note(String(e));
    }
  }
  async function context(screen: boolean) {
    try {
      if (!screen) {
        const selection = (await navigator.clipboard.readText()).slice(0, 5000);
        if (!selection) throw Error("Copy a selection first.");
        attach({ screen: "", selection });
        return;
      }
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      try {
        const video = document.createElement("video");
        video.srcObject = stream;
        video.muted = true;
        await video.play();
        const c = document.createElement("canvas");
        c.width = Math.min(1280, video.videoWidth);
        c.height = (video.videoHeight * c.width) / video.videoWidth;
        c.getContext("2d")!.drawImage(video, 0, 0, c.width, c.height);
        attach({ screen: c.toDataURL("image/jpeg", 0.77), selection: "" });
      } finally {
        stream.getTracks().forEach((t) => t.stop());
      }
    } catch {
      note(
        "Capture unavailable or denied. Check permissions or try another WebView.",
      );
    }
  }
  const ready = () => {
    reset();
    go("Ready");
  };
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
        <button title="Dismiss" onClick={close}>
          <X />
        </button>
      </header>
      <section>
        {page === "Settings" && (
          <>
            <h1>Voice workspace</h1>
            <p>Connect your own local n8n or a managed server.</p>
            <label>
              n8n production URL
              <input
                value={draft.base}
                onChange={(e) =>
                  setDraft({ ...draft, base: e.target.value.trim() })
                }
              />
            </label>
            <label>
              Access token · X-Omni-Key
              <input
                type="password"
                autoComplete="off"
                placeholder="Leave empty to use stored token"
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
            </label>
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
              <input
                type="checkbox"
                checked={draft.save}
                onChange={(e) => setDraft({ ...draft, save: e.target.checked })}
              />{" "}
              Keep 40 answers locally (plain text)
            </label>
            <p>
              Audio and attached context go to this server and its AI providers.
              Public queries may go to Tavily. Saving a different URL or
              disabling history clears saved answers.
            </p>
            <button className="primary" onClick={save}>
              Save connection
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
              Forget token
            </button>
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
              {thread.length ? "Ask a follow-up" : "What’s on your mind?"}
            </h1>
            <p>
              {config.keys} · {config.mode} · 60 s max
            </p>
            <div className="flex gap-2 my-2">
              <button onClick={() => context(false)}>
                <Clipboard />
                Copied text
              </button>
              <button onClick={() => context(true)}>
                <Monitor />
                Screen
              </button>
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
        {msg && <p role="alert">{msg}</p>}
      </section>
      {["Ready", "Answer", "Error"].includes(page) && (
        <footer>
          <button className="primary" onClick={start}>
            <Mic />
            {thread.length ? "Follow up" : "Ask by voice"}
          </button>
          {page !== "Ready" && <button onClick={ready}>Attach context</button>}
        </footer>
      )}
    </motion.main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

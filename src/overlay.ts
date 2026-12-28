export type State =
  | "Hidden" | "Idle" | "Dashboard" | "Settings" | "Ready" | "Listening"
  | "Transcribing" | "Finding an answer" | "Answer" | "History" | "Error";

export function overlayLayout(page: State, answerLength = 0, sourceCount = 0) {
  const editing = page === "Dashboard" || page === "Settings" || page === "Ready" || page === "History";
  if (page === "Hidden") return { width: 230, height: 0, editing: false };
  if (page === "Idle") return { width: 230, height: 64, editing: false };
  if (["Dashboard", "Settings", "History"].includes(page)) return { width: 820, height: page === "Settings" ? 750 : 630, editing: true };
  const busy = ["Listening", "Transcribing", "Finding an answer"].includes(page);
  const height = page === "Ready" ? 300
    : page === "Answer" ? Math.min(680, 268 + Math.ceil(answerLength / 43) * 21 + sourceCount * 34)
    : busy ? 200 : 310;
  return { width: 406, height, editing };
}

export async function bindStartupShortcut(
  binding: Promise<unknown>,
  state: { current: State },
  go: (page: State) => void,
  note: (message: string) => void,
) {
  try {
    await binding;
  } catch (error) {
    if (state.current === "Idle") go("Settings");
    note("Shortcut unavailable. Choose another. " + error);
  }
}

export async function captureContext(
  screen: boolean,
  signal: AbortSignal,
  attach: (value: { screen: string; selection: string }) => void,
  note: (message: string) => void,
) {
  try {
    if (!screen) {
      const selection = (await navigator.clipboard.readText()).slice(0, 5000);
      if (signal.aborted) return;
      if (!selection) throw Error("Copy a selection first.");
      attach({ screen: "", selection });
      return;
    }
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: false,
    });
    try {
      if (signal.aborted) return;
      const video = document.createElement("video");
      video.srcObject = stream;
      video.muted = true;
      await video.play();
      if (signal.aborted) return;
      const c = document.createElement("canvas");
      c.width = Math.min(1280, video.videoWidth);
      c.height = (video.videoHeight * c.width) / video.videoWidth;
      c.getContext("2d")!.drawImage(video, 0, 0, c.width, c.height);
      attach({ screen: c.toDataURL("image/jpeg", 0.77), selection: "" });
    } finally {
      stream.getTracks().forEach((t) => t.stop());
    }
  } catch {
    if (signal.aborted) return;
    note(
      "Capture unavailable or denied. Check permissions or try another WebView.",
    );
  }
}


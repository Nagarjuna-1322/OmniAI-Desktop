export type State =
  | "Hidden" | "Idle" | "Settings" | "Ready" | "Listening"
  | "Transcribing" | "Finding an answer" | "Answer" | "History" | "Error";

export function overlayLayout(page: State, answerLength = 0, sourceCount = 0) {
  const editing = page === "Settings" || page === "Ready" || page === "History";
  if (page === "Hidden") return { width: 230, height: 0, editing: false };
  if (page === "Idle") return { width: 230, height: 64, editing: false };
  const busy = ["Listening", "Transcribing", "Finding an answer"].includes(page);
  const height = page === "Settings" ? 750 : page === "History" ? 540
    : page === "Answer" ? Math.min(680, 268 + Math.ceil(answerLength / 43) * 21 + sourceCount * 34)
    : busy ? 152 : 310;
  return { width: 406, height, editing };
}

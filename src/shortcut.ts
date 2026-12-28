/** Deterministic global push-to-talk and double-tap lock gesture.
 * A short first tap is discarded immediately (microphone is never left open
 * while waiting for a second tap). Hold longer than tapMs to submit on release.
 * Events use a monotonic clock. Repeated OS keydown events are ignored.
 */
export type ShortcutAction = "start" | "lock" | "finish" | "discard" | "none";
export type ShortcutState = {
  pressed: boolean;
  recording: boolean;
  locked: boolean;
  lastTapAt: number | null;
  startedAt: number | null;
};
export const initialShortcutState = (pressed = false): ShortcutState => ({
  pressed, recording: false, locked: false, lastTapAt: null, startedAt: null,
});
export const TAP_MS = 180;
export const DOUBLE_TAP_MS = 350;

export function shortcutTransition(
  previous: ShortcutState,
  down: boolean,
  now: number,
): { state: ShortcutState; action: ShortcutAction } {
  if (!Number.isFinite(now) || now < 0 || down === previous.pressed)
    return { state: previous, action: "none" };
  if (down) {
    if (previous.locked)
      return { state: initialShortcutState(true), action: "finish" };
    const second = previous.lastTapAt !== null && now >= previous.lastTapAt &&
      now - previous.lastTapAt <= DOUBLE_TAP_MS;
    return {
      state: { pressed: true, recording: true, locked: second, lastTapAt: null, startedAt: now },
      action: second ? "lock" : "start",
    };
  }
  if (previous.locked)
    return { state: { ...previous, pressed: false }, action: "none" };
  if (!previous.recording)
    return { state: initialShortcutState(), action: "none" };
  const short = previous.startedAt !== null && now >= previous.startedAt &&
    now - previous.startedAt <= TAP_MS;
  return short
    ? { state: { ...initialShortcutState(), lastTapAt: now }, action: "discard" }
    : { state: initialShortcutState(), action: "finish" };
}

/** Pure shortcut state machine for the Keybot unified recording gesture. */
export type ShortcutAction = "start" | "finish" | "none";
export type ShortcutState = {
  pressed: boolean;
  recording: boolean;
  locked: boolean;
  lastTapAt: number | null;
  startedAt: number | null;
};
export const initialShortcutState = (): ShortcutState => ({
  pressed: false, recording: false, locked: false, lastTapAt: null, startedAt: null,
});
/**
 * Hold -> release to submit. Two quick taps -> lock; next tap -> submit.
 * A double tap is recognized only when both presses are short. A long hold
 * always submits on release. This reducer is independent of OS event timing.
 */
export function shortcutTransition(
  previous: ShortcutState,
  down: boolean,
  now: number,
  doubleTapMs = 350,
): { state: ShortcutState; action: ShortcutAction } {
  if (!Number.isFinite(now) || now < 0) return { state: previous, action: "none" };
  if (down === previous.pressed) return { state: previous, action: "none" };
  if (down) {
    if (previous.locked) {
      return { state: { ...initialShortcutState(), pressed: true }, action: "finish" };
    }
    if (!previous.recording) {
      return { state: { ...previous, pressed: true, recording: true, startedAt: now }, action: "start" };
    }
    const isDoubleTap = previous.lastTapAt !== null && now >= previous.lastTapAt &&
      now - previous.lastTapAt <= doubleTapMs;
    return {
      state: { ...previous, pressed: true, locked: isDoubleTap, lastTapAt: null },
      action: "none",
    };
  }
  if (previous.locked) return { state: { ...previous, pressed: false }, action: "none" };
  if (!previous.recording) return { state: { ...previous, pressed: false }, action: "none" };
  const held = previous.startedAt !== null && now - previous.startedAt > doubleTapMs;
  if (held) return { state: initialShortcutState(), action: "finish" };
  return { state: { ...previous, pressed: false, lastTapAt: now }, action: "none" };
}

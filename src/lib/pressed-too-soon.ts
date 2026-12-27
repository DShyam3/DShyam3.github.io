let lastPress = -Infinity;
const AGAIN_AFTER_MS = 700;

/** For a button whose place another takes once it is pressed: a double press must not press both. */
export function pressedTooSoon() {
  if (performance.now() - lastPress < AGAIN_AFTER_MS) return true;
  lastPress = performance.now();
  return false;
}

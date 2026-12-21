// iOS Safari ignores `user-scalable=no`, so rapid taps (double-tap zoom) or a two-finger pinch can zoom the page and leave it zoomed.
// Block the gesture events and any second tap within 350 ms outside text fields. Returns true if a tap should be swallowed (tested).
export function isDoubleTap(lastEnd, now, limit = 350) { return lastEnd > 0 && now - lastEnd < limit; }

export function installNoZoom(target = document) {
  let lastEnd = 0;
  const stop = e => e.preventDefault();
  for (const type of ["gesturestart", "gesturechange", "gestureend"]) target.addEventListener(type, stop, { passive: false });
  target.addEventListener("touchstart", e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  target.addEventListener("touchmove", e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  target.addEventListener("touchend", e => {
    const field = e.target?.closest?.("input, textarea, select, button, .btn, summary"); // buttons keep rapid taps: `touch-action: manipulation` already stops double-tap zoom there
    const now = Date.now();
    if (!field && e.cancelable && isDoubleTap(lastEnd, now)) e.preventDefault();
    lastEnd = now;
  }, { passive: false });
  target.addEventListener("dblclick", e => { if (!e.target?.closest?.("input, textarea, select, button, .btn")) e.preventDefault(); });
}

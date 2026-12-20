// Keyboard (WASD / arrows) + on-screen stick -> setDirection(x, y).
// Direction only; the server decides movement. Any loss of input (blur, hidden tab,
// pointer cancel/lost capture, typing in a field, disabling) stops immediately.

const KEY_DIR = {
  KeyW: "up", ArrowUp: "up",
  KeyS: "down", ArrowDown: "down",
  KeyA: "left", ArrowLeft: "left",
  KeyD: "right", ArrowRight: "right",
};
const DEADZONE = 0.2;
const KNOB_RADIUS = 28; // keep in sync with #stickKnob (56px)

const isTyping = (el) =>
  el instanceof HTMLElement && !!el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]');

export function attachControls({ setDirection, stick, knob }) {
  const keys = new Set();
  let stickId = null;
  let stickVec = { x: 0, y: 0 };
  let enabled = false;
  let last = { x: NaN, y: NaN };

  function push(force = false) {
    let x = 0;
    let y = 0;
    if (enabled) {
      if (stickId !== null && (stickVec.x !== 0 || stickVec.y !== 0)) {
        x = stickVec.x;
        y = stickVec.y;
      } else {
        x = (keys.has("right") ? 1 : 0) - (keys.has("left") ? 1 : 0);
        y = (keys.has("down") ? 1 : 0) - (keys.has("up") ? 1 : 0);
      }
    }
    if (force || x !== last.x || y !== last.y) {
      last = { x, y };
      setDirection(x, y);
    }
  }

  function moveKnob(vx, vy) {
    if (!knob) return;
    const r = (stick.clientWidth || 128) / 2 - KNOB_RADIUS;
    knob.style.transform = `translate(${Math.round(vx * r)}px, ${Math.round(vy * r)}px)`;
  }

  function releaseStick() {
    if (stickId !== null && stick.hasPointerCapture?.(stickId)) {
      try { stick.releasePointerCapture(stickId); } catch { /* already released */ }
    }
    stickId = null;
    stickVec = { x: 0, y: 0 };
    moveKnob(0, 0);
  }

  function stopAll() {
    keys.clear();
    releaseStick();
    push(true); // always tell the scene to stop
  }

  // ----- keyboard -----
  function onKeyDown(e) {
    const dir = KEY_DIR[e.code];
    if (!dir || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!enabled || isTyping(e.target)) return; // typing in a field never moves the character
    e.preventDefault();
    keys.add(dir);
    push();
  }
  function onKeyUp(e) {
    const dir = KEY_DIR[e.code];
    if (!dir) return;
    if (keys.delete(dir)) push();
  }
  const onFocusIn = (e) => { if (isTyping(e.target)) { keys.clear(); push(); } };
  const onHidden = () => { if (document.hidden) stopAll(); };

  // ----- stick -----
  function readStick(e) {
    const rect = stick.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const r = rect.width / 2 - KNOB_RADIUS || 1;
    let vx = (e.clientX - cx) / r;
    let vy = (e.clientY - cy) / r;
    const len = Math.hypot(vx, vy);
    if (len > 1) { vx /= len; vy /= len; }
    moveKnob(vx, vy);
    if (Math.hypot(vx, vy) < DEADZONE) { vx = 0; vy = 0; }
    stickVec = { x: vx, y: vy };
  }
  function onStickDown(e) {
    if (!enabled || stickId !== null) return; // one finger drives the stick
    e.preventDefault();
    stickId = e.pointerId;
    try { stick.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    readStick(e);
    push();
  }
  function onStickMove(e) {
    if (e.pointerId !== stickId) return;
    e.preventDefault();
    readStick(e);
    push();
  }
  function onStickEnd(e) {
    if (e.pointerId !== stickId) return;
    releaseStick();
    push();
  }
  const noMenu = (e) => e.preventDefault();

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", stopAll);
  window.addEventListener("pagehide", stopAll);
  document.addEventListener("visibilitychange", onHidden);
  document.addEventListener("focusin", onFocusIn);
  stick.style.touchAction = "none";
  stick.addEventListener("pointerdown", onStickDown);
  stick.addEventListener("pointermove", onStickMove);
  stick.addEventListener("pointerup", onStickEnd);
  stick.addEventListener("pointercancel", onStickEnd);
  stick.addEventListener("lostpointercapture", onStickEnd);
  stick.addEventListener("contextmenu", noMenu);

  return {
    setEnabled(v) {
      enabled = !!v;
      if (!enabled) stopAll();
    },
    reset: stopAll,
    destroy() {
      stopAll();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", stopAll);
      window.removeEventListener("pagehide", stopAll);
      document.removeEventListener("visibilitychange", onHidden);
      document.removeEventListener("focusin", onFocusIn);
      stick.removeEventListener("pointerdown", onStickDown);
      stick.removeEventListener("pointermove", onStickMove);
      stick.removeEventListener("pointerup", onStickEnd);
      stick.removeEventListener("pointercancel", onStickEnd);
      stick.removeEventListener("lostpointercapture", onStickEnd);
      stick.removeEventListener("contextmenu", noMenu);
    },
  };
}

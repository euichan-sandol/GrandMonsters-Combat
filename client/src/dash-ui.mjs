// Class movement skill on screen: one round button (and Shift) in the village and the meadow, a cooldown gauge with seconds, and pixel effects.
// The server decides everything (cooldown, distance, walls); this only sends the request and draws what the server answers.
import { DASH } from "../../shared/dash.mjs";
import { WEAPON_SETS } from "../../shared/weapon-sets.mjs";
const reduced = () => !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const KEY_LABEL = { sprint: "질주", roll: "구르기", blink: "점멸" };
export function createDashUi({ getRoom, getZone, getStyle, getDir }) {
  const btn = document.createElement("button");
  btn.id = "dashBtn"; btn.type = "button"; btn.hidden = true;
  btn.innerHTML = '<span class="dashName">질주</span><span class="dashKey">Shift</span><span class="dashCd"></span>';
  Object.assign(btn.style, { position: "fixed", right: "18px", bottom: "112px", width: "76px", height: "76px", borderRadius: "50%", zIndex: "30", cursor: "pointer",
    font: "700 12px/1.15 sans-serif", whiteSpace: "nowrap", color: "#fff6dc", background: "radial-gradient(circle at 40% 30%, #4b5f9c, #1d2750)", border: "3px solid #f4d35e", boxShadow: "0 2px 6px rgba(0,0,0,.5)",
    display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", overflow: "hidden" });
  const css = document.createElement("style");
  css.textContent = "#dashBtn[hidden]{display:none!important}#dashBtn .dashKey{font-size:10px;opacity:.8}#dashBtn .dashCd{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:20px;background:rgba(8,10,25,.72);color:#fff;visibility:hidden}#dashBtn.cooling .dashCd{visibility:visible}";
  document.head.append(css); document.body.append(btn);
  const label = btn.querySelector(".dashName"), cd = btn.querySelector(".dashCd");
  let readyAt = 0, timer = 0;
  const kind = () => WEAPON_SETS[getStyle()]?.dash ?? "sprint";   // the held weapon decides the movement skill
  function refresh() {
    const show = (getZone() === "village" || getZone() === "field") && !!getRoom();
    btn.hidden = !show; if (!show) return;
    label.textContent = (WEAPON_SETS[getStyle()]?.icon ?? "") + " " + KEY_LABEL[kind()]; btn.title = `${WEAPON_SETS[getStyle()]?.label ?? "검"}: ${DASH[kind()].label} (Shift)`;
    const left = readyAt - Date.now();
    btn.classList.toggle("cooling", left > 0); cd.textContent = left > 0 ? String(Math.ceil(left / 1000)) : "";
  }
  timer = setInterval(refresh, 120);
  function press() {
    const room = getRoom(); if (!room || btn.hidden || Date.now() < readyAt) return;
    const d = getDir(); room.send("dash", { x: d.x, y: d.y });
  }
  btn.addEventListener("click", press);
  addEventListener("keydown", (e) => { if ((e.code === "ShiftLeft" || e.code === "ShiftRight") && !e.repeat && !(e.target instanceof HTMLElement && e.target.closest("input, textarea, select"))) { e.preventDefault(); press(); } });
  return {
    result(res) { if (res?.ok) readyAt = Date.now() + (res.cooldownMs ?? 0); else if (res?.reason === "cooldown") readyAt = Date.now() + (res.remainingMs ?? 0); refresh(); },
    destroy() { clearInterval(timer); btn.remove(); css.remove(); },
  };
}
// ---- pixel effects (square dots, whole pixels) ----
const dot = (scene, x, y, color, size, alpha = 1) => scene.add.rectangle(Math.round(x), Math.round(y), size, size, color, alpha).setDepth(100000);
const fade = (scene, o, ms, dx = 0, dy = 0) => scene.tweens.add({ targets: o, x: o.x + dx, y: o.y + dy, alpha: 0, duration: ms, onComplete: () => o.destroy() });
export function dashEffect(scene, kind, from, to, dir, followActor) {
  if (reduced()) return;
  const [dx, dy] = dir;
  if (kind === "blink") {
    for (const [pt, c1, c2] of [[from, 0x78d8ff, 0xc48aff], [to, 0xc48aff, 0x78d8ff]]) {
      for (let i = 0; i < 20; i++) {                       // a ring of 20 pixels that grows, in sky blue and violet
        const a = (i / 20) * Math.PI * 2, d = dot(scene, pt.x + Math.cos(a) * 5, pt.y - 8 + Math.sin(a) * 3, i % 2 ? c1 : c2, 2);
        fade(scene, d, 420, Math.round(Math.cos(a) * 10), Math.round(Math.sin(a) * 6));
      }
      for (let i = 0; i < 6; i++) fade(scene, dot(scene, pt.x + (Math.random() - 0.5) * 18, pt.y - 4 - Math.random() * 18, 0xffffff, 1 + (i % 2)), 520, 0, -8);
    }
  } else if (kind === "roll") {
    for (let i = 0; i < 6; i++) {                          // thin white wind lines behind the tumble
      const t = i / 5, x = from.x - dx * 4 + (to ? (to.x - from.x) * t : dx * 72 * t) * 1, y = from.y - 8 - dy * 4 + (to ? (to.y - from.y) * t : dy * 72 * t);
      const l = scene.add.rectangle(Math.round(x), Math.round(y + (i % 3) * 3 - 3), dx !== 0 ? 9 : 1, dx !== 0 ? 1 : 9, 0xffffff, 0.9).setDepth(100000);
      fade(scene, l, 320, Math.round(-dx * 8), Math.round(-dy * 8));
    }
  } else {                                                 // sprint: dust puffs under the feet for the length of the run
    let n = 0;
    const ev = scene.time.addEvent({ delay: 110, repeat: 10, callback: () => { const p = followActor?.() ?? from; for (let i = 0; i < 3; i++) fade(scene, dot(scene, p.x + (Math.random() - 0.5) * 8, p.y - 1, 0xf1e8d0, 1 + (i % 2), 0.7), 360, Math.round(-dx * 5 + (Math.random() - 0.5) * 6), -2 - Math.round(Math.random() * 3)); n++; } });
    void ev;
  }
}

// ---- weapon skill effects (server events): bow volley = three arrows in a fan, staff fireball = a big orb and a ring blast ----
export function skillEffect(scene, ev) {
  if (reduced()) return;
  if (ev.skill === "volley") {
    for (const [rx, ry] of ev.rays ?? []) for (let i = 1; i <= 7; i++) {
      const a = dot(scene, ev.x + rx * i * 22, ev.y - 12 + ry * i * 22, i % 2 ? 0xffffff : 0xe6d2a0, 3, 0.95);
      scene.tweens.add({ targets: a, alpha: 0, duration: 300 + i * 25, delay: i * 18, onComplete: () => a.destroy() });
    }
  } else if (ev.skill === "fireball") {
    const o = scene.add.circle(Math.round(ev.x), Math.round(ev.y - 12), 5, 0x78d8ff).setStrokeStyle(2, 0xffffff).setDepth(100000);
    scene.tweens.add({ targets: o, x: Math.round(ev.tx), y: Math.round(ev.ty - 8), duration: 300, ease: "Quad.easeIn", onComplete: () => {
      o.destroy();
      for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2, d = dot(scene, ev.tx + Math.cos(a) * 6, ev.ty - 8 + Math.sin(a) * 4, i % 2 ? 0x78d8ff : 0xc48aff, 3); fade(scene, d, 420, Math.round(Math.cos(a) * (ev.radius ?? 48)), Math.round(Math.sin(a) * (ev.radius ?? 48) * 0.7)); }
    } });
  }
}

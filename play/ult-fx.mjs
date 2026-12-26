// R 스킬 4단계 연출(시전 → 타격 → 여파 → 유지). 480x270 논리 px 로 전투 이펙트 캔버스에 그린다.
// 판정·수치는 서버 그대로이고 여기서는 보이기만 한다. 그림 파일 없이 코드로 한 번 그려 두고 다시 쓴다.
import { createPool } from '/pool.mjs';
import { halo } from '/glow-cache.mjs';
import { lite } from '/lite.mjs';
import { VARIANT_LOOK } from '/weapon-skins.mjs';

// stop: 히트스톱(ms), flash: 화면 가장자리 섬광(ms), life: 연출 전체 길이(ms)
export const ULT = {
  iron:   { impact: 150, stop: 60, flash: 60, life: 5000, main: '196,214,236', sub: '255,200,60' },
  rain:   { impact: 250, stop: 50, flash: 60, life: 1700, main: '70,224,140', sub: '255,214,90' },
  meteor: { impact: 700, stop: 70, flash: 80, life: 1800, main: '255,70,30', sub: '255,160,40' },
  quake:  { impact: 90,  stop: 70, flash: 60, life: 1600, main: '255,140,30', sub: '255,206,80' },
  angel:  { impact: 120, stop: 50, flash: 70, life: 10000, main: '255,214,90', sub: '232,240,255' },
  // 바드의 막 올림. 6초 무대 자체는 combat-fx 의 songs 가 그린다
  finale: { impact: 120, stop: 50, flash: 60, life: 900, main: '196,146,255', sub: '255,214,120' },
};
const WAVE_MS = 250, TAU = 6.283;
// 13번 시트의 4프레임 띠(128px×4). 못 받으면 코드 연출만 보인다(새 모듈로 빼면 재시작 전 서버에서 import 가 깨진다)
const STRIP = typeof Image === 'undefined' ? null : Object.assign(new Image(), { src: '/pack2-v1/vfx/ult.png' });
const RING_MS = 600;

// 지금 켜진 설정에 따른 양: 저사양은 파편·덧잔상을 절반 이하로, 동작 줄이기는 회전·흔들림·섬광 없음
const DETAILS = [];
export function ultDetail(isLite, isCalm) {   // 조합 4가지를 한 번만 만든다(매 프레임 새 객체 없음)
  return DETAILS[(isLite ? 2 : 0) + (isCalm ? 1 : 0)] ??= Object.freeze({ debris: isLite ? 6 : 14, arrows: isLite ? 4 : 10, arcs: isLite ? 1 : 3, afterimage: !isLite,
    cracks: isLite ? 4 : 9, stuck: isLite ? 2 : 4, flash: !isLite && !isCalm, shake: !isLite && !isCalm, spin: isCalm ? 0 : 1 });
}
// 색 문자열도 색·투명도 조합마다 한 번만 만든다(투명도는 0.01 단위)
const solid = new Map(), tinted = new Map();
const rgb = c => { let s = solid.get(c); if (!s) solid.set(c, s = 'rgb(' + c + ')'); return s; };
function rgba(c, a) {
  let row = tinted.get(c);
  if (!row) tinted.set(c, row = []);
  const i = a <= 0 ? 0 : a >= 1 ? 100 : Math.round(a * 100);
  return row[i] ??= 'rgba(' + c + ',' + (i / 100).toFixed(2) + ')';
}
// 히트스톱: 타격 순간에 stop ms 동안 시간이 멈춘다
export const ultTime = (age, impact, stop) => age < impact ? age : age < impact + stop ? impact : age - stop;

const sprites = new Map();
function sprite(key, w, h, paint) {
  let made = sprites.get(key);
  if (!made) {
    made = document.createElement('canvas'); made.width = w; made.height = h;
    paint(made.getContext('2d'), w, h);
    sprites.set(key, made);
  }
  return made;
}
// 빛 무리와 함께 가운데 정렬로 찍는다
function stamp(ctx, img, x, y, color, blur, sx = 1, sy = sx) {
  const w = img.width, h = img.height, glow = color && halo(img, rgb(color), blur);
  if (glow) ctx.drawImage(glow.canvas, x - (w / 2 + glow.pad) * sx, y - (h / 2 + glow.pad) * sy, glow.canvas.width * sx, glow.canvas.height * sy);
  ctx.drawImage(img, x - w / 2 * sx, y - h / 2 * sy, w * sx, h * sy);
}
// 실제 판정 반지름의 바닥 원
// 색·크기 조합마다 한 번만 그린다. 다시 쓸 때는 열쇠 문자열이나 함수를 새로 만들지 않는다
function memo(make) {
  const byA = new Map();
  return (a, b, c) => {
    let byB = byA.get(a); if (!byB) byA.set(a, byB = new Map());
    let byC = byB.get(b); if (!byC) byB.set(b, byC = new Map());
    let made = byC.get(c); if (!made) byC.set(c, made = make(a, b, c));
    return made;
  };
}
const rangeRing = memo((r, main, sub) => sprite('ring|' + r + main + sub, r * 2 + 6, r * 2 + 6, (g, w) => {
  const c = w / 2;
  g.fillStyle = 'rgba(' + main + ',.12)'; g.beginPath(); g.arc(c, c, r, 0, TAU); g.fill();
  g.lineWidth = 3; g.strokeStyle = 'rgb(' + main + ')'; g.beginPath(); g.arc(c, c, r - 1.5, 0, TAU); g.stroke();
  g.lineWidth = 1; g.strokeStyle = 'rgb(' + sub + ')'; g.beginPath(); g.arc(c, c, r - 5, 0, TAU); g.stroke();
}));
function shieldPath(g, x, y, s) {
  g.beginPath(); g.moveTo(x - s, y - s); g.lineTo(x + s, y - s); g.lineTo(x + s, y + s * .2); g.lineTo(x, y + s * 1.2); g.lineTo(x - s, y + s * .2); g.closePath();
}
const shield = memo(color => sprite('shield|' + color, 16, 18, g => {
  g.fillStyle = 'rgb(' + color + ')'; shieldPath(g, 8, 8, 6); g.fill();
  g.fillStyle = '#fff'; g.fillRect(7, 4, 2, 9); g.fillRect(4, 7, 8, 2);
}));
const arrow = memo(color => sprite('arrow|' + color, 6, 28, g => {
  g.fillStyle = 'rgb(' + color + ')'; g.fillRect(2, 3, 2, 19);
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(3, 28); g.lineTo(0, 20); g.lineTo(6, 20); g.fill();
  g.fillStyle = 'rgb(' + color + ')'; g.fillRect(0, 0, 2, 7); g.fillRect(4, 0, 2, 7);
}));
const rock = memo(() => sprite('rock', 44, 44, g => {
  g.fillStyle = '#2a1714'; g.beginPath();
  for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, q = 18 + (i * 7) % 5; g.lineTo(22 + Math.cos(a) * q, 22 + Math.sin(a) * q); }
  g.fill();
  g.strokeStyle = '#ff6a1c'; g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(6, 18); g.lineTo(18, 24); g.lineTo(24, 38); g.moveTo(18, 24); g.lineTo(30, 12); g.lineTo(39, 20); g.stroke();
  g.fillStyle = '#fff6d8'; g.beginPath(); g.arc(26, 27, 6, 0, TAU); g.fill();
}));
const circle = memo((r, main, sub) => sprite('circle|' + r + main + sub, r * 2 + 4, r * 2 + 4, (g, w) => {
  const c = w / 2;
  g.strokeStyle = 'rgb(' + main + ')'; g.lineWidth = 2;
  g.beginPath(); g.arc(c, c, r, 0, TAU); g.stroke(); g.beginPath(); g.arc(c, c, r * .72, 0, TAU); g.stroke();
  g.strokeStyle = 'rgb(' + sub + ')'; g.lineWidth = 1.5; g.beginPath();
  for (let i = 0; i <= 6; i++) { const a = i * 2 / 6 * TAU; g.lineTo(c + Math.cos(a) * r * .72, c + Math.sin(a) * r * .72); }
  g.stroke();
  g.fillStyle = 'rgb(' + sub + ')';
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; g.fillRect(c + Math.cos(a) * r * .86 - 2, c + Math.sin(a) * r * .86 - 2, 4, 4); }
}));
const pillar = memo((main, sub) => sprite('pillar|' + main + sub, 26, 80, (g, w, h) => {
  const fill = g.createLinearGradient(0, 0, w, 0);
  fill.addColorStop(0, 'rgba(' + main + ',0)'); fill.addColorStop(.3, 'rgba(' + main + ',.85)'); fill.addColorStop(.5, '#fff');
  fill.addColorStop(.7, 'rgba(' + sub + ',.85)'); fill.addColorStop(1, 'rgba(' + sub + ',0)');
  g.fillStyle = fill; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'destination-in';
  const fade = g.createLinearGradient(0, 0, 0, h); fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(.6, '#000');
  g.fillStyle = fade; g.fillRect(0, 0, w, h);
}));
const wings = memo((main, sub) => sprite('wings|' + main + sub, 56, 30, g => {
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    g.fillStyle = i % 2 ? 'rgb(' + sub + ')' : 'rgb(' + main + ')';
    g.beginPath(); g.ellipse(28 + s * (9 + i * 4), 10 + i * 5, 13 - i * 2, 3.4, s * (-.55 + i * .2), 0, TAU); g.fill();
  }
  g.fillStyle = '#fff'; g.fillRect(26, 6, 4, 20); g.fillRect(21, 11, 14, 4);
}));
const crater = memo(() => sprite('crater', 120, 80, g => {
  const fill = g.createRadialGradient(60, 40, 4, 60, 40, 40);
  fill.addColorStop(0, 'rgba(10,5,4,.85)'); fill.addColorStop(.7, 'rgba(35,18,12,.6)'); fill.addColorStop(1, 'rgba(35,18,12,0)');
  g.save(); g.translate(60, 40); g.scale(1.45, 1); g.translate(-60, -40); g.fillStyle = fill; g.fillRect(16, 0, 88, 80); g.restore();
}));

// 바닥 균열: 가운데에서 뻗는 꺾인 선(자리마다 모양이 정해져 있어 다시 만들지 않는다)
function cracks(ctx, x, y, r, seed, n, color, width, alpha) {
  ctx.strokeStyle = rgba(color, alpha); ctx.lineWidth = width;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i + ((seed * 7 + i * 3) % 5) / 9) / n * TAU, len = r * (.65 + ((seed + i * 5) % 7) / 20);
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a + .22) * len * .5, y + Math.sin(a + .22) * len * .35);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len * .7);
  }
  ctx.stroke();
}
// 튀어 올랐다 떨어지는 파편. p: 0~1
function debris(ctx, x, y, r, p, n, seed, color) {
  ctx.fillStyle = color; ctx.globalAlpha = 1 - p * p;
  for (let i = 0; i < n; i++) {
    const a = (i + (seed % 5) / 5) / n * TAU, q = r * (.35 + ((i * 7 + seed) % 6) / 8) * p, s = 2 + (i + seed) % 3;
    ctx.fillRect(x + Math.cos(a) * q - s / 2, y + Math.sin(a) * q * .6 - Math.sin(p * Math.PI) * (10 + (i * 5) % 12) - s / 2, s, s);
  }
  ctx.globalAlpha = 1;
}
function hoop(ctx, x, y, rx, ry, color, width, alpha) {
  ctx.strokeStyle = rgba(color, alpha); ctx.lineWidth = width;
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.stroke();
}

export function createUlt(calm) {
  const list = createPool(24, { kind: '', x: 0, y: 0, r: 0, start: 0, by: '', to: '', v: null, seed: 0, fired: 0, n: 0, stars: null, px: 0, py: 0 });
  const hooks = { pos: () => null, targets: () => [], shake() {}, flash() {}, sound() {}, stop() {}, mine: () => false };
  const stats = { casts: 0, impacts: 0 };
  // 타격 순간 한 번: 히트스톱·흔들림·섬광
  function hit(e, spec, d, strong = true) {
    stats.impacts++;
    const mine = hooks.mine(e.by);
    hooks.stop(e.by, spec.stop);
    if (d.shake && strong) hooks.shake(mine);
    if (d.flash && strong) hooks.flash(spec.flash, e.v ? e.v.main : spec.sub);
  }
  function at(e, id) { const p = hooks.pos(id); if (p) { e.px = p[0]; e.py = p[1]; } }

  const draw = {
    finale(ctx, e, age, d, main, sub) {
      const spec = ULT.finale, t = ultTime(age, spec.impact, spec.stop), r = e.r, x = e.x, y = e.y;
      if (t < spec.impact) { const q = r * (1 - .7 * (t / spec.impact)); hoop(ctx, x, y, q, q, sub, 2.5, .95); return; }
      if ((e.fired & 1) === 0) { e.fired |= 1; hit(e, spec, d); if (hooks.mine(e.by)) hooks.sound('ultBell'); }
      const k = Math.min(1, (t - spec.impact) / (spec.life - spec.impact - spec.stop));
      for (let i = 0; i < 3; i++) { const q = r * Math.min(1, k * 1.6 - i * .2); if (q > 0) hoop(ctx, x, y, q, q, i % 2 ? sub : main, 4 * (1 - k) + 1, 1 - k); }
    },
    iron(ctx, e, age, d, main, sub) {
      const spec = ULT.iron, t = ultTime(age, spec.impact, spec.stop), r = e.r, x = e.x, y = e.y;
      if (t < 600) {
        ctx.globalAlpha = t < 400 ? 1 : (600 - t) / 200;
        stamp(ctx, rangeRing(r, main, sub), x, y, sub, 6);
        ctx.globalAlpha = 1;
      }
      if (t < spec.impact) {   // 방패 문양 고리가 발밑으로 조여든다
        const q = r * (1 - .72 * (t / spec.impact));
        hoop(ctx, x, y, q, q, sub, 2.5, .95);
        for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + d.spin * t / 120; stamp(ctx, shield(sub), x + Math.cos(a) * q, y + Math.sin(a) * q, sub, 5); }
        return;
      }
      if ((e.fired & 1) === 0) { e.fired |= 1; hit(e, spec, d); if (hooks.mine(e.by)) hooks.sound('ultSteel'); }
      const p = (t - spec.impact) / 420;
      if (p < 1) {   // 강철·황금 회전 궤적: 바깥 끝이 정확히 판정 반지름
        const head = d.spin * p * 9 - 1.57;
        for (let k = 0; k < d.arcs; k++) {
          const w = 9 - k * 2;
          ctx.strokeStyle = rgba(k % 2 ? sub : main, (1 - p) * (1 - k * .2)); ctx.lineWidth = w;
          ctx.beginPath(); ctx.arc(x, y, r - w / 2 - k * 8, head + k * 2.1, head + k * 2.1 + 3 + p * 3.3); ctx.stroke();
        }
        hoop(ctx, x, y, r * (.5 + .5 * Math.min(1, p * 2)), r * (.5 + .5 * Math.min(1, p * 2)), '214,192,150', 4 * (1 - p) + 1, 1 - p);
        debris(ctx, x, y, r, p, d.debris, e.seed, '#d9c49a');
      }
      // 5초 방어: 캐릭터를 감싸는 황금 방패 고리
      at(e, e.by);
      const fade = Math.min(1, (spec.life - age) / 400);
      hoop(ctx, e.px, e.py - 14, 19, 22, sub, 1.8, .75 * fade);
      for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + d.spin * age / 600; ctx.globalAlpha = fade; stamp(ctx, shield(sub), e.px + Math.cos(a) * 19, e.py - 14 + Math.sin(a) * 9, null, 0, .6); }
      ctx.globalAlpha = 1;
    },
    rain(ctx, e, age, d, main, sub) {
      const spec = ULT.rain, r = e.r, x = e.x, y = e.y, last = spec.impact + 3 * WAVE_MS;
      const t = ultTime(age, last, spec.stop), img = arrow(main);
      if (age < last + 250) {
        ctx.globalAlpha = age < last ? 1 : 1 - (age - last) / 250;
        stamp(ctx, rangeRing(r, main, sub), x, y, main, 6);
        ctx.globalAlpha = 1;
      }
      if (age < 250) {   // 하늘로 쏘아 올리는 한 발
        const p = age / 250;
        ctx.save(); ctx.translate(e.px, e.py - 30 - p * 80); ctx.rotate(Math.PI); ctx.globalAlpha = 1 - p * p;
        stamp(ctx, img, 0, 0, main, 7); ctx.restore(); ctx.globalAlpha = 1;
      }
      for (let w = 0; w < 4; w++) {
        const land = spec.impact + w * WAVE_MS, q = (t - land + 230) / 230, big = w === 3;
        if (q >= 0 && q <= 1) for (let i = 0; i < d.arrows; i++) {   // 대각선 하늘에서 내리꽂힌다
          const a = (i * 2.4 + w), rr = r * ((i * 37 + w * 11) % 90) / 100, lx = x + Math.cos(a) * rr, ly = y + Math.sin(a) * rr;
          ctx.save(); ctx.translate(lx + (1 - q) * 46, ly - (1 - q) * 110 - 13); ctx.rotate(.4);
          stamp(ctx, img, 0, 0, big ? sub : main, big ? 8 : 5, big ? 1.35 : 1); ctx.restore();
        }
        if (t >= land) {
          if ((e.fired & (1 << w)) === 0) { e.fired |= 1 << w; if (big) hit(e, spec, d); }
          const p = (t - land) / 260;
          if (p < 1) {
            hoop(ctx, x, y, r * (.4 + .6 * p), r * (.4 + .6 * p) * .7, big ? sub : main, (big ? 6 : 2.5) * (1 - p) + 1, 1 - p);
            debris(ctx, x, y, r, p, big ? d.debris : d.debris >> 1, e.seed + w, e.v ? rgb(big ? sub : main) : big ? '#ffe9a8' : '#bff7c8');
          }
        }
      }
      const rest = t - last;
      if (rest >= 0 && rest < 700) {   // 꽂힌 화살
        ctx.globalAlpha = rest < 450 ? 1 : (700 - rest) / 250;
        for (let i = 0; i < d.stuck; i++) {
          const a = i * 2.3 + e.seed, rr = r * (.25 + (i % 3) * .24);
          ctx.save(); ctx.translate(x + Math.cos(a) * rr, y + Math.sin(a) * rr - 10); ctx.rotate((i % 2 ? .35 : -.2));
          stamp(ctx, img, 0, 0, null, 0, .8); ctx.restore();
        }
        ctx.globalAlpha = 1;
      }
    },
    meteor(ctx, e, age, d, main, sub) {
      const spec = ULT.meteor, t = ultTime(age, spec.impact, spec.stop), r = e.r, x = e.x, y = e.y;
      if (t < spec.impact) {
        const p = t / spec.impact, fall = 1 - p * p * p;
        ctx.globalAlpha = Math.min(1, p * 4);
        stamp(ctx, rangeRing(r, main, sub), x, y, main, 6);
        for (let i = 0; i < 2; i++) {   // 서로 반대로 도는 이중 마법진
          ctx.save(); ctx.translate(x, y); ctx.rotate(d.spin * (i ? -t / 260 : t / 340));
          stamp(ctx, circle(Math.round(r * (i ? .55 : .92)), i ? sub : main, i ? main : sub), 0, 0, main, 5); ctx.restore();
        }
        ctx.globalAlpha = 1;
        const mx = x - 90 * fall, my = y - 120 * fall - 12;
        for (let i = d.afterimage ? 6 : 3; i > 0; i--) {   // 화염 꼬리
          ctx.fillStyle = rgba(i % 2 ? sub : main, .85 - i * .11);
          ctx.beginPath(); ctx.arc(mx - i * 16, my - i * 21, 24 - i * 2.6, 0, TAU); ctx.fill();
        }
        ctx.save(); ctx.translate(mx, my); ctx.rotate(d.spin * t / 180); stamp(ctx, rock(), 0, 0, sub, 12, 1.25); ctx.restore();
        return;
      }
      if ((e.fired & 1) === 0) { e.fired |= 1; hit(e, spec, d); hooks.sound('ultBoom'); }
      const since = t - spec.impact;
      if (since < 1000) {   // 검은 크레이터와 식어 가는 용암 금
        ctx.globalAlpha = since < 700 ? 1 : (1000 - since) / 300;
        stamp(ctx, crater(), x, y, null, 0, r / 55);
        ctx.globalAlpha = 1;
        const cool = since / 1000;
        cracks(ctx, x, y, r * .9, e.seed, d.cracks, cool < .5 ? sub : main, 3 - cool * 1.6, 1 - cool * cool);
      }
      for (let i = 0; i < 2; i++) {
        const p = (since - i * 110) / 380;
        if (p >= 0 && p < 1) hoop(ctx, x, y, r * (.2 + .8 * p), r * (.2 + .8 * p), i ? sub : main, 9 * (1 - p) + 1, 1 - p * p);
      }
      if (since < 450) {
        const p = since / 450;
        ctx.save(); ctx.globalCompositeOperation = e.v ? 'source-over' : 'lighter'; ctx.globalAlpha = 1 - p;
        stamp(ctx, pillar(main, sub), x, y - 62 * (1 + p * .3), main, 10, 1.9 * (1 - p * .6), 1.6); ctx.restore();
        debris(ctx, x, y, r, p, d.debris, e.seed, '#3a201a');
      }
    },
    quake(ctx, e, age, d, main, sub) {
      const spec = ULT.quake, t = ultTime(age, spec.impact, spec.stop), r = e.r, x = e.x, y = e.y, first = e.n === 0;
      if (t < 500) {
        ctx.globalAlpha = t < 300 ? 1 : (500 - t) / 200;
        stamp(ctx, rangeRing(r, main, sub), x, y, main, 6);
        ctx.globalAlpha = 1;
      }
      if (t < spec.impact) return;
      if ((e.fired & 1) === 0) {
        e.fired |= 1; hit(e, spec, d, first);
        if (first && hooks.mine(e.by)) hooks.sound('ultDrum');
        // 기절한 적 머리 위 별을 붙일 자리
        e.stars ??= new Float32Array(12); e.stars.fill(0);
        let n = 0;
        for (const m of hooks.targets()) if (n < 6 && !m.boss && Math.hypot(m.x - x, m.y - y) <= r + (m.r ?? 13)) { e.stars[n * 2] = m.x; e.stars[n * 2 + 1] = m.y; n++; }
      }
      const since = t - spec.impact;
      if (since < 1000) {
        ctx.globalAlpha = 1;
        cracks(ctx, x, y, r * 1.1, e.seed, d.cracks - 1, main, 3.2, since < 700 ? 1 : (1000 - since) / 300);
        cracks(ctx, x, y, r * 1.1, e.seed, d.cracks - 1, '70,40,25', 1.2, since < 700 ? 1 : (1000 - since) / 300);
      }
      const p = since / 420;
      if (p < 1) {
        hoop(ctx, x, y, r * (.3 + .7 * p), r * (.3 + .7 * p) * .72, sub, 7 * (1 - p) + 1, 1 - p);
        debris(ctx, x, y, r * 1.2, p, d.debris, e.seed, '#8a5a34');
      }
      if (since < 1500) for (let i = 0; i < 6; i++) {
        const sx = e.stars[i * 2], sy = e.stars[i * 2 + 1];
        if (!sx && !sy) break;
        for (let k = 0; k < 2; k++) {
          const a = k * Math.PI + d.spin * since / 140, px = sx + Math.cos(a) * 9, py = sy - 30 + Math.sin(a) * 3;
          ctx.fillStyle = rgb(sub); ctx.fillRect(px - 3, py - 1, 6, 2); ctx.fillRect(px - 1, py - 3, 2, 6);
        }
      }
    },
    angel(ctx, e, age, d, main, sub) {
      const spec = ULT.angel, t = ultTime(age, spec.impact, spec.stop), caster = e.to === e.by;
      at(e, e.to);
      const x = e.px, y = e.py;
      if (t < 800) {
        ctx.globalAlpha = t < 500 ? 1 : (800 - t) / 300;
        stamp(ctx, rangeRing(e.r, main, sub), x, y, main, 6);
        ctx.globalAlpha = 1;
      }
      if (caster && t < 1100) {   // 시전자 머리 위 날개 빛 문양
        ctx.globalAlpha = Math.min(1, t / 120) * Math.min(1, (1100 - t) / 300);
        stamp(ctx, wings(main, sub), x, y - 62 - (d.spin ? Math.sin(t / 180) * 3 : 0), main, 10, 1 + Math.min(.25, t / 600));
        ctx.globalAlpha = 1;
      }
      if (t < spec.impact) return;
      if ((e.fired & 1) === 0) { e.fired |= 1; if (caster) { hit(e, spec, d); if (hooks.mine(e.by)) hooks.sound('ultBell'); } }
      const p = (t - spec.impact) / 700;
      if (p < 1) {
        ctx.globalAlpha = 1 - p * p;
        stamp(ctx, pillar(main, sub), x, y - 36, main, 8, 1 + .4 * (1 - p), 1.05);
        ctx.globalAlpha = 1;
      }
      // 10초 회복: 발밑의 작은 십자·물방울
      const fade = Math.min(1, (spec.life - age) / 500);
      hoop(ctx, x, y, 17, 7, main, 1.2, .6 * fade);
      for (let i = 0; i < (d.afterimage ? 4 : 2); i++) {
        const q = (age / 1100 + i / 4) % 1, px = x + ((i * 11 + 3) % 29) - 14, py = y + 2 - q * 20;
        ctx.globalAlpha = (1 - q) * fade;
        if (i % 2) { ctx.fillStyle = rgb(sub); ctx.beginPath(); ctx.arc(px, py, 2, 0, TAU); ctx.fill(); ctx.fillRect(px - 1, py - 4, 2, 3); }
        else { ctx.fillStyle = rgb(main); ctx.fillRect(px - 1, py - 3.5, 2, 7); ctx.fillRect(px - 3.5, py - 1, 7, 2); }
      }
      ctx.globalAlpha = 1;
    },
  };

  let step = 0;
  return {
    hooks, stats,
    busy: () => list.length,
    // 서버가 보낸 시전 하나. c: { kind, x, y(%), r(px), age, delay, by, to, v }
    cast(c, now = performance.now()) {
      const spec = ULT[c.kind];
      if (!spec) return false;
      const delay = c.kind === 'quake' ? c.delay ?? 0 : 0;
      if (c.age - delay >= spec.life) return true;
      // 같은 사람이 같은 버프를 다시 걸면 앞의 것은 거둔다
      if (c.kind === 'iron' || c.kind === 'angel') for (let i = list.length - 1; i >= 0; i--) { const o = list.items[i]; if (o.kind === c.kind && o.by === c.by && o.to === (c.to ?? '')) list.release(i); }
      const e = list.take();
      e.kind = c.kind; e.x = c.x * 4.8; e.y = c.y * 2.7; e.r = c.r; e.by = c.by ?? ''; e.to = c.to ?? '';
      e.v = VARIANT_LOOK[c.v] ?? null; e.start = now - c.age + delay; e.seed = ++step; e.fired = 0; e.px = e.x; e.py = e.y;
      e.n = delay > 0 ? 1 : 0;   // 대지 강타의 두 번째·세 번째 자리
      if (c.kind === 'rain') { const p = hooks.pos(e.by); if (p) { e.px = p[0]; e.py = p[1]; } if (hooks.mine(e.by) && c.age < 200) hooks.sound('dash'); }
      if (c.age > spec.impact + 400) e.fired = 15;   // 늦게 들어온 사람은 소리·흔들림 없이 남은 것만
      stats.casts++;
      return true;
    },
    draw(ctx, now) {
      if (!list.length) return;
      const d = ultDetail(lite.on, calm.matches);
      ctx.save(); ctx.imageSmoothingEnabled = true;
      for (let i = list.length - 1; i >= 0; i--) {
        const e = list.items[i], spec = ULT[e.kind], age = now - e.start;
        if (age >= spec.life) { list.release(i); continue; }
        if (age < 0) continue;
        draw[e.kind](ctx, e, age, d, e.v ? e.v.main : spec.main, e.v ? e.v.sub : spec.sub);
        // 타격 순간의 충격파 링(버프는 대상의 발밑, 나머지는 시전 자리)
        const since = age - spec.impact;
        if (since >= 0 && since < RING_MS && STRIP?.naturalWidth) {
          const size = Math.max(90, Math.min(220, e.r * 2.2)), buff = e.kind === 'iron' || e.kind === 'angel';
          ctx.save(); ctx.imageSmoothingEnabled = false; ctx.globalAlpha = .9;
          ctx.drawImage(STRIP, Math.floor(since / RING_MS * 4) * 128, 0, 128, 128, (buff ? e.px : e.x) - size / 2, (buff ? e.py : e.y) - size * .78, size, size);
          ctx.restore();
        }
      }
      ctx.restore();
    },
    clear() { list.clear(); },
  };
}

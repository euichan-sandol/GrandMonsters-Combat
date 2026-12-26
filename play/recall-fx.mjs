// 마을 귀환 마법진(이미지 없이 코드로). 진행률 0~40% 링 펼침 → 40~80% 안쪽 링 수축·빛 입자 → 80~100% 빛기둥,
// 도착하면 분수대에 잔상, 취소되면 흩어진다. 같은 구역 사람 모두에게 보인다. 저사양 모드는 입자 수만 줄인다.
export const ARRIVE_MS = 2000, SCATTER_MS = 450;
const W = 96, H = 144, FX = 48, FY = 124, R = 27, FLAT = 0.42;
const TEAL = '#5ff2d6', GOLD = '#ffd76a';
export const particleCount = lite => lite ? 6 : 18;
const clamp = v => Math.max(0, Math.min(1, v));
// 13번 시트의 4프레임 띠(128px×4). 못 받으면 코드 연출만 보인다(새 모듈로 빼면 재시작 전 서버에서 import 가 깨진다)
const STRIP = typeof Image === 'undefined' ? null : Object.assign(new Image(), { src: '/pack2-v1/vfx/recall.png' });

// 진행률(0~1)에서 그릴 값을 뽑는다. 값은 모두 0~1 (inner 는 안쪽 링 반지름 비율)
export function recallStage(progress) {
  const p = clamp(progress);
  const open = clamp(p / 0.4), gather = clamp((p - 0.4) / 0.4), burst = clamp((p - 0.8) / 0.2);
  return {
    stage: p < 0.4 ? 'ring' : p < 0.8 ? 'gather' : 'pillar',
    ring: 1 - (1 - open) ** 3,
    inner: p < 0.4 ? 0 : 0.75 - 0.5 * gather,
    rise: p < 0.4 ? 0 : gather,
    pillar: p < 0.8 ? 0 : Math.min(1, burst * 2.5),
    fade: p < 0.95 ? 1 : 1 - (p - 0.95) / 0.05 * 0.35,
  };
}

function ring(g, r, alpha, color, width, turn, dashes) {
  if (r <= 0 || alpha <= 0) return;
  g.globalAlpha = alpha; g.strokeStyle = color; g.lineWidth = width;
  const step = Math.PI * 2 / dashes;
  for (let i = 0; i < dashes; i++) {
    g.beginPath(); g.ellipse(FX, FY, r, r * FLAT, 0, turn + i * step, turn + i * step + step * 0.72); g.stroke();
  }
}
function runes(g, r, alpha, turn) {
  g.globalAlpha = alpha; g.fillStyle = GOLD;
  for (let i = 0; i < 6; i++) {
    const a = turn + i * Math.PI / 3;
    g.fillRect(Math.round(FX + Math.cos(a) * r) - 1, Math.round(FY + Math.sin(a) * r * FLAT) - 1, 3, 3);
  }
}
function pillar(g, strength, alpha, height) {
  if (strength <= 0 || alpha <= 0) return;
  const half = 7 + 11 * strength, top = FY - height * strength;
  const fill = g.createLinearGradient(0, top, 0, FY);
  fill.addColorStop(0, 'rgba(255,240,180,0)'); fill.addColorStop(0.55, 'rgba(160,255,230,.7)'); fill.addColorStop(1, 'rgba(255,224,130,.9)');
  g.globalAlpha = alpha * 0.8; g.fillStyle = fill; g.fillRect(FX - half, top, half * 2, FY - top);
  g.globalAlpha = alpha * 0.9; g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(FX - 3, top + 12, 6, Math.max(0, FY - top - 12));
}
// 마법진 중심이 (FX, FY) 에 오게 96px 로 찍는다. 그렸으면 true
function beam(g, i, alpha) {
  if (!STRIP?.naturalWidth || alpha <= 0) return false;
  g.globalAlpha = Math.min(1, alpha); g.imageSmoothingEnabled = false;
  g.drawImage(STRIP, i * 128, 0, 128, 128, FX - 48, FY - 84, 96, 96);
  return true;
}
function motes(g, count, time, alpha, reach) {
  for (let i = 0; i < count; i++) {
    const t = (time / 900 + i * 0.618) % 1, a = i * 2.4;
    g.globalAlpha = alpha * (1 - t);
    g.fillStyle = i % 2 ? GOLD : TEAL;
    const size = i % 3 ? 2 : 3;
    g.fillRect(Math.round(FX + Math.cos(a) * (R - 6) * (1 - t * 0.4)), Math.round(FY + Math.sin(a) * (R - 6) * FLAT - t * reach), size, size);
  }
}

export function createRecallFx(world, { lite = () => false, castMs = 2500 } = {}) {
  const live = new Map();   // 캐릭터 id → { mode, t0, x, y, at, floor, front }
  let frame = 0;
  function layer(front) {
    const c = document.createElement('canvas');
    c.className = 'recall-fx ' + (front ? 'front' : 'floor');
    c.width = W * 2; c.height = H * 2; c.setAttribute('aria-hidden', 'true');
    c.getContext('2d').scale(2, 2);
    return c;
  }
  function place(e) {
    for (const [c, dz] of [[e.floor, -1], [e.front, 1]]) {
      if (!c.isConnected) world.append(c);
      c.style.left = e.x + '%'; c.style.top = e.y + '%';
      c.style.zIndex = Math.round(e.y * 10) + dz;
    }
  }
  function drop(id) { const e = live.get(id); if (!e) return; e.floor.remove(); e.front.remove(); live.delete(id); }
  function draw(id, e, now) {
    const age = now - e.t0, low = lite(), n = particleCount(low);
    const floor = e.floor.getContext('2d'), front = e.front.getContext('2d');
    floor.clearRect(0, 0, W, H); front.clearRect(0, 0, W, H);
    const turn = now / 700;
    if (e.mode === 'cast') {
      const s = recallStage(age / castMs);
      e.at = age / castMs;
      ring(floor, R * s.ring, 0.95 * s.fade, TEAL, 2.5, turn, 8);
      ring(floor, (R - 5) * s.ring, 0.85 * s.fade, GOLD, 1.5, -turn * 1.4, 5);
      runes(floor, (R - 2) * s.ring, s.ring * s.fade, turn * 0.6);
      if (s.inner) ring(floor, R * s.inner, 0.9, GOLD, 2, turn * 2, 3);
      if (s.rise) motes(front, n, now, s.rise * s.fade, 44 + 18 * s.rise);
      if (!beam(front, s.stage === 'ring' ? 0 : s.stage === 'gather' ? 1 : 2, s.ring * s.fade * 0.9)) pillar(front, s.pillar, 0.85 * s.fade, 112);
      return true;
    }
    if (e.mode === 'arrive') {
      const t = age / ARRIVE_MS;
      if (t >= 1) return false;
      ring(floor, R * (0.7 + 0.3 * t), 1 - t, TEAL, 2.5, turn, 8);
      ring(floor, R * 0.5 * (1 - t), 1 - t, GOLD, 2, -turn, 5);
      if (!beam(front, t < 0.35 ? 2 : 3, 1 - t)) pillar(front, 1 - t * 0.4, (1 - t) * 0.8, 112);
      motes(front, n, now, 1 - t, 56);
      return true;
    }
    const t = age / SCATTER_MS;   // 취소: 조각난 링이 바깥으로 흩어진다
    if (t >= 1) return false;
    beam(front, 3, 1 - t);
    const size = R * recallStage(e.at ?? 0).ring;
    ring(floor, size + 14 * t, 1 - t, TEAL, 2.5 * (1 - t) + 0.5, turn + t * 2, 8);
    for (let i = 0; i < n; i++) {
      const a = i * 2.4, d = size + 26 * t;
      front.globalAlpha = 1 - t; front.fillStyle = i % 2 ? GOLD : TEAL;
      front.fillRect(Math.round(FX + Math.cos(a) * d), Math.round(FY + Math.sin(a) * d * FLAT - 10 * t), 2, 2);
    }
    return true;
  }
  function tick(now) {
    frame = 0;
    for (const [id, e] of live) {
      if (!e.floor.isConnected || !e.front.isConnected) place(e);
      if (!draw(id, e, now)) drop(id);
    }
    if (live.size) frame = requestAnimationFrame(tick);
  }
  return {
    // players: 화면에 있는 사람들 { id, x, y, recall?(시전한 ms), arrive?(도착 뒤 ms) }
    sync(players) {
      const now = performance.now(), here = new Set();
      for (const p of players) {
        here.add(p.id);
        let e = live.get(p.id);
        const mode = p.recall !== undefined ? 'cast' : p.arrive !== undefined ? 'arrive' : null;
        if (!mode) {
          if (e?.mode === 'cast') { e.mode = 'scatter'; e.t0 = now; }
          if (e) { e.x = p.x; e.y = p.y; }
          continue;
        }
        if (!e) live.set(p.id, e = { floor: layer(false), front: layer(true), mode: null });
        const t0 = now - (mode === 'cast' ? p.recall : p.arrive);
        // 시전 시각은 요청 지연만큼 흔들리므로 크게 어긋날 때만 맞춘다
        if (e.mode !== mode || Math.abs(e.t0 - t0) > 250) { e.mode = mode; e.t0 = t0; }
        e.x = p.x; e.y = p.y;
        place(e);
      }
      for (const [id, e] of live) if (!here.has(id) && e.mode !== 'arrive') drop(id);
      if (live.size && !frame) frame = requestAnimationFrame(tick);
    },
    clear() { for (const id of [...live.keys()]) drop(id); },
    modes: () => [...live].map(([id, e]) => [id, e.mode]),
  };
}

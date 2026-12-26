// 전투 이펙트 층: 투사체, 파편, 충격파, 잔상, 폭발. 480x270 논리 좌표의 캔버스 한 장에 그린다.
export const MAX_PARTICLES = 120;
import { MELEE, meleeReach } from '/balance.mjs';
const BODY = 12;   // 발 좌표에서 몸 가운데까지의 높이
const ANGLE = { down: 90, 'down-right': 45, right: 0, 'up-right': -45, up: -90 };

export function createFx(calm) {
  const canvas = document.createElement('canvas');
  canvas.id = 'fx'; canvas.width = 480; canvas.height = 270;
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  const shots = new Map(), blasts = new Map(), parts = [], rings = [], swings = [];
  let images = {}, last = performance.now(), dirty = false;
  const stats = { peak: 0, shots: 0, blasts: 0, rings: 0, swings: 0, puffs: 0 };

  function spark(x, y, angle, speed, life, size, color, delay = 0) {
    if (parts.length >= MAX_PARTICLES) parts.shift();
    parts.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, born: performance.now() + delay, life, size, color });
    stats.peak = Math.max(stats.peak, parts.length);
  }
  const pick = a => a[Math.random() * a.length | 0];

  // 장애물에 닿은 자리: 화살은 나뭇조각, 마법구는 작은 퍼짐. (폭발 스킬은 서버의 폭발이 그려진다)
  function puff(s) {
    const x = s.x + s.ux * s.wall, y = s.y + s.uy * s.wall - BODY, back = Math.atan2(-s.uy, -s.ux);
    stats.puffs++;
    if (s.kind === 'arrow') {
      if (!calm.matches) for (let i = 0; i < 5; i++) spark(x, y, back + Math.random() * 1.8 - 0.9, 0.03 + Math.random() * 0.05, 240, 2, pick(['#c98b4a', '#e8d3a0', '#7a5a3a']));
    } else if (!s.explode) {
      rings.push({ x, y, start: performance.now(), rgb: '200,150,255' });
      if (!calm.matches) for (let i = 0; i < 12; i++) spark(x, y, i / 12 * 6.28, 0.025 + Math.random() * 0.035, 280, 2, pick(['#c58bff', '#9b5cff', '#fff']));
    }
  }

  function drawShot(s, t) {
    const d = (t - s.start) * s.speed, limit = Math.min(s.end ?? s.range, s.wall ?? Infinity);
    if (d >= limit && !s.puffed && s.wall !== null && limit === s.wall && (s.end === null || s.blocked)) { s.puffed = true; puff(s); }
    if (d < 0 || d >= limit) return;
    const x = s.x + s.ux * d, y = s.y + s.uy * d - BODY, skill = s.type === 'skill';
    if (s.kind === 'arrow' && skill) {
      const tail = Math.min(26, d), g = ctx.createLinearGradient(x, y, x - s.ux * tail, y - s.uy * tail);
      g.addColorStop(0, 'rgba(220,255,220,.9)'); g.addColorStop(1, 'rgba(120,230,140,0)');
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = g; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - s.ux * tail, y - s.uy * tail); ctx.stroke(); ctx.restore();
    }
    if (s.kind === 'orb' && !calm.matches && t - s.sparked > (skill ? 25 : 70)) {
      s.sparked = t;
      spark(x + Math.random() * 6 - 3, y + Math.random() * 6 - 3, Math.random() * 6.28, 0.012, 260, 2, pick(['#c58bff', '#ffd76a', '#9b5cff']));
    }
    const img = images[s.kind], smear = images[s.kind + 'Smear'];
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(s.uy, s.ux));
    if (smear && d < 45) { ctx.globalAlpha = 0.55 * (1 - d / 45); ctx.drawImage(smear, -smear.width, -smear.height / 2); ctx.globalAlpha = 1; }
    if (img) { const k = s.kind === 'orb' && skill ? 1.35 : 1; ctx.drawImage(img, -img.width * k / 2, -img.height * k / 2, img.width * k, img.height * k); }
    ctx.restore();
  }

  function frame(t) {
    const busy = shots.size || blasts.size || parts.length || rings.length || swings.length;
    if (busy || dirty) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = false;
      // 충격파 링: 바닥의 납작한 타원이 커지며 사라진다
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i], p = (t - r.start) / 320;
        if (p >= 1) { rings.splice(i, 1); continue; }
        if (p < 0) continue;
        const rx = 6 + 24 * p;
        ctx.strokeStyle = 'rgba(' + r.rgb + ',' + (1 - p).toFixed(2) + ')'; ctx.lineWidth = 3 - 2 * p;
        ctx.beginPath(); ctx.ellipse(r.x, r.y, rx, rx * 0.4, 0, 0, 6.29); ctx.stroke();
      }
      for (const s of shots.values()) drawShot(s, t);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      // 강타 잔상: 조금씩 늦게 따라오는 노랑/흰 호 세 겹
      for (let i = swings.length - 1; i >= 0; i--) {
        const w = swings[i], p = (t - w.start) / 300;
        if (p >= 1) { swings.splice(i, 1); continue; }
        for (let k = 0; k < 3; k++) {
          const q = Math.min(1, p * 2 - k * 0.18);
          if (q <= 0) continue;
          const half = MELEE.halfAngle * Math.PI / 180, from = w.angle - half, to = from + 2 * half * q;
          ctx.strokeStyle = 'rgba(' + ['255,255,255', '255,230,120', '255,180,60'][k] + ',' + ((1 - p) * (1 - k * 0.25)).toFixed(2) + ')';
          ctx.lineWidth = 6 - k * 1.5;
          ctx.beginPath(); ctx.arc(w.x, w.y, w.radius - k * 3, Math.max(from, to - 1.8), to); ctx.stroke();
        }
      }
      for (const [id, b] of blasts) {
        const p = (t - b.start) / 280;
        if (p >= 1 || calm.matches) continue;
        if (p < 0) continue;
        const r = b.r * (0.45 + 0.55 * p), g = ctx.createRadialGradient(b.x, b.y - BODY, 0, b.x, b.y - BODY, r);
        g.addColorStop(0, 'rgba(255,255,255,' + (0.9 * (1 - p)).toFixed(2) + ')');
        g.addColorStop(0.55, 'rgba(180,110,255,' + (0.7 * (1 - p)).toFixed(2) + ')');
        g.addColorStop(1, 'rgba(120,60,220,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y - BODY, r, 0, 6.29); ctx.fill();
      }
      ctx.restore();
      const dt = Math.min(50, t - last);
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i], age = t - p.born;
        if (age >= p.life) { parts.splice(i, 1); continue; }
        if (age < 0) continue;
        p.x += p.vx * dt; p.y += p.vy * dt;
        ctx.globalAlpha = 1 - age / p.life; ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
      }
      ctx.globalAlpha = 1;
      dirty = Boolean(busy);
    }
    last = t;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  return {
    canvas, stats,
    // 지도 크기에 맞춘다. 좌표는 그대로 논리 px.
    resize(w, h) { canvas.width = w; canvas.height = h; canvas.style.width = w / 4.8 + '%'; canvas.style.height = h / 2.7 + '%'; dirty = true; },
    setImages(i) { images = i; },
    count: () => parts.length,
    // 서버가 보낸 투사체·폭발 목록. 처음 본 때의 나이로 시작 시각을 맞춘다.
    sync(list = [], booms = []) {
      const now = performance.now(), ids = new Set();
      for (const s of list) {
        ids.add(s.id);
        const old = shots.get(s.id);
        if (old) { old.end = s.end; old.blocked = s.blocked; }
        else { shots.set(s.id, { ...s, start: now - (s.age - s.wind), sparked: 0 }); stats.shots++; }
      }
      for (const id of shots.keys()) if (!ids.has(id)) shots.delete(id);
      const live = new Set();
      for (const b of booms) {
        live.add(b.id);
        if (blasts.has(b.id)) continue;
        blasts.set(b.id, { ...b, start: now - b.age });
        if (b.age > 300) continue;
        stats.blasts++;
        rings.push({ x: b.x, y: b.y, start: now, rgb: '210,170,255' }); stats.rings++;
        if (!calm.matches) for (let i = 0; i < 26; i++) spark(b.x, b.y - BODY, i / 26 * 6.28, 0.05 + Math.random() * 0.1, 380, pick([2, 3]), pick(['#fff', '#c58bff', '#ffd76a']));
      }
      for (const id of blasts.keys()) if (!live.has(id)) blasts.delete(id);
    },
    // 피격: 공격 반대 방향으로 튀는 도트 파편, 스킬이면 충격파 링. stop 만큼 멈췄다가 터진다.
    hit(x, y, dx, dy, { heavy, skill, stop }) {
      const base = Math.atan2(dy, dx);
      if (!calm.matches) for (let i = 0; i < (heavy ? 16 : 8); i++)
        spark(x, y - BODY, base + Math.random() * 1.6 - 0.8, 0.04 + Math.random() * 0.1, 260 + Math.random() * 160, pick([2, 3]), pick(['#fff', '#ffe28a', '#c98b4a']), stop);
      if (skill) { rings.push({ x, y, start: performance.now() + stop, rgb: '255,240,190' }); stats.rings++; }
    },
    // 흙먼지 뭉게(발밑)와 머리 위 별: 이동기·피격·몬스터 처치에 쓴다.
    poof(x, y, { dust = 9, stars = 0 } = {}) {
      if (calm.matches) return;
      for (let i = 0; i < dust; i++) spark(x + Math.random() * 14 - 7, y - 2 - Math.random() * 6, -Math.PI * Math.random(), 0.008 + Math.random() * 0.022, 300 + Math.random() * 160, pick([3, 4]), pick(['#f2e6cc', '#d9c49a', '#fff']));
      for (let i = 0; i < stars; i++) spark(x, y - BODY * 2.2, i / stars * 6.28, 0.03, 420, 3, pick(['#ffe24a', '#fff6b0']));
      stats.poofs = (stats.poofs ?? 0) + 1;
    },
    swing(x, y, dir, flip, delay, great) {
      let a = ANGLE[dir] * Math.PI / 180;
      if (flip) a = Math.PI - a;
      swings.push({ x, y: y - BODY, angle: a, radius: meleeReach('skill', great ? 'greatsword' : 'sword') - 3, start: performance.now() + delay });
      stats.swings++;
    },
    clear() { shots.clear(); blasts.clear(); parts.length = rings.length = swings.length = 0; dirty = true; },
  };
}

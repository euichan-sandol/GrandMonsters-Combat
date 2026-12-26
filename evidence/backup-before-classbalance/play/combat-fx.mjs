// 전투 이펙트 층: 투사체, 파편, 충격파, 잔상, 폭발. 480x270 논리 좌표의 캔버스 한 장에 그린다.
export const MAX_PARTICLES = 120;
import { advanceShot } from '/shot-impact.mjs';
import { meleeReach, meleeHalfAngle, whirlRadius, SKILL2 } from '/balance.mjs';
const BODY = 12;   // 발 좌표에서 몸 가운데까지의 높이
const ANGLE = { down: 90, 'down-right': 45, right: 0, 'up-right': -45, up: -90 };

// 이동기 연출 값(시간 ms, 거리 px)
export const DASH_FX = {
  move: { dash: 230, roll: 300 },  // 돌진·구르기 때 캐릭터가 미끄러지는 시간
  brake: { dash: 90, roll: 30, blink: 0 },   // 도착 뒤 내 이동 입력을 잠깐 쉬는 시간
  ease: 'cubic-bezier(.165,.84,.44,1)',      // easeOutQuart: 초반에 치고 나가고 끝에서 감속
  pose: { dash: 460, roll: 480, blink: 460 },
  vanish: 100,                     // 텔레포트 출발 압축 시간
  ghost: { life: 320, alpha: 0.75, dash: 4, roll: 3 },
  color: { dash: '#8fd8ff', roll: '#a6e36b', blink: '#c58bff' },
  lines: 9, circle: 420, pillar: 420,
};
// 캐릭터 자세. face: 1=오른쪽, -1=왼쪽
export function dashPose(kind, face) {
  if (kind === 'blink') return [
    { scale: '.1 .1', opacity: 0 }, { scale: '.1 .1', opacity: 0, offset: .21 },
    { scale: '1.45 1.45', opacity: 1, offset: .5 }, { scale: '.82 .82', offset: .68 }, { scale: '1.12 1.12', offset: .84 },
    { scale: '1 1', opacity: 1 },
  ];
  // 구르기: 한 바퀴를 고르게 돌며 위로 떴다가(translate) 착지하면서 눌린다
  if (kind === 'roll') return [
    { rotate: '0deg', scale: '1 1', translate: '0 0' }, { rotate: 90 * face + 'deg', scale: '.95 .9', translate: '0 -9px', offset: .17 },
    { rotate: 180 * face + 'deg', scale: '.9 .9', translate: '0 -14px', offset: .33 }, { rotate: 270 * face + 'deg', scale: '.95 .9', translate: '0 -8px', offset: .48 },
    { rotate: 360 * face + 'deg', scale: '1.32 .68', translate: '0 0', offset: .63 }, { rotate: 360 * face + 'deg', scale: '.9 1.12', translate: '0 -5px', offset: .8 },
    { rotate: 360 * face + 'deg', scale: '1 1', translate: '0 0' },
  ].map(k => ({ ...k, transformOrigin: '0 55%' }));   // 몸 가운데를 축으로 구른다
  // 돌진: 가로로 늘어남 → 착지에 눌림 → 앞으로 쏠린 채 잠깐 버팀(브레이크)
  return [
    { rotate: '0deg', scale: '1 1' }, { rotate: 18 * face + 'deg', scale: '1.38 .74', offset: .08 },
    { rotate: 16 * face + 'deg', scale: '1.28 .82', offset: .34 }, { rotate: -9 * face + 'deg', scale: '.8 1.2', offset: .5 },
    { rotate: -6 * face + 'deg', scale: '1.2 .8', offset: .6 }, { rotate: -5 * face + 'deg', scale: '1.16 .84', offset: .8 },
    { rotate: '0deg', scale: '1 1' },
  ];
}

const SHOT_LOOK = {
  'elf-longbow': { kind: 'arrow', scale: 1.7, rgb: '77,255,166', tint: '#4dffa6' },
  'flame-staff': { kind: 'orb', scale: 1.7, rgb: '42,212,232', tint: '#2ad4e8' },
};
export function createFx(calm) {
  const canvas = document.createElement('canvas');
  canvas.id = 'fx'; canvas.width = 480; canvas.height = 270;
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  const shots = new Map(), blasts = new Map(), parts = [], rings = [], swings = [];
  const ghosts = [], lines = [], circles = [], pillars = [], stars = [];
  const whirls = [], steps = [], cracks = [], slams = [], frosts = new Map();
  const stuck = [], chips = [], pops = [];
  let targets = [];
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

  // 착탄 연출. (x,y) 는 그려지는 높이의 닿은 자리, target 은 화살이 꽂혀 따라갈 대상.
  function impact(s, x, y, target) {
    const now = performance.now(), back = Math.atan2(-s.uy, -s.ux);
    stats.impacts = (stats.impacts ?? 0) + 1;
    if (s.kind === 'arrow') {
      pops.push({ x, y, born: now, life: 150, r: s.finisher ? 13 : 9, rgb: '225,255,215' });
      if (!calm.matches) {
        for (let i = 0; i < (s.finisher ? 9 : 6); i++) spark(x, y, back + Math.random() * 2.4 - 1.2, 0.05 + Math.random() * 0.07, 220, 2, pick(['#ffffff', '#c9ff9e', '#eaffd8']));
        // 나무·깃털 파편: 튀어 올랐다가 떨어진다
        const n = 2 + (Math.random() < 0.6);
        for (let i = 0; i < n; i++) chips.push({ x, y, vx: Math.cos(back) * (0.02 + Math.random() * 0.04) + Math.random() * 0.04 - 0.02, vy: -0.08 - Math.random() * 0.05, spin: Math.random() * 6.28, born: now, life: 420, color: i ? pick(['#8a5a2e', '#c98b4a']) : '#f4f1e2' });
      }
      if (target && !s.pierce) stuck.push({ s, id: target.id, dx: x - target.x, dy: y - target.y, x, y, born: now, life: 220 });
    } else {
      const blue = s.w === 'flame-staff', big = s.finisher ? 1.36 : 1;
      pops.push({ x, y, born: now, life: s.finisher ? 340 : 260, r: 18 * big, ring: true, wide: s.finisher ? 4 : 2.5, rgb: blue ? '90,220,255' : '190,120,255' });
      if (!calm.matches) for (let i = 0; i < (s.finisher ? 20 : 14); i++) spark(x, y, i / (s.finisher ? 20 : 14) * 6.28 + Math.random() * 0.3, (0.03 + Math.random() * 0.05) * big, 300, pick([2, 3]), pick(blue ? ['#2ad4e8', '#8fe6ff', '#ffffff'] : ['#c58bff', '#9b5cff', '#ffffff']));
      // 폭발하는 구체는 서버 폭발을 기다리지 않고 바로 터뜨린다(같은 번호라 두 번 터지지 않는다)
      if (s.explode && !blasts.has(s.id)) blasts.set(s.id, { id: s.id, x, y: y + BODY, r: s.blast, w: s.w, start: now, predicted: true });
    }
  }
  // 뚫고 지나가는 순간: 초록 바람 조각
  function pierceBurst(s, x, y) {
    stats.pierces = (stats.pierces ?? 0) + 1;
    pops.push({ x, y, born: performance.now(), life: 200, r: 12, ring: true, wide: 2, rgb: '110,255,160' });
    if (!calm.matches) for (let i = 0; i < 9; i++) spark(x, y, Math.atan2(s.uy, s.ux) + Math.random() * 2.2 - 1.1, 0.05 + Math.random() * 0.08, 260, pick([2, 3]), pick(['#7dff9b', '#d8ffe0', '#3fd97a']));
  }
  function drawImpacts(t, dt) {
    ctx.save();
    each(pops, t, (b, p) => {
      if (b.ring) {
        ctx.strokeStyle = 'rgba(' + b.rgb + ',' + (1 - p).toFixed(2) + ')'; ctx.lineWidth = b.wide * (1 - p * 0.6);
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r * (0.3 + 0.7 * Math.sqrt(p)), 0, 6.29); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,' + (0.9 * (1 - p) * (1 - p)).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.5 * (1 - p * 0.5), 0, 6.29); ctx.fill();
    });
    ctx.restore();
    each(stuck, t, (a, p) => {   // 몬스터에 잠깐 꽂힌 화살(촉은 몸속이라 보이지 않는다)
      const now = targets.find(m => m.id === a.id);
      const x = now ? now.x + a.dx : a.x, y = now ? now.y + a.dy : a.y;
      const look = SHOT_LOOK[a.s.w], img = (look && images[a.s.kind + ':' + a.s.w]) || images[a.s.kind];
      if (!img) return;
      const k = (look?.scale ?? 1.15) * (a.s.finisher ? 1.5 : 1), w = img.width * k, h = img.height * k;
      ctx.save(); ctx.globalAlpha = p < 0.6 ? 1 : (1 - p) / 0.4; ctx.translate(x, y);
      ctx.rotate(Math.atan2(a.s.uy, a.s.ux) + (calm.matches ? 0 : Math.sin(p * 30) * 0.12 * (1 - p)));
      ctx.beginPath(); ctx.rect(-w, -h, w + 1, h * 2); ctx.clip();
      ctx.drawImage(img, -w * 0.75, -h / 2, w, h);
      ctx.restore();
    });
    each(chips, t, (c, p) => {
      c.vy += 0.00045 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.spin += 0.02 * dt;
      ctx.save(); ctx.globalAlpha = 1 - p * p; ctx.translate(c.x, c.y); ctx.rotate(c.spin); ctx.fillStyle = c.color; ctx.fillRect(-3, -1, 6, 2); ctx.restore();
    });
  }
  function drawShot(s, t) {
    if (s.done) return;
    let d = (t - s.start) * s.speed;
    const limit = Math.min(s.end ?? s.range, s.wall ?? Infinity);
    if (d >= 0) {
      const from = s.travelled ?? 0, to = Math.min(d, limit);
      const hit = advanceShot(s, from, to + 0.001, targets);
      s.travelled = to;
      for (const h of hit.passed) pierceBurst(s, s.x + s.ux * Math.max(h.at, from), s.y + s.uy * Math.max(h.at, from) - BODY);
      // 화면에서 먼저 닿았거나, 서버가 알려 준 착탄 지점(벽·최대 거리 제외)에 도착
      const served = !s.pierce && !hit.stop && s.end !== null && d >= limit && !s.blocked && s.end < s.range - 0.5 && s.end !== s.wall;
      if (!s.pierce && (hit.stop || served)) {
        const at = hit.stop ? hit.stop.at : s.end;
        s.done = true;
        impact(s, s.x + s.ux * at, s.y + s.uy * at - BODY, hit.stop?.target ?? nearestTarget(s.x + s.ux * at, s.y + s.uy * at));
        return;
      }
    }
    if (d >= limit && !s.puffed && s.wall !== null && limit === s.wall && (s.end === null || s.blocked)) { s.puffed = true; puff(s); }
    if (d < 0 || d >= limit) return;
    const x = s.x + s.ux * d, y = s.y + s.uy * d - BODY, skill = s.type === 'skill' || s.type === 'skill2';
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
    const upgraded = SHOT_LOOK[s.w];
    const img = (upgraded && images[s.kind + ':' + s.w]) || images[s.kind], smear = images[s.kind + 'Smear'];
    if (upgraded) {
      const tail = Math.min(30, d), g = ctx.createLinearGradient(x, y, x - s.ux * tail, y - s.uy * tail);
      g.addColorStop(0, 'rgba(' + upgraded.rgb + ',.95)'); g.addColorStop(1, 'rgba(' + upgraded.rgb + ',0)');
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = g; ctx.lineWidth = s.kind === 'orb' ? 9 : 4;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - s.ux * tail, y - s.uy * tail); ctx.stroke(); ctx.restore();
    }
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(s.uy, s.ux));
    if (smear && d < 45) { ctx.globalAlpha = 0.55 * (1 - d / 45); ctx.drawImage(smear, -smear.width, -smear.height / 2); ctx.globalAlpha = 1; }
    if (s.finisher) {   // 피니시 탄: 더 굵은 빛줄기
      const glow = s.kind === 'arrow' ? '120,255,150' : '200,140,255';
      ctx.fillStyle = 'rgba(' + (upgraded?.rgb ?? glow) + ',.55)'; ctx.beginPath(); ctx.ellipse(0, 0, s.kind === 'arrow' ? 15 : 10, s.kind === 'arrow' ? 5 : 10, 0, 0, 6.29); ctx.fill();
    }
    if (img) { const k = (s.kind === 'orb' && skill ? 1.35 : 1) * (upgraded?.scale ?? 1.15) * (s.finisher ? 1.5 : 1); ctx.drawImage(img, -img.width * k / 2, -img.height * k / 2, img.width * k, img.height * k); }
    ctx.restore();
  }

  const nearestTarget = (x, y) => targets.find(m => Math.hypot(m.x - x, m.y - y) <= (m.r ?? 13) + 2) ?? null;
  // 수명이 남은 것만 남기고 진행률 0~1 을 넘긴다
  function each(list, t, draw) {
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i], p = (t - e.born) / e.life;
      if (p >= 1) list.splice(i, 1); else if (p >= 0) draw(e, p);
    }
  }
  function drawDashFx(t) {
    each(ghosts, t, (g, p) => {
      if (g.squash) {   // 텔레포트 출발: 발을 붙인 채 세로로 눌리며 사라진다
        const sx = 1 + p * 0.5, sy = 1 - p * 0.95;
        ctx.globalAlpha = 1 - p * 0.6;
        ctx.drawImage(g.img, g.x - g.w * sx / 2, g.y - g.foot * sy, g.w * sx, g.h * sy);
        return;
      }
      ctx.globalAlpha = DASH_FX.ghost.alpha * (1 - p);
      ctx.drawImage(g.img, g.x - g.w / 2, g.y - g.foot, g.w, g.h);
    });
    ctx.globalAlpha = 1;
    each(lines, t, (l, p) => {
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.85 * (1 - p)).toFixed(2) + ')'; ctx.lineWidth = 1.5;
      const x = l.x + l.ux * l.len * p, y = l.y + l.uy * l.len * p;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + l.ux * l.len * (1 - p * 0.6), y + l.uy * l.len * (1 - p * 0.6)); ctx.stroke();
    });
    // 마법진: 납작한 이중 원 + 도는 별 여섯 개. from → to 반지름
    each(circles, t, (c, p) => {
      const r = c.from + (c.to - c.from) * p, a = 1 - p * p;
      ctx.strokeStyle = 'rgba(197,139,255,' + a.toFixed(2) + ')'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(c.x, c.y, r, r * 0.42, 0, 0, 6.29); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(c.x, c.y, r * 0.66, r * 0.28, 0, 0, 6.29); ctx.stroke();
      ctx.fillStyle = 'rgba(255,240,170,' + a.toFixed(2) + ')';
      for (let i = 0; i < 6; i++) { const q = i * 1.047 + p * 3; ctx.fillRect(c.x + Math.cos(q) * r - 1.5, c.y + Math.sin(q) * r * 0.42 - 1.5, 3, 3); }
    });
    each(pillars, t, (b, p) => {
      const w = 22 * (1 - p * 0.7), g = ctx.createLinearGradient(b.x, b.y, b.x, b.y - 56);
      g.addColorStop(0, 'rgba(235,215,255,' + (0.95 * (1 - p)).toFixed(2) + ')'); g.addColorStop(1, 'rgba(150,90,255,0)');
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.fillRect(b.x - w / 2, b.y - 56, w, 58); ctx.restore();
    });
  }
  // 지금 캐릭터 그림을 색 입힌 복사본으로
  function tinted(source, color) {
    const c = document.createElement('canvas');
    c.width = source.naturalWidth || source.width; c.height = source.naturalHeight || source.height;
    if (!c.width || !c.height) return null;
    const g = c.getContext('2d'); g.drawImage(source, 0, 0);
    g.globalCompositeOperation = 'source-atop'; g.globalAlpha = 0.6; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  // 바닥에 남는 것: 발걸음 먼지, 회오리 자국, 서리 마법진
  function drawGround(t) {
    each(cracks, t, (c, p) => {
      const a = p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4;
      for (const [rgb, width] of [['255,150,40', 4], ['70,40,25', 1.8]]) {
        ctx.strokeStyle = 'rgba(' + rgb + ',' + (a * (width > 2 ? 0.7 * (1 - p) : 0.9)).toFixed(2) + ')'; ctx.lineWidth = width;
        for (const line of c.lines) { ctx.beginPath(); ctx.moveTo(c.x, c.y); for (const [x, y] of line) ctx.lineTo(x, y); ctx.stroke(); }
      }
    });
    each(steps, t, (d, p) => {
      ctx.fillStyle = 'rgba(232,218,186,' + (0.5 * (1 - p)).toFixed(2) + ')';
      for (const [ox, oy, r] of d.puffs) { ctx.beginPath(); ctx.ellipse(d.x + ox * (1 + p), d.y + oy - p * 3, r * (1 + p * 0.6), r * 0.7 * (1 + p * 0.6), 0, 0, 6.29); ctx.fill(); }
    });
    for (const f of frosts.values()) {
      const age = t - f.start;
      if (age < 0 || age > f.life) continue;
      const fade = Math.min(1, age / 150) * Math.min(1, (f.life - age) / 350), blue = f.w === 'flame-staff';
      const rgb = blue ? '70,190,255' : '170,225,255', ry = f.r * 0.7;
      ctx.fillStyle = 'rgba(' + rgb + ',' + (0.22 * fade).toFixed(2) + ')';
      ctx.beginPath(); ctx.ellipse(f.x, f.y, f.r, ry, 0, 0, 6.29); ctx.fill();
      ctx.strokeStyle = 'rgba(' + rgb + ',' + (0.95 * fade).toFixed(2) + ')'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(f.x, f.y, f.r, ry, 0, 0, 6.29); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(f.x, f.y, f.r * 0.6, ry * 0.6, 0, 0, 6.29); ctx.stroke();
      // 천천히 도는 눈 결정
      const spin = calm.matches ? 0 : age / 900;
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 6; i++) {
        const a = spin + i * 1.047, x = f.x + Math.cos(a) * f.r * 0.8, y = f.y + Math.sin(a) * ry * 0.8;
        ctx.beginPath();
        for (let k = 0; k < 3; k++) { const q = k * 1.047; ctx.moveTo(x - Math.cos(q) * 4, y - Math.sin(q) * 4); ctx.lineTo(x + Math.cos(q) * 4, y + Math.sin(q) * 4); }
        ctx.stroke();
      }
      if (!calm.matches && t - f.sparked > (blue ? 45 : 90)) {
        f.sparked = t;
        const a = Math.random() * 6.28, q = Math.sqrt(Math.random());
        spark(f.x + Math.cos(a) * f.r * q, f.y + Math.sin(a) * ry * q, -Math.PI / 2, blue ? 0.03 : 0.014, blue ? 460 : 340, pick(blue ? [3, 4] : [2, 3]), pick(blue ? ['#2aa8ff', '#8fe6ff', '#fff'] : ['#fff', '#cdeeff']));
      }
    }
    each(whirls, t, (w, p) => {
      const sweep = Math.min(1, p * 3), ry = 0.65;
      ctx.save(); ctx.translate(w.x, w.y); ctx.scale(1, ry);
      // 바닥에 남는 참격 흔적
      ctx.strokeStyle = 'rgba(' + w.mark + ',' + (0.55 * (1 - p)).toFixed(2) + ')'; ctx.lineWidth = w.wide * 0.35;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, 0, w.r * (0.55 + i * 0.2), i * 2.1, i * 2.1 + 4.4 * sweep); ctx.stroke(); }
      // 한 바퀴 휘두르는 칼바람
      if (p < 0.55) {
        ctx.globalCompositeOperation = 'lighter';
        const head = sweep * 6.6 - 1.57;
        for (let k = 0; k < 3; k++) {
          ctx.strokeStyle = 'rgba(' + w.colors[k] + ',' + ((1 - p / 0.55) * (1 - k * 0.2)).toFixed(2) + ')';
          ctx.lineWidth = w.wide * (1 - k * 0.25);
          ctx.beginPath(); ctx.arc(0, 0, w.r - w.wide / 2 - k * w.wide * 0.6, head - 3.6 + k * 0.3, head); ctx.stroke();
        }
      }
      ctx.restore();
    });
  }
  // 3타 내려찍기: 머리 위에서 앞 바닥까지 떨어지는 황금빛 세로 궤적
  function drawSlams(t) {
    each(slams, t, (s, p) => {
      const sweep = Math.min(1, p * 2.6), from = -Math.PI * 0.62, to = from + (Math.PI * 0.95) * sweep;
      ctx.save(); ctx.translate(s.x, s.y); ctx.scale(s.side, 1); ctx.globalCompositeOperation = 'lighter';
      ['255,244,180', '255,176,46', '232,96,16'].forEach((rgb, k) => {
        ctx.strokeStyle = 'rgba(' + rgb + ',' + ((1 - p * p) * (1 - k * 0.15)).toFixed(2) + ')';
        ctx.lineWidth = s.wide * (1 - k * 0.22);
        ctx.beginPath(); ctx.ellipse(0, 0, s.r * s.narrow - k * s.wide * 0.55 * s.narrow, s.r - k * s.wide * 0.55, 0, from, to); ctx.stroke();
      });
      ctx.restore();
    });
  }
  function frame(t) {
    const busy = stuck.length || chips.length || pops.length || slams.length || cracks.length || whirls.length || steps.length || frosts.size || shots.size || blasts.size || parts.length || rings.length || swings.length || ghosts.length || lines.length || circles.length || pillars.length || stars.length;
    if (busy || dirty) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = false;
      drawGround(t);
      drawDashFx(t);
      drawSlams(t);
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
      drawImpacts(t, Math.max(0, Math.min(50, t - last)));
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      // 강타 잔상: 조금씩 늦게 따라오는 노랑/흰 호 세 겹
      for (let i = swings.length - 1; i >= 0; i--) {
        const w = swings[i], p = (t - w.start) / w.life;
        if (p >= 1) { swings.splice(i, 1); continue; }
        for (let k = 0; k < 3; k++) {
          const q = Math.min(1, p * 2 - k * 0.18);
          if (q <= 0) continue;
          const half = w.half * Math.PI / 180, from = w.angle - half, to = from + 2 * half * q;
          ctx.strokeStyle = 'rgba(' + w.colors[k] + ',' + ((1 - p) * (1 - k * 0.25)).toFixed(2) + ')';
          ctx.lineWidth = w.wide * (1 - k * 0.25);
          ctx.beginPath(); ctx.arc(w.x, w.y, w.radius - w.wide / 2 - k * w.wide * 0.55, Math.max(from, to - w.half * 0.035), to); ctx.stroke();
        }
      }
      for (const [id, b] of blasts) {
        const p = (t - b.start) / 280;
        if (p >= 1 || calm.matches) continue;
        if (p < 0) continue;
        const rgb = SHOT_LOOK[b.w]?.rgb ?? '180,110,255';
        const r = b.r * (0.45 + 0.55 * p), g = ctx.createRadialGradient(b.x, b.y - BODY, 0, b.x, b.y - BODY, r);
        g.addColorStop(0, 'rgba(255,255,255,' + (0.9 * (1 - p)).toFixed(2) + ')');
        g.addColorStop(0.55, 'rgba(' + rgb + ',' + (0.7 * (1 - p)).toFixed(2) + ')');
        g.addColorStop(1, 'rgba(' + rgb + ',0)');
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
      // 네 갈래 별: 커졌다 줄며 사라진다
      each(stars, t, (s, p) => {
        const r = s.size * Math.sin(Math.PI * Math.min(1, p * 0.85 + 0.15)), w = r * 0.22;
        ctx.globalAlpha = 1 - p * p; ctx.fillStyle = p < 0.4 ? '#fff' : '#ffe24a';
        ctx.beginPath(); ctx.moveTo(s.x, s.y - r); ctx.lineTo(s.x + w, s.y - w); ctx.lineTo(s.x + r, s.y); ctx.lineTo(s.x + w, s.y + w);
        ctx.lineTo(s.x, s.y + r); ctx.lineTo(s.x - w, s.y + w); ctx.lineTo(s.x - r, s.y); ctx.lineTo(s.x - w, s.y - w); ctx.fill();
      });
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
    setImages(i) {
      images = i;
      for (const [w, look] of Object.entries(SHOT_LOOK)) {
        const source = i[look.kind];
        if (source) images[look.kind + ':' + w] = tinted(source, look.tint);
      }
    },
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
      for (const [id, b] of blasts) if (!live.has(id) && !(b.predicted && now - b.start < 500)) blasts.delete(id);
    },
    // 피격: 공격 반대 방향으로 튀는 도트 파편, 스킬이면 충격파 링. stop 만큼 멈췄다가 터진다.
    hit(x, y, dx, dy, { heavy, skill, stop }) {
      const base = Math.atan2(dy, dx);
      if (!calm.matches) for (let i = 0; i < (heavy ? 16 : 8); i++)
        spark(x, y - BODY, base + Math.random() * 1.6 - 0.8, 0.04 + Math.random() * 0.1, 260 + Math.random() * 160, pick([2, 3]), pick(['#fff', '#ffe28a', '#c98b4a']), stop);
      if (skill) { rings.push({ x, y, start: performance.now() + stop, rgb: '255,240,190' }); stats.rings++; }
    },
    // 치명타: 노랑·흰 별 모양 스파크가 사방으로 터진다
    crit(x, y, stop = 0) {
      stats.crits = (stats.crits ?? 0) + 1;
      if (calm.matches) return;
      const now = performance.now() + stop;
      stars.push({ x, y: y - BODY, born: now, life: 220, size: 16 });
      for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + 0.4; stars.push({ x: x + Math.cos(a) * 14, y: y - BODY + Math.sin(a) * 10, born: now + 30 + i * 12, life: 220, size: 6 }); }
      for (let i = 0; i < 14; i++) spark(x, y - BODY, i / 14 * 6.28, 0.07 + Math.random() * 0.08, 300, pick([2, 3]), pick(['#fff', '#ffe24a', '#ffb02e']), stop);
    },
    // 흙먼지 뭉게(발밑)와 머리 위 별: 이동기·피격·몬스터 처치에 쓴다.
    poof(x, y, { dust = 9, stars = 0 } = {}) {
      if (calm.matches) return;
      for (let i = 0; i < dust; i++) spark(x + Math.random() * 14 - 7, y - 2 - Math.random() * 6, -Math.PI * Math.random(), 0.008 + Math.random() * 0.022, 300 + Math.random() * 160, pick([3, 4]), pick(['#f2e6cc', '#d9c49a', '#fff']));
      for (let i = 0; i < stars; i++) spark(x, y - BODY * 2.2, i / stars * 6.28, 0.03, 420, 3, pick(['#ffe24a', '#fff6b0']));
      stats.poofs = (stats.poofs ?? 0) + 1;
    },
    // 맞을 수 있는 몬스터의 지금 위치(논리 px)
    targets(list) { targets = list; },
    // 평타 3타. 방향 (ux,uy), delay 뒤가 타격 순간
    finisher(x, y, ux, uy, kind, weapon, delay) {
      const born = performance.now() + Math.max(0, delay - 70);
      stats.finishers = (stats.finishers ?? 0) + 1;
      if (kind === 'human') {
        const great = weapon === 'greatsword', r = meleeReach('attack', weapon) + 6;
        const side = ux < -0.01 ? -1 : 1, narrow = Math.abs(ux) < 0.1 ? 0.45 : 0.85;
        slams.push({ x, y: y - BODY - 2, side, narrow, r, wide: great ? 15 : 10, born, life: great ? 380 : 320 });
        const cx = x + ux * r * 0.8, cy = y + uy * r * 0.55;
        const lines = Array.from({ length: 7 }, (_, i) => {
          const a = i / 7 * 6.28 + Math.random() * 0.5, len = (great ? 22 : 15) + Math.random() * 8;
          return [0.5, 1].map(q => [cx + Math.cos(a + (Math.random() - 0.5) * 0.6) * len * q, cy + Math.sin(a + (Math.random() - 0.5) * 0.6) * len * q * 0.5]);
        });
        cracks.push({ x: cx, y: cy, lines, born: born + 70, life: 1100 });
        rings.push({ x: cx, y: cy, start: born + 70, rgb: '255,196,80' });
        if (!calm.matches) for (let i = 0; i < 18; i++) spark(cx, cy - 2, -Math.PI * Math.random(), 0.03 + Math.random() * 0.07, 360, pick([2, 3]), pick(['#fff3b0', '#ffb02e', '#d9c49a']), delay);
      } else if (kind === 'elf') {
        for (let i = 0; i < 3; i++) rings.push({ x: x + ux * i * 12, y: y - BODY + uy * i * 12, start: born + i * 70, rgb: i % 2 ? '190,255,200' : '77,255,140' });
      } else {
        circles.push({ x, y, from: 6, to: 30, born: born - 100, life: 420 });
      }
    },
    // 30 HIT 이상: 맞은 자리에 반짝임
    sparkle(x, y, stop = 0) {
      if (calm.matches) return;
      const now = performance.now() + stop;
      for (let i = 0; i < 3; i++) stars.push({ x: x + Math.random() * 30 - 15, y: y - BODY + Math.random() * 20 - 14, born: now + i * 45, life: 240, size: 6 });
    },
    // 걸을 때 발밑 먼지
    step(x, y) {
      if (steps.length > 40) steps.shift();
      const r = () => Math.random() * 2;
      steps.push({ x, y: y - 1, born: performance.now(), life: 380, puffs: [[-4 - r(), 0, 2.4], [3 + r(), 1, 2], [r() - 1, 2, 1.6]] });
    },
    // 회오리 베기. 대검은 더 크고 묵직한 황금빛
    whirl(x, y, weapon, delay) {
      const great = weapon === 'greatsword', born = performance.now() + Math.max(0, delay - 60);
      const r = whirlRadius(weapon);
      whirls.push({ x, y: y - 4, r, born, life: great ? 1000 : 800, wide: great ? 14 : 9, mark: great ? '255,190,60' : '225,240,255',
        colors: great ? ['255,243,176', '255,176,46', '226,98,12'] : weapon === 'iron-sword' ? ['255,255,255', '168,212,255', '63,134,224'] : ['255,255,255', '220,236,250', '143,168,200'] });
      rings.push({ x, y, start: born + 80, rgb: great ? '255,210,90' : '235,245,255' });
      if (!calm.matches) for (let i = 0; i < (great ? 26 : 16); i++) { const a = i / (great ? 26 : 16) * 6.28; spark(x + Math.cos(a) * r * 0.7, y - 4 + Math.sin(a) * r * 0.45, a + 1.3, 0.05 + Math.random() * 0.05, 360, pick([2, 3]), pick(great ? ['#fff3b0', '#ffb02e', '#fff'] : ['#fff', '#cfe4ff', '#d9c49a']), delay); }
      stats.whirls = (stats.whirls ?? 0) + 1;
    },
    // 활·지팡이의 2번째 스킬을 쓰는 순간
    cast(x, y, kind, weapon, delay) {
      const start = performance.now() + Math.max(0, delay);
      if (kind === 'elf') {
        const wind = weapon === 'elf-longbow';
        rings.push({ x, y: y - BODY, start, rgb: wind ? '77,255,166' : '220,255,200' });
        if (wind) rings.push({ x, y: y - BODY, start: start + 90, rgb: '170,255,210' });
      } else circles.push({ x, y, from: 6, to: 26, born: start - 120, life: 380 });
    },
    // 서버가 보낸 서리 장판 목록
    fields(list = []) {
      const now = performance.now(), ids = new Set();
      for (const f of list) {
        ids.add(f.id);
        if (!frosts.has(f.id)) frosts.set(f.id, { ...f, start: now - f.age + 160, life: SKILL2.skeleton.durationMs, sparked: 0 });
      }
      for (const id of frosts.keys()) if (!ids.has(id)) { frosts.delete(id); dirty = true; }
    },
    // 이동기: from → to. sprite 는 리그 캔버스(96×72) 또는 그림. 동작 줄이기 설정이면 잔상과 마법진만.
    dash(kind, from, to, sprite) {
      const now = performance.now(), [fx0, fy0] = from, [tx, ty] = to;
      const rig = sprite?.tagName === 'CANVAS', img = sprite && tinted(sprite, DASH_FX.color[kind]);
      const size = rig ? { w: 90, h: 81, foot: 52.9 } : { w: 27, h: 27, foot: 27 };
      const dist = Math.hypot(tx - fx0, ty - fy0) || 1, ux = (tx - fx0) / dist, uy = (ty - fy0) / dist;
      const ghost = (x, y, delay, extra) => img && ghosts.push({ img, x, y, born: now + delay, life: DASH_FX.ghost.life, ...size, ...extra });
      stats.dashes = (stats.dashes ?? 0) + 1;
      if (kind === 'blink') {
        ghost(fx0, fy0, 0, { squash: true, life: DASH_FX.vanish });
        circles.push({ x: fx0, y: fy0, from: 4, to: 34, born: now, life: DASH_FX.circle });
        circles.push({ x: tx, y: ty, from: 4, to: 34, born: now + DASH_FX.vanish, life: DASH_FX.circle });
        pillars.push({ x: tx, y: ty, born: now + DASH_FX.vanish, life: DASH_FX.pillar });
        if (!calm.matches) for (let i = 0; i < 18; i++) spark(tx, ty - BODY, i / 18 * 6.28, 0.03 + Math.random() * 0.05, 420, pick([2, 3]), pick(['#fff', '#c58bff', '#ffd76a']), DASH_FX.vanish + 20);
        return;
      }
      const n = DASH_FX.ghost[kind], move = DASH_FX.move[kind];
      // 감속 곡선에서 거리 q 를 지나는 시각
      const when = q => move * (1 - (1 - q) ** 0.25);
      for (let i = 0; i < n; i++) { const q = i / n; ghost(fx0 + (tx - fx0) * q, fy0 + (ty - fy0) * q, when(q)); }
      if (calm.matches) return;
      const back = Math.atan2(-uy, -ux);
      // 출발: 뒤로 터지는 흙먼지·바람
      for (let i = 0; i < 16; i++) spark(fx0, fy0 - 2 - Math.random() * 5, back + Math.random() * 1.8 - 0.9, 0.03 + Math.random() * 0.07, 340, pick([3, 4]), pick(['#f2e6cc', '#d9c49a', '#fff']));
      if (kind === 'dash') {
        for (let i = 0; i < DASH_FX.lines; i++) {
          const side = (i - (DASH_FX.lines - 1) / 2) * 3.6, q = Math.random() * 0.6;
          lines.push({ x: fx0 + (tx - fx0) * q - uy * side, y: fy0 - BODY + (ty - fy0) * q + ux * side, ux, uy, len: 18 + Math.random() * 20, born: now + when(q), life: 240 });
        }
      } else {
        // 구르기: 지나간 발밑에 풀과 흙이 튄다
        for (let i = 0; i < 22; i++) { const q = i / 22; spark(fx0 + (tx - fx0) * q + Math.random() * 6 - 3, fy0 - 1, -Math.PI / 2 + Math.random() * 1.8 - 0.9, 0.02 + Math.random() * 0.045, 320, pick([2, 3]), pick(['#7fc34a', '#a6e36b', '#8a6a42', '#d9c49a']), when(q)); }
      }
      if (kind === 'dash') {
        // 출발 흙먼지 고리, 도착에서는 앞으로 쏠리는 제동 먼지
        rings.push({ x: fx0, y: fy0, start: now, rgb: '217,196,154' });
        const ahead = Math.atan2(uy, ux);
        for (let i = 0; i < 12; i++) spark(tx + ux * 6, ty - 2 - Math.random() * 3, ahead + Math.random() * 1.4 - 0.7, 0.02 + Math.random() * 0.04, 280, pick([2, 3, 4]), pick(['#f2e6cc', '#d9c49a']), move * 0.55);
      } else {
        // 착지: 먼지가 원형으로 퍼진다
        rings.push({ x: tx, y: ty, start: now + move, rgb: '242,230,204' });
        for (let i = 0; i < 16; i++) spark(tx + Math.cos(i / 16 * 6.28) * 6, ty - 2 + Math.sin(i / 16 * 6.28) * 2, i / 16 * 6.28, 0.035, 300, pick([2, 3, 4]), pick(['#f2e6cc', '#d9c49a']), move);
      }
    },
    swing(x, y, dir, flip, delay, weapon) {
      let a = ANGLE[dir] * Math.PI / 180;
      if (flip) a = Math.PI - a;
      const great = weapon === 'greatsword';
      swings.push({ x, y: y - BODY, angle: a, half: meleeHalfAngle(weapon), radius: meleeReach('skill', weapon) - (great ? 1.5 : 0), wide: great ? 13 : weapon === 'iron-sword' ? 8 : 6,
        colors: great ? ['255,243,176', '255,176,46', '226,98,12'] : weapon === 'iron-sword' ? ['255,255,255', '168,212,255', '63,134,224'] : ['255,255,255', '232,240,250', '143,168,200'],
        life: great ? 420 : 300, start: performance.now() + delay });
      stats.swings++;
    },
    clear() { shots.clear(); blasts.clear(); frosts.clear(); targets = []; stuck.length = chips.length = pops.length = 0; whirls.length = steps.length = cracks.length = slams.length = 0; parts.length = rings.length = swings.length = ghosts.length = lines.length = circles.length = pillars.length = stars.length = 0; dirty = true; },
  };
}

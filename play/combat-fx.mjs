// 전투 이펙트 층: 투사체, 파편, 충격파, 잔상, 폭발. 480x270 논리 좌표의 캔버스 한 장에 그린다.
export const MAX_PARTICLES = 120;
import { createPool } from '/pool.mjs';
import { lite, thinner } from '/lite.mjs';
import { slashLook, arrowLook, orbLook, holyLook, BLADE_ARC, TRIPLE_CUT } from './finisher-look.mjs';
import { VARIANT_LOOK } from '/weapon-skins.mjs';
import { halo } from '/glow-cache.mjs';
import { createUlt } from '/ult-fx.mjs';
import { createPixelVfx, VFX } from '/pixel-vfx.mjs';
import { advanceShot } from '/shot-impact.mjs';
import { BLADE } from '/vfx-map.mjs';
import { meleeReach, meleeHalfAngle, whirlRadius, clubRadius, SKILL2, SPECIES, CLUB } from '/balance.mjs';
const BODY = 12;   // 발 좌표에서 몸 가운데까지의 높이
const ANGLE = { down: 90, 'down-right': 45, right: 0, 'up-right': -45, up: -90 };

// 이동기 연출 값(시간 ms, 거리 px)
export const DASH_FX = {
  move: { dash: 230, roll: 300, bash: 200, leap: 280, glide: 320, backstep: 190, lunge: 150 },  // 돌진·구르기 때 캐릭터가 미끄러지는 시간
  brake: { dash: 90, roll: 30, blink: 0, bash: 90, leap: 0, glide: 80, backstep: 40, lunge: 70 },   // 도착 뒤 내 이동 입력을 잠깐 쉬는 시간
  ease: 'cubic-bezier(.165,.84,.44,1)',      // easeOutQuart: 초반에 치고 나가고 끝에서 감속
  pose: { dash: 460, roll: 480, blink: 460, bash: 420, leap: 460, glide: 440, backstep: 340, lunge: 380 },
  vanish: 100,                     // 텔레포트 출발 압축 시간
  ghost: { life: 320, alpha: 0.75, dash: 4, roll: 3, bash: 3, leap: 2, glide: 3, backstep: 4, lunge: 5 },
  color: { dash: '#8fd8ff', roll: '#a6e36b', blink: '#c58bff', bash: '#ffb02e', leap: '#ffd76a', glide: '#8fe0ff', backstep: '#ff9d4d', lunge: '#ffe08a' },
  lines: 9, circle: 420, pillar: 420,
};
// 캐릭터 자세. face: 1=오른쪽, -1=왼쪽
export function dashPose(kind, face) {
  // 백스텝: 바닥을 차고 낮게 뒤로 / 돌진 펀치: 앞으로 길게 뻗었다가 돌아온다
  if (kind === 'backstep') return [
    { scale: '1 1', translate: '0 0' }, { scale: '1.18 .8', translate: '0 0', offset: .1 }, { scale: '1.06 .9', translate: '0 -9px', offset: .42 }, { scale: '1.2 .82', translate: '0 0', offset: .72 }, { scale: '1 1', translate: '0 0' },
  ];
  if (kind === 'lunge') return [
    { scale: '1 1', translate: '0 0' }, { scale: '.88 1.08', translate: (-face * 3) + 'px 0', offset: .08 }, { scale: '1.34 .82', translate: (face * 8) + 'px -6px', offset: .36 }, { scale: '1.12 .92', translate: (face * 6) + 'px 0', offset: .62 }, { scale: '1 1', translate: '0 0' },
  ];
  // 물방울 미끄러짐: 납작하게 퍼져 미끄러진 뒤 탱글 튀어 오른다
  if (kind === 'glide') return [
    { scale: '1 1' }, { scale: '1.5 .55', offset: .12 }, { scale: '1.62 .48', offset: .5 }, { scale: '.82 1.22', offset: .72 }, { scale: '1.14 .88', offset: .86 }, { scale: '1 1' },
  ];
  // 도약: 웅크렸다가 높이 뛰어올라 납작하게 착지
  if (kind === 'leap') return [
    { scale: '1 1', translate: '0 0' }, { scale: '1.15 .82', translate: '0 0', offset: .08 }, { scale: '.9 1.15', translate: '0 -30px', offset: .34 },
    { scale: '1 1', translate: '0 -22px', offset: .48 }, { scale: '1.4 .66', translate: '0 0', offset: .62 }, { scale: '.94 1.06', translate: '0 -3px', offset: .8 }, { scale: '1 1', translate: '0 0' },
  ];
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
  cross_silver: { kind: 'holy', scale: 1.35, rgb: '110,235,230' },
  cross_gold: { kind: 'holy', scale: 1.6, rgb: '255,206,70' },
};
// 스켈레톤 폭발 스킬(Q) 전용 화염색. 평타(보라·청록)·서리진(파랑)과 구분한다.
const FIRE = { rgb: '255,62,24', ring: '255,140,40', colors: ['#ff2a12', '#ff5a14', '#ff9a1f', '#ffd23a'] };
// 바드의 음표: 악기 등급에 따라 보라(기본)·하늘(서리)·금빛(태양)
const NOTE_RGB = { basic: '196,146,255', frost: '120,222,255', sun: '255,206,70' };
const noteTier = w => w?.endsWith('-frost') ? 'frost' : w?.endsWith('-sun') || w?.endsWith('-abyss') ? 'sun' : 'basic';
const isNoteWeapon = w => w?.startsWith('lute-') || w?.startsWith('harp-');
const noteCache = {};
const noteImg = (name, w) => {
  const key = name + '_' + noteTier(w), img = noteCache[key] ??= Object.assign(new Image(), { src: '/bard/vfx/' + key + '.png' });
  return img.complete && img.naturalWidth ? img : null;
};
export function createFx(calm) {
  const thinSpark = thinner(), thinStar = thinner(), thinPop = thinner(), thinChip = thinner(), thinGhost = thinner(), thinLine = thinner();
  const canvas = document.createElement('canvas');
  canvas.id = 'fx'; canvas.width = 480; canvas.height = 270;
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  const shots = new Map(), blasts = new Map(), swings = [];
  // 자주 생기는 입자는 미리 만들어 돌려쓴다(가비지 수집으로 끊기는 것 방지)
  const parts = createPool(MAX_PARTICLES, { x: 0, y: 0, vx: 0, vy: 0, born: 0, life: 1, size: 1, color: '' });
  const rings = createPool(64, { x: 0, y: 0, start: 0, rgb: '', scale: 1 });
  const ghostCanvases = [];
  let ghostTurn = 0;
  const ghosts = [], lines = [], circles = [], pillars = [], stars = [], beams = [];
  const quakes = [], whirls = [], steps = [], cracks = [], slams = [], frosts = new Map();
  const stuck = [], cuts = [], tracers = [];
  const chips = createPool(48, { x: 0, y: 0, vx: 0, vy: 0, spin: 0, born: 0, life: 1, color: '' });
  const pops = createPool(48, { x: 0, y: 0, born: 0, life: 1, r: 0, rgb: '', ring: false, wide: 0 });
  let targets = [];
  const vfx = createPixelVfx();   // 픽셀 시트 VFX
  const tintOf = () => cur?.main ?? '';
  // 판정 방향·거리에 맞춘 픽셀 베기. 왼쪽을 향하면 세로로 뒤집어 휘두르는 결을 맞춘다.
  // 검은 새 검기(vfx_slash), 그 밖의 무기는 기존 초승달. 심해 무기는 청록빛을 곱하고 기포가 오른다.
  let abyss = false, holdUntil = 0;
  // fit: 검기 바깥 끝을 칼끝에 맞춘다(평타 1·2타, Q). 3타는 이미 더 크게 그려 그대로 둔다.
  const slashAt = (x, y, angle, reach, delay, back = false, weapon = null, fit = false) => {
    const mirror = (Math.cos(angle) < -0.01) !== back;
    if (!BLADE.test(weapon ?? '')) return vfx.spawn('slash', x, y, { angle, scale: reach / VFX.slashEdge, mirror, delay, tint: tintOf() });
    if (fit) { x += Math.cos(angle) * BLADE_ARC.forward; y += Math.sin(angle) * BLADE_ARC.forward; }
    const ok = vfx.spawn('vfx_slash', x, y, { angle, scale: reach / (fit ? BLADE_ARC.edge : 64), mirror, delay, ...(abyss && { tint: '70,245,225', multiply: true }) });
    if (ok && abyss) bubbles(x + Math.cos(angle) * reach * 0.7, y + Math.sin(angle) * reach * 0.5, delay);
    return ok;
  };
  const bubbles = (x, y, delay = 0) => { if (!calm.matches && !lite.on) for (let i = 0; i < 7; i++) spark(x + Math.random() * 22 - 11, y + Math.random() * 14 - 7, -Math.PI / 2 + Math.random() * 0.6 - 0.3, 0.015 + Math.random() * 0.025, 420, pick([2, 3]), pick(['#9ffcf0', '#4fd8e8', '#e6fffb']), Math.max(0, delay)); };
  const ult = createUlt(calm);   // R 스킬 4단계 연출
  ult.hooks.targets = () => targets;
  let images = {}, last = performance.now(), dirty = false;
  const reds = new Map();   // 그림 → 화염색으로 물들인 그림
  const red = img => { if (!reds.has(img)) { const t = tinted(img, '#ff2a0a', 0.85); if (t) reds.set(img, t); } return reds.get(img) ?? img; };
  const stats = { peak: 0, shots: 0, blasts: 0, rings: 0, swings: 0, puffs: 0 };
  // 지금 만드는 이펙트의 변형 색. 링·터짐·입자가 이 색을 따른다.
  let cur = null;
  const withLook = (id, run) => { const before = cur; cur = VARIANT_LOOK[id] ?? null; try { return run(); } finally { cur = before; } };
  const arcsOr = colors => cur?.arcs ?? colors;
  const holyFor = (weapon, v = cur) => v ? { ...holyLook(weapon), rgb: v.main, sparks: v.sparks, core: '#ffffff' } : holyLook(weapon);

  const addStar = s => { if (!thinStar()) stars.push(s); };
  const addGhost = g => { if (!thinGhost()) ghosts.push(g); };
  const addLine = l => { if (!thinLine()) lines.push(l); };
  function spark(x, y, angle, speed, life, size, color, delay = 0) {
    if (thinSpark()) return;
    const p = parts.take();
    p.x = x; p.y = y; p.vx = Math.cos(angle) * speed; p.vy = Math.sin(angle) * speed;
    p.born = performance.now() + delay; p.life = life; p.size = size; p.color = cur ? pick(cur.sparks) : color;
    stats.peak = Math.max(stats.peak, parts.length);
  }
  const pick = a => a[Math.random() * a.length | 0];

  function holyOrb(look) {
    const c = document.createElement('canvas'); c.width = c.height = 18;
    const g = c.getContext('2d'), fill = g.createRadialGradient(9, 9, 1, 9, 9, 9);
    fill.addColorStop(0, look.core); fill.addColorStop(0.5, 'rgba(' + look.rgb + ',.95)'); fill.addColorStop(1, 'rgba(' + look.rgb + ',0)');
    g.fillStyle = fill; g.fillRect(0, 0, 18, 18);
    g.fillStyle = '#fff'; g.fillRect(8, 4, 2, 10); g.fillRect(5, 7, 8, 2);
    return c;
  }
  function ring(x, y, start, rgb, scale = 1) {
    // 저사양: 같은 곳에 겹쳐 퍼지는 링은 하나만 남긴다
    if (lite.on) for (let i = 0; i < rings.length; i++) { const o = rings.items[i]; if (Math.abs(o.x - x) < 40 && Math.abs(o.y - y) < 40 && Math.abs(o.start - start) < 200) return; }
    const r = rings.take();
    r.x = x; r.y = y; r.start = start; r.rgb = cur ? cur.main : rgb; r.scale = scale;
  }
  function pop(x, y, born, life, r, rgb, circle = false, wide = 0) {
    if (thinPop()) return;
    const b = pops.take();
    b.x = x; b.y = y; b.born = born; b.life = life; b.r = r; b.rgb = cur ? cur.main : rgb; b.ring = circle; b.wide = wide;
  }
  // 빛 터짐: 겹 링과 네 갈래 별
  function holyBurst(weapon, x, y, r, delay = 0) {
    const look = holyFor(weapon), now = performance.now() + delay;
    for (let i = 0; i < look.rings; i++) ring(x, y, now + i * 80, i % 2 ? '255,240,170' : look.rgb, r / 24);
    addStar({ x, y, born: now, life: 260, size: 9 * look.scale });
    if (!calm.matches) for (let i = 0; i < 12 + look.rings * 4; i++) spark(x, y, i / (12 + look.rings * 4) * 6.28, 0.03 + Math.random() * 0.05, 340, pick([2, 3]), pick(look.sparks), delay);
  }
  // 치유진(서버 목록)과 신성 파동
  const heals = new Map(), waves = [];
  function drawHoly(t) {
    for (const c of heals.values()) {
      const age = t - c.start;
      if (age < 0 || age > c.life) continue;
      const v = VARIANT_LOOK[c.v], look = holyFor(c.w, v ?? null), fade = Math.min(1, age / 180) * Math.min(1, (c.life - age) / 350), ry = c.r * 0.65;
      const beat = 1 - (age % 1000) / 1000;   // 회복 틱마다 한 번 번쩍
      ctx.save();
      ctx.fillStyle = 'rgba(' + look.rgb + ',' + ((0.16 + 0.14 * beat) * fade).toFixed(2) + ')';
      ctx.beginPath(); ctx.ellipse(c.x, c.y, c.r, ry, 0, 0, 6.29); ctx.fill();
      ctx.strokeStyle = 'rgba(' + look.rgb + ',' + (0.95 * fade).toFixed(2) + ')'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.strokeStyle = 'rgba(' + (v?.sub ?? '255,232,150') + ',' + (0.8 * fade).toFixed(2) + ')'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(c.x, c.y, c.r * (1 - beat * 0.7), ry * (1 - beat * 0.7), 0, 0, 6.29); ctx.stroke();
      const ring = v && images.holy_ring ? dyed(images.holy_ring, v.hex) : images.holy_ring;   // 변형이면 그림도 그 색
      if (ring) { ctx.globalAlpha = 0.75 * fade; ctx.translate(c.x, c.y); ctx.scale(1, 0.65); ctx.rotate(calm.matches ? 0 : age / 900); ctx.drawImage(ring, -c.r * 0.8, -c.r * 0.8, c.r * 1.6, c.r * 1.6); }
      ctx.restore();
      // 떠오르는 작은 십자
      ctx.fillStyle = 'rgba(' + look.rgb + ',' + fade.toFixed(2) + ')';
      for (let i = 0; i < 6; i++) {
        const a = i * 1.05 + 0.3, q = (age / 900 + i / 6) % 1, x = c.x + Math.cos(a) * c.r * 0.6, y = c.y + Math.sin(a) * ry * 0.6 - q * 22;
        ctx.globalAlpha = 1 - q; ctx.fillRect(x - 1, y - 4, 2, 8); ctx.fillRect(x - 4, y - 1, 8, 2);
      }
      ctx.globalAlpha = 1;
    }
    each(waves, t, (w, p) => {
      const grow = 1 - (1 - Math.min(1, p * 1.8)) ** 3, r = w.r * (0.25 + 0.75 * grow), fade = 1 - p * p, look = holyFor(w.w, w.v ?? null);
      ctx.save();
      ctx.strokeStyle = 'rgba(' + look.rgb + ',' + fade.toFixed(2) + ')'; ctx.lineWidth = 5 * look.scale * (1 - p * 0.6);
      ctx.beginPath(); ctx.ellipse(w.x, w.y, r, r * 0.65, 0, 0, 6.29); ctx.stroke();
      // 황금 십자가
      ctx.fillStyle = 'rgba(' + (w.v?.sub ?? '255,214,90') + ',' + (0.6 * fade).toFixed(2) + ')';
      const arm = 5 * look.scale * (1 - p * 0.5);
      ctx.fillRect(w.x - r, w.y - arm / 2, r * 2, arm); ctx.fillRect(w.x - arm / 2, w.y - r * 0.65, arm, r * 1.3);
      const img = w.v && images.holy_wave ? dyed(images.holy_wave, w.v.hex) : images.holy_wave;
      if (img) for (const side of [-1, 1]) {
        ctx.save(); ctx.globalAlpha = fade * 0.9; ctx.translate(w.x + side * r * 0.8, w.y - 8); ctx.scale(side, 1);
        ctx.drawImage(img, -img.width * 0.25, -img.height * 0.3, img.width * 0.5, img.height * 0.6); ctx.restore();
      }
      ctx.restore();
    });
  }

  // 바드의 음파 장판(서버 목록): 하프 선율의 장판 · 그랜드 피날레 무대. 테두리가 실제 판정 반경이다.
  const songs = new Map();
  function drawSongs(t) {
    for (const f of songs.values()) {
      const age = t - f.start;
      if (age < 0 || age > f.ms) continue;
      const stage = f.kind === 'finale', rgb = NOTE_RGB[noteTier(f.w)], cx = f.x * 4.8, cy = f.y * 2.7;
      const fade = Math.min(1, age / 200) * Math.min(1, (f.ms - age) / 400), beat = 1 - (age % (stage ? 1000 : 500)) / (stage ? 1000 : 500);
      ctx.save();
      ctx.fillStyle = 'rgba(' + rgb + ',' + ((0.09 + 0.1 * beat) * fade).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(cx, cy, f.r, 0, 6.29); ctx.fill();
      ctx.strokeStyle = 'rgba(' + rgb + ',' + (0.95 * fade).toFixed(2) + ')'; ctx.lineWidth = stage ? 3 : 2; ctx.stroke();
      // 퍼져 나가는 음파 고리
      for (let i = 0; i < (stage ? 3 : 2); i++) {
        const q = calm.matches ? (i + 1) / 4 : ((age / 900 + i / (stage ? 3 : 2)) % 1);
        ctx.strokeStyle = 'rgba(' + rgb + ',' + (0.7 * (1 - q) * fade).toFixed(2) + ')'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(cx, cy, f.r * q, 0, 6.29); ctx.stroke();
      }
      if (stage) {   // 무대 둘레의 조명
        for (let i = 0; i < 12; i++) {
          const a = i / 12 * 6.28 + (calm.matches ? 0 : age / 1600), x = cx + Math.cos(a) * f.r, y = cy + Math.sin(a) * f.r;
          ctx.fillStyle = 'rgba(' + (i % 2 ? '255,236,150' : '255,255,255') + ',' + fade.toFixed(2) + ')'; ctx.fillRect(x - 2, y - 2, 4, 4);
        }
      }
      ctx.globalAlpha = fade;
      const n = stage ? 9 : 5;
      for (let i = 0; i < n; i++) {
        const img = noteImg(i % 3 ? 'note' : stage ? 'clef' : 'chord', f.w);
        if (!img) break;
        const a = i * 2.4 + 0.5, q = calm.matches ? 0.3 : (age / 1100 + i / n) % 1, d = f.r * (0.25 + 0.6 * ((i * 0.37) % 1));
        ctx.globalAlpha = fade * (1 - q);
        ctx.drawImage(img, Math.round(cx + Math.cos(a) * d - img.width / 2), Math.round(cy + Math.sin(a) * d - img.height / 2 - q * 22));
      }
      ctx.restore();
    }
  }

  // 장애물에 닿은 자리: 화살은 나뭇조각, 마법구는 작은 퍼짐. (폭발 스킬은 서버의 폭발이 그려진다)
  const puff = s => withLook(s.v, () => puffNow(s));
  function puffNow(s) {
    const x = s.x + s.ux * s.wall, y = s.y + s.uy * s.wall - BODY, back = Math.atan2(-s.uy, -s.ux);
    stats.puffs++;
    if (s.kind === 'note') {
      if (!s.explode) noteBurst(s, x, y, 8);
    } else if (s.kind === 'arrow') {
      if (!calm.matches) for (let i = 0; i < 5; i++) spark(x, y, back + Math.random() * 1.8 - 0.9, 0.03 + Math.random() * 0.05, 240, 2, pick(['#c98b4a', '#e8d3a0', '#7a5a3a']));
    } else if (s.kind === 'holy') {
      if (!s.explode) holyBurst(s.w, x, y, 10);
    } else if (!s.explode) {
      ring(x, y, performance.now(), '200,150,255');
      if (!calm.matches) for (let i = 0; i < 12; i++) spark(x, y, i / 12 * 6.28, 0.025 + Math.random() * 0.035, 280, 2, pick(['#c58bff', '#9b5cff', '#fff']));
    }
  }

  // 지팡이 3타 폭발의 덧연출: 보라는 겹 링, 푸른 화염은 더 큰 서리불꽃 링과 떠오르는 빛방울
  function finishBlast(weapon, x, y, r) {
    if (weapon?.startsWith('cross_')) return holyBurst(weapon, x, y, r);
    const now = performance.now(), look = orbLook(weapon);
    ring(x, y, now + 60, look.rgb, r / 26);
    if (look.drops) {
      ring(x, y, now + 150, '190,240,255', r / 20);
      if (!calm.matches) for (let i = 0; i < look.drops; i++) spark(x + Math.random() * r * 1.6 - r * 0.8, y + Math.random() * r * 0.6 - r * 0.3, -Math.PI / 2 + Math.random() * 0.5 - 0.25, 0.02 + Math.random() * 0.03, 520, pick([3, 4]), pick(look.sparks), Math.random() * 180);
    }
  }
  // 착탄 연출. (x,y) 는 그려지는 높이의 닿은 자리, target 은 화살이 꽂혀 따라갈 대상.
  const impact = (s, x, y, target) => withLook(s.v, () => impactNow(s, x, y, target));
  function impactNow(s, x, y, target) {
    const now = performance.now(), back = Math.atan2(-s.uy, -s.ux);
    stats.impacts = (stats.impacts ?? 0) + 1;
    if (s.kind === 'note') {
      noteBurst(s, x, y, s.finisher ? 18 : 10);
      if (s.explode && !blasts.has(s.id)) blasts.set(s.id, { id: s.id, x, y: y + BODY, r: s.blast, w: s.w, v: s.v, start: now, finisher: s.finisher, predicted: true });
    } else if (s.kind === 'arrow') {
      const look = arrowLook(s.w);
      pop(x, y, now, s.finisher ? 260 : 150, s.finisher ? look.pop : 9, s.finisher ? look.rgb : '225,255,215', Boolean(s.finisher), s.finisher ? 3 : 0);
      if (s.finisher && !calm.matches) for (let i = 0; i < look.pop; i++) spark(x, y, i / look.pop * 6.28, 0.04 + Math.random() * 0.06, 300, pick([2, 3]), pick(look.sparks));
      if (!calm.matches) {
        for (let i = 0; i < (s.finisher ? 9 : 6); i++) spark(x, y, back + Math.random() * 2.4 - 1.2, 0.05 + Math.random() * 0.07, 220, 2, pick(['#ffffff', '#c9ff9e', '#eaffd8']));
        // 나무·깃털 파편: 튀어 올랐다가 떨어진다
        const n = 2 + (Math.random() < 0.6);
        for (let i = 0; i < n; i++) if (!thinChip()) Object.assign(chips.take(), { x, y, vx: Math.cos(back) * (0.02 + Math.random() * 0.04) + Math.random() * 0.04 - 0.02, vy: -0.08 - Math.random() * 0.05, spin: Math.random() * 6.28, born: now, life: 420, color: i ? pick(['#8a5a2e', '#c98b4a']) : '#f4f1e2' });
      }
      if (target && !s.pierce) stuck.push({ s, id: target.id, dx: x - target.x, dy: y - target.y, x, y, born: now, life: 220 });
    } else if (s.kind === 'holy') {
      const look = holyLook(s.w);
      pop(x, y, now, s.finisher ? 340 : 220, s.finisher ? 24 : 12, look.rgb, true, s.finisher ? 4 : 2);
      if (!calm.matches) for (let i = 0; i < 9; i++) spark(x, y, i / 9 * 6.28, 0.03 + Math.random() * 0.04, 280, pick([2, 3]), pick(look.sparks));
      if (s.explode && !blasts.has(s.id)) blasts.set(s.id, { id: s.id, x, y: y + BODY, r: s.blast, w: s.w, v: s.v, start: now, finisher: s.finisher, predicted: true });
      if (s.finisher) finishBlast(s.w, x, y, s.blast);
    } else if (s.type === 'skill') {
      pop(x, y, now, 300, 22, FIRE.rgb, true, 4);
      if (!calm.matches) for (let i = 0; i < 22; i++) spark(x, y, i / 22 * 6.28 + Math.random() * 0.3, 0.04 + Math.random() * 0.07, 340, pick([3, 4]), pick(FIRE.colors));
      if (s.explode && !blasts.has(s.id)) blasts.set(s.id, { id: s.id, x, y: y + BODY, r: s.blast, w: s.w, v: s.v, start: now, fire: true, predicted: true });
    } else {
      const blue = s.w === 'flame-staff', big = s.finisher ? 1.36 : 1, look = orbLook(s.w);
      pop(x, y, now, s.finisher ? 340 : 260, 18 * big, blue ? '90,220,255' : '190,120,255', true, s.finisher ? 4 : 2.5);
      if (!calm.matches) for (let i = 0; i < (s.finisher ? 20 : 14); i++) spark(x, y, i / (s.finisher ? 20 : 14) * 6.28 + Math.random() * 0.3, (0.03 + Math.random() * 0.05) * big, 300, pick([2, 3]), pick(look.sparks));
      // 폭발하는 구체는 서버 폭발을 기다리지 않고 바로 터뜨린다(같은 번호라 두 번 터지지 않는다)
      if (s.explode && !blasts.has(s.id)) blasts.set(s.id, { id: s.id, x, y: y + BODY, r: s.blast, w: s.w, v: s.v, start: now, finisher: s.finisher, predicted: true });
      if (s.finisher) finishBlast(s.w, x, y, s.blast);
    }
  }
  function noteBurst(s, x, y, r) {
    const rgb = NOTE_RGB[noteTier(s.w)], now = performance.now();
    pop(x, y, now, s.finisher ? 340 : 220, r, rgb, true, s.finisher ? 4 : 2);
    if (!calm.matches) for (let i = 0; i < (s.finisher ? 16 : 7); i++) spark(x, y, i / (s.finisher ? 16 : 7) * 6.28 + Math.random() * 0.3, 0.03 + Math.random() * 0.05, 300, pick([2, 3]), pick(['#ffffff', 'rgb(' + rgb + ')']));
  }
  // 뚫고 지나가는 순간: 초록 바람 조각
  const pierceBurst = (s, x, y) => withLook(s.v, () => pierceNow(s, x, y));
  function pierceNow(s, x, y) {
    stats.pierces = (stats.pierces ?? 0) + 1;
    pop(x, y, performance.now(), 200, 12, '110,255,160', true, 2);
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
    if (s.kind === 'note') {
      const rgb = NOTE_RGB[noteTier(s.w)], img = noteImg(s.finisher ? 'chord' : skill ? 'clef' : 'note', s.w);
      trailLine(x, y, s.ux, s.uy, Math.min(s.finisher ? 30 : 18, d), s.finisher ? 9 : 5, 'rgba(' + rgb + ',.85)', 'rgba(' + rgb + ',0)');
      const bob = calm.matches ? 0 : Math.sin((t + s.id * 90) / 70) * 1.5;
      if (img) ctx.drawImage(img, Math.round(x - img.width / 2), Math.round(y - img.height / 2 + bob));
      return;
    }
    if (s.kind === 'arrow' && skill) {
      const tail = Math.min(26, d);
      trailLine(x, y, s.ux, s.uy, tail, 3, 'rgba(220,255,220,.9)', 'rgba(120,230,140,0)');
    }
    const fire = s.kind === 'orb' && s.type === 'skill';
    if (s.kind === 'orb' && !calm.matches && t - s.sparked > (skill ? 25 : 70)) {
      s.sparked = t;
      withLook(s.v, () => spark(x + Math.random() * 6 - 3, y + Math.random() * 6 - 3, Math.random() * 6.28, 0.012, 260, 2, pick(fire ? FIRE.colors : s.w === 'flame-staff' ? orbLook(s.w).sparks : ['#c58bff', '#ffd76a', '#9b5cff'])));
    }
    const upgraded = SHOT_LOOK[s.w];
    let img = (upgraded && images[s.kind + ':' + s.w]) || images[s.kind], smear = images[s.kind + 'Smear'];
    const v = VARIANT_LOOK[s.v];
    if (v) { img = img && dyed(img, v.hex); smear = smear && dyed(smear, v.hex); }
    else if (fire) { img = img && red(img); smear = smear && red(smear); }
    if (upgraded || fire || v) {
      const tail = Math.min(30, d);
      const rgb = v ? v.main : fire ? FIRE.rgb : upgraded.rgb;
      trailLine(x, y, s.ux, s.uy, tail, s.kind === 'orb' ? 9 : 4, 'rgba(' + rgb + ',.95)', 'rgba(' + rgb + ',0)');
    }
    if (s.gale) trailLine(x, y, s.ux, s.uy, Math.min(38, d), 6, 'rgba(130,255,150,.95)', 'rgba(130,255,150,0)');   // 바람 화살: 초록 꼬리
    const arrow = s.finisher && s.kind === 'arrow' ? arrowLook(s.w) : null;
    if (arrow) {   // 피니시 2연발: 두 줄의 궤적
      const tail = Math.min(arrow.trail, d);
      for (const side of [-1, 1]) {
        const ox = -s.uy * arrow.gap * side, oy = s.ux * arrow.gap * side;
        trailLine(x + ox, y + oy, s.ux, s.uy, tail, arrow.width, 'rgba(' + (v?.main ?? arrow.rgb) + ',.95)', 'rgba(' + (v?.main ?? arrow.rgb) + ',0)');
      }

    }
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(s.uy, s.ux));
    if (smear && d < 45) { ctx.globalAlpha = 0.55 * (1 - d / 45); ctx.drawImage(smear, -smear.width, -smear.height / 2); ctx.globalAlpha = 1; }
    if (fire) { ctx.fillStyle = 'rgba(' + (v?.main ?? FIRE.ring) + ',.55)'; ctx.beginPath(); ctx.arc(0, 0, 11, 0, 6.29); ctx.fill(); }
    if (s.finisher) {   // 피니시 탄: 더 굵은 빛줄기
      const orb = s.kind === 'orb' ? orbLook(s.w) : s.kind === 'holy' ? holyLook(s.w) : null;
      ctx.fillStyle = 'rgba(' + (v?.main ?? (arrow ?? orb).rgb) + ',.55)'; ctx.beginPath();
      if (orb) ctx.arc(0, 0, orb.glow, 0, 6.29); else ctx.ellipse(0, 0, 15, 5, 0, 0, 6.29);
      ctx.fill();
    }
    if (img) {
      const k = (s.kind === 'orb' && skill ? 1.35 : 1) * (upgraded?.scale ?? 1.15) * (s.finisher ? (arrow ? 1.25 * arrow.scale : 1.5 * orbLook(s.w).orb) : 1);
      const at = (dx, dy) => ctx.drawImage(img, dx - img.width * k / 2, dy - img.height * k / 2, img.width * k, img.height * k);
      if (arrow) { at(0, -arrow.gap); at(-9, arrow.gap); } else at(0, 0);
    }
    ctx.restore();
  }

  const dyes = new Map();   // 그림 + 색 → 물들인 그림
  const dyed = (img, hex) => {
    let by = dyes.get(img);
    if (!by) dyes.set(img, by = new Map());
    if (!by.has(hex)) by.set(hex, tinted(img, hex, 0.75) ?? img);
    return by.get(hex);
  };
  const nearestTarget = (x, y) => targets.find(m => Math.hypot(m.x - x, m.y - y) <= (m.r ?? 13) + 2) ?? null;
  // 수명이 남은 것만 남기고 진행률 0~1 을 넘긴다
  function each(list, t, draw) {
    const pool = list.items ? list : null, all = pool ? pool.items : list;
    for (let i = all.length - 1; i >= 0; i--) {
      const e = all[i], p = (t - e.born) / e.life;
      if (p >= 1) { if (pool) pool.release(i); else { all.copyWithin(i, i + 1); all.length--; } } else if (p >= 0) draw(e, p);
    }
  }
  // 칼자국: 끝이 뾰족한 가는 마름모가 시작점에서 뻗어 나간 뒤 옅어진다
  function drawCuts(t) {
    each(cuts, t, (c) => {
      const age = t - c.born, head = Math.min(1, age / TRIPLE_CUT.drawMs), fade = age < TRIPLE_CUT.drawMs ? 1 : 1 - (age - TRIPLE_CUT.drawMs) / TRIPLE_CUT.fadeMs;
      const ex = c.x0 + c.dx * head, ey = c.y0 + c.dy * head, mx = c.x0 + c.dx * head * 0.62, my = c.y0 + c.dy * head * 0.62, len = Math.hypot(c.dx, c.dy) || 1;
      const nx = -c.dy / len, ny = c.dx / len;
      const blade = (w, rgb, alpha) => {
        ctx.fillStyle = 'rgba(' + rgb + ',' + (alpha * Math.max(0, fade)).toFixed(2) + ')';
        ctx.beginPath(); ctx.moveTo(c.x0, c.y0); ctx.quadraticCurveTo(mx + nx * w, my + ny * w, ex, ey); ctx.quadraticCurveTo(mx - nx * w, my - ny * w, c.x0, c.y0); ctx.fill();
      };
      if (!lite.on) blade(c.width * 1.9, c.edge, 0.35);
      blade(c.width, c.edge, 0.95);
      blade(c.width * 0.4, c.core, 1);
    });
  }
  // CQB 소총: smear 그림이 총구에서 사거리 끝까지 날아가며 옅어진다(판정과 무관)
  function drawTracers(t) {
    each(tracers, t, (s, p) => {
      const d = 14 + (s.reach - 14) * Math.min(1, p * 1.6), x = s.x + s.ux * d, y = s.y + s.uy * d;
      ctx.save(); ctx.globalAlpha = 1 - p * p;
      ctx.translate(x, y); ctx.rotate(Math.atan2(s.uy, s.ux)); ctx.scale(s.size, s.size);
      ctx.drawImage(s.img, -s.img.width * 0.75, -s.img.height / 2);
      ctx.restore();
    });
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
      ctx.strokeStyle = 'rgba(' + (c.rgb ?? '197,139,255') + ',' + a.toFixed(2) + ')'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(c.x, c.y, r, r * 0.42, 0, 0, 6.29); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(c.x, c.y, r * 0.66, r * 0.28, 0, 0, 6.29); ctx.stroke();
      ctx.fillStyle = 'rgba(255,240,170,' + a.toFixed(2) + ')';
      for (let i = 0; i < 6; i++) { const q = i * 1.047 + p * 3; ctx.fillRect(c.x + Math.cos(q) * r - 1.5, c.y + Math.sin(q) * r * 0.42 - 1.5, 3, 3); }
    });
    each(pillars, t, (b, p) => {
      const w = 22 * (1 - p * 0.7);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 1 - p; ctx.imageSmoothingEnabled = true;
      ctx.drawImage(pillarSprite(), b.x - w / 2, b.y - 56, w, 58); ctx.restore();
    });
  }
  // 지금 캐릭터 그림을 색 입힌 복사본으로
  function tinted(source, color, alpha = 0.6, into = null) {
    const c = into ?? document.createElement('canvas');
    c.width = source.naturalWidth || source.width; c.height = source.naturalHeight || source.height;
    if (!c.width || !c.height) return null;
    const g = c.getContext('2d'); g.drawImage(source, 0, 0);
    g.globalCompositeOperation = 'source-atop'; g.globalAlpha = alpha; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  // 바닥에 남는 것: 발걸음 먼지, 회오리 자국, 서리 마법진
  function drawGround(t) {
    each(cracks, t, (c, p) => {
      const a = p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4;
      for (const [rgb, width] of [[c.v?.main ?? '255,150,40', 4], [c.v?.sub ?? '70,40,25', 1.8]]) {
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
      const v = VARIANT_LOOK[f.v], rgb = v ? v.main : blue ? '70,190,255' : '170,225,255', ry = f.r * 0.7;
      ctx.fillStyle = 'rgba(' + rgb + ',' + (0.22 * fade).toFixed(2) + ')';
      ctx.beginPath(); ctx.ellipse(f.x, f.y, f.r, ry, 0, 0, 6.29); ctx.fill();
      ctx.strokeStyle = 'rgba(' + rgb + ',' + (0.95 * fade).toFixed(2) + ')'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(f.x, f.y, f.r, ry, 0, 0, 6.29); ctx.stroke();
      if (v) ctx.strokeStyle = 'rgba(' + v.sub + ',' + (0.95 * fade).toFixed(2) + ')';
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
        withLook(f.v, () => spark(f.x + Math.cos(a) * f.r * q, f.y + Math.sin(a) * ry * q, -Math.PI / 2, blue ? 0.03 : 0.014, blue ? 460 : 340, pick(blue ? [3, 4] : [2, 3]), pick(blue ? ['#2aa8ff', '#8fe6ff', '#fff'] : ['#fff', '#cdeeff'])));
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
        ctx.globalCompositeOperation = w.v ? 'source-over' : 'lighter';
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
      ctx.save(); ctx.translate(s.x, s.y); ctx.scale(s.side, 1); ctx.globalCompositeOperation = s.v ? 'source-over' : 'lighter';   // 변형의 어두운 색도 보이게
      s.colors.forEach((rgb, k) => {
        ctx.strokeStyle = 'rgba(' + rgb + ',' + ((1 - p * p) * (1 - k * 0.15)).toFixed(2) + ')';
        ctx.lineWidth = s.wide * (1 - k * 0.22);
        ctx.beginPath(); ctx.ellipse(0, 0, s.r * s.narrow - k * s.wide * 0.55 * s.narrow, s.r - k * s.wide * 0.55, 0, from, to); ctx.stroke();
      });
      ctx.restore();
    });
  }
  // 지진 충격파: 실제 판정 반지름까지 퍼지는 바닥 원 + 시트의 주황 아크
  function drawQuakes(t) {
    each(quakes, t, (q, p) => {
      const grow = 1 - (1 - Math.min(1, p * 2.2)) ** 3, r = q.r * (0.35 + 0.65 * grow), fade = 1 - p * p;
      ctx.save();
      ctx.fillStyle = 'rgba(' + q.look.colors[1] + ',' + (0.24 * fade).toFixed(2) + ')';
      ctx.beginPath(); ctx.ellipse(q.x, q.y, r, r * 0.65, 0, 0, 6.29); ctx.fill();
      q.look.colors.forEach((rgb, i) => {
        ctx.strokeStyle = 'rgba(' + rgb + ',' + (fade * (1 - i * 0.18)).toFixed(2) + ')'; ctx.lineWidth = (q.look.wide * 0.32) * (1 - p * 0.6);
        ctx.beginPath(); ctx.ellipse(q.x, q.y, r - i * q.look.wide * 0.22, (r - i * q.look.wide * 0.22) * 0.65, 0, 0, 6.29); ctx.stroke();
      });
      const img = q.img?.();
      if (img) {
        const w = r * 2.2, h = w * img.height / img.width * 1.25;
        ctx.globalAlpha = fade; ctx.drawImage(img, q.x - w / 2, q.y - h * 0.62, w, h);
      }
      ctx.restore();
    });
  }
  function quake(x, y, r, weapon, delay) {
    const look = { ...slashLook(weapon), ...(cur && { colors: cur.arcs, ring: cur.main }) }, born = performance.now() + Math.max(0, delay);
    const size = weapon === 'hammer_wood' ? 'shock_1' : 'shock_2', dye = cur;
    quakes.push({ x, y, r, look, born, life: look.life + 140, img: () => { const base = images[size + ':' + weapon] ?? images[size]; return dye && base ? dyed(base, dye.hex) : base; } });
    ring(x, y, born + 90, look.ring, r / 30);
    if (look.crack) {
      const lines = Array.from({ length: look.crack.lines }, (_, i) => {
        const a = i / look.crack.lines * 6.28 + Math.random() * 0.5, len = look.crack.len + Math.random() * 12;
        return [0.5, 1].map(q => [x + Math.cos(a + (Math.random() - 0.5) * 0.6) * len * q, y + Math.sin(a + (Math.random() - 0.5) * 0.6) * len * q * 0.6]);
      });
      cracks.push({ x, y, lines, born, life: 1400, v: cur });
    }
    if (!calm.matches) for (let i = 0; i < look.sparks; i++) { const a = i / look.sparks * 6.28; spark(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.32, -Math.PI / 2 + Math.cos(a) * 0.9, 0.03 + Math.random() * 0.07, 380, pick([2, 3, 4]), pick(look.spark), delay); }
    stats.quakes = (stats.quakes ?? 0) + 1;
  }
  // 그라데이션은 색마다 한 번만 그려 두고, 흐려짐은 globalAlpha 로 낸다.
  const sprites = new Map();
  function sprite(key, w, h, paint) {
    let c = sprites.get(key);
    if (!c) { c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d')); sprites.set(key, c); }
    return c;
  }
  function trailLine(x, y, ux, uy, len, width, from, to) {
    if (len <= 0) return;
    const strip = sprite('trail|' + from + to, 64, 1, g => {
      const grad = g.createLinearGradient(0, 0, 64, 0); grad.addColorStop(0, from); grad.addColorStop(1, to);
      g.fillStyle = grad; g.fillRect(0, 0, 64, 1);
    });
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true;
    ctx.translate(x, y); ctx.rotate(Math.atan2(-uy, -ux)); ctx.drawImage(strip, 0, -width / 2, len, width); ctx.restore();
  }
  const blastSprite = (fire, rgb) => sprite('blast|' + Boolean(fire) + rgb, 128, 128, g => {
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(' + (fire ? '255,236,150' : '255,255,255') + ',.9)');
    grad.addColorStop(0.55, 'rgba(' + rgb + ',' + (fire ? 0.95 : 0.7) + ')');
    grad.addColorStop(1, 'rgba(' + rgb + ',0)');
    g.fillStyle = grad; g.beginPath(); g.arc(64, 64, 64, 0, 6.29); g.fill();
  });
  const pillarSprite = () => sprite('pillar', 4, 58, g => {
    const grad = g.createLinearGradient(0, 56, 0, 0);
    grad.addColorStop(0, 'rgba(235,215,255,.95)'); grad.addColorStop(1, 'rgba(150,90,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 4, 58);
  });
  const beamBar = color => sprite('beam|' + color, 14, 110, g => {
    const grad = g.createLinearGradient(0, 110, 0, 0); grad.addColorStop(0, color); grad.addColorStop(0.7, color); grad.addColorStop(1, color + '00');
    g.fillStyle = grad; g.fillRect(0, 0, 14, 110); g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(5, 14, 4, 96);
  });
  function drawBeams(t) {
    each(beams, t, (b, p) => {
      const bar = beamBar(b.color), glow = halo(bar, b.color, 9, { smooth: true }), x = b.x - 7, y = b.y - 106;
      ctx.globalAlpha = Math.min(1, p * 8, (1 - p) * 3);
      if (glow) ctx.drawImage(glow.canvas, x - glow.pad, y - glow.pad);
      ctx.drawImage(bar, x, y);
      ctx.fillStyle = b.color; ctx.beginPath(); ctx.ellipse(b.x, b.y, 17, 6, 0, 0, 6.29); ctx.fill();
      ctx.globalAlpha = 1;
    });
  }
  // 화면에 보이는 영역(캔버스 좌표). 그 밖은 잘라 내 그리지 않는다.
  let seen = null;
  function view(x0, y0, x1, y1) { seen = [x0, y0, x1 - x0, y1 - y0]; }
  function frame(t) {
    if (performance.now() < holdUntil) { requestAnimationFrame(frame); return; }   // 히트스톱
    const busy = tracers.length || cuts.length || songs.size || heals.size || waves.length || quakes.length || stuck.length || chips.length || pops.length || slams.length || cracks.length || whirls.length || steps.length || frosts.size || shots.size || blasts.size || parts.length || rings.length || swings.length || ghosts.length || lines.length || circles.length || pillars.length || stars.length || beams.length || ult.busy() || vfx.busy();
    if (busy || dirty) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = false;
      ctx.save();
      if (seen) { ctx.beginPath(); ctx.rect(...seen); ctx.clip(); }
      drawGround(t);
      drawQuakes(t);
      drawHoly(t);
      drawSongs(t);
      drawDashFx(t);
      vfx.drawChests(ctx, t, seen);
      ult.draw(ctx, t);
      drawSlams(t);
      drawBeams(t);
      // 충격파 링: 바닥의 납작한 타원이 커지며 사라진다
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings.items[i], p = (t - r.start) / 320;
        if (p >= 1) { rings.release(i); continue; }
        if (p < 0) continue;
        const rx = (6 + 24 * p) * (r.scale ?? 1);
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
        ctx.globalCompositeOperation = w.v ? 'source-over' : 'lighter';
        for (let k = 0; k < 3; k++) {
          const q = Math.min(1, p * 2 - k * 0.18);
          if (q <= 0) continue;
          const half = w.half * Math.PI / 180, from = w.angle - half, to = from + 2 * half * q;
          ctx.strokeStyle = 'rgba(' + w.colors[k] + ',' + ((1 - p) * (1 - k * 0.25)).toFixed(2) + ')';
          ctx.lineWidth = w.wide * (1 - k * 0.25);
          ctx.beginPath(); ctx.arc(w.x, w.y, w.radius - w.wide / 2 - k * w.wide * 0.55, Math.max(from, to - w.half * 0.035), to); ctx.stroke();
        }
      }
      ctx.globalCompositeOperation = 'lighter';
      for (const [id, b] of blasts) {
        const p = (t - b.start) / 280;
        if (p >= 1 || calm.matches) continue;
        if (p < 0) continue;
        const v = VARIANT_LOOK[b.v], rgb = v ? v.main : b.fire ? FIRE.rgb : SHOT_LOOK[b.w]?.rgb ?? (isNoteWeapon(b.w) ? NOTE_RGB[noteTier(b.w)] : null) ?? (b.w?.startsWith('cross_') ? holyLook(b.w).rgb : '180,110,255');
        const r = b.r * (0.45 + 0.55 * p);
        const disc = blastSprite(b.fire && !v, rgb);
        ctx.globalAlpha = 1 - p; ctx.imageSmoothingEnabled = true;
        ctx.drawImage(disc, b.x - r, b.y - BODY - r, r * 2, r * 2);
        ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = false;
        // 실제 피해 범위의 테두리
        ctx.strokeStyle = 'rgba(' + rgb + ',' + (1 - p * p).toFixed(2) + ')'; ctx.lineWidth = (b.fire ? 6 : 3) * (1 - p) + 1;
        ctx.beginPath(); ctx.arc(b.x, b.y - BODY, b.r * Math.min(1, 0.4 + p * 2), 0, 6.29); ctx.stroke();
        if (b.fire) { ctx.strokeStyle = 'rgba(' + (v?.sub ?? '255,196,48') + ',' + (1 - p).toFixed(2) + ')'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(b.x, b.y - BODY, b.r * 0.72 * Math.min(1, 0.4 + p * 2), 0, 6.29); ctx.stroke(); }
      }
      ctx.restore();
      const dt = Math.min(50, t - last);
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts.items[i], age = t - p.born;
        if (age >= p.life) { parts.release(i); continue; }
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
      vfx.drawEffects(ctx, t, seen);
      drawCuts(t);
      drawTracers(t);
      ctx.restore();
      dirty = Boolean(busy);
    }
    last = t;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  const api = {
    canvas, stats, view, ult, vfx,
    // 평타 1·2타 베기(3타는 finisher). 2타는 되받아 벤다.
    slash(x, y, ux, uy, weapon, step, delay) { slashAt(x, y - BODY, Math.atan2(uy, ux), meleeReach('attack', weapon), delay, step === 2, weapon, true); },
    // CQB 소총 사격 궤적. shots 발을 every ms 간격으로, turn 라디안씩 돌려 가며 쏜다. ring: 끝에 착탄 고리
    gunfire(x, y, ux, uy, img, { reach = 40, delay = 0, shots = 1, every = 110, turn = 0, size = 1, ring: hit = false } = {}) {
      if (!img) return;
      const base = Math.atan2(uy, ux), now = performance.now() + Math.max(0, delay);
      for (let i = 0; i < shots; i++) {
        const a = base + turn * i;
        tracers.push({ x, y: y - BODY, ux: Math.cos(a), uy: Math.sin(a), img, reach, size, born: now + every * i, life: 150 });
      }
      if (hit) ring(x + ux * reach, y + uy * reach, now + 60, '255,214,110');
      stats.gunfire = (stats.gunfire ?? 0) + shots;
    },
    // 타격 지점의 도트 폭발(play/vfx-map.mjs)
    burst(name, x, y, { scale = 0.5, delay = 0, sea = false } = {}) {
      vfx.spawn(name, x, y - BODY, { scale, delay, ...(sea && name === 'vfx_slash' && { tint: '70,245,225', multiply: true }) });
      if (sea) bubbles(x, y - BODY, delay);
    },
    setAbyss(on) { abyss = Boolean(on); },
    // 히트스톱: 이펙트 캔버스의 그리기를 잠깐 멈춘다
    hold(ms) { if (ms > 0) holdUntil = performance.now() + Math.min(70, ms); },
    // 얼음 감옥 파괴·서리 몬스터 처치·빙결 해제
    iceBreak(x, y, size = 1) { vfx.spawn('ice', x, y - BODY, { scale: 0.45 * size }); },
    // 지도 크기에 맞춘다. 좌표는 그대로 논리 px.
    resize(w, h) { canvas.width = w; canvas.height = h; canvas.style.width = w / 4.8 + '%'; canvas.style.height = h / 2.7 + '%'; dirty = true; },
    setImages(i) {
      images = i;
      for (const [w, look] of Object.entries(SHOT_LOOK)) {
        const source = i[look.kind];
        if (source && look.tint) images[look.kind + ':' + w] = tinted(source, look.tint);
      }
      for (const w of ['cross_wood', 'cross_silver', 'cross_gold']) images[w === 'cross_wood' ? 'holy' : 'holy:' + w] = holyOrb(holyLook(w));
      // 충격파 아크를 무기 색으로
      for (const w of ['hammer_wood', 'axe_iron']) for (const size of ['shock_1', 'shock_2']) if (i[size]) images[size + ':' + w] = tinted(i[size], slashLook(w).tint, 0.6);
    },
    // Q 대지 강타: 발밑 (x,y) 에서 (ux,uy) 앞 지점
    slamDown(x, y, ux, uy, weapon, delay) {
      const spec = SPECIES.goblin.skill;
      quake(x + ux * spec.forward, y + uy * spec.forward, clubRadius(spec, weapon), weapon, delay);
    },
    // E 도약 찍기 착지
    leapLand(x, y, weapon, delay) { quake(x, y, clubRadius(SKILL2.goblin, weapon), weapon, delay); },
    count: () => parts.length,
    // 드랍 빛 기둥: 단색 막대를 한 번 그리고 glow-cache 빛 무리를 뒤에 겹친다
    beam(x, y, color, life = 1800) {
      beams.push({ x, y, color, born: performance.now(), life });
      stats.beams = (stats.beams ?? 0) + 1;
    },
    // 서버가 보낸 치유진 목록
    holy(list = []) {
      const now = performance.now(), ids = new Set();
      for (const c of list) {
        ids.add(c.id);
        if (heals.has(c.id)) continue;
        heals.set(c.id, { ...c, x: c.x * 4.8, y: c.y * 2.7, start: now - c.age + 100, life: SPECIES.slime_nun.skill.ticks * SPECIES.slime_nun.skill.tickMs });
        stats.heals = (stats.heals ?? 0) + 1;
      }
      for (const id of heals.keys()) if (!ids.has(id)) { heals.delete(id); dirty = true; }
    },
    // E 신성 파동
    holyWave(x, y, weapon, delay) {
      const table = SKILL2.slime_nun.radius;
      waves.push({ x, y, r: table[weapon] ?? table.cross_wood, w: weapon, v: cur, born: performance.now() + Math.max(0, delay), life: 620 });
      holyBurst(weapon, x, y - BODY, 30, delay);
      stats.waves = (stats.waves ?? 0) + 1;
    },
    // 회복받은 아군 위의 반짝임
    healed(x, y) { if (!calm.matches) for (let i = 0; i < 5; i++) addStar({ x: x + Math.random() * 24 - 12, y: y - BODY - Math.random() * 16, born: performance.now() + i * 60, life: 300, size: 5 }); },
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
      for (const b of booms) withLook(b.v, () => {
        live.add(b.id);
        if (blasts.has(b.id)) return;
        blasts.set(b.id, { ...b, start: now - b.age });
        if (b.age > 300) return;
        stats.blasts++;
        vfx.spawn(b.fire ? 'vfx_fire' : 'vfx_water', b.x, b.y - BODY, { scale: Math.max(0.45, Math.min(1, b.r / 60)) });
        ring(b.x, b.y, now, b.fire ? FIRE.ring : b.w?.startsWith('cross_') ? holyLook(b.w).rgb : b.w === 'flame-staff' ? orbLook(b.w).rgb : '210,170,255'); stats.rings++;
        if (b.finisher) finishBlast(b.w, b.x, b.y - BODY, b.r);
        if (!calm.matches) for (let i = 0; i < 26; i++) spark(b.x, b.y - BODY, i / 26 * 6.28, 0.05 + Math.random() * 0.1, 380, pick([2, 3]), pick(b.fire ? FIRE.colors : b.w?.startsWith('cross_') ? holyLook(b.w).sparks : b.w === 'flame-staff' ? orbLook(b.w).sparks : ['#fff', '#c58bff', '#ffd76a']));
      });
      for (const [id, b] of blasts) if (!live.has(id) && !(b.predicted && now - b.start < 500)) blasts.delete(id);
    },
    // 피격: 공격 반대 방향으로 튀는 도트 파편, 스킬이면 충격파 링. stop 만큼 멈췄다가 터진다.
    hit(x, y, dx, dy, { heavy, skill, stop }) {
      const base = Math.atan2(dy, dx);
      if (!calm.matches && !vfx.spawn('spark', x, y - BODY, { scale: heavy || skill ? 0.34 : 0.25, delay: stop })) for (let i = 0; i < (heavy ? 16 : 8); i++)
        spark(x, y - BODY, base + Math.random() * 1.6 - 0.8, 0.04 + Math.random() * 0.1, 260 + Math.random() * 160, pick([2, 3]), pick(['#fff', '#ffe28a', '#c98b4a']), stop);
      if (skill) { ring(x, y, performance.now() + stop, '255,240,190'); stats.rings++; }
    },
    // 치명타: 노랑·흰 별 모양 스파크가 사방으로 터진다
    crit(x, y, stop = 0) {
      stats.crits = (stats.crits ?? 0) + 1;
      if (calm.matches) return;
      if (vfx.spawn('crit', x, y - BODY, { scale: 0.42, delay: stop })) return;
      const now = performance.now() + stop;
      addStar({ x, y: y - BODY, born: now, life: 220, size: 16 });
      for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + 0.4; addStar({ x: x + Math.cos(a) * 14, y: y - BODY + Math.sin(a) * 10, born: now + 30 + i * 12, life: 220, size: 6 }); }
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
      if (kind === 'slime_nun') {
        ring(x, y, born, holyLook(weapon).rgb, 0.8);
        addStar({ x: x + ux * 16, y: y - BODY + uy * 16, born: born + 40, life: 260, size: 8 * holyLook(weapon).scale });
      } else if (kind === 'goblin') {
        const reach = meleeReach('attack', weapon) + CLUB.finisherReach;
        quake(x + ux * reach * 0.6, y + uy * reach * 0.6, reach * 0.9, weapon, delay);
      } else if (kind === 'human') {
        const look = slashLook(weapon), r = meleeReach('attack', weapon) + look.grow;
        const side = ux < -0.01 ? -1 : 1, narrow = Math.abs(ux) < 0.1 ? 0.45 : 0.85;
        if (!slashAt(x, y - BODY - 2, Math.atan2(uy, ux), r, born - performance.now(), false, weapon))
          slams.push({ v: cur, x, y: y - BODY - 2, side, narrow, r, wide: look.wide, colors: arcsOr(look.colors), born, life: look.life });
        const cx = x + ux * r * 0.8, cy = y + uy * r * 0.55;
        if (look.crack) {
          const lines = Array.from({ length: look.crack.lines }, (_, i) => {
            const a = i / look.crack.lines * 6.28 + Math.random() * 0.5, len = look.crack.len + Math.random() * 10;
            return [0.5, 1].map(q => [cx + Math.cos(a + (Math.random() - 0.5) * 0.6) * len * q, cy + Math.sin(a + (Math.random() - 0.5) * 0.6) * len * q * 0.5]);
          });
          cracks.push({ x: cx, y: cy, lines, born: born + 70, life: 1400, v: cur });
          ring(cx, cy, born + 150, look.ring, 2.2);
        }
        ring(cx, cy, born + 70, look.ring, look.crack ? 1.6 : 1);
        if (!calm.matches) for (let i = 0; i < look.sparks; i++) spark(cx, cy - 2, -Math.PI * Math.random(), 0.03 + Math.random() * 0.08, 360, pick([2, 3]), pick(look.spark), delay);
      } else if (kind === 'elf') {
        const look = arrowLook(weapon);
        for (let i = 0; i < look.rings; i++) ring(x + ux * i * 14, y - BODY + uy * i * 14, born + i * 70, look.ring[i % 2], look.ringScale);
      } else {
        const look = orbLook(weapon);
        circles.push({ x, y, from: 6, to: look.circle, rgb: cur?.main ?? look.rgb, born: born - 100, life: 420 });
      }
    },
    // 30 HIT 이상: 맞은 자리에 반짝임
    sparkle(x, y, stop = 0) {
      if (calm.matches) return;
      const now = performance.now() + stop;
      for (let i = 0; i < 3; i++) addStar({ x: x + Math.random() * 30 - 15, y: y - BODY + Math.random() * 20 - 14, born: now + i * 45, life: 240, size: 6 });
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
      whirls.push({ v: cur, x, y: y - 4, r, born, life: great ? 1000 : 800, wide: great ? 14 : 9, mark: cur?.sub ?? (great ? '255,190,60' : '225,240,255'),
        colors: arcsOr(great ? ['255,243,176', '255,176,46', '226,98,12'] : weapon === 'iron-sword' ? ['255,255,255', '168,212,255', '63,134,224'] : ['255,255,255', '220,236,250', '143,168,200']) });
      ring(x, y, born + 80, great ? '255,210,90' : '235,245,255');
      if (!calm.matches) for (let i = 0; i < (great ? 26 : 16); i++) { const a = i / (great ? 26 : 16) * 6.28; spark(x + Math.cos(a) * r * 0.7, y - 4 + Math.sin(a) * r * 0.45, a + 1.3, 0.05 + Math.random() * 0.05, 360, pick([2, 3]), pick(great ? ['#fff3b0', '#ffb02e', '#fff'] : ['#fff', '#cfe4ff', '#d9c49a']), delay); }
      stats.whirls = (stats.whirls ?? 0) + 1;
    },
    // 활·지팡이의 2번째 스킬을 쓰는 순간
    cast(x, y, kind, weapon, delay) {
      const start = performance.now() + Math.max(0, delay);
      if (kind === 'elf') {
        const wind = weapon === 'elf-longbow';
        ring(x, y - BODY, start, wind ? '77,255,166' : '220,255,200');
        if (wind) ring(x, y - BODY, start + 90, '170,255,210');
      } else circles.push({ x, y, from: 6, to: 26, rgb: cur?.main, born: start - 120, life: 380 });
    },
    // 서버가 보낸 바드의 음파 장판 목록
    songs(list = []) {
      const now = performance.now(), ids = new Set();
      for (const f of list) { ids.add(f.id); if (!songs.has(f.id)) songs.set(f.id, { ...f, start: now - f.age }); }
      for (const id of songs.keys()) if (!ids.has(id)) { songs.delete(id); dirty = true; }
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
      const rig = sprite?.tagName === 'CANVAS', img = sprite && tinted(sprite, DASH_FX.color[kind], 0.6, ghostCanvases[ghostTurn = (ghostTurn + 1) % 8] ??= document.createElement('canvas'));
      const size = rig ? { w: 90, h: 81, foot: 52.9 } : { w: 27, h: 27, foot: 27 };
      const dist = Math.hypot(tx - fx0, ty - fy0) || 1, ux = (tx - fx0) / dist, uy = (ty - fy0) / dist;
      const ghost = (x, y, delay, extra) => img && addGhost({ img, x, y, born: now + delay, life: DASH_FX.ghost.life, ...size, ...extra });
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
      if (kind === 'dash' || kind === 'bash' || kind === 'lunge') {
        for (let i = 0; i < DASH_FX.lines; i++) {
          const side = (i - (DASH_FX.lines - 1) / 2) * 3.6, q = Math.random() * 0.6;
          addLine({ x: fx0 + (tx - fx0) * q - uy * side, y: fy0 - BODY + (ty - fy0) * q + ux * side, ux, uy, len: 18 + Math.random() * 20, born: now + when(q), life: 240 });
        }
      } else if (kind === 'glide') {
        for (let i = 0; i < 24; i++) { const q = i / 24; spark(fx0 + (tx - fx0) * q + Math.random() * 8 - 4, fy0 - 2, -Math.PI / 2 + Math.random() * 1.6 - 0.8, 0.015 + Math.random() * 0.035, 300, pick([2, 3, 4]), pick(['#bfeaff', '#8fe0ff', '#ffffff']), when(q)); }
      } else {
        // 구르기: 지나간 발밑에 풀과 흙이 튄다
        for (let i = 0; i < 22; i++) { const q = i / 22; spark(fx0 + (tx - fx0) * q + Math.random() * 6 - 3, fy0 - 1, -Math.PI / 2 + Math.random() * 1.8 - 0.9, 0.02 + Math.random() * 0.045, 320, pick([2, 3]), pick(['#7fc34a', '#a6e36b', '#8a6a42', '#d9c49a']), when(q)); }
      }
      if (kind === 'dash' || kind === 'bash' || kind === 'lunge') {
        // 출발 흙먼지 고리, 도착에서는 앞으로 쏠리는 제동 먼지
        ring(fx0, fy0, now, '217,196,154');
        const ahead = Math.atan2(uy, ux);
        for (let i = 0; i < 12; i++) spark(tx + ux * 6, ty - 2 - Math.random() * 3, ahead + Math.random() * 1.4 - 0.7, 0.02 + Math.random() * 0.04, 280, pick([2, 3, 4]), pick(['#f2e6cc', '#d9c49a']), move * 0.55);
      } else {
        // 착지: 먼지가 원형으로 퍼진다
        ring(tx, ty, now + move, '242,230,204');
        for (let i = 0; i < 16; i++) spark(tx + Math.cos(i / 16 * 6.28) * 6, ty - 2 + Math.sin(i / 16 * 6.28) * 2, i / 16 * 6.28, 0.035, 300, pick([2, 3, 4]), pick(['#f2e6cc', '#d9c49a']), move);
      }
    },
    swing(x, y, dir, flip, delay, weapon) {
      let a = ANGLE[dir] * Math.PI / 180;
      if (flip) a = Math.PI - a;
      const great = weapon === 'greatsword';
      if (!slashAt(x, y - BODY, a, meleeReach('skill', weapon), delay, false, weapon, true)) swings.push({ x, y: y - BODY, angle: a, half: meleeHalfAngle(weapon), radius: meleeReach('skill', weapon) - (great ? 1.5 : 0), wide: great ? 13 : weapon === 'iron-sword' ? 8 : 6, v: cur,
        colors: arcsOr(great ? ['255,243,176', '255,176,46', '226,98,12'] : weapon === 'iron-sword' ? ['255,255,255', '168,212,255', '63,134,224'] : ['255,255,255', '232,240,250', '143,168,200']),
        life: great ? 420 : 300, start: performance.now() + delay });
      stats.swings++;
    },
    // 삼연속 베기: X자 두 줄 뒤에 금빛 강타. 마지막 타의 멈칫·흔들림·소리는 화면(index.html)이 낸다.
    triple(x, y, ux, uy, weapon, delay) {
      const T = TRIPLE_CUT, F = T.finish, now = performance.now(), r = meleeReach('skill', weapon), side = ux < -0.01 ? -1 : 1;
      const cx = x + ux * r * 0.66, cy = y - BODY + uy * r * 0.56, sea = abyss ? T.abyss : null;
      const cut = (born, [dx, dy], len, width, look) => cuts.push({ x0: cx - dx * len / 2, y0: cy - dy * len / 2, dx: dx * len, dy: dy * len, width, edge: look.edge, core: look.core, born, life: T.drawMs + T.fadeMs });
      T.strokes.forEach((s, i) => cut(now + delay + i * T.everyMs, [s.dir[0] * side, s.dir[1]], s.len * r, s.width, sea ?? s));
      // 3타: 겨눈 쪽으로 길게 뻗는 금빛 줄기 + 1.35배 검기 두 겹
      const last = delay + T.everyMs * 2, aim = Math.atan2(uy, ux), scale = meleeReach('attack', weapon) / BLADE_ARC.edge * F.scale;   // 평타 검기의 1.35배
      cut(now + last, [ux, uy], F.len * r, F.width, sea ?? F);
      const bx = x + ux * BLADE_ARC.forward, by = y - BODY + uy * BLADE_ARC.forward, dye = { tint: sea ? sea.edge : F.tint, multiply: 'color' };
      vfx.spawn('vfx_slash', bx, by, { angle: aim, scale, mirror: side < 0, delay: last, ...dye });
      vfx.spawn('vfx_slash', bx, by, { angle: aim, scale: scale * F.ghostScale, mirror: side < 0, delay: last + F.ghostMs, alpha: F.ghostAlpha, ...dye });
      ring(cx, cy, now + last, F.tint, 1.4);
      if (!calm.matches) for (let i = 0; i < 18; i++) spark(cx, cy, aim + Math.random() * 2.4 - 1.2, 0.04 + Math.random() * 0.09, 300, pick([2, 3, 4]), pick(['#fff6c8', '#ffd23a', '#ffffff']), last);
      stats.triples = (stats.triples ?? 0) + 1;
    },
    clear() { tracers.length = 0; cuts.length = 0; vfx.clear(); ult.clear(); shots.clear(); blasts.clear(); frosts.clear(); targets = []; stuck.length = 0; chips.clear(); pops.clear(); heals.clear(); waves.length = quakes.length = whirls.length = steps.length = cracks.length = slams.length = 0; parts.clear(); rings.clear(); swings.length = ghosts.length = lines.length = circles.length = pillars.length = stars.length = beams.length = 0; dirty = true; },
  };
  // as(변형 id).swing(...) 처럼 쓰면 그 동작의 이펙트가 변형 색이 된다
  api.as = id => !VARIANT_LOOK[id] ? api : Object.fromEntries(['slamDown', 'leapLand', 'holyWave', 'finisher', 'whirl', 'cast', 'swing', 'triple'].map(name => [name, (...args) => withLook(id, () => api[name](...args))]));
  return api;

}

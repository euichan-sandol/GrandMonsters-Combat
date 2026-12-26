// v2.3 skin rig: body atlas + equipment placed on per-frame hand sockets.
import { meleeReach, meleeHalfAngle } from './balance.mjs';
import { makeWeaponArt } from './weapon-art.mjs';
import { auraOf, skinInFront } from './weapon-skins.mjs';
import { halo } from './glow-cache.mjs';
// 게임 화면에서 리그 1px 이 차지하는 논리 px (actor 높이 27 × 300% ÷ VIEW.h 144)
// 픽셀 시트 베기가 준비되면 화면 쪽에서 켠다(코드 초승달을 겹쳐 그리지 않는다)
export const rigFx = { pixelSlash: false };
export const RIG_SCALE = 27 * 3 / 144;
export const CHARACTERS = {
  human: { label: '인간 기사', base: '/human-v23/', rig: 'human_rig_v2.3.json', body: 'human_body_48x48.png',
    items: ['offhand_knight_shield', 'weapon_shortsword', 'weapon_greatsword', 'slash_1', 'slash_2'] },
  elf: { label: '엘프 궁수', base: '/elf-v23/', rig: 'elf_archer_rig_v2.3.json', body: 'elf_archer_body_48x48.png',
    items: ['bow', 'arrow', 'smear'] },
  skeleton: { label: '스켈레톤 마법사', base: '/skeleton-v23/', rig: 'skeleton_mage_rig_v2.3.json', body: 'skeleton_mage_body_48x48.png',
    items: ['staff', 'magic_orb', 'smear'] },
  goblin: { label: '고블린 분쇄자', base: '/goblin-v23/', rig: 'goblin_rig_v2.3.json', body: 'goblin_body_48x48.png', version: 'goblin2',
    items: ['hammer_wood', 'axe_iron', 'hammer_war', 'shock_1', 'shock_2'] },
  slime_nun: { label: '슬라임 수녀', base: '/slime-nun-v23/', rig: 'slime_nun_rig_v2.3.json', body: 'slime_nun_body_48x48.png', version: 'nun1',
    items: ['cross_wood', 'cross_silver', 'cross_gold', 'holy_ring', 'holy_wave'] },
  // 악기 그림은 착용한 것만 weapon-skins.mjs 에서 따로 받는다
  elf_bard: { label: '엘프 바드', base: '/elf-bard-v23/', rig: 'elf_bard_rig_v2.3.json', body: 'elf_bard_body_48x48.png', version: 'eb1', items: [] },
  dragon_kin: { label: '용족 격투가', base: '/dragon-kin-v23/', rig: 'dragon_kin_rig_v2.3.json', body: 'dragon_kin_body_48x48.png', version: 'dk3',
    items: ['base', 'iron', 'obsidian', 'frost', 'molten', 'inferno', 'sun'].flatMap(t => ['claw_' + t + '_l', 'claw_' + t + '_r']).concat('claw_slash') },
  dragon_kin_dragon: { label: '용족 격투가(용폼)', base: '/dragon-kin-v23/', rig: 'dragon_kin_dragon_rig_v2.3.json', body: 'dragon_kin_dragon_48x48.png', version: 'dk3', items: [] },
};
const isClaw = name => name?.startsWith('claw_');
// 손에 들고 휘두르는 무기(검·망치·도끼)
export const isMeleeArt = name => /^(weapon|hammer|axe)_/.test(name ?? '');
const isClubArt = name => /^(hammer|axe)_/.test(name ?? '');
const load = src => new Promise((ok, fail) => {
  const img = new Image();
  img.onload = () => ok(img);
  img.onerror = () => fail(new Error('load failed: ' + src));
  img.src = src;
});

export const VIEW = { w: 160, h: 144, x: 56, y: 48 };   // canvas size and where the 48px frame sits (큰 무기 여백)

export async function loadRig(id = 'human') {
  const c = CHARACTERS[id];
  const v = c.version ? '?v=' + c.version : '';   // 그림을 바꾸면 version 을 올린다
  const [rig, body, ...items] = await Promise.all([
    fetch(c.base + c.rig + v).then(r => r.json()),
    load(c.base + c.body + v),
    ...c.items.map(n => load(c.base + n + '.png' + v)),
  ]);
  // 손에 드는 파츠는 코드로 그린 그림을 쓴다. grip·muzzle 도 그림에 맞춘다.
  const art = makeWeaponArt();
  const images = Object.fromEntries(c.items.map((n, i) => [n, items[i]]));
  for (const [name, a] of Object.entries(art)) {
    images[name] = a.img;
    rig.equipment[name] = { grip: a.grip, ...(a.muzzle && { muzzle: a.muzzle }) };
  }
  // 상위 활·지팡이의 총구 효과도 무기 색으로
  for (const [name, weapon, color] of [['arrow', 'bow_long', '#4dffa6'], ['magic_orb', 'staff_flame', '#2ad4e8']]) {
    const source = images[name];
    if (!source) continue;
    const t = document.createElement('canvas'); t.width = source.width; t.height = source.height;
    const g = t.getContext('2d');
    g.drawImage(source, 0, 0); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = 0.75; g.fillStyle = color; g.fillRect(0, 0, t.width, t.height);
    images[name + ':' + weapon] = t;
  }
  // 지팡이 폭발 스킬(Q): 손끝 구체와 발사 잔상은 화염색
  if (images.magic_orb) for (const name of ['magic_orb', 'smear']) {
    const source = images[name], t = document.createElement('canvas');
    t.width = source.width; t.height = source.height;
    const g = t.getContext('2d');
    g.drawImage(source, 0, 0); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = 0.85; g.fillStyle = '#ff2a0a'; g.fillRect(0, 0, t.width, t.height);
    images[name + ':fire'] = t;
  }
  return { rig, body, items: images };
}

// 참격 아크: 폭(px)·펼친 각도·색(바깥→안)·지속 시간
export const ARCS = {
  weapon_wood: { width: 7, sweep: 115, ms: 160, colors: ['#8fa8c8', '#e8f0fa', '#ffffff'] },
  weapon_iron: { width: 11, sweep: 130, ms: 180, colors: ['#3f86e0', '#a8d4ff', '#ffffff'] },
  weapon_greatsword: { width: 20, sweep: 165, ms: 280, colors: ['#e2620c', '#ffb02e', '#fff3b0'] },
  hammer_wood: { width: 10, sweep: 160, ms: 200, colors: ['#8a5a2e', '#d9b77c', '#fff1d0'] },
  axe_iron: { width: 13, sweep: 165, ms: 210, colors: ['#d98a1f', '#dfe7f0', '#ffffff'] },
  hammer_war: { width: 19, sweep: 170, ms: 280, colors: ['#c8500a', '#ffab24', '#ffe9a0'] },
};
const isGreat = name => name === 'weapon_greatsword';
const isHeavy = name => isGreat(name) || name === 'hammer_war';   // 타격 뒤 회수가 느린 무기
// 평타 예비 동작(ms). 타격 시점(IMPACT_MS)과 전체 시간은 그대로이고 그 안에서 앞부분을 배분한다.
// 근접은 시작하자마자 당긴 뒤 내려치고, 활·지팡이는 발사 직전에 당기거나 모은다.
export const WINDUP = { weapon_wood: 70, weapon_iron: 80, weapon_greatsword: 110, bow_wood: 70, bow_long: 90, staff_bone: 90, staff_flame: 100, hammer_wood: 90, axe_iron: 90, hammer_war: 120, cross_wood: 80, cross_silver: 80, cross_gold: 90 };
const clamp01 = v => Math.max(0, Math.min(1, v));
const easeOut = v => 1 - (1 - v) ** 3;
const turn = (from, to, k) => from + ((((to - from) % 360) + 540) % 360 - 180) * k;
// 근접 평타 자세. back: 뒤로 당긴 정도(0~1), lunge: 앞으로 뻗은 정도(0~1)
export function meleePose(weapon, elapsed) {
  const wind = isClaw(weapon) ? 60 : WINDUP[weapon];
  if (!wind || elapsed >= IMPACT_MS.attack + 60) return null;
  if (elapsed < wind) return { back: easeOut(clamp01(elapsed / (wind * 0.7))), lunge: 0, swing: 0 };
  const swing = easeOut(clamp01((elapsed - wind) / (IMPACT_MS.attack - wind)));
  return { back: 1 - swing, lunge: elapsed < IMPACT_MS.attack ? swing : 1 - clamp01((elapsed - IMPACT_MS.attack) / 60), swing };
}
// 활·지팡이: 발사 직전 구간의 진행도 0~1. 구간 밖이면 0.
export function chargeAt(weapon, state, elapsed) {
  const wind = WINDUP[weapon], since = elapsed - (IMPACT_MS[state] - wind);
  return state === 'attack' && wind && since >= 0 && since < wind ? Math.max(0.05, since / wind) : 0;
}
// 대검은 타격 뒤 회수가 느리다(타격 시점 자체는 그대로).
const RECOVER = { attack: 170, skill: 260 };
// 활은 휘두르지 않는다: 시전 중에도 활대를 세우고 겨누는 쪽으로 살짝만 기울인다.
export const BOW_TILT = { down: 10, 'down-right': 8, right: 0, 'up-right': -15, up: -8 };
// 정면 지팡이는 바닥으로 처지지 않게 앞으로 살짝 들어 시전한다.
export const STAFF_DOWN_CAST = -15;
export function heldAngle(name, angle, dir, casting) {
  if (casting && name?.startsWith('bow_')) return BOW_TILT[dir];
  if (casting && dir === 'down' && name?.startsWith('staff_')) return STAFF_DOWN_CAST;
  return angle;
}
export const actionMs = (state, weapon) => !isHeavy(weapon) ? ACTION_MS[state] : IMPACT_MS[state] + RECOVER[state] * (state === 'attack' ? 2 : 1);
// 쉬거나 걸을 때 검은 어깨에 걸쳐 바깥 위로 든다(얼굴을 가리지 않게).
const CARRY = { down: 232, 'down-right': 232, right: 222, 'up-right': 305, up: 305 };
// 망치·도끼는 머리를 위로 해 바깥쪽에 든다
const CLUB_CARRY = { down: -65, 'down-right': -65, right: -118, 'up-right': -62, up: -62 };

// Screen movement -> one of five authored directions; leftward ones are mirrored.
// prev 를 주면 경계에서 1틱마다 뒤집히지 않게 직전 방향을 조금 더 붙든다(각도 8°, 좌우는 옆 성분이 15% 넘을 때만 바꿈)
const DIR_ANGLE = { down: 90, 'down-right': 45, right: 0, 'up-right': -45, up: -90 };
export function facingFrom(dx, dy, prev = null) {
  let flip = dx < 0;
  const ax = Math.abs(dx);
  const a = Math.atan2(dy, ax) * 180 / Math.PI;       // +90 = down
  let dir = a > 67.5 ? 'down' : a > 22.5 ? 'down-right' : a >= -22.5 ? 'right' : a >= -67.5 ? 'up-right' : 'up';
  if (prev) {
    if (typeof prev.flip === 'boolean' && flip !== prev.flip && ax < Math.hypot(dx, dy) * 0.15) flip = prev.flip;
    if (prev.dir in DIR_ANGLE && Math.abs(a - DIR_ANGLE[prev.dir]) <= 30.5) dir = prev.dir;
  }
  return { dir, flip };
}

// CQB 스킨 동작 프레임: 타격 시점(IMPACT_MS)은 그대로 두고 선딜 70ms → 타격 50ms → 후딜 90ms 로 나눠 보여 준다
export function lookFrame(look, state, elapsed) {
  const list = look.frames[state], t = Math.max(0, elapsed);
  if (state === 'attack' || state === 'skill') {
    const hit = IMPACT_MS[state], phase = t < hit - 70 ? 0 : t < hit ? 1 : t < hit + 50 ? 2 : 3;
    const index = list.length >= 4 ? phase : list.length === 3 ? Math.min(phase, 2) : phase < 2 ? 0 : 1;
    return { col: list[index], before: list[Math.max(0, index - 1)] };
  }
  const col = list[Math.floor(t / (look.ms[state] && state !== 'hit' ? look.ms[state] : DURATION[state])) % list.length];
  return { col, before: col };
}

// 소총: 손에 든 위치(48px 칸 기준)와 쉴 때의 총구 각도. 조준할 때는 바라보는 방향
const GUN = { down: { x: 27, y: 36, rest: 55 }, 'down-right': { x: 29, y: 36, rest: 30 }, right: { x: 29, y: 36, rest: 12 }, 'up-right': { x: 30, y: 33, rest: -35 }, up: { x: 28, y: 31, rest: -70 } };
const SMEAR_STEPS = [[0.65, 1], [1.2, 1], [1.05, 0.7], [0.9, 0.35]];
const whites = new WeakMap();
const reds = new WeakMap();
function redOf(img) {
  if (typeof document === 'undefined') return null;
  let c = reds.get(img);
  if (!c) {
    c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = '#ff2a2a'; g.fillRect(0, 0, c.width, c.height);
    reds.set(img, c);
  }
  return c;
}
// 뒷모습 피격 컷이 없는 그림(look.backHit): 밀려남(4→2px)과 눌림을 코드로 만든다. 방향은 바라보는 쪽의 반대
export function backHitPose(dir, elapsed) {
  if ((dir !== 'up' && dir !== 'up-right') || !(elapsed >= 0 && elapsed < 200)) return null;
  const k = 1 - elapsed / 200, push = 2 + 2 * k, a = SLASH_ANGLE[dir] * Math.PI / 180;
  return { x: Math.round(-Math.cos(a) * push), y: Math.round(-Math.sin(a) * push), sx: 1 + 0.12 * k, sy: 1 - 0.14 * k };
}
// 옆으로 걸을 때 진행 방향으로 살짝 기운다(look.lean). 좌우 반전은 바깥 변환이 맡는다
export const leanPose = (dir, state) => state === 'walk' && (dir === 'right' || dir === 'down-right' || dir === 'up-right') ? { x: 1, deg: 2 } : null;
function whiteOf(img) {
  if (typeof document === 'undefined') return null;
  let c = whites.get(img);
  if (!c) {
    c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    whites.set(img, c);
  }
  return c;
}

const DURATION = { idle: 500, walk: 120, attack: 90, skill: 160, hit: 250, down: 1000 };
export const IMPACT_MS = { attack: DURATION.attack * 2, skill: DURATION.skill };   // 타격이 닿는 시점
export const ACTION_MS = { attack: DURATION.attack * 4, skill: DURATION.skill * 2 };
const SLASH_ANGLE = { down: 90, 'down-right': 45, right: 0, 'up-right': -45, up: -90 };

// externalShot: 게임에서는 날아가는 투사체를 전투 이펙트 층이 서버 좌표로 그린다.
// 강화 오라. 색과 단계는 weapon-skins.mjs 의 표를 따른다. 그림의 불투명한 점에서만 반짝인다.
const solidPoints = new WeakMap();
function pointsOf(img) {
  let points = solidPoints.get(img);
  if (points) return points;
  points = [];
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const data = g.getImageData(0, 0, c.width, c.height).data;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (data[(y * c.width + x) * 4 + 3] > 128) points.push([x, y]);
  }
  solidPoints.set(img, points);
  return points;
}
function aura(ctx, img, gx, gy, look, now, plain) {
  // plain(저사양): 숨 쉬지 않는 빛만 남기고 반짝임은 그리지 않는다
  const breath = look.pulse && !plain ? (Math.sin(now / look.pulse * Math.PI * 2) + 1) / 2 : 0.5;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';   // 빛은 이미 그린 몸·무기 뒤에만 깐다(얼굴을 물들이지 않게)
  const glow = halo(img, look.color, look.blur * (0.7 + breath * 0.6), { times: 2 });   // 겹칠수록 진하다. 한 번 만들어 재사용
  if (glow) { ctx.imageSmoothingEnabled = true; ctx.drawImage(glow.canvas, -gx - glow.pad, -gy - glow.pad); }
  ctx.restore();
  if (plain) return;
  const points = pointsOf(img);
  if (!points.length) return;
  const period = 900;
  ctx.save();
  ctx.fillStyle = look.spark;
  for (let i = 0; i < look.sparks; i++) {
    const clock = now + i * period / look.sparks * 1.7, turn = Math.floor(clock / period), p = clock / period - turn;
    if (p > 0.6) continue;
    const [x, y] = points[Math.abs((turn * 7919 + i * 104729) % points.length)];
    const size = Math.sin(p / 0.6 * Math.PI) * (look.key === 'gold' ? 3 : 2), px = Math.round(x - gx), py = Math.round(y - gy - p * 5);
    ctx.fillRect(px - size, py, size * 2 + 1, 1);
    ctx.fillRect(px, py - size, 1, size * 2 + 1);
  }
  ctx.restore();
}

export function drawRig(ctx, assets, { dir, flip, state, elapsed, loadout, externalShot, combo = 0, plus = null, now = 0, skin = null, plain = false, tint = null, bodyImage = null, comic = null }) {
  const { rig, body, items } = assets;
  const cols = rig.states[state];
  const step = Math.max(0, Math.floor(elapsed / DURATION[state]));   // rAF 시각이 시작 시각보다 살짝 이를 수 있다
  const once = state === 'attack' || state === 'skill';
  const equipped0 = typeof loadout === 'string' ? rig.loadouts[loadout] : loadout;
  const slow = once && isHeavy(equipped0?.mainHand) && elapsed >= IMPACT_MS[state];
  const at0 = slow ? Math.floor(IMPACT_MS[state] / DURATION[state]) + Math.floor((elapsed - IMPACT_MS[state]) / RECOVER[state]) : step;
  const col = once ? cols[Math.min(at0, cols.length - 1)] : cols[step % cols.length];
  const row = rig.directions.indexOf(dir);
  const sockets = rig.frameSockets[dir][col];
  const equipped = state === 'down' ? {} : { ...equipped0 };
  const look = bodyImage?.look ?? null, pick = look ? lookFrame(look, state, elapsed) : null;
  const rifle = look?.rifle && !comic?.weapon && equipped.mainHand ? look.rifle : null;
  if (isGreat(equipped.mainHand)) equipped.offHand = null;   // 대검은 양손: 방패 숨김
  const resting = state === 'idle' || state === 'walk' || state === 'hit';
  const carried = resting && isMeleeArt(equipped.mainHand);
  let behind = rig.behindBody[dir];
  if (carried) {
    const back = dir === 'up' || dir === 'up-right';   // 등이 보일 때는 검이 몸 앞에
    behind = behind.filter(h => h !== 'mainHand');
    if (!back) behind = [...behind, 'mainHand'];
  }
  // 옆을 볼 때 쉬는 지팡이는 머리 뒤로
  if (resting && dir === 'right' && equipped.mainHand?.startsWith('staff_')) behind = [...behind, 'mainHand'];

  if (skin && equipped.mainHand) {   // 상위 무기의 앞뒤 순서
    behind = behind.filter(h => h !== 'mainHand');
    if (!skinInFront(dir, skin.hold, once)) behind = [...behind, 'mainHand'];
  }

  ctx.clearRect(0, 0, VIEW.w, VIEW.h);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (flip) { ctx.translate(VIEW.w, 0); ctx.scale(-1, 1); }
  ctx.translate(VIEW.x, VIEW.y);
  if (look && state === 'hit' && elapsed < 200) ctx.translate(Math.floor(Math.max(0, elapsed) / 40) % 2 ? 1 : -1, 0);   // 미세 좌우 흔들림
  const knock = look?.backHit && state === 'hit' ? backHitPose(dir, elapsed) : null;
  if (knock) { ctx.translate(knock.x + 24, knock.y + 46); ctx.scale(knock.sx, knock.sy); ctx.translate(-24, -46); }
  const lean = look?.lean ? leanPose(dir, state) : null;
  if (lean) { ctx.translate(24 + lean.x, 46); ctx.rotate(lean.deg * Math.PI / 180); ctx.translate(-24, -46); }

  // 근접 평타: 몸을 웅크리며 뒤로 뺐다가 앞으로 뻗는다(발 기준)
  const aimAngle = SLASH_ANGLE[dir] * Math.PI / 180;
  const pose = state === 'attack' && (isMeleeArt(equipped.mainHand) || isClaw(equipped.mainHand)) ? meleePose(equipped.mainHand, elapsed) : null;
  if (pose) {
    const shift = pose.lunge * 3 - pose.back * 3;
    ctx.translate(24 + Math.cos(aimAngle) * shift, 44 + Math.sin(aimAngle) * shift * 0.6);
    ctx.scale(1 + pose.back * 0.08 - pose.lunge * 0.03, 1 - pose.back * 0.11 + pose.lunge * 0.05);
    ctx.translate(-24, -44);
  }

  const item = hand => {
    const name = equipped[hand];
    if (!name) return;
    // 코믹 스킨: 그림만 바꾼다. 손 위치·각도·앞뒤 순서는 원래 무기(방패) 그대로다.
    const fun = hand === 'mainHand' ? comic?.weapon : name.startsWith('shield_') ? comic?.shield : null;
    if (fun) {
      if (isClaw(name) && hand !== 'mainHand') return;
      const bard = name === 'instrument', pose0 = bard && skin ? (once ? skin.hold.play : skin.hold.carry) : null;
      const s = sockets[isClaw(name) ? rig.clawHand?.[dir] ?? hand : hand], [gx, gy] = fun.grip, shield = name.startsWith('shield_');
      let held = 0;
      if (!shield) {
        // 악기는 연주 자세 각도에서 45° 눕혀 든다(눕힌 그림이 얼굴을 가리지 않게)
        held = bard ? (pose0?.angle ?? 0) - 45 : carried ? (isClubArt(name) ? CLUB_CARRY : CARRY)[dir] : heldAngle(name, s.angle, dir, once);
        const [from0, sweep0] = combo === 2 ? [45, -185] : combo === 3 ? [-180, 235] : [-140, 185];
        if (pose && !isClaw(name) && elapsed < IMPACT_MS.attack) held = pose.swing ? SLASH_ANGLE[dir] + from0 + sweep0 * pose.swing : turn(held, SLASH_ANGLE[dir] + from0, pose.back);
      }
      ctx.save();
      ctx.translate(s.x + (shield ? Math.sign(s.x - 24) * 2 : carried && isClubArt(name) ? 0 : Math.sign(s.x - 24) * 2), s.y + (shield ? -5 : 0));
      if (!shield && isClaw(name) && s.x < 24) ctx.scale(-1, 1);   // 건틀렛 손이 왼쪽이면 바깥을 향하게
      ctx.rotate(held * Math.PI / 180);
      ctx.drawImage(fun.img, -gx, -gy);
      const glow = auraOf(plus?.[hand] ?? 0);
      if (glow) aura(ctx, fun.img, gx, gy, glow, now, plain);
      ctx.restore();
      return;
    }
    // 악기: 손 소켓이 곧 악기 자리다. 그림은 weapon-skins 의 rig 를 쓰고, 연주할 때는 살짝 튕긴다
    if (name === 'instrument') {
      if (hand !== 'mainHand' || !skin) return;
      const s = sockets.mainHand, pose = once ? skin.hold.play : skin.hold.carry, [gx, gy] = skin.grip;
      const strum = once && elapsed >= IMPACT_MS[state] && elapsed < IMPACT_MS[state] + 120 ? 1 : 0;
      ctx.save();
      const [ox, oy] = pose.out?.[dir] ?? [0, 0];
      ctx.translate(s.x + ox, s.y + oy - strum);
      ctx.rotate((pose.angle - strum * 6) * Math.PI / 180);
      ctx.drawImage(skin.img, -gx, -gy);
      const glow = auraOf(plus?.[hand] ?? 0);
      if (glow) aura(ctx, skin.img, gx, gy, glow, now, plain);
      ctx.restore();
      return;
    }
    const claw = isClaw(name);
    if (claw && hand !== 'mainHand') return;   // 건틀렛은 주 무기 손 한쪽에만
    // 용족의 오른손: 정면에서는 화면 왼쪽, 옆·뒤에서는 오른쪽
    const s = sockets[claw ? rig.clawHand?.[dir] ?? hand : hand], own = hand === 'mainHand' ? skin : null;   // 상위 무기는 전용 그림
    const [gx, gy] = own?.grip ?? rig.equipment[name].grip, img = own?.img ?? items[name];
    ctx.save();
    // 큰 파츠는 손 기준점을 몸 바깥쪽으로 조금 뺀다
    const side = Math.sign(s.x - 24);
    const nudge = own?.hold && dir === 'right' ? own.hold.right ?? [0, 0] : [0, 0];   // 옆모습에서 얼굴을 가리지 않게
    const outX = own?.hold ? side * own.hold.out + nudge[0] : name.startsWith('bow_') ? (dir === 'right' ? 11 : Math.sign(s.x - 24) * 8) + (name === 'bow_long' ? (s.x < 24 ? -4 : 4) + (dir === 'down' ? 3 : 0) : 0) : claw ? (dir === 'up' ? 2 : 0) : Math.sign(s.x - 24) * (name.startsWith('shield_') ? 2 : 4);
    // 어깨에 멘 둔기는 손에 딱 붙인다
    ctx.translate(s.x + (!own?.hold && carried && isClubArt(name) ? 0 : outX), s.y + (own?.hold ? own.hold.dy + nudge[1] : name.startsWith('shield_') ? -5 : name.startsWith('bow_') ? 2 : 0));
    let held = carried && hand === 'mainHand' ? (isClubArt(name) ? CLUB_CARRY : CARRY)[dir] : heldAngle(name, s.angle, dir, once);
    // 뒤로 크게 젖힌 각(SLASH-140)에서 앞으로(SLASH+45) 내려친다
    // 2타는 아래에서 위로, 3타는 머리 위까지 더 크게 젖혔다가 내려친다
    const [from0, sweep0] = combo === 2 ? [45, -185] : combo === 3 ? [-180, 235] : [-140, 185];
    if (pose && hand === 'mainHand' && !isClaw(name) && elapsed < IMPACT_MS.attack) held = pose.swing ? SLASH_ANGLE[dir] + from0 + sweep0 * pose.swing : turn(held, SLASH_ANGLE[dir] + from0, pose.back);
    ctx.rotate(own?.flat ? 0 : held * Math.PI / 180);   // 성서는 눕히지 않는다
    ctx.drawImage(img, -gx, -gy);
    const look = auraOf(plus?.[hand] ?? 0);
    if (look) aura(ctx, img, gx, gy, look, now, plain);
    ctx.restore();
  };
  // 베기 VFX: 바라보는 방향으로 크게 휩쓰는 초승달. 바깥 끝은 판정 거리(balance.mjs)에 맞춘다.
  const slash = () => {
    // 용족 건틀렛: 타격 순간 발톱 궤적(3타는 크게, 2타는 뒤집어서)
    if (once && isClaw(equipped.mainHand)) {
      const since = elapsed - IMPACT_MS[state], img = look?.claw ?? items.claw_slash;
      if (since < 0 || since >= 150 || !img) return;
      const a = SLASH_ANGLE[dir] * Math.PI / 180, size = combo === 3 ? 1.5 : 1;
      ctx.save();
      ctx.globalAlpha = 1 - (since / 150) ** 2;
      ctx.translate(24 + Math.cos(a) * 20, 32 + Math.sin(a) * 16);
      ctx.rotate(a);
      ctx.scale(size, combo === 2 ? -size : size);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      ctx.restore();
      return;
    }
    const arc = ARCS[equipped.mainHand];
    if (!once || !arc || combo === 3 || rigFx.pixelSlash) return;   // 3타는 화면 쪽에서 큰 궤적을 그린다
    const since = elapsed - IMPACT_MS[state];
    if (since < 0 || since >= arc.ms) return;
    const p = since / arc.ms, a = SLASH_ANGLE[dir] * Math.PI / 180;
    const half = Math.max(arc.sweep, meleeHalfAngle(isClubArt(equipped.mainHand) ? equipped.mainHand : equipped.mainHand === 'weapon_greatsword' ? 'greatsword' : null) * 2) * Math.PI / 360;
    // 대검 아크는 화면 균형을 위해 판정 끝보다 3px 안쪽에 그린다.
    const r = Math.min(72, meleeReach(state, equipped.mainHand) / RIG_SCALE) - (isGreat(equipped.mainHand) ? 3 : 0);
    const grown = 2 * half * Math.min(1, 0.45 + p * 1.4), up = combo === 2;
    const from = up ? a + half - grown : a - half, to = up ? a + half : a - half + grown;
    const width = arc.width * (state === 'skill' ? 1.3 : 1) * (1 - p * 0.5);
    ctx.save();
    ctx.globalAlpha = 1 - p * p;
    (tint ? [tint.sub, tint.main, tint.arcs[0]].map(rgb => 'rgb(' + rgb + ')') : combo === 2 && !isClubArt(equipped.mainHand) ? ['#e8fbff', '#8fd8ff', '#3f9fe0'] : arc.colors).forEach((color, i) => {
      const w = width * (1 - i * 0.34);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(24, 30, r, from, to);
      // 안쪽 가장자리: 끝이 뾰족한 초승달
      for (let k = 10; k >= 0; k--) { const t = from + (to - from) * k / 10; const inner = r - w * Math.sin(Math.PI * (k / 10) * 0.85); ctx.lineTo(24 + Math.cos(t) * inner, 30 + Math.sin(t) * inner); }
      ctx.fill();
    });
    ctx.restore();
  };
  // 원거리: 발사 전에는 활에 화살을 걸고, 발사 시점부터 화살이 날아가며 바람 궤적이 남는다.
  const shoot = () => {
    const r = rig.ranged;
    if (!once || !equipped.mainHand?.startsWith(r.weapon)) return;
    const deg = r.aim[dir], a = deg * Math.PI / 180, since = elapsed - IMPACT_MS[state];
    // 발사 뒤에는 발사 순간의 손 위치를 기준으로 해, 다음 프레임에서 손이 움직여도 탄도가 꺾이지 않게 한다.
    const launch = cols[Math.min(Math.floor(IMPACT_MS[state] / DURATION[state]), cols.length - 1)];
    const hand = since < 0 ? sockets.mainHand : rig.frameSockets[dir][launch].mainHand;
    const at = (name, dist, size = 1, alpha = 1) => {
      const img = (state === 'skill' && items[name + ':fire']) || (name === r.projectile ? items[name + ':' + equipped.mainHand] ?? items[name] : items[name]);
      // 지팡이처럼 muzzle 이 있는 무기는 손이 아니라 무기 끝에서 발사한다.
      const t = heldAngle(equipped.mainHand, hand.angle, dir, true) * Math.PI / 180, muzzle = rig.equipment[equipped.mainHand].muzzle ?? r.muzzle ?? 0;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(hand.x + Math.cos(t) * muzzle + Math.cos(a) * dist, hand.y + Math.sin(t) * muzzle + Math.sin(a) * dist);
      ctx.rotate(a);
      ctx.scale(size, size);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      ctx.restore();
    };
    if (since < 0) {
      const charge = chargeAt(equipped.mainHand, state, elapsed);
      if (!charge) return r.muzzle ? at(r.projectile, 0, r.charge) : at(r.projectile, 3);
      const t = heldAngle(equipped.mainHand, hand.angle, dir, true) * Math.PI / 180, muzzle = rig.equipment[equipped.mainHand].muzzle ?? r.muzzle ?? 0;
      if (r.muzzle) {
        // 지팡이 끝 오브 응축: 빛무리가 조여들며 구체가 커진다
        const x = hand.x + Math.cos(t) * muzzle, y = hand.y + Math.sin(t) * muzzle, color = state === 'skill' ? '#ff5a14' : equipped.mainHand === 'staff_flame' ? '#8ff4ff' : equipped.mainHand === 'cross_gold' ? '#ffd76a' : equipped.mainHand?.startsWith('cross_') ? '#a8ffe0' : '#e6b8ff';
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = color; ctx.globalAlpha = 0.25 + 0.4 * charge;
        ctx.beginPath(); ctx.arc(x, y, 4 + 7 * charge, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.9;
        ctx.beginPath(); ctx.arc(x, y, 18 - 12 * charge, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        return at(r.projectile, 0, r.charge + 0.8 * charge);
      }
      // 시위 당기기: 활 양 끝에서 뒤로 꺾인 줄, 끝에 가까우면 화살촉 반짝임
      const pull = 9 * easeOut(charge), outX = (dir === 'right' ? 11 : Math.sign(hand.x - 24) * 8) + (equipped.mainHand === 'bow_long' ? (hand.x < 24 ? -4 : 4) + (dir === 'down' ? 3 : 0) : 0);
      const bx = hand.x + outX, by = hand.y + 2, half = (equipped.mainHand === 'bow_long' ? 50 : 34) / 2 - 3;
      const tilt = heldAngle(equipped.mainHand, hand.angle, dir, true) * Math.PI / 180, nx = -Math.sin(tilt) * half, ny = Math.cos(tilt) * half;
      ctx.save();
      ctx.strokeStyle = '#fff6da'; ctx.lineWidth = 1;
      if (!comic?.weapon) { ctx.beginPath(); ctx.moveTo(bx + nx, by + ny); ctx.lineTo(hand.x - Math.cos(a) * pull, hand.y - Math.sin(a) * pull); ctx.lineTo(bx - nx, by - ny); ctx.stroke(); }   // 코믹 스킨에는 활시위를 걸지 않는다
      ctx.restore();
      at(r.projectile, 9 - pull);
      if (charge > 0.45) {
        const tip = 9 - pull + items[r.projectile].width / 2, x = hand.x + Math.cos(a) * tip, y = hand.y + Math.sin(a) * tip, s = 2 + 4 * Math.sin(Math.PI * (charge - 0.45) / 0.55);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x - s, y - 0.75, s * 2, 1.5); ctx.fillRect(x - 0.75, y - s, 1.5, s * 2);
      }
      return;
    }
    if (since < 150) at(r.vfx, 6, state === 'skill' ? 1.2 : 0.8, since < 75 ? 1 : 0.6);
    if (since < 200 && !externalShot) at(r.projectile, 3 + since * r.speed);
  };
  // CQB 소총: 무기 그림만 바꾼다(판정·강화 오라는 착용 무기 그대로). 타격 순간 총구에 4단계 잔상
  const since = once ? elapsed - IMPACT_MS[state] : -1;
  const gun = () => {
    const g = GUN[dir], a = once ? SLASH_ANGLE[dir] : g.rest, t = a * Math.PI / 180;
    const kick = !once ? 0 : since < 0 ? -1.5 : since < 90 ? -3 * (1 - since / 90) : 0;   // 당겼다가 반동
    const x = g.x + Math.cos(t) * kick, y = g.y + Math.sin(t) * kick;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(t);
    ctx.drawImage(rifle, -9, -Math.round(rifle.height * 0.6));
    const glow = auraOf(plus?.mainHand ?? 0);
    if (glow) aura(ctx, rifle, 9, Math.round(rifle.height * 0.6), glow, now, plain);
    ctx.restore();
  };
  // 천공 무기: 타격 순간 160ms 동안 전용 이펙트가 앞으로 뻗으며 사라진다
  const skyFx = () => {
    const fx = comic?.weapon?.vfx;
    if (!fx || since < 0 || since >= (plain ? 80 : 160)) return;   // 저사양은 뻗는 순간만
    const t = SLASH_ANGLE[dir] * Math.PI / 180, reach = 20 + since / 12;
    ctx.save();
    ctx.globalAlpha = since < 80 ? .95 : .6;
    ctx.translate(24 + Math.cos(t) * reach, 32 + Math.sin(t) * reach * .8);
    ctx.rotate(t);
    ctx.drawImage(fx, -fx.width / 2, -fx.height / 2);
    ctx.restore();
  };
  const smear = () => {
    if (since < 0 || since >= 160 || !look.smear) return;
    const [size, alpha] = SMEAR_STEPS[Math.floor(since / 40)], t = SLASH_ANGLE[dir] * Math.PI / 180;
    const big = size * (state === 'skill' ? 1.3 : combo === 3 ? 1.4 : 1), reach = 17 + since / 20;   // 앞으로 밀려 나가는 관성
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(GUN[dir].x + Math.cos(t) * reach, GUN[dir].y + Math.sin(t) * reach);
    ctx.rotate(t); ctx.scale(big, big);
    ctx.drawImage(look.smear, -look.smear.width / 2, -look.smear.height / 2);
    ctx.restore();
  };
  const hold = hand => { if (rifle && hand === 'mainHand') gun(); else item(hand); };
  behind.forEach(hold);
  const image = bodyImage ?? body, bodyCol = pick ? pick.col : col, strike = look && since >= 0 && since < 50;
  if (strike) {   // 타격 강조: 직전 자세 잔상 + 살짝 커짐(발 기준)
    const t = SLASH_ANGLE[dir] * Math.PI / 180;
    ctx.save(); ctx.globalAlpha = 0.3;
    ctx.drawImage(image, pick.before * 48, row * 48, 48, 48, -Math.cos(t) * 4, -Math.sin(t) * 3, 48, 48);
    ctx.restore();
    ctx.drawImage(image, bodyCol * 48, row * 48, 48, 48, -1, -2, 50, 50);
  } else ctx.drawImage(image, bodyCol * 48, row * 48, 48, 48, 0, 0, 48, 48);
  if (look && state === 'hit' && elapsed < 80) {   // 피격 플래시
    const white = whiteOf(image);
    if (white) { ctx.save(); ctx.globalAlpha = 0.65; ctx.drawImage(white, bodyCol * 48, row * 48, 48, 48, 0, 0, 48, 48); ctx.restore(); }
  } else if (knock && elapsed < 160) {   // 흰 점멸 뒤 붉은 점멸
    const red = redOf(image);
    if (red) { ctx.save(); ctx.globalAlpha = 0.55; ctx.drawImage(red, bodyCol * 48, row * 48, 48, 48, 0, 0, 48, 48); ctx.restore(); }
  }
  ['offHand', 'mainHand'].filter(h => !behind.includes(h)).forEach(hold);

  if (rifle) { if (once) smear(); } else if (rig.ranged) shoot(); else slash();
  skyFx();
  ctx.restore();
}

export const attackMs = ACTION_MS.attack;

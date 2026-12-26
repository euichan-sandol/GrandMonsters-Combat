// v2.3 skin rig: body atlas + equipment placed on per-frame hand sockets.
import { meleeReach, meleeHalfAngle } from './balance.mjs';
import { makeWeaponArt } from './weapon-art.mjs';
// 게임 화면에서 리그 1px 이 차지하는 논리 px (actor 높이 27 × 300% ÷ VIEW.h 144)
export const RIG_SCALE = 27 * 3 / 144;
export const CHARACTERS = {
  human: { label: '인간 기사', base: '/human-v23/', rig: 'human_rig_v2.3.json', body: 'human_body_48x48.png',
    items: ['offhand_knight_shield', 'weapon_shortsword', 'weapon_greatsword', 'slash_1', 'slash_2'] },
  elf: { label: '엘프 궁수', base: '/elf-v23/', rig: 'elf_archer_rig_v2.3.json', body: 'elf_archer_body_48x48.png',
    items: ['bow', 'arrow', 'smear'] },
  skeleton: { label: '스켈레톤 마법사', base: '/skeleton-v23/', rig: 'skeleton_mage_rig_v2.3.json', body: 'skeleton_mage_body_48x48.png',
    items: ['staff', 'magic_orb', 'smear'] },
};
const load = src => new Promise((ok, fail) => {
  const img = new Image();
  img.onload = () => ok(img);
  img.onerror = () => fail(new Error('load failed: ' + src));
  img.src = src;
});

export const VIEW = { w: 160, h: 144, x: 56, y: 48 };   // canvas size and where the 48px frame sits (큰 무기 여백)

export async function loadRig(id = 'human') {
  const c = CHARACTERS[id];
  const [rig, body, ...items] = await Promise.all([
    fetch(c.base + c.rig).then(r => r.json()),
    load(c.base + c.body),
    ...c.items.map(n => load(c.base + n + '.png')),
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
  return { rig, body, items: images };
}

// 참격 아크: 폭(px)·펼친 각도·색(바깥→안)·지속 시간
export const ARCS = {
  weapon_wood: { width: 7, sweep: 115, ms: 160, colors: ['#8fa8c8', '#e8f0fa', '#ffffff'] },
  weapon_iron: { width: 11, sweep: 130, ms: 180, colors: ['#3f86e0', '#a8d4ff', '#ffffff'] },
  weapon_greatsword: { width: 20, sweep: 165, ms: 280, colors: ['#e2620c', '#ffb02e', '#fff3b0'] },
};
const isGreat = name => name === 'weapon_greatsword';
// 평타 예비 동작(ms). 타격 시점(IMPACT_MS)과 전체 시간은 그대로이고 그 안에서 앞부분을 배분한다.
// 근접은 시작하자마자 당긴 뒤 내려치고, 활·지팡이는 발사 직전에 당기거나 모은다.
export const WINDUP = { weapon_wood: 70, weapon_iron: 80, weapon_greatsword: 110, bow_wood: 70, bow_long: 90, staff_bone: 90, staff_flame: 100 };
const clamp01 = v => Math.max(0, Math.min(1, v));
const easeOut = v => 1 - (1 - v) ** 3;
const turn = (from, to, k) => from + ((((to - from) % 360) + 540) % 360 - 180) * k;
// 근접 평타 자세. back: 뒤로 당긴 정도(0~1), lunge: 앞으로 뻗은 정도(0~1)
export function meleePose(weapon, elapsed) {
  const wind = WINDUP[weapon];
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
export const actionMs = (state, weapon) => !isGreat(weapon) ? ACTION_MS[state] : IMPACT_MS[state] + RECOVER[state] * (state === 'attack' ? 2 : 1);
// 쉬거나 걸을 때 검은 어깨에 걸쳐 바깥 위로 든다(얼굴을 가리지 않게).
const CARRY = { down: 232, 'down-right': 232, right: 222, 'up-right': 305, up: 305 };

// Screen movement -> one of five authored directions; leftward ones are mirrored.
export function facingFrom(dx, dy) {
  const flip = dx < 0, ax = Math.abs(dx);
  const a = Math.atan2(dy, ax) * 180 / Math.PI;       // +90 = down
  const dir = a > 67.5 ? 'down' : a > 22.5 ? 'down-right' : a >= -22.5 ? 'right' : a >= -67.5 ? 'up-right' : 'up';
  return { dir, flip };
}

const DURATION = { idle: 500, walk: 120, attack: 90, skill: 160, hit: 250, down: 1000 };
export const IMPACT_MS = { attack: DURATION.attack * 2, skill: DURATION.skill };   // 타격이 닿는 시점
export const ACTION_MS = { attack: DURATION.attack * 4, skill: DURATION.skill * 2 };
const SLASH_ANGLE = { down: 90, 'down-right': 45, right: 0, 'up-right': -45, up: -90 };

// externalShot: 게임에서는 날아가는 투사체를 전투 이펙트 층이 서버 좌표로 그린다.
export function drawRig(ctx, assets, { dir, flip, state, elapsed, loadout, externalShot, combo = 0 }) {
  const { rig, body, items } = assets;
  const cols = rig.states[state];
  const step = Math.max(0, Math.floor(elapsed / DURATION[state]));   // rAF 시각이 시작 시각보다 살짝 이를 수 있다
  const once = state === 'attack' || state === 'skill';
  const equipped0 = typeof loadout === 'string' ? rig.loadouts[loadout] : loadout;
  const slow = once && isGreat(equipped0?.mainHand) && elapsed >= IMPACT_MS[state];
  const at0 = slow ? Math.floor(IMPACT_MS[state] / DURATION[state]) + Math.floor((elapsed - IMPACT_MS[state]) / RECOVER[state]) : step;
  const col = once ? cols[Math.min(at0, cols.length - 1)] : cols[step % cols.length];
  const row = rig.directions.indexOf(dir);
  const sockets = rig.frameSockets[dir][col];
  const equipped = state === 'down' ? {} : { ...equipped0 };
  if (isGreat(equipped.mainHand)) equipped.offHand = null;   // 대검은 양손: 방패 숨김
  const resting = state === 'idle' || state === 'walk' || state === 'hit';
  const carried = resting && equipped.mainHand?.startsWith('weapon_');
  let behind = rig.behindBody[dir];
  if (carried) {
    const back = dir === 'up' || dir === 'up-right';   // 등이 보일 때는 검이 몸 앞에
    behind = behind.filter(h => h !== 'mainHand');
    if (!back) behind = [...behind, 'mainHand'];
  }
  // 옆을 볼 때 쉬는 지팡이는 머리 뒤로
  if (resting && dir === 'right' && equipped.mainHand?.startsWith('staff_')) behind = [...behind, 'mainHand'];

  ctx.clearRect(0, 0, VIEW.w, VIEW.h);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (flip) { ctx.translate(VIEW.w, 0); ctx.scale(-1, 1); }
  ctx.translate(VIEW.x, VIEW.y);

  // 근접 평타: 몸을 웅크리며 뒤로 뺐다가 앞으로 뻗는다(발 기준)
  const aimAngle = SLASH_ANGLE[dir] * Math.PI / 180;
  const pose = state === 'attack' && equipped.mainHand?.startsWith('weapon_') ? meleePose(equipped.mainHand, elapsed) : null;
  if (pose) {
    const shift = pose.lunge * 3 - pose.back * 3;
    ctx.translate(24 + Math.cos(aimAngle) * shift, 44 + Math.sin(aimAngle) * shift * 0.6);
    ctx.scale(1 + pose.back * 0.08 - pose.lunge * 0.03, 1 - pose.back * 0.11 + pose.lunge * 0.05);
    ctx.translate(-24, -44);
  }

  const item = hand => {
    const name = equipped[hand];
    if (!name) return;
    const s = sockets[hand], [gx, gy] = rig.equipment[name].grip;
    ctx.save();
    // 큰 파츠는 손 기준점을 몸 바깥쪽으로 조금 뺀다
    const outX = name.startsWith('bow_') ? (dir === 'right' ? 11 : Math.sign(s.x - 24) * 8) + (name === 'bow_long' ? (s.x < 24 ? -4 : 4) + (dir === 'down' ? 3 : 0) : 0) : Math.sign(s.x - 24) * (name.startsWith('shield_') ? 2 : 4);
    ctx.translate(s.x + outX, s.y + (name.startsWith('shield_') ? -5 : name.startsWith('bow_') ? 2 : 0));
    let held = carried && hand === 'mainHand' ? CARRY[dir] : heldAngle(name, s.angle, dir, once);
    // 뒤로 크게 젖힌 각(SLASH-140)에서 앞으로(SLASH+45) 내려친다
    // 2타는 아래에서 위로, 3타는 머리 위까지 더 크게 젖혔다가 내려친다
    const [from0, sweep0] = combo === 2 ? [45, -185] : combo === 3 ? [-180, 235] : [-140, 185];
    if (pose && hand === 'mainHand' && elapsed < IMPACT_MS.attack) held = pose.swing ? SLASH_ANGLE[dir] + from0 + sweep0 * pose.swing : turn(held, SLASH_ANGLE[dir] + from0, pose.back);
    ctx.rotate(held * Math.PI / 180);
    ctx.drawImage(items[name], -gx, -gy);
    ctx.restore();
  };
  // 베기 VFX: 바라보는 방향으로 크게 휩쓰는 초승달. 바깥 끝은 판정 거리(balance.mjs)에 맞춘다.
  const slash = () => {
    const arc = ARCS[equipped.mainHand];
    if (!once || !arc || combo === 3) return;   // 3타는 화면 쪽에서 큰 궤적을 그린다
    const since = elapsed - IMPACT_MS[state];
    if (since < 0 || since >= arc.ms) return;
    const p = since / arc.ms, a = SLASH_ANGLE[dir] * Math.PI / 180;
    const half = Math.max(arc.sweep, meleeHalfAngle(equipped.mainHand === 'weapon_greatsword' ? 'greatsword' : null) * 2) * Math.PI / 360;
    // 대검 아크는 화면 균형을 위해 판정 끝보다 3px 안쪽에 그린다.
    const r = Math.min(72, meleeReach(state, equipped.mainHand) / RIG_SCALE) - (isGreat(equipped.mainHand) ? 3 : 0);
    const grown = 2 * half * Math.min(1, 0.45 + p * 1.4), up = combo === 2;
    const from = up ? a + half - grown : a - half, to = up ? a + half : a - half + grown;
    const width = arc.width * (state === 'skill' ? 1.3 : 1) * (1 - p * 0.5);
    ctx.save();
    ctx.globalAlpha = 1 - p * p;
    (combo === 2 ? ['#e8fbff', '#8fd8ff', '#3f9fe0'] : arc.colors).forEach((color, i) => {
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
      const img = name === r.projectile ? items[name + ':' + equipped.mainHand] ?? items[name] : items[name];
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
        const x = hand.x + Math.cos(t) * muzzle, y = hand.y + Math.sin(t) * muzzle, color = equipped.mainHand === 'staff_flame' ? '#8ff4ff' : '#e6b8ff';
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
      ctx.beginPath(); ctx.moveTo(bx + nx, by + ny); ctx.lineTo(hand.x - Math.cos(a) * pull, hand.y - Math.sin(a) * pull); ctx.lineTo(bx - nx, by - ny); ctx.stroke();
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
  behind.forEach(item);
  ctx.drawImage(body, col * 48, row * 48, 48, 48, 0, 0, 48, 48);
  ['offHand', 'mainHand'].filter(h => !behind.includes(h)).forEach(item);

  if (rig.ranged) shoot(); else slash();
  ctx.restore();
}

export const attackMs = ACTION_MS.attack;

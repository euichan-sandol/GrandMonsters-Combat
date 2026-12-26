// v2.3 skin rig: body atlas + equipment placed on per-frame hand sockets.
import { meleeReach } from './balance.mjs';
// 게임 화면에서 리그 1px 이 차지하는 논리 px (actor 높이 27 × 150% ÷ VIEW.h 72)
export const RIG_SCALE = 27 * 1.5 / 72;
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

export const VIEW = { w: 96, h: 72, x: 24, y: 14 };   // canvas size and where the 48px frame sits

export async function loadRig(id = 'human') {
  const c = CHARACTERS[id];
  const [rig, body, ...items] = await Promise.all([
    fetch(c.base + c.rig).then(r => r.json()),
    load(c.base + c.body),
    ...c.items.map(n => load(c.base + n + '.png')),
  ]);
  return { rig, body, items: Object.fromEntries(c.items.map((n, i) => [n, items[i]])) };
}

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
export function drawRig(ctx, assets, { dir, flip, state, elapsed, loadout, externalShot }) {
  const { rig, body, items } = assets;
  const cols = rig.states[state];
  const step = Math.max(0, Math.floor(elapsed / DURATION[state]));   // rAF 시각이 시작 시각보다 살짝 이를 수 있다
  const once = state === 'attack' || state === 'skill';
  const col = once ? cols[Math.min(step, cols.length - 1)] : cols[step % cols.length];
  const row = rig.directions.indexOf(dir);
  const sockets = rig.frameSockets[dir][col];
  const equipped = state === 'down' ? {} : typeof loadout === 'string' ? rig.loadouts[loadout] : loadout;
  const behind = rig.behindBody[dir];

  ctx.clearRect(0, 0, VIEW.w, VIEW.h);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (flip) { ctx.translate(VIEW.w, 0); ctx.scale(-1, 1); }
  ctx.translate(VIEW.x, VIEW.y);

  const item = hand => {
    const name = equipped[hand];
    if (!name) return;
    const s = sockets[hand], [gx, gy] = rig.equipment[name].grip;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle * Math.PI / 180);
    ctx.drawImage(items[name], -gx, -gy);
    ctx.restore();
  };
  // 베기 VFX: 바라보는 방향으로 회전해 몸 바깥쪽, 맨 앞에 그린다(위를 볼 때도 가려지지 않게).
  const slash = () => {
    if (!once || !equipped.mainHand) return;
    const since = elapsed - IMPACT_MS[state];
    if (since < 0 || since >= 150) return;
    const img = items[since < 75 ? 'slash_1' : 'slash_2'];
    const a = SLASH_ANGLE[dir] * Math.PI / 180;
    const size = (equipped.mainHand === 'weapon_greatsword' ? 1.6 : 1.25) * (state === 'skill' ? 1.2 : 1);
    ctx.save();
    ctx.globalAlpha = since < 75 ? 1 : 0.7;
    // 그림 바깥 끝이 판정 거리(balance.mjs MELEE)와 같게. 캔버스 밖으로는 나가지 않는다(48).
    const out = Math.min(48, meleeReach(state, equipped.mainHand) / RIG_SCALE) - img.width * size / 2;
    ctx.translate(24 + Math.cos(a) * out, 30 + Math.sin(a) * out);
    ctx.rotate(a);
    ctx.scale(size, size);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    ctx.restore();
  };
  // 원거리: 발사 전에는 활에 화살을 걸고, 발사 시점부터 화살이 날아가며 바람 궤적이 남는다.
  const shoot = () => {
    const r = rig.ranged;
    if (!once || equipped.mainHand !== r.weapon) return;
    const deg = r.aim[dir], a = deg * Math.PI / 180, since = elapsed - IMPACT_MS[state];
    // 발사 뒤에는 발사 순간의 손 위치를 기준으로 해, 다음 프레임에서 손이 움직여도 탄도가 꺾이지 않게 한다.
    const launch = cols[Math.min(Math.floor(IMPACT_MS[state] / DURATION[state]), cols.length - 1)];
    const hand = since < 0 ? sockets.mainHand : rig.frameSockets[dir][launch].mainHand;
    const at = (name, dist, size = 1, alpha = 1) => {
      const img = items[name];
      // 지팡이처럼 muzzle 이 있는 무기는 손이 아니라 무기 끝에서 발사한다.
      const t = hand.angle * Math.PI / 180, muzzle = r.muzzle || 0;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(hand.x + Math.cos(t) * muzzle + Math.cos(a) * dist, hand.y + Math.sin(t) * muzzle + Math.sin(a) * dist);
      ctx.rotate(a);
      ctx.scale(size, size);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      ctx.restore();
    };
    if (since < 0) return r.muzzle ? at(r.projectile, 0, r.charge) : at(r.projectile, 3);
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

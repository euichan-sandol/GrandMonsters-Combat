// Human v2.3 skin rig: body atlas + equipment placed on per-frame hand sockets.
const BASE = '/human-v23/';
const ITEMS = ['offhand_knight_shield', 'weapon_shortsword', 'weapon_greatsword', 'slash_1', 'slash_2'];
const load = src => new Promise((ok, fail) => {
  const img = new Image();
  img.onload = () => ok(img);
  img.onerror = () => fail(new Error('load failed: ' + src));
  img.src = src;
});

export const VIEW = { w: 96, h: 72, x: 24, y: 14 };   // canvas size and where the 48px frame sits

export async function loadRig() {
  const [rig, body, ...items] = await Promise.all([
    fetch(BASE + 'human_rig_v2.3.json').then(r => r.json()),
    load(BASE + 'human_body_48x48.png'),
    ...ITEMS.map(n => load(BASE + n + '.png')),
  ]);
  return { rig, body, items: Object.fromEntries(ITEMS.map((n, i) => [n, items[i]])) };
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

export function drawRig(ctx, assets, { dir, flip, state, elapsed, loadout }) {
  const { rig, body, items } = assets;
  const cols = rig.states[state];
  const step = Math.floor(elapsed / DURATION[state]);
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
    ctx.translate(24 + Math.cos(a) * 17, 30 + Math.sin(a) * 17);
    ctx.rotate(a);
    ctx.scale(size, size);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    ctx.restore();
  };
  behind.forEach(item);
  ctx.drawImage(body, col * 48, row * 48, 48, 48, 0, 0, 48, 48);
  ['offHand', 'mainHand'].filter(h => !behind.includes(h)).forEach(item);

  slash();
  ctx.restore();
}

export const attackMs = ACTION_MS.attack;

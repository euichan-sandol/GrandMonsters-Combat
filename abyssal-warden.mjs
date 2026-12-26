// 보스 '심해 감시자'. 1페이즈 소용돌이·삼지창·내려찍기, 2페이즈 껍질 보호막(촉수 코어를 부수면 그로기)과 심연 빔.
import { ABYSSAL as A } from './balance.mjs';
import * as AREA from './abyssal-terrain.mjs';
import { safe } from './abyssal-mobs.mjs';

export const WARDEN_ID = 690;
export const WARDEN_NAME = '심해 감시자';
const W = A.warden;
const px = o => [o.x * 4.8, o.y * 2.7];

export function createWarden({ battle, zone, mode, mobs, addCore, cores, clearCores, onDeath, area = AREA }) {
  const mob = { id: WARDEN_ID, boss: true, zone, gold: 0, radius: W.radius, type: 'abyssal_warden' };
  const threat = new Map(), damagers = new Map();
  let marks = [], state = 'dormant', since = 0, seq = 0, flip = false, patternAt = 0, turn = 0, phase = 1, shell = false, engaged = false, nextMark = 1, last = null, scaled = 1;
  const enter = (next, now) => { state = next; since = now; seq++; };
  let haltUntil = 0;   // GM 시간 정지가 끝나는 시각
  const place = (x, y) => Object.assign(mob, { x: x / 4.8, y: y / 2.7 });
  const inList = on => { const i = mobs.indexOf(mob); if (on && i < 0) mobs.push(mob); if (!on && i >= 0) mobs.splice(i, 1); };
  function clear(now) {
    place(area.LAIR.x, area.LAIR.y); mob.hp = mob.maxHp = mode().wardenHp;
    Object.assign(mob, { downAt: 0, slowUntil: 0, tauntUntil: 0, groggyUntil: 0 });
    threat.clear(); damagers.clear(); marks = []; engaged = false; turn = 0; phase = 1; shell = false; scaled = 1; haltUntil = 0; clearCores();
    since = now; seq++;
  }
  function dormant(now) { clear(now); state = 'dormant'; inList(false); }
  function spawn(now) { clear(now); state = 'idle'; inList(true); patternAt = now + W.firstDelayMs; }
  dormant(0);

  // GM 스킬: 시간 정지·강제 그로기
  function halt(until, now, next) {
    if (state === 'dormant' || state === 'dead') return;
    marks = []; enter(next, now); haltUntil = Math.max(haltUntil, until); patternAt = haltUntil + mode().patternDelayMs;
  }
  mob.stasis = (until, now) => halt(until, now, shell ? 'shell' : 'idle');
  mob.stagger = (ms, now) => { if (state === 'dormant' || state === 'dead') return; if (shell) return halt(now + ms, now, 'shell'); marks = []; enter('stun', now); };
  mob.receive = ({ by, amount, now, pierce }) => {
    if (state === 'dormant' || state === 'dead' || (shell && !pierce) || mob.hp <= 0) return { damage: 0, killed: false };
    let damage = Math.max(0, Math.round(amount * (state === 'stun' ? W.stunTaken : 1)));
    const floor = phase === 1 ? Math.ceil(mob.maxHp * W.phase2At) : 0;   // 페이즈를 건너뛰지 못한다
    damage = Math.min(damage, pierce ? mob.hp : mob.hp - floor);
    if (!(damage > 0)) return { damage: 0, killed: false };
    mob.hp -= damage;
    threat.set(by, (threat.get(by) ?? 0) + damage * (battle.threatOf?.(by) ?? 1));
    damagers.set(by, (damagers.get(by) ?? 0) + damage);
    engaged = true;
    if (floor && mob.hp <= floor && mob.hp > 0) {
      phase = 2; shell = true; marks = []; turn = 0; enter('shell', now); patternAt = now + mode().patternDelayMs;
      const n = mode().cores;
      for (let i = 0; i < n; i++) {
        const a = Math.PI * 2 * i / n + 0.6;
        const [x, y] = [[W.coreRing, W.coreRing * 0.7]].map(([rx, ry]) => [mob.x * 4.8 + Math.cos(a) * rx, mob.y * 2.7 + Math.sin(a) * ry])[0];
        addCore(Math.max(60, Math.min(area.W - 50, x)), Math.max(90, Math.min(area.H - 40, y)), i, mode().coreHp);
      }
    }
    if (mob.hp === 0) { mob.downAt = now; marks = []; enter('dead', now); inList(true); onDeath(damagers, now); }
    return { damage, killed: mob.hp === 0 };
  };

  const mark = (now, spec, shape) => marks.push({ id: nextMark++, at: now, hitAt: now + Math.round(spec.windupMs * mode().windupMult), damage: Math.round(spec.damage * mode().wardenDamage), knockback: spec.knockback ?? 0, radius: spec.radius, ...shape });
  const toward = (from, to) => { const dx = to[0] - from[0], dy = to[1] - from[1], len = Math.hypot(dx, dy) || 1; return { ux: dx / len, uy: dy / len }; };
  function start(name, target, alive, now) {
    const at = px(mob), aim = px(target);
    if (aim[0] !== at[0]) flip = aim[0] < at[0];
    if (name === 'vortex') for (const p of alive) { const [x, y] = px(p); mark(now, W.vortex, { shape: 'circle', x, y, look: 'vortex' }); }
    else if (name === 'slam') mark(now, W.slam, { shape: 'circle', x: at[0], y: at[1] });
    else mark(now, W[name], { shape: 'line', x: at[0], y: at[1], ...toward(at, aim), halfWidth: W[name].halfWidth, look: name === 'beam' ? 'beam' : 'trident' });
    enter(name, now);
  }
  const inside = (m, p) => {
    const [x, y] = px(p), dx = x - m.x, dy = y - m.y;
    if (m.shape === 'circle') return Math.hypot(dx, dy) <= m.radius;
    const along = dx * m.ux + dy * m.uy;
    return along >= 0 && along <= m.radius && Math.abs(dx * m.uy - dy * m.ux) <= m.halfWidth;
  };
  function resolve(alive, now, moved) {
    for (let i = marks.length - 1; i >= 0; i--) {
      const m = marks[i];
      if (now < m.hitAt) continue;
      marks.splice(i, 1);
      for (const p of alive) {
        if (!inside(m, p)) continue;
        if (safe(p, now)) { battle.dodged(p, now); continue; }
        battle.damagePlayer(p, m.damage, now, mob.id);
        if (m.knockback && !battle.isDown(p.id)) {   // 음수면 중심으로 끌어당긴다
          const u = toward([m.x, m.y], px(p)), d = m.knockback;
          Object.assign(p, area.move(p.x, p.y, u.ux * d / 4.8, u.uy * d / 2.7)); moved.add(p);
        }
      }
    }
  }
  function step(now, alive, moved) {
    const dt = last === null ? 0 : Math.min(100, Math.max(0, now - last));
    last = now;
    if (state === 'dormant' || state === 'dead' || !alive.length || now < haltUntil) return;
    if (alive.length > scaled) { const extra = (alive.length - scaled) * mode().wardenHpPerExtra; scaled = alive.length; mob.maxHp += extra; mob.hp += extra; }
    if (!engaged) { if (now < patternAt) return; engaged = true; }
    resolve(alive, now, moved);
    let target = null, score = -1;
    for (const p of alive) { const s = threat.get(p.id) ?? 0; if (s > score) { target = p; score = s; } }
    if (shell && !cores().length) { shell = false; marks = []; clearCores(); enter('stun', now); return; }
    const t = now - since;
    if (state === 'stun') { if (t >= W.stunMs) { patternAt = now + mode().patternDelayMs; enter('idle', now); } return; }
    if (state === 'idle' || state === 'walk' || state === 'shell') {
      if (now >= patternAt) {
        const order = shell ? ['vortex'] : phase === 2 ? W.order2 : W.order;
        start(order[turn++ % order.length], target, alive, now);
        return;
      }
      if (shell) return;
      const [bx, by] = px(mob), [tx, ty] = px(target), d = Math.hypot(tx - bx, ty - by);
      if (tx !== bx) flip = tx < bx;
      if (d <= W.stopRange) { if (state !== 'idle') enter('idle', now); return; }
      const go = Math.min(W.speed * dt, d - W.stopRange), x = bx + (tx - bx) / d * go, y = by + (ty - by) / d * go;
      if (!area.isBlocked(x, y)) { place(x, y); if (state !== 'walk') enter('walk', now); }
    } else if (!marks.length) {
      patternAt = now + mode().patternDelayMs * (shell ? 2 : 1); enter(shell ? 'shell' : 'idle', now);
    }
  }
  const view = now => ({
    kind: 'abyssal', id: WARDEN_ID, name: WARDEN_NAME, x: mob.x, y: mob.y, hp: mob.hp, maxHp: mob.maxHp, state, seq, t: now - since, flip, engaged, phase,
    invincible: shell, cores: cores().length, coreNeed: mode().cores,
    marks: marks.map(m => ({ id: m.id, shape: m.shape, x: m.x, y: m.y, r: m.radius, ux: m.ux, uy: m.uy, halfWidth: m.halfWidth, look: m.look, p: Math.min(1, (now - m.at) / (m.hitAt - m.at)), left: Math.max(0, m.hitAt - now) })),
  });
  return { mob, step, view, spawn, dormant, state: () => state, since: () => since, engaged: () => engaged };
}

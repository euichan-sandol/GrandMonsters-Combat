// 심해 신전 일반 몬스터 4종과 2페이즈 촉수 코어. 체력·회피·카운터는 여기서 서버가 정한다.
// battle.damageMob 은 receive 가 있는 대상의 피해를 여기에 맡긴다.
import { ABYSSAL as A } from './balance.mjs';
import * as AREA from './abyssal-terrain.mjs';

const px = o => [o.x * 4.8, o.y * 2.7];
const dist = (a, b) => Math.hypot((a.x - b.x) * 4.8, (a.y - b.y) * 2.7);
const unit = (from, to) => { const dx = (to.x - from.x) * 4.8, dy = (to.y - from.y) * 2.7, d = Math.hypot(dx, dy) || 1; return [dx / d, dy / d]; };
export const safe = (p, now) => now < (p.invulnUntil ?? 0) || now < (p.coopUntil ?? 0);

export function createAbyssalMobs({ battle, rewards, zone, mode, onKill = () => {}, baseId = 700, spawns = AREA.SPAWNS }) {
  const list = [];
  let fields = [], nextField = 1, nextSpawn = 1;
  const spot = (x, y) => ({ x: x / 4.8, y: y / 2.7 });

  function make(type, x, y, id, hp, extra = {}) {
    const mob = { id, type, zone, radius: type === 'coral_golem' ? 24 : 18, facing: -1, gold: 0, home: spot(x, y), ...spot(x, y), hp, maxHp: hp, downAt: 0, state: 'idle', readyAt: 0, dodgeReadyAt: 0, ...extra };
    mob.receive = ({ by, amount, now, pierce }) => receive(mob, by, amount, now, pierce);
    return mob;
  }
  function spawnField() {
    list.length = 0; fields = [];
    spawns.forEach(([type, x, y], i) => list.push(make(type, x, y, baseId + i, Math.round(A.mobs[type].hp * mode().mobHp))));
  }
  function addCore(x, y, i, hp) { const m = make('abyss_core', x, y, baseId + 80 + i, hp, { core: true, spawnId: 'core' + nextSpawn++ }); list.push(m); return m; }
  const cores = () => list.filter(m => m.core && m.hp > 0);
  function clearCores() { for (let i = list.length - 1; i >= 0; i--) if (list[i].core) list.splice(i, 1); }

  let targets = [];
  // 회피: 대기가 끝났으면 맞지 않고 옆으로 빠졌다가 때린 사람에게 카운터
  function receive(m, by, amount, now, pierce) {
    if (m.hp <= 0) return { damage: 0, killed: false };
    const from = targets.find(p => p.id === by);
    if (!m.core && !pierce && now >= m.dodgeReadyAt && !(now < (m.stunUntil ?? 0))) {
      m.dodgeReadyAt = now + mode().dodgeCooldownMs;
      m.dodgeAt = now; m.after = { x: m.x, y: m.y };
      if (from) {
        const [ux, uy] = unit(from, m), side = (m.id + nextSpawn++) % 2 ? 1 : -1;
        Object.assign(m, AREA.move(m.x, m.y, -uy * side * A.dodge.distance / 4.8, ux * side * A.dodge.distance / 2.7));
        m.counter = { at: now + A.dodge.counterMs, to: by };
        m.windup = null;
      }
      return { damage: 0, killed: false };
    }
    let damage = Math.max(0, Math.round(amount));
    // 산호 골렘: 바라보는 쪽에서 들어온 공격은 대부분 막는다
    if (m.type === 'coral_golem' && !pierce && from && !(now < (m.stunUntil ?? 0))) {
      const [ux] = unit(m, from);
      if (ux * m.facing >= Math.cos(A.guard.halfAngle * Math.PI / 180)) { damage = Math.max(1, Math.round(damage * A.guard.taken)); m.guardUntil = now + 300; }
    }
    damage = Math.min(damage, m.hp);
    m.hp -= damage;
    if (damage) m.provoked = by;
    const killed = m.hp === 0;
    if (killed) {
      Object.assign(m, { downAt: now, windup: null, counter: null, state: 'idle' });
      if (!m.core) onKill(by, m, mode().rewardMult);
    }
    return { damage, killed };
  }

  const hurt = (m, p, amount, now) => {
    if (battle.isDown(p.id)) return;
    if (safe(p, now)) { battle.dodged(p, now); return; }
    battle.damagePlayer(p, Math.round(amount * mode().mobDamage), now, m.id);
  };
  function strike(m, w, alive, now) {
    const spec = A.mobs[m.type];
    m.attackSeq = (m.attackSeq ?? 0) + 1; m.struckAt = m.attackedAt = now;
    for (const p of alive) {
      const dx = (p.x - m.x) * 4.8, dy = (p.y - m.y) * 2.7, d = Math.hypot(dx, dy);
      const inside = w.shape === 'line' ? (along => along >= 0 && along <= w.radius && Math.abs(dx * w.uy - dy * w.ux) <= w.halfWidth)(dx * w.ux + dy * w.uy)
        : w.shape === 'cone' ? d <= w.radius && (d <= 12 || dx * w.ux + dy * w.uy >= d * Math.cos(w.halfAngle * Math.PI / 180))
        : d <= w.radius;
      if (inside) hurt(m, p, spec.damage, now);
    }
    if (m.type === 'abyss_jelly') fields.push({ id: nextField++, x: m.x * 4.8, y: m.y * 2.7, r: A.jellyField.radius, until: now + A.jellyField.ms });
  }
  function begin(m, target, now) {
    const spec = A.mobs[m.type], [ux, uy] = unit(m, target), base = { at: now, duration: spec.windupMs, ux, uy };
    m.windup = m.type === 'abyss_squid' ? { ...base, shape: 'line', radius: spec.range, halfWidth: spec.halfWidth }
      : m.type === 'abyss_scout' ? { ...base, shape: 'cone', radius: spec.range + 16, halfAngle: 50 }
      : { ...base, shape: 'circle', radius: m.type === 'coral_golem' ? spec.range + 8 : A.jellyField.radius };
    m.readyAt = now + spec.windupMs + spec.intervalMs;
  }
  function step(now, alive, dt) {
    targets = alive;
    fields = fields.filter(f => now < f.until);
    for (const m of list) {
      if (m.core || m.boss) continue;   // 감시자는 abyssal-warden 이 따로 움직인다
      if (m.hp <= 0) {
        if (now - m.downAt >= A.mobRespawnMs) Object.assign(m, { ...m.home, hp: m.maxHp, downAt: 0, dodgeReadyAt: 0, provoked: null });
        continue;
      }
      if (now < (m.stunUntil ?? 0)) { m.windup = null; m.counter = null; m.state = 'idle'; continue; }
      if (m.counter && now >= m.counter.at) {   // 카운터
        const p = alive.find(a => a.id === m.counter.to);
        m.counter = null;
        if (p && dist(m, p) <= A.mobs[m.type].range + A.dodge.distance) {
          m.facing = p.x < m.x ? -1 : 1;
          m.attackSeq = (m.attackSeq ?? 0) + 1; m.struckAt = m.attackedAt = now;
          hurt(m, p, A.mobs[m.type].damage * mode().counterMult, now);
        }
        continue;
      }
      if (m.windup) {
        if (now - m.windup.at >= m.windup.duration) { const w = m.windup; m.windup = null; strike(m, w, alive, now); }
        continue;
      }
      let target = null, best = Infinity;
      for (const p of alive) { const d = dist(m, p); if (d < best && (d <= A.mobAggro || p.id === m.provoked)) { best = d; target = p; } }
      if (!target) { m.state = 'idle'; continue; }
      m.facing = target.x < m.x ? -1 : 1;
      const spec = A.mobs[m.type];
      // 촉수병은 가까이 붙으면 물러선다
      const retreat = m.type === 'abyss_squid' && best < spec.retreat;
      if (!retreat && best <= spec.range) {
        m.state = 'idle';
        if (now >= m.readyAt) begin(m, target, now);
        continue;
      }
      const [ux, uy] = unit(m, target), go = spec.speed * dt * (retreat ? -1 : 1);
      const next = AREA.move(m.x, m.y, ux * go / 4.8, uy * go / 2.7);
      m.state = next.x !== m.x || next.y !== m.y ? 'walk' : 'idle';
      Object.assign(m, next);
      if (retreat && m.state === 'idle' && now >= m.readyAt) begin(m, target, now);
    }
  }
  const slowAt = p => fields.some(f => Math.hypot(p.x * 4.8 - f.x, p.y * 2.7 - f.y) <= f.r);
  spawnField();
  return { list, step, addCore, cores, clearCores, spawnField, slowAt, fields: () => fields, px };
}

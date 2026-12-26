// 설원 몬스터의 특수 공격: 서리 슬라임의 얼음 침(빙결), 눈사람의 직선 돌진(넉백·벽 충돌 그로기).
import { freeze } from './cold.mjs';
import { SNOW_ATTACKS as A } from './balance.mjs';
import * as SNOW from './snow-terrain.mjs';

export const SNOW_KINDS = new Set(['frost_slime', 'snow_charger']);

export function createSnowAttacks({ damagePlayer, dodged, isDown, chill = () => {} }) {
  const bolts = [];
  let nextBolt = 1;
  const px = o => [o.x * 4.8, o.y * 2.7];
  const evaded = (p, now) => now < (p.invulnUntil ?? 0) && (dodged(p, now), true);

  // 공격 예고를 시작한다. 방향은 이때 정해지고 바뀌지 않는다.
  function start(m, target, now) {
    const spec = A[m.type], dx = (target.x - m.x) * 4.8, dy = (target.y - m.y) * 2.7, len = Math.hypot(dx, dy) || 1;
    m.windup = { at: now, duration: m.windupMs, shape: 'line', radius: spec.range, halfWidth: spec.halfWidth, ux: len <= 1 ? m.facing : dx / len, uy: len <= 1 ? 0 : dy / len };
  }
  function swingSeq(m, now) { m.attackSeq = (m.attackSeq ?? 0) + 1; m.struckAt = now; }

  function charge(m, targets, now, dt) {
    const c = m.charge, spec = A.snow_charger;
    let left = Math.min(spec.distance - c.gone, spec.speed * dt);
    while (left > 1e-6) {
      const step = Math.min(3, left), x = m.x * 4.8 + c.ux * step, y = m.y * 2.7 + c.uy * step;
      if (SNOW.isSolid(x, y)) {   // 벽·바위에 쾅: 어지러워서 더 아프게 맞는다
        m.charge = null; m.groggyUntil = m.stunUntil = now + spec.groggyMs; m.attackedAt = now;
        return;
      }
      m.x = x / 4.8; m.y = y / 2.7; left -= step; c.gone += step;
      for (const p of targets) {
        if (isDown(p.id) || c.hit.has(p.id) || Math.hypot(p.x * 4.8 - x, p.y * 2.7 - y) > spec.hitRadius) continue;
        c.hit.add(p.id);
        if (evaded(p, now)) continue;
        damagePlayer(p, m.damage, now, m.id);
        if (!isDown(p.id)) Object.assign(p, SNOW.move(p.x, p.y, c.ux * spec.knockback / 4.8, c.uy * spec.knockback / 2.7));
      }
    }
    if (c.gone >= spec.distance - 1e-3) { m.charge = null; m.attackedAt = now; }
  }
  // 예고·돌진 중이면 true(일반 이동·공격을 건너뛴다)
  function act(m, targets, now, dt) {
    if (m.charge) { charge(m, targets, now, dt); return true; }
    const w = m.windup;
    if (!w) return false;
    if (now - w.at < w.duration) return true;
    m.windup = null; m.attackedAt = now; swingSeq(m, now);
    if (m.type === 'snow_charger') m.charge = { ux: w.ux, uy: w.uy, gone: 0, hit: new Set() };
    else {
      const [x, y] = px(m);
      bolts.push({ id: nextBolt++, x, y: y - 4, ux: w.ux, uy: w.uy, gone: 0, damage: m.damage, mob: m.id });
    }
    return true;
  }
  // 얼음 침 이동과 명중. players: 설원에 있는 사람
  function step(players, now, dt) {
    const spec = A.frost_slime;
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i];
      let left = spec.boltSpeed * dt, done = false;
      while (left > 1e-6 && !done) {
        const step = Math.min(4, left);
        b.x += b.ux * step; b.y += b.uy * step; b.gone += step; left -= step;
        if (b.gone > spec.boltRange || SNOW.blocksProjectile(b.x, b.y)) { done = true; break; }
        const p = players.find(p => !isDown(p.id) && Math.hypot(p.x * 4.8 - b.x, (p.y * 2.7 - 4) - b.y) <= spec.hitRadius);
        if (!p) continue;
        done = true;
        if (evaded(p, now)) break;
        damagePlayer(p, b.damage, now, b.mob);
        if (isDown(p.id)) break;
        freeze(p, spec.freezeMs, now);
        chill(p.id, 1, now);
      }
      if (done) bolts.splice(i, 1);
    }
  }
  const view = () => bolts.map(b => ({ id: b.id, x: b.x / 4.8, y: b.y / 2.7, ux: b.ux, uy: b.uy }));
  return { start, act, step, view, bolts };
}

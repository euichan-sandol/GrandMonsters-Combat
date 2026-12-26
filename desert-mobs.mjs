// 사막 몬스터 4종의 특수 공격. snow-mobs.mjs 와 같은 모양(start·act·step·view).
import { DESERT_ATTACKS as A } from './balance.mjs';
import { DESERT_AREAS } from './desert-terrain.mjs';

export const DESERT_KINDS = new Set(['mummy', 'scorpion', 'sandworm', 'sand_golem']);

export function createDesertAttacks({ damagePlayer, dodged, isDown }) {
  const bolts = [];
  let nextBolt = 1;
  const evaded = (p, now) => now < (p.invulnUntil ?? 0) && (dodged(p, now), true);
  const gap = (m, p) => Math.hypot((p.x - m.x) * 4.8, (p.y - m.y) * 2.7);
  function aim(m, target) {
    const dx = (target.x - m.x) * 4.8, dy = (target.y - m.y) * 2.7, len = Math.hypot(dx, dy);
    return { ux: len <= 1 ? m.facing : dx / len, uy: len <= 1 ? 0 : dy / len };
  }

  function start(m, target, now) {
    const spec = A[m.type], base = { at: now, duration: m.windupMs, ...aim(m, target) };
    m.turn = (m.turn ?? 0) + 1;
    if (m.type === 'mummy') m.windup = { ...base, shape: 'line', radius: spec.dash + spec.hitRadius, halfWidth: spec.halfWidth };
    else if (m.type === 'scorpion') {
      const tail = gap(m, target) <= spec.tailRange;
      m.windup = tail ? { ...base, tail: true, shape: 'cone', radius: spec.tailRange + 12, halfAngle: spec.tailAngle } : { ...base, shape: 'line', radius: spec.boltRange, halfWidth: spec.halfWidth };
    } else if (m.type === 'sandworm') {
      // 땅속으로 들어가 노린 자리 밑으로 옮겨 간다. 잠수 중에는 맞지 않는다
      m.back = { x: m.x, y: m.y };
      m.x = target.x; m.y = target.y; m.burrowed = true;
      m.windup = { ...base, shape: 'circle', radius: spec.radius };
    } else {
      if (m.turn % 3 === 0) { m.guardUntil = now + spec.guardMs; return; }
      m.windup = { ...base, shape: 'circle', radius: spec.radius };
    }
  }
  function hurt(m, p, amount, now) {
    if (isDown(p.id) || evaded(p, now)) return false;
    damagePlayer(p, Math.round(amount), now, m.id);
    return !isDown(p.id);
  }
  const swing = (m, now) => { m.attackSeq = (m.attackSeq ?? 0) + 1; m.struckAt = now; m.attackedAt = now; };

  function dash(m, targets, now, dt) {
    const c = m.charge, spec = A.mummy, area = DESERT_AREAS[m.zone];
    let left = Math.min(spec.dash - c.gone, spec.speed * dt);
    while (left > 1e-6) {
      const step = Math.min(3, left), x = m.x * 4.8 + c.ux * step, y = m.y * 2.7 + c.uy * step;
      if (area.isBlocked(x, y)) { c.gone = spec.dash; break; }
      m.x = x / 4.8; m.y = y / 2.7; left -= step; c.gone += step;
      for (const p of targets) {
        if (isDown(p.id) || c.hit.has(p.id) || Math.hypot(p.x * 4.8 - x, p.y * 2.7 - y) > spec.hitRadius) continue;
        c.hit.add(p.id);
        if (hurt(m, p, m.damage, now)) p.rootUntil = now + spec.rootMs;
      }
    }
    if (c.gone >= spec.dash - 1e-3) { m.charge = null; m.attackedAt = now; }
  }
  // 예고·돌진 중이면 true
  function act(m, targets, now, dt) {
    if (m.charge) { dash(m, targets, now, dt); return true; }
    if (now < (m.guardUntil ?? 0)) return true;   // 방어 태세: 제자리
    const w = m.windup;
    if (!w) return false;
    if (now - w.at < w.duration) return true;
    m.windup = null; swing(m, now);
    const spec = A[m.type];
    if (m.type === 'mummy') m.charge = { ux: w.ux, uy: w.uy, gone: 0, hit: new Set() };
    else if (m.type === 'scorpion' && !w.tail) bolts.push({ id: nextBolt++, zone: m.zone, x: m.x * 4.8, y: m.y * 2.7 - 6, ux: w.ux, uy: w.uy, gone: 0, damage: m.damage, mob: m.id });
    else {
      const inside = p => {
        const dx = (p.x - m.x) * 4.8, dy = (p.y - m.y) * 2.7, d = Math.hypot(dx, dy);
        return d <= w.radius && (w.shape === 'circle' || d <= 10 || dx * w.ux + dy * w.uy >= d * Math.cos(w.halfAngle * Math.PI / 180));
      };
      for (const p of targets) if (inside(p)) hurt(m, p, m.damage * (w.tail ? spec.tailDamage : 1), now);
      m.burrowed = false;
    }
    return true;
  }
  // 쓰러지거나 기절하면 잠수·방어를 푼다
  function calm(m) { m.burrowed = false; m.guardUntil = 0; }
  function step(players, now, dt) {
    const spec = A.scorpion;
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i], area = DESERT_AREAS[b.zone];
      let left = spec.boltSpeed * dt, done = false;
      while (left > 1e-6 && !done) {
        const step = Math.min(4, left);
        b.x += b.ux * step; b.y += b.uy * step; b.gone += step; left -= step;
        if (b.gone > spec.boltRange || area.blocksProjectile(b.x, b.y)) { done = true; break; }
        const p = players.find(p => p.zone === b.zone && !isDown(p.id) && Math.hypot(p.x * 4.8 - b.x, (p.y * 2.7 - 6) - b.y) <= spec.hitRadius);
        if (!p) continue;
        done = true;
        hurt({ id: b.mob }, p, b.damage, now);
      }
      if (done) bolts.splice(i, 1);
    }
  }
  const view = zone => bolts.filter(b => b.zone === zone).map(b => ({ id: b.id, x: b.x / 4.8, y: b.y / 2.7, ux: b.ux, uy: b.uy }));
  return { start, act, calm, step, view, bolts };
}

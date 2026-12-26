// GM 전용 운영자 스킬 3종. 권한·쿨타임·대상·피해는 모두 서버가 정한다.
import { GM_SKILLS } from './balance.mjs';

export function createGmSkills({ gm, players, battle, mobsIn, party, release, onUse = () => {} }) {
  const ready = new Map();    // 'id|skill' → 다시 쓸 수 있는 시각
  const shields = new Map();  // GM id → 황금 오라(무적)가 끝나는 시각
  let effects = [], seq = 0;
  const dist = (p, m) => Math.hypot((m.x - p.x) * 4.8, (m.y - p.y) * 2.7);
  const around = (p, radius) => mobsIn(p.zone).filter(m => m.hp > 0 && m.duelist === undefined && dist(p, m) <= radius);
  const stun = (m, until) => { m.stunUntil = Math.max(m.stunUntil ?? 0, until); m.windup = null; m.charge = null; };

  const acts = {
    judgment(p, spec, now) {
      let hit = 0;
      for (const m of around(p, spec.radius)) {
        const before = m.hp;
        battle.damageMob(m, { by: p.id, name: p.name, type: 'gm', seq: 0, amount: spec.damage, heavy: true, ranged: false, dx: 0, dy: 0, now, pierce: true });
        if (m.hp < before || m.dummy) hit++;
      }
      return { hit };
    },
    timestop(p, spec, now) {
      const until = now + spec.durationMs, list = around(p, spec.radius);
      for (const m of list) { if (m.stasis) m.stasis(until, now); else stun(m, until); }
      shields.set(p.id, until);
      p.invulnUntil = Math.max(p.invulnUntil ?? 0, until);
      release(p, now);
      return { hit: list.length };
    },
    authority(p, spec, now) {
      const mates = party.members(p.id);
      const team = players().filter(o => o.zone === p.zone && (o.id === p.id || mates.includes(o.id)));
      let revived = 0;
      for (const o of team) {
        if (battle.raise(o, now, true)) revived++;
        battle.heal(o.id, 1e9); battle.gainMp(o.id, 1e9, now);
        release(o, now);
      }
      const list = around(p, spec.radius);
      for (const m of list) { if (m.stagger) m.stagger(spec.stunMs, now); else stun(m, now + spec.stunMs); }
      return { hit: list.length, healed: team.length, revived };
    },
  };

  function use(player, kind, now) {
    if (!gm.isAdmin(player.id)) return { ok: false, status: 403, reason: 'forbidden' };
    const spec = GM_SKILLS[kind];
    if (!spec || !Object.hasOwn(acts, kind)) return { ok: false, status: 400, reason: 'unknown' };
    const key = player.id + '|' + kind, left = (ready.get(key) ?? 0) - now;
    if (left > 0) return { ok: false, reason: 'cooldown', left };
    ready.set(key, now + spec.cooldownMs);
    onUse(player, kind, now);
    const result = acts[kind](player, spec, now);
    const ms = spec.fxMs ?? spec.durationMs;
    effects = effects.filter(f => now - f.at < f.ms);
    effects.push({ seq: now * 10 + (seq++ % 10), kind, zone: player.zone, x: player.x, y: player.y, at: now, ms, by: player.id, ...(!gm.hidden(player.id) && { name: player.name }) });
    return { ok: true, kind, name: spec.name, cooldownMs: spec.cooldownMs, ...result };
  }
  // 같은 구역 화면에 보낼 연출
  const view = (zone, now) => effects.filter(f => f.zone === zone && now - f.at < f.ms).map(({ zone: _, at, ...f }) => ({ ...f, age: Math.max(0, now - at) }));
  const shielded = (id, now) => now < (shields.get(id) ?? 0);
  return { use, view, shielded };
}

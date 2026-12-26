// 슬라임 수녀의 치유진(Q)과 신성 파동(E)의 아군 보정. 좌표는 퍼센트, 거리는 480x270 px.
import { SPECIES, SKILL2, holyTier } from './balance.mjs';
import { IMPACT } from './combat.mjs';

const distance = (a, b) => Math.hypot((a.x - b.x) * 4.8, (a.y - b.y) * 2.7);

// boost(id): 시전자 장비의 치유·축복 배율
export function createHoly({ battle, cure = () => {}, keepMs = 800, boost = () => 1, hostile = () => false }) {
  const circles = [], heals = [], blessings = new Map();   // 받는 사람 → 지속 회복
  let nextId = 1;
  return {
    heals,
    // 치유진: 발밑에 생기고 tickMs 마다 안의 아군(자신 포함)을 최대 체력 비율로 회복한다.
    cast(player, weapon, now, power = 0) {
      const spec = SPECIES.slime_nun.skill, tier = holyTier(weapon);
      for (let i = circles.length - 1; i >= 0; i--) if (circles[i].by === player.id) circles.splice(i, 1);
      circles.push({ id: nextId++, by: player.id, zone: player.zone, x: player.x, y: player.y, r: spec.radius[tier], w: tier, ratio: spec.heal[tier] * (1 + power) * boost(player.id), at: now, ticks: 0 });
    },
    // E 파동: 반경 안 아군에게 잠깐 이동 속도·방어 보정
    bless(player, players, weapon, now) {
      const spec = SKILL2.slime_nun, r = spec.radius[holyTier(weapon)];
      const blessed = players.filter(p => p.zone === player.zone && !battle.isDown(p.id) && !hostile(player.id, p.id) && distance(p, player) <= r);
      const buff = Math.round(spec.buffMs * boost(player.id));
      for (const p of blessed) Object.assign(p, { blessUntil: now + buff, waveUntil: now + buff, waveBy: player.id });
      return blessed;
    },
    // 천사의 축복: buffMs 동안 tickMs 마다 HP·MP 회복. 다시 받으면 겹치지 않고 새로 시작한다.
    angel(caster, target, spec, now) {
      const gain = spec.gain * (target.id === caster.id ? spec.selfGain : 1);
      battle.gainMp(target.id, battle.maxMp(target.id) * gain * boost(caster.id), now);
      blessings.set(target.id, { by: caster.id, spec, next: now + spec.tickMs, until: now + spec.buffMs });
    },
    step(now, players) {
      for (const [id, b] of blessings) {
        const p = players.find(x => x.id === id);
        while (b.next <= Math.min(now, b.until)) {
          b.next += b.spec.tickMs;
          if (!p || battle.isDown(id)) continue;
          const amount = battle.heal(id, Math.max(1, Math.round(battle.view(id, now).maxHp * b.spec.tickHeal * boost(b.by))));
          if (amount) heals.push({ id: nextId++, zone: p.zone, player: id, by: b.by, amount, at: now });
          battle.gainMp(id, battle.maxMp(id) * b.spec.tickGain * boost(b.by) * (id === b.by ? b.spec.selfGain : 1), now);
        }
        if (now >= b.until) blessings.delete(id);
      }
      const { ticks, tickMs } = SPECIES.slime_nun.skill;
      for (const c of circles) {
        while (c.ticks < ticks && c.at + IMPACT.skill + c.ticks * tickMs <= now) {
          c.ticks++;
          for (const p of players) {
            if (p.zone !== c.zone || distance(p, c) > c.r || hostile(c.by, p.id)) continue;
            if (c.ticks === 1 && !battle.isDown(p.id)) cure(p.id);   // 첫 틱은 중독·화상을 씻는다
            const amount = battle.heal(p.id, Math.max(1, Math.round(battle.view(p.id, now).maxHp * c.ratio)));
            if (amount) heals.push({ id: nextId++, zone: c.zone, player: p.id, by: c.by, amount, at: now });
          }
        }
      }
      for (let i = circles.length - 1; i >= 0; i--) if (now - circles[i].at >= IMPACT.skill + ticks * tickMs) circles.splice(i, 1);
      while (heals.length && now - heals[0].at > keepMs) heals.shift();
    },
    view(zone, now) {
      return {
        circles: circles.filter(c => c.zone === zone).map(({ id, by, x, y, r, w, at }) => ({ id, by, x, y, r, w, age: now - at })),
        heals: heals.filter(h => h.zone === zone).map(({ at, zone: _, ...h }) => ({ ...h, age: now - at })),
      };
    },
  };
}

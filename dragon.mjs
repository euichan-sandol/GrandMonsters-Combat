// 용족 격투가: 변신 상태·재사용 시간·혈염 공명. 모두 서버가 갖는다.
import { DRAGON } from './balance.mjs';

export function createDragon({ mod = () => 0 } = {}) {
  const states = new Map();   // 캐릭터 id → { until, readyAt, boost, boostUntil, drainAt }
  const of = id => states.get(id);
  const left = (id, now) => Math.max(0, (of(id)?.until ?? 0) - now);
  const active = (id, now) => left(id, now) > 0;
  const duration = id => DRAGON.durationMs + mod(id, 'formMs');
  const cooldownLeft = (id, now) => Math.max(0, (of(id)?.readyAt ?? 0) - now);
  const boost = (id, now) => now < (of(id)?.boostUntil ?? 0) ? of(id).boost : 0;
  return {
    left, active, duration, cooldownLeft, boost,
    // 재사용 시간은 변신이 풀린 뒤부터 센다
    transform(id, now, cooldownMs = DRAGON.cooldownMs) {
      if (cooldownLeft(id, now) > 0) return false;
      const until = now + duration(id);
      states.set(id, { until, readyAt: until + cooldownMs, cooldownMs, boost: 0, boostUntil: 0, drainAt: -Infinity });
      return true;
    },
    // 남은 재사용 시간을 줄인다(변신 중에는 줄이지 않는다)
    cut(id, ms, now) {
      const s = of(id);
      if (!s || active(id, now) || s.readyAt <= now) return 0;
      const cut = Math.min(ms, s.readyAt - now);
      s.readyAt -= cut;
      return cut;
    },
    // 쓰러지면 그 자리에서 풀리고 재사용 시간이 시작된다
    end(id, now) {
      if (!active(id, now)) return;
      const s = of(id);
      Object.assign(s, { until: now, readyAt: now + s.cooldownMs, boostUntil: 0 });
    },
    // 혈염 공명. allies: 가까운 순서의 파티원 id. drain(id, ratio, skipBelow) → 가져간 체력
    resonate(id, allies, now, drain) {
      const s = of(id), rule = DRAGON.resonance;
      if (!active(id, now) || now - s.drainAt < rule.everyMs) return [];
      const taken = [];
      for (const ally of allies) {
        if (taken.length >= rule.max) break;
        if (ally === id) continue;
        const hp = drain(ally, rule.ratio, rule.skipBelow);
        if (hp > 0) taken.push({ id: ally, hp });
      }
      if (!taken.length) return [];
      Object.assign(s, { drainAt: now, boost: taken.length, boostUntil: now + rule.buffMs });
      return taken;
    },
    // 지금 브레스의 피해 배율과 사거리(px)
    breath(id, now) {
      const rule = DRAGON.resonance, stacks = boost(id, now) * (1 + mod(id, 'resonance'));
      return {
        damage: (1 + rule.damagePerAlly * stacks) * (1 + mod(id, 'breathDmg')),
        range: Math.round(DRAGON.breath.range * (1 + rule.rangePerAlly * stacks) * (1 + mod(id, 'breathRange'))),
      };
    },
  };
}

// 평타 3타 콤보와 히트 콤보 카운터. 서버가 판정한다. 시간은 ms.
export const CHAIN = { windowMs: 700, slackMs: 250, finisherWindMs: 270, knockback: 16, blast: 40, upgradedBlast: 50 };
export const HIT = { holdMs: 3200, critAt: 10, critBonus: 0.05, damageAt: 20, damageBonus: 1.1, flashAt: 30 };

// 직전 평타에서 windowMs 안이면 다음 타. 느린 무기(대검)는 공격 간격 + slackMs 까지 봐준다.
export function nextStep(chain, now, interval) {
  const window = Math.max(CHAIN.windowMs, interval + CHAIN.slackMs);
  return chain && now - chain.at <= window ? chain.step % 3 + 1 : 1;
}

export function createHitCombo() {
  const map = new Map(); // 캐릭터 id → { count, until }
  const live = (id, now) => { const c = map.get(id); if (c && now >= c.until) { map.delete(id); return null; } return c ?? null; };
  return {
    // 이번 타격에 붙는 보너스(지금까지 쌓인 수 기준)
    bonus(id, now) {
      const n = live(id, now)?.count ?? 0;
      return { crit: n >= HIT.critAt ? HIT.critBonus : 0, damage: n >= HIT.damageAt ? HIT.damageBonus : 1 };
    },
    add(id, now) {
      const c = live(id, now) ?? { count: 0 };
      c.count++; c.until = now + HIT.holdMs; map.set(id, c);
      return c.count;
    },
    refresh(id, now) { const c = live(id, now); if (c) c.until = now + HIT.holdMs; },
    reset(id) { map.delete(id); },
    view(id, now) {
      const c = live(id, now);
      return c ? { count: c.count, left: c.until - now, hold: HIT.holdMs, stamp: c.until } : { count: 0, left: 0, hold: HIT.holdMs, stamp: 0 };
    },
  };
}

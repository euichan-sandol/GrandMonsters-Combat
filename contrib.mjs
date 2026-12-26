// 보스전 기여도: 피해량은 보스가 세고, 여기서는 치유량과 피격량을 구역별로 모은다.
export function createContrib() {
  const tallies = new Map();   // 구역 → Map(캐릭터 id → { heal, taken })
  const tally = (zone, id) => {
    if (!tallies.has(zone)) tallies.set(zone, new Map());
    const map = tallies.get(zone);
    if (!map.has(id)) map.set(id, { heal: 0, taken: 0, links: 0, dodges: 0, healed: new Set() });
    return map.get(id);
  };
  return {
    heal(zone, by, amount, target) { const t = tally(zone, by); t.heal += amount; t.healed.add(target); },
    taken(zone, id, amount) { tally(zone, id).taken += amount; },
    link(zone, id) { tally(zone, id).links++; },
    dodge(zone, id) { tally(zone, id).dodges++; },
    reset(zone) { tallies.delete(zone); },
    // 처치 순간의 표. damage: Map(캐릭터 id → 보스에게 준 피해)
    report(zone, damage) {
      const map = tallies.get(zone) ?? new Map();
      const rows = [...new Set([...damage.keys(), ...map.keys()])]
        .map(id => ({ id, damage: damage.get(id) ?? 0, heal: map.get(id)?.heal ?? 0, taken: map.get(id)?.taken ?? 0, links: map.get(id)?.links ?? 0, dodges: map.get(id)?.dodges ?? 0,
          // 보스를 때리고 있는 다른 사람을 치유했으면 보상 대상
          helped: [...(map.get(id)?.healed ?? [])].some(target => target !== id && damage.get(target) > 0) }))
        .sort((a, b) => b.damage - a.damage || b.heal - a.heal || b.taken - a.taken);
      for (const [key, badge] of [['damage', '딜 1위'], ['heal', '힐 1위'], ['taken', '탱 1위']]) {
        const best = rows.reduce((top, row) => row[key] > (top?.[key] ?? 0) ? row : top, null);
        if (best) (best.badges ??= []).push(badge);
      }
      tallies.delete(zone);
      return rows;
    },
  };
}

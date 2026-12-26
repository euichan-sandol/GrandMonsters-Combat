// 화면 투사체의 착탄 판정. 서버(combat.mjs)와 같은 원형 판정을 매 프레임 써서,
// 서버 응답을 기다리는 동안 투사체가 몬스터를 지나쳐 그려지지 않게 한다. 좌표는 논리 px.
export const HIT_RADIUS = 13;

// (s.x,s.y) 에서 (s.ux,s.uy) 로 from~to 만큼 나아갈 때 닿는 대상. 가까운 것부터, 닿는 거리와 함께.
export function sweep(s, from, to, targets) {
  const found = [];
  for (const t of targets) {
    const radius = t.r ?? HIT_RADIUS;
    const along = (t.x - s.x) * s.ux + (t.y - s.y) * s.uy, off = Math.abs((t.x - s.x) * s.uy - (t.y - s.y) * s.ux);
    if (off > radius) continue;
    const half = Math.sqrt(radius ** 2 - off ** 2), enter = Math.max(0, along - half);
    if (along + half >= from && enter <= to) found.push({ target: t, at: enter });
  }
  return found.sort((a, b) => a.at - b.at);
}

// 이번 프레임의 결과. 관통이면 새로 뚫은 대상들, 아니면 처음 닿은 하나.
export function advanceShot(s, from, to, targets) {
  const hits = sweep(s, from, to, targets);
  if (!s.pierce) return { stop: hits[0] ?? null, passed: [] };
  s.passedIds ??= new Set();
  const passed = [];
  for (const h of hits) {
    if (s.passedIds.has(h.target.id)) continue;
    s.passedIds.add(h.target.id);
    if (s.max && s.passedIds.size >= s.max) return { stop: h, passed };
    passed.push(h);
  }
  return { stop: null, passed };
}

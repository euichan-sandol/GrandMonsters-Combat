// 사람이 몰려도 프레임이 버티도록 '남의' 효과만 상한을 둔다(내 것은 그대로). 상한은 balance.mjs CROWD_FX.
// 1초 창 안에서 limit() 번까지만 true
export function budget(limit, now = () => performance.now()) {
  let since = -Infinity, used = 0;
  return () => {
    const t = now();
    if (t - since >= 1000) { since = t; used = 0; }
    return used++ < limit();
  };
}
// 목록에서 내 것은 모두, 남의 것은 max 개까지. 이미 그리던 것(seen)을 먼저 남겨 중간에 깜빡이지 않게 한다
export function capOthers(list, mine, max, seen) {
  let others = 0;
  for (const item of list) if (!mine(item)) others++;
  if (others <= max) { if (seen) { seen.clear(); for (const item of list) seen.add(item.id); } return list; }
  let room = max;
  const keep = new Set();
  for (const item of list) if (!mine(item) && seen?.has(item.id) && room > 0) { keep.add(item.id); room--; }
  for (const item of list) if (!mine(item) && !keep.has(item.id) && room > 0) { keep.add(item.id); room--; }
  if (seen) { seen.clear(); for (const id of keep) seen.add(id); }
  return list.filter(item => mine(item) || keep.has(item.id));
}

// 장비창 그리드의 목록·필터·정렬. 화면 전용이라 서버 판정에는 쓰지 않는다.
export const TABS = [['all', '전체'], ['weapon', '무기'], ['armor', '방어구'], ['accessory', '보조/장신구'], ['gem', '각성석']];
export const SORTS = [['equipped', '장착 우선'], ['plus', '강화순'], ['grade', '등급순']];
const TAB_SLOTS = { weapon: ['mainhand'], armor: ['head', 'body', 'gloves', 'boots'], accessory: ['offhand', 'necklace', 'ring', 'species'] };
export const PREF_KEY = 'gm-equip-view';

export function loadPrefs(storage) {
  let saved = {};
  try { saved = JSON.parse(storage.getItem(PREF_KEY)) ?? {}; } catch {}
  return { tab: TABS.some(([id]) => id === saved.tab) ? saved.tab : 'all', sort: SORTS.some(([id]) => id === saved.sort) ? saved.sort : 'equipped' };
}
export function savePrefs(storage, { tab, sort }) {
  try { storage.setItem(PREF_KEY, JSON.stringify({ tab, sort })); } catch {}
}

export const gradeOf = item => item?.rarity === 'legend' ? 6 : item?.rarity === 'rare' ? 5 : item?.tier ?? 1;

// slots: 서버가 보낸 장비 상태, bag: 인벤토리(각성석 수량을 읽는다)
export function buildEntries(slots, bag = []) {
  const list = [];
  for (const s of slots ?? []) {
    const add = (item, equipped) => list.push({ key: s.slot + ':' + item.id, slot: s.slot, label: s.label, item, equipped, base: equipped && Boolean(s.base), fixed: Boolean(s.fixed) });
    if (s.item) add(s.item, true);
    if (!s.fixed) for (const choice of s.options ?? (s.available ? [s.available] : [])) if (choice.id !== s.item?.id) add(choice, false);
  }
  for (const g of bag) if (g.id.startsWith('gem-') && g.quantity > 0) list.push({ key: 'gem:' + g.id, gemStone: true, slot: 'gem', label: '각성석', item: g, equipped: false });
  return list;
}

export function visibleEntries(entries, { tab, sort }) {
  const shown = entries.filter(e => tab === 'all' || (tab === 'gem' ? e.gemStone || Boolean(e.item.gem) : TAB_SLOTS[tab].includes(e.slot)));
  const plus = e => e.item.plus ?? 0, grade = e => e.gemStone ? 0 : gradeOf(e.item), worn = e => Number(e.equipped);
  const by = { equipped: [worn, grade, plus], plus: [plus, grade, worn], grade: [grade, plus, worn] }[sort];
  // 각성석 낱개는 항상 장비 뒤. 값이 같으면 원래(부위) 순서를 지킨다
  return shown.sort((a, b) => Number(Boolean(a.gemStone)) - Number(Boolean(b.gemStone)) || by.reduce((diff, f) => diff || f(b) - f(a), 0));
}

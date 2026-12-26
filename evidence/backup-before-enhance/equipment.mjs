// 9부위 장비: 소유(equipment_items)와 장착(equipment_slots)을 기존 SQLite에 저장한다.
import { ITEMS } from './balance.mjs';
export const SLOTS = [
  ['mainhand', '주무기'], ['offhand', '보조무기'], ['head', '머리'],
  ['body', '몸통'], ['gloves', '장갑'], ['boots', '신발'],
  ['necklace', '목걸이'], ['ring', '반지'], ['species', '종족 전용'],
];
export const CATALOG = {
  ...Object.fromEntries(Object.entries(ITEMS).filter(([, i]) => i.slot).map(([id, i]) => [id, { id, ...i }])),
  'training-weapon': { id: 'training-weapon', name: '기본 검', slot: 'mainhand', attack: 2, trait: '가볍고 빠른 베기', description: '가볍고 빠른 베기. 공격력 +2.' },
  'greatsword': { id: 'greatsword', name: '대검', slot: 'mainhand', attack: 6, twoHanded: true, trait: '넓은 범위 · 강한 넉백 · 느림', description: '넓은 범위 · 강한 넉백 · 느림. 공격력 +6. 방패와 함께 들 수 없다.' },
  'knight-shield': { id: 'knight-shield', name: '나무 방패', slot: 'offhand', attack: 0, defense: 0.1, trait: '가벼운 기본 방패 · 받는 피해 -10%', description: '가벼운 기본 방패. 받는 피해 -10%.' },
};
// 테스트 지급: 모든 캐릭터가 세 가지를 가진다.
export const STARTER_ITEMS = ['training-weapon', 'greatsword', 'knight-shield'];

export function createEquipment(db) {
  db.exec('CREATE TABLE IF NOT EXISTS equipment_items (character_id TEXT NOT NULL, item_id TEXT NOT NULL, PRIMARY KEY (character_id,item_id))');
  db.exec('CREATE TABLE IF NOT EXISTS equipment_slots (character_id TEXT NOT NULL, slot TEXT NOT NULL, item_id TEXT NOT NULL, PRIMARY KEY (character_id,slot))');
  const give = db.prepare('INSERT OR IGNORE INTO equipment_items (character_id,item_id) VALUES (?,?)');
  const drop = db.prepare('DELETE FROM equipment_items WHERE character_id=? AND item_id=?');
  const owns = db.prepare('SELECT 1 FROM equipment_items WHERE character_id=? AND item_id=?');
  const setSlot = db.prepare('INSERT INTO equipment_slots (character_id,slot,item_id) VALUES (?,?,?) ON CONFLICT(character_id,slot) DO UPDATE SET item_id=excluded.item_id');
  const clearSlot = db.prepare('DELETE FROM equipment_slots WHERE character_id=? AND slot=?');
  const slotRows = db.prepare('SELECT slot,item_id FROM equipment_slots WHERE character_id=?');
  const ownedRows = db.prepare('SELECT item_id FROM equipment_items WHERE character_id=?');
  const granted = new Set();
  const slotIds = new Set(SLOTS.map(([id]) => id));

  const api = {
    // 중복 지급 없이 시범 장비를 보장한다(INSERT OR IGNORE + 메모리 캐시).
    ensure(characterId) {
      if (typeof characterId !== 'string' || !characterId || granted.has(characterId)) return;
      for (const itemId of STARTER_ITEMS) give.run(characterId, itemId);
      granted.add(characterId);
    },
    owns: (characterId, itemId) => Boolean(owns.get(characterId, itemId)),
    grant(characterId, itemId) { give.run(characterId, itemId); },
    equipped: (characterId, itemId) => slotRows.all(characterId).some(r => r.item_id === itemId),
    revoke: (characterId, itemId) => drop.run(characterId, itemId).changes === 1,
    hpBonus(characterId) {
      let sum = 0;
      for (const { item_id } of slotRows.all(characterId)) sum += CATALOG[item_id]?.hp ?? 0;
      return sum;
    },
    // 착용 장비의 받는 피해 감소(0~1)
    defenseBonus(characterId) {
      let sum = 0;
      for (const { item_id } of slotRows.all(characterId)) sum += CATALOG[item_id]?.defense ?? 0;
      return sum;
    },
    equip(characterId, slot, itemId) {
      api.ensure(characterId);
      const item = typeof itemId === 'string' && Object.hasOwn(CATALOG, itemId) ? CATALOG[itemId] : null;
      if (typeof slot !== 'string' || !slotIds.has(slot)) return { ok: false, reason: 'slot' };
      if (!item) return { ok: false, reason: 'item' };
      if (item.slot !== slot) return { ok: false, reason: 'mismatch' };
      if (!owns.get(characterId, itemId)) return { ok: false, reason: 'owner' };
      // 양손 무기와 보조무기는 함께 장착할 수 없다.
      if (item.twoHanded) clearSlot.run(characterId, 'offhand');
      if (slot === 'offhand' && CATALOG[api.gear(characterId).main]?.twoHanded) clearSlot.run(characterId, 'mainhand');
      setSlot.run(characterId, slot, itemId);
      return { ok: true };
    },
    unequip(characterId, slot) {
      if (typeof slot !== 'string' || !slotIds.has(slot)) return { ok: false, reason: 'slot' };
      clearSlot.run(characterId, slot);
      return { ok: true };
    },
    // 다른 플레이어 화면에 보낼 손 장비만 추린다.
    gear(characterId) {
      const equipped = new Map(slotRows.all(characterId).map(r => [r.slot, r.item_id]));
      return { main: equipped.get('mainhand') ?? null, off: equipped.get('offhand') ?? null };
    },
    items(characterId) {
      api.ensure(characterId);
      return ownedRows.all(characterId).map(r => CATALOG[r.item_id]).filter(Boolean)
        .map(c => ({ id: c.id, name: c.name, slot: c.slot, quantity: 1, description: c.description }));
    },
    attackBonus(characterId) {
      let sum = 0;
      for (const { item_id } of slotRows.all(characterId)) sum += CATALOG[item_id]?.attack ?? 0;
      return sum;
    },
    state(characterId) {
      api.ensure(characterId);
      const equipped = new Map(slotRows.all(characterId).map(r => [r.slot, r.item_id]));
      const owned = new Set(ownedRows.all(characterId).map(r => r.item_id));
      const slots = SLOTS.map(([slot, label]) => {
        const id = equipped.get(slot);
        const it = id && CATALOG[id];
        const view = c => c && { id: c.id, name: c.name, attack: c.attack, hp: c.hp ?? 0, trait: c.trait, description: c.description };
        const options = Object.values(CATALOG).filter(c => c.slot === slot && owned.has(c.id) && c.id !== id).map(view);
        return { slot, label, item: view(it) ?? null, available: it ? null : options[0] ?? null, options };
      });
      return { slots, attackBonus: api.attackBonus(characterId) };
    },
  };
  return api;
}

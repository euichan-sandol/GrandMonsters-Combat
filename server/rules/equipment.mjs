import { ensureAwakeningTargets } from "./remount.mjs";

// 9부위 장비: 소유(equipment_items)와 장착(equipment_slots)을 기존 SQLite에 저장한다.
export const SLOTS = [
  ['mainhand', '주무기'], ['offhand', '보조무기'], ['head', '머리'],
  ['body', '몸통'], ['gloves', '장갑'], ['boots', '신발'],
  ['necklace', '목걸이'], ['ring', '반지'], ['species', '종족 전용'],
];
export const CATALOG = {
  'training-weapon': { id: 'training-weapon', name: '수련용 주무기', slot: 'mainhand', attack: 2, description: '누구나 쓸 수 있는 연습용 무기. 공격력 +2.' },
};
export const STARTER_ITEMS = ['training-weapon'];
CATALOG["reserve-training-weapon"] = {
  id: "reserve-training-weapon", name: "예비 수련용 주무기", slot: "mainhand", attack: 2,
  description: "대장간 시범에서 각성석을 옮겨 장착할 수 있는 주무기."
};

export function createEquipment(db) {
  ensureAwakeningTargets(db);
  db.exec("CREATE TABLE IF NOT EXISTS dismantled_equipment (character_id TEXT NOT NULL, item_id TEXT NOT NULL, PRIMARY KEY (character_id,item_id))");
  db.exec('CREATE TABLE IF NOT EXISTS equipment_items (character_id TEXT NOT NULL, item_id TEXT NOT NULL, PRIMARY KEY (character_id,item_id))');
  db.exec('CREATE TABLE IF NOT EXISTS equipment_slots (character_id TEXT NOT NULL, slot TEXT NOT NULL, item_id TEXT NOT NULL, PRIMARY KEY (character_id,slot))');
  const give = db.prepare('INSERT OR IGNORE INTO equipment_items (character_id,item_id) VALUES (?,?)');
  const dismantled = db.prepare("SELECT 1 FROM dismantled_equipment WHERE character_id=? AND item_id=?");
  const enhancement = db.prepare("SELECT enhancement FROM awakening_targets WHERE character_id=? AND item_id=?");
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
      for (const itemId of STARTER_ITEMS) if (!dismantled.get(characterId, itemId)) give.run(characterId, itemId);
      granted.add(characterId);
    },
    equip(characterId, slot, itemId) {
      api.ensure(characterId);
      const item = typeof itemId === 'string' && Object.hasOwn(CATALOG, itemId) ? CATALOG[itemId] : null;
      if (typeof slot !== 'string' || !slotIds.has(slot)) return { ok: false, reason: 'slot' };
      if (!item) return { ok: false, reason: 'item' };
      if (item.slot !== slot) return { ok: false, reason: 'mismatch' };
      if (!owns.get(characterId, itemId)) return { ok: false, reason: 'owner' };
      setSlot.run(characterId, slot, itemId);
      return { ok: true };
    },
    unequip(characterId, slot) {
      if (typeof slot !== 'string' || !slotIds.has(slot)) return { ok: false, reason: 'slot' };
      clearSlot.run(characterId, slot);
      return { ok: true };
    },
    attackBonus(characterId) {
      let sum = 0;
      for (const { item_id } of slotRows.all(characterId)) {
        const item = CATALOG[item_id];
        if (item) sum += item.attack + (enhancement.get(characterId, item_id)?.enhancement ?? 0);
      }
      return sum;
    },
    state(characterId) {
      api.ensure(characterId);
      const equipped = new Map(slotRows.all(characterId).map(r => [r.slot, r.item_id]));
      const owned = new Set(ownedRows.all(characterId).map(r => r.item_id));
      const slots = SLOTS.map(([slot, label]) => {
        const id = equipped.get(slot);
        const it = id && CATALOG[id];
        const candidates = Object.values(CATALOG).filter(c => c.slot === slot && c.id !== id && owned.has(c.id));
        const view = c => c && { id: c.id, name: c.name, attack: c.attack + (enhancement.get(characterId, c.id)?.enhancement ?? 0), description: c.description };
        return { slot, label, item: view(it) ?? null, available: view(it ? null : candidates[0]) ?? null, alternatives: candidates.slice(it ? 0 : 1).map(view) };
      });
      return { slots, attackBonus: api.attackBonus(characterId) };
    },
  };
  return api;
}

import { weaponTypeOfItem } from "../../shared/weapon-sets.mjs";
import { ensureAwakeningTargets } from "./remount.mjs";
import { MAX_PLUS, enhanceCost, plusBonus, sellPrice } from "../../shared/economy.mjs";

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
// Shop and drop gear (provisional values). attack adds to damage, hp adds to the raid max HP. `look` picks the drawn weapon.
Object.assign(CATALOG, {
  'wood-sword': { id: 'wood-sword', name: '나무 검', slot: 'mainhand', attack: 4, look: 'sword-wood', description: '도토리 마을 목수가 깎은 가벼운 검. 공격력 +4.' },
  'iron-sword': { id: 'iron-sword', name: '철 검', slot: 'mainhand', attack: 7, look: 'sword-iron', description: '단단한 철로 벼린 검. 공격력 +7.' },
  'oak-hammer': { id: 'oak-hammer', name: '참나무 망치', slot: 'mainhand', attack: 6, look: 'hammer', description: '묵직한 참나무 망치. 공격력 +6.' },
  'wood-shield': { id: 'wood-shield', name: '나무 방패', slot: 'offhand', attack: 0, hp: 12, description: '가볍게 막아 주는 방패. 체력 +12.' },
  'leather-cap': { id: 'leather-cap', name: '가죽 모자', slot: 'head', attack: 0, hp: 10, description: '머리를 지켜 주는 가죽 모자. 체력 +10.' },
  'iron-helm': { id: 'iron-helm', name: '철 투구', slot: 'head', attack: 0, hp: 22, description: '단단한 철 투구. 체력 +22.' },
  'cloth-tunic': { id: 'cloth-tunic', name: '천 옷', slot: 'body', attack: 0, hp: 14, description: '질긴 천으로 지은 옷. 체력 +14.' },
  'chain-mail': { id: 'chain-mail', name: '사슬 갑옷', slot: 'body', attack: 0, hp: 32, description: '촘촘한 사슬 갑옷. 체력 +32.' },
  'work-gloves': { id: 'work-gloves', name: '작업 장갑', slot: 'gloves', attack: 1, hp: 4, description: '손에 착 붙는 장갑. 공격력 +1, 체력 +4.' },
  'leather-boots': { id: 'leather-boots', name: '가죽 장화', slot: 'boots', attack: 0, hp: 9, description: '발이 편한 가죽 장화. 체력 +9.' },
  'acorn-charm': { id: 'acorn-charm', name: '도토리 부적', slot: 'necklace', attack: 1, hp: 0, description: '도토리 조각으로 만든 목걸이. 공격력 +1.' },
  'copper-ring': { id: 'copper-ring', name: '구리 반지', slot: 'ring', attack: 1, hp: 3, description: '반짝이는 구리 반지. 공격력 +1, 체력 +3.' },
  'kkureutan-crown': { id: 'kkureutan-crown', name: '꾸르탄의 금관', slot: 'head', attack: 2, hp: 30, description: '꾸르탄이 쓰던 금관. 공격력 +2, 체력 +30. 레이드 전리품.' },
});
// Class outfits. `job` is the class the item is made for; `stats` holds that class's main and secondary stats, kept apart per class:
//   swordsman: str (power), hp (health), def (defence)   archer: dex (agility), crit (critical), aspd (attack speed)   mage: int (intellect), mp (mana), mdef (magic defence)
// Only the stats the game already has take effect: hp adds to the raid max HP and str adds to attack. The rest are stored and shown but no combat rule reads them yet.
export const JOB_STAT_KEYS = Object.freeze({ swordsman: ['str', 'hp', 'def'], archer: ['dex', 'crit', 'aspd'], mage: ['int', 'mp', 'mdef'] });
Object.assign(CATALOG, {
  'leather-armor': { id: 'leather-armor', name: '가죽갑옷', slot: 'body', job: 'swordsman', stats: { str: 2, hp: 26, def: 3 }, description: '전사용 가죽갑옷. 힘 +2, 체력 +26, 방어력 +3.' },
  'archer-tunic': { id: 'archer-tunic', name: '초록 튜닉', slot: 'body', job: 'archer', stats: { dex: 3, crit: 2, aspd: 2 }, description: '궁수용 초록 튜닉. 민첩 +3, 치명타 +2, 공격속도 +2.' },
  'hooded-robe': { id: 'hooded-robe', name: '보라 후드 로브', slot: 'body', job: 'mage', stats: { int: 3, mp: 20, mdef: 3 }, description: '해골에게 어울리는 보라·금색 후드 로브. 지능 +3, 마나 +20, 마법방어 +3.' },
  'mage-robe': { id: 'mage-robe', name: '파란 로브', slot: 'body', job: 'mage', stats: { int: 3, mp: 20, mdef: 3 }, description: '마법사용 파란 로브. 지능 +3, 마나 +20, 마법방어 +3.' },
});
// Class weapons. atk / matk (the mage's weapon attack) add to damage like any weapon; str adds to attack too.
Object.assign(CATALOG, {
  'class-sword': { id: 'class-sword', name: '전사의 검', slot: 'mainhand', job: 'swordsman', look: 'sword-iron', stats: { str: 5, atk: 8 }, description: '전사용 검. 힘 +5, 공격력 +8.' },
  'class-bow': { id: 'class-bow', name: '궁수의 활', slot: 'mainhand', job: 'archer', look: 'sword-iron', stats: { dex: 5, crit: 4, atk: 6 }, description: '궁수용 활. 민첩 +5, 치명타 +4%, 공격력 +6.' },
  'class-staff': { id: 'class-staff', name: '마법사의 지팡이', slot: 'mainhand', job: 'mage', look: 'sword-iron', stats: { int: 5, mp: 20, matk: 7 }, description: '마법사용 지팡이. 지능 +5, 마나 +20, 마법공격 +7.' },
});
for (const it of Object.values(CATALOG)) if (it.stats) { it.attack = (it.stats.atk ?? 0) + (it.stats.matk ?? 0); it.hp = it.stats.hp ?? 0; }   // str/dex/int on gear are stat bonuses (they scale the wielded weapon), not attack
// What the village shop sells, priced in acorn shards (the field drop currency).
export const SHOP = Object.freeze([
  { id: 'wood-sword', price: 5 }, { id: 'oak-hammer', price: 12 }, { id: 'iron-sword', price: 20 },
  { id: 'leather-cap', price: 4 }, { id: 'iron-helm', price: 15 }, { id: 'cloth-tunic', price: 6 }, { id: 'chain-mail', price: 22 },
  { id: 'wood-shield', price: 8 }, { id: 'work-gloves', price: 5 }, { id: 'leather-boots', price: 7 },
  { id: 'acorn-charm', price: 9 }, { id: 'copper-ring', price: 10 },
  { id: 'class-sword', price: 18 }, { id: 'class-bow', price: 18 }, { id: 'class-staff', price: 18 }, { id: 'leather-armor', price: 14 }, { id: 'archer-tunic', price: 14 }, { id: 'mage-robe', price: 14 }, { id: 'hooded-robe', price: 14 },
]);
CATALOG["reserve-training-weapon"] = {
  id: "reserve-training-weapon", name: "예비 수련용 주무기", slot: "mainhand", attack: 2,
  description: "대장간 시범에서 각성석을 옮겨 장착할 수 있는 주무기."
};

// Rarity tiers for the border colours: common (일반), fine (고급), rare (희귀). Anything not listed is common.
export const RARITY = Object.freeze({ common: '일반', fine: '고급', rare: '희귀' });
Object.assign(CATALOG, {
  'boss-fang-sword': { id: 'boss-fang-sword', name: '꾸르탄의 송곳니 검', slot: 'mainhand', attack: 12, look: 'sword-iron', description: '꾸르탄의 결정 조각으로 벼린 검. 공격력 +12. 제작 전용.' },
  'boss-plate': { id: 'boss-plate', name: '꾸르탄의 흉갑', slot: 'body', attack: 0, hp: 55, description: '꾸르탄의 결정 조각으로 만든 흉갑. 체력 +55. 제작 전용.' },
});
const RARITY_OF = { 'oak-hammer': 'fine', 'iron-sword': 'fine', 'iron-helm': 'fine', 'chain-mail': 'fine', 'kkureutan-crown': 'rare', 'boss-fang-sword': 'rare', 'boss-plate': 'rare' };
for (const item of Object.values(CATALOG)) item.rarity = RARITY_OF[item.id] ?? 'common';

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
  db.exec('CREATE TABLE IF NOT EXISTS gear_plus (character_id TEXT NOT NULL, item_id TEXT NOT NULL, plus INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (character_id,item_id))');
  const plusRow = db.prepare('SELECT plus FROM gear_plus WHERE character_id=? AND item_id=?');
  const setPlusRow = db.prepare('INSERT INTO gear_plus (character_id,item_id,plus) VALUES (?,?,?) ON CONFLICT(character_id,item_id) DO UPDATE SET plus=excluded.plus');
  const dropPlus = db.prepare('DELETE FROM gear_plus WHERE character_id=? AND item_id=?');
  const dropItem = db.prepare('DELETE FROM equipment_items WHERE character_id=? AND item_id=?');
  const wornRows = db.prepare('SELECT 1 FROM equipment_slots WHERE character_id=? AND item_id=?');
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
    // Gives an item without checking anything else (shop and loot do their own checks first). Returns true if it was new.
    grant(characterId, itemId) {
      if (!Object.hasOwn(CATALOG, itemId)) return false;
      return give.run(characterId, itemId).changes === 1;
    },
    owned(characterId, itemId) { return !!owns.get(characterId, itemId); },
    hpBonus(characterId) {
      let sum = 0;
      for (const { item_id } of slotRows.all(characterId)) sum += (CATALOG[item_id]?.hp ?? 0) + plusBonus(CATALOG[item_id], api.plusOf(characterId, item_id)).hp;
      return sum;
    },
    plusOf(characterId, itemId) { return plusRow.get(characterId, itemId)?.plus ?? 0; },
    setPlus(characterId, itemId, plus) { setPlusRow.run(characterId, itemId, plus); },
    isWorn(characterId, itemId) { return !!wornRows.get(characterId, itemId); },
    // Removes an owned item for good (selling). The caller has already checked that it is not worn.
    remove(characterId, itemId) { dropPlus.run(characterId, itemId); return dropItem.run(characterId, itemId).changes === 1; },
    // Item id of the equipped main-hand weapon ("" if none): what the other players see in the hand.
    // Item id worn in a slot ("" if none): what other players see as paper-doll layers.
    wornIn(characterId, slot) { return slotRows.all(characterId).find(r => r.slot === slot)?.item_id ?? ''; },
    weaponOf(characterId) {
      return slotRows.all(characterId).find(r => r.slot === 'mainhand')?.item_id ?? '';
    },
    attackBonus(characterId) {
      let sum = 0;
      for (const { item_id } of slotRows.all(characterId)) {
        const item = CATALOG[item_id];
        if (item) sum += item.attack + (enhancement.get(characterId, item_id)?.enhancement ?? 0) + plusBonus(item, api.plusOf(characterId, item_id)).attack;
      }
      return sum;
    },
    // type of the held weapon ("sword" | "bow" | "staff") or null
    weaponType(characterId) { return weaponTypeOfItem(api.weaponOf(characterId)); },
    // sum of one stat (str, dex, int, ...) over everything worn
    statBonus(characterId, key) {
      let sum = 0;
      for (const { item_id } of slotRows.all(characterId)) sum += CATALOG[item_id]?.stats?.[key] ?? 0;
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
        const view = c => { if (!c) return c; const plus = api.plusOf(characterId, c.id), b = plusBonus(c, plus);
          return { id: c.id, name: c.name, rarity: c.rarity, rarityLabel: RARITY[c.rarity], slot: c.slot, attack: c.attack + (enhancement.get(characterId, c.id)?.enhancement ?? 0) + b.attack, hp: (c.hp ?? 0) + b.hp,
            job: c.job ?? '', stats: c.stats ?? null, plus, maxPlus: MAX_PLUS, enhanceCost: enhanceCost(plus), sellPrice: sellPrice(c, plus), description: c.description }; };
        return { slot, label, item: view(it) ?? null, available: view(it ? null : candidates[0]) ?? null, alternatives: candidates.slice(it ? 0 : 1).map(view) };
      });
      return { slots, attackBonus: api.attackBonus(characterId), hpBonus: api.hpBonus(characterId) };
    },
  };
  return api;
}

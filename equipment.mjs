// 9부위 장비: 소유(equipment_items)와 장착(equipment_slots)을 기존 SQLite에 저장한다.
import { ITEMS, ENHANCE, BOSS_LOOT, RARITY, ARMOR_GROW, SMITH_ITEMS, QUALITY, GEMS, GEM, SUN_ITEMS, SUN_SET, ABYSS_ITEMS, DESERT_GEAR, DEEP_GEAR, SKY_ITEMS } from './balance.mjs';
import { inTransaction } from './db-guard.mjs';
import { once } from './pass.mjs';

const pct = v => Math.round(v * 100) + '%';
// 제작 품질이 주 스탯에 더하는 값
export const qualityBonus = (item, quality) => item.main ? Math.round((item[item.main] ?? 0) * (QUALITY[quality]?.bonus ?? 0)) : 0;
// 명품에만 새기는 제작자 각인
export const engraving = mark => mark?.quality === 'master' && mark.craftedBy ? '[' + mark.craftedBy + '님이 제작]' : '';
// +level 강화와 제작 품질까지 더한 능력치
export function statsOfItem(item, level = 0, quality = 'normal') {
  const grown = key => (item[key] ?? 0) + (item.grow?.[key]?.[level] ?? 0) + (key === item.main ? qualityBonus(item, quality) : 0);
  return { attack: grown('attack'), hp: grown('hp'), defense: grown('defense'), crit: grown('crit'), skillPower: grown('skillPower'), mp: grown('mp') };
}
export function statText(s) {
  return [s.attack && '공격력 +' + s.attack, s.hp && '최대 체력 +' + s.hp, s.mp && '최대 MP +' + s.mp, s.defense && '방어력 +' + s.defense, s.crit && '치명타 +' + pct(s.crit),
    s.skillPower && '스킬 피해·회복 +' + pct(s.skillPower)].filter(Boolean).join(' · ');
}
const lootCatalog = Object.fromEntries(Object.entries(BOSS_LOOT).map(([id, i]) => [id, { id, ...i, description: '[' + RARITY[i.rarity].label + '] ' + statText(statsOfItem(i)) + '. 보스 전용 장비.' }]));
const craftCatalog = Object.fromEntries(Object.entries(SMITH_ITEMS).map(([id, i]) => [id, { id, ...i, description: '[제작 전용] ' + statText(statsOfItem(i)) + '. ' + i.trait + '.' }]));
// 천공 세트: 그림은 심해 장비를 빌린다(도트 에셋이 나오면 art 를 지운다)
const SKY_ART = { 'sky-crown': 'tide-crown', 'sky-plate': 'coral-plate', 'sky-boots': 'tide-boots', 'sky-ring': 'tide-ring' };
const skyCatalog = Object.fromEntries(Object.entries(SKY_ITEMS).map(([id, i]) => [id, { id, attack: 0, hp: 0, defense: 0, art: SKY_ART[id], ...i, description: '[레이드 전용] ' + statText(statsOfItem(i)) + '. ' + i.trait + '.' }]));
export const SLOTS = [
  ['mainhand', '주무기'], ['offhand', '보조무기'], ['head', '머리'],
  ['body', '몸통'], ['gloves', '장갑'], ['boots', '신발'],
  ['necklace', '목걸이'], ['ring', '반지'], ['species', '종족 전용'],
];
export const CATALOG = {
  ...Object.fromEntries(Object.entries(ITEMS).filter(([, i]) => i.slot).map(([id, i]) => [id, { id, ...i }])),
  ...lootCatalog,
  ...craftCatalog,
  ...skyCatalog,
  'training-weapon': { id: 'training-weapon', name: '기본 검', slot: 'mainhand', attack: 2, trait: '가볍고 빠른 베기', description: '가볍고 빠른 베기. 공격력 +2.' },
  'greatsword': { id: 'greatsword', name: '대검', slot: 'mainhand', attack: 6, twoHanded: true, trait: '넓은 범위 · 강한 넉백 · 느림', description: '넓은 범위 · 강한 넉백 · 느림. 공격력 +6. 방패와 함께 들 수 없다.' },
  'knight-shield': { id: 'knight-shield', name: '나무 방패', slot: 'offhand', attack: 0, defense: 11, trait: '가벼운 기본 방패 · 방어력 +11', description: '가벼운 기본 방패. 방어력 +11.' },
};
// 상점 방어구에도 강화 누적치를 붙인다
const growth = (base, rate, min) => Array.from({ length: ENHANCE.max + 1 }, (_, n) => n * Math.max(min, Math.round(base * rate)));
export const ARMOR_SLOTS = ['head', 'body', 'gloves', 'boots'];
for (const item of Object.values(CATALOG)) if (!item.grow && ARMOR_SLOTS.includes(item.slot))
  item.grow = { hp: growth(item.hp ?? 0, ARMOR_GROW.hpPerLevel, ARMOR_GROW.minHp), defense: growth(item.defense ?? 0, ARMOR_GROW.defensePerLevel, ARMOR_GROW.minDefense) };
// 새 무기는 기존 그림·판정을 빌려 쓴다(art). 화면과 전투 판정에는 art id 를 쓴다.
export const artOf = id => CATALOG[id]?.art ?? id;
// 테스트 지급: 모든 캐릭터가 세 가지를 가진다.
export const STARTER_ITEMS = ['training-weapon', 'greatsword', 'knight-shield'];

// 여관 창고(storage.mjs). 맡긴 장비·변형 무기도 '가진 것'으로 본다(다시 사거나 중복으로 받지 않게).
export const STORAGE_TABLE = 'CREATE TABLE IF NOT EXISTS inn_storage (character_id TEXT NOT NULL, kind TEXT NOT NULL, item_id TEXT NOT NULL, qty INTEGER NOT NULL, PRIMARY KEY (character_id,kind,item_id))';

export function createEquipment(db) {
  db.exec(STORAGE_TABLE);
  const kept = db.prepare("SELECT 1 FROM inn_storage WHERE character_id=? AND kind='gear' AND item_id=?");
  const keptRows = db.prepare("SELECT item_id FROM inn_storage WHERE character_id=? AND kind='gear'");
  db.exec('CREATE TABLE IF NOT EXISTS equipment_items (character_id TEXT NOT NULL, item_id TEXT NOT NULL, PRIMARY KEY (character_id,item_id))');
  db.exec('CREATE TABLE IF NOT EXISTS equipment_slots (character_id TEXT NOT NULL, slot TEXT NOT NULL, item_id TEXT NOT NULL, PRIMARY KEY (character_id,slot))');
  const give = db.prepare('INSERT OR IGNORE INTO equipment_items (character_id,item_id) VALUES (?,?)');
  const drop = db.prepare('DELETE FROM equipment_items WHERE character_id=? AND item_id=?');
  const owns = db.prepare('SELECT 1 FROM equipment_items WHERE character_id=? AND item_id=?');
  const setSlot = db.prepare('INSERT INTO equipment_slots (character_id,slot,item_id) VALUES (?,?,?) ON CONFLICT(character_id,slot) DO UPDATE SET item_id=excluded.item_id');
  const clearSlot = db.prepare('DELETE FROM equipment_slots WHERE character_id=? AND slot=?');
  const slotRows = db.prepare('SELECT slot,item_id FROM equipment_slots WHERE character_id=?');
  const slotsOf = id => once(slotRows, id, () => slotRows.all(id));
  const ownedRows = db.prepare('SELECT item_id FROM equipment_items WHERE character_id=?');
  // 강화 단계는 장비를 따라간다. 같은 DB 라 자동 백업·보관 코드에 그대로 포함된다.
  db.exec('CREATE TABLE IF NOT EXISTS equipment_plus (character_id TEXT NOT NULL, item_id TEXT NOT NULL, level INTEGER NOT NULL, PRIMARY KEY (character_id,item_id))');
  const plusRow = db.prepare('SELECT level FROM equipment_plus WHERE character_id=? AND item_id=?');
  const putPlus = db.prepare('INSERT INTO equipment_plus (character_id,item_id,level) VALUES (?,?,?) ON CONFLICT(character_id,item_id) DO UPDATE SET level=excluded.level');
  const granted = new Set();
  // 근접 캐릭터의 기본 장착을 한 번만 처리하기 위한 표시
  db.exec('CREATE TABLE IF NOT EXISTS equipment_defaulted (character_id TEXT PRIMARY KEY)');
  const markDefault = db.prepare('INSERT OR IGNORE INTO equipment_defaulted (character_id) VALUES (?)');
  // 제작 품질과 제작자. 강화 단계처럼 장비를 따라간다(창고에 맡겨도 그대로, 거래·선물은 옮기고, 팔면 지운다).
  db.exec('CREATE TABLE IF NOT EXISTS equipment_craft (character_id TEXT NOT NULL, item_id TEXT NOT NULL, quality TEXT NOT NULL, crafted_by TEXT NOT NULL, PRIMARY KEY (character_id,item_id))');
  const markRow = db.prepare('SELECT quality, crafted_by AS craftedBy FROM equipment_craft WHERE character_id=? AND item_id=?');
  const putMark = db.prepare('INSERT INTO equipment_craft (character_id,item_id,quality,crafted_by) VALUES (?,?,?,?) ON CONFLICT(character_id,item_id) DO UPDATE SET quality=excluded.quality, crafted_by=excluded.crafted_by');
  const dropMark = db.prepare('DELETE FROM equipment_craft WHERE character_id=? AND item_id=?');
  const slotIds = new Set(SLOTS.map(([id]) => id));
  let handRule = null;   // 서버가 종족별 기본 무기를 알려 준다(combat.handsOf)
  // 각성석: 끼운 것은 장비를 따라간다(창고에 맡겨도 그대로, 거래·선물은 옮기고, 팔거나 분해하면 가방으로 돌아온다).
  db.exec('CREATE TABLE IF NOT EXISTS equipment_gem (character_id TEXT NOT NULL, item_id TEXT NOT NULL, gem TEXT NOT NULL, PRIMARY KEY (character_id,item_id))');
  db.exec('CREATE TABLE IF NOT EXISTS potions (character_id TEXT NOT NULL, item_id TEXT NOT NULL, qty INTEGER NOT NULL, PRIMARY KEY (character_id,item_id))');
  const gemRow = db.prepare('SELECT gem FROM equipment_gem WHERE character_id=? AND item_id=?');
  const putGem = db.prepare('INSERT INTO equipment_gem (character_id,item_id,gem) VALUES (?,?,?) ON CONFLICT(character_id,item_id) DO UPDATE SET gem=excluded.gem');
  const dropGem = db.prepare('DELETE FROM equipment_gem WHERE character_id=? AND item_id=?');
  const gemQty = db.prepare('SELECT qty FROM potions WHERE character_id=? AND item_id=?');
  const addGem = db.prepare('INSERT INTO potions (character_id,item_id,qty) VALUES (?,?,1) ON CONFLICT(character_id,item_id) DO UPDATE SET qty=qty+1');
  const useGem = db.prepare('UPDATE potions SET qty=qty-1 WHERE character_id=? AND item_id=? AND qty>0');

  const api = {
    gem: (characterId, itemId) => once(gemRow, characterId + ' ' + itemId, () => gemRow.get(characterId, itemId)?.gem ?? null),
    setGem(characterId, itemId, gem) { if (gem) putGem.run(characterId, itemId, gem); else dropGem.run(characterId, itemId); },
    gemCount: (characterId, gem) => gemQty.get(characterId, gem)?.qty ?? 0,
    giveGem(characterId, gem) { addGem.run(characterId, gem); },
    takeGem: (characterId, gem) => useGem.run(characterId, gem).changes === 1,
    // 가방에 든 장비인가(창고에 맡긴 것은 아니다)
    holds: (characterId, itemId) => Boolean(owns.get(characterId, itemId)),
    useHands(rule) { handRule = rule; },
    baseHand: characterId => handRule?.(characterId)?.base ?? null,
    // 지금 각성석 효과가 켜지는 장비. 기본 무기 종족은 맞는 무기를 따로 안 들면 기본 무기가 손에 있다.
    socketed(characterId) {
      const hands = handRule?.(characterId), rows = slotsOf(characterId);
      if (!hands) return rows.map(r => r.item_id);
      const ids = rows.filter(r => (r.slot !== 'mainhand' && r.slot !== 'offhand') || (r.slot === 'mainhand' && hands.fits(r.item_id))).map(r => r.item_id);
      if (!rows.some(r => r.slot === 'mainhand' && hands.fits(r.item_id))) ids.push(hands.base.id);
      return ids;
    },
    // 그 장비의 각성석이 지금 효과를 내는지: 'on' 적용 중 · 'dup' 같은 돌이 이미 적용 · 'off' 미착용
    gemStatus(characterId, itemId) {
      const gem = api.gem(characterId, itemId), worn = api.socketed(characterId);
      if (!gem || !worn.includes(itemId)) return 'off';
      return worn.filter(id => api.gem(characterId, id) === gem).indexOf(itemId) < GEM.maxSame ? 'on' : 'dup';
    },
    // 착용 장비에 끼운 각성석의 한 효과 합. 같은 각성석은 maxSame 번까지만
    gemValue(characterId, key) {
      const count = {};
      let sum = 0;
      for (const item_id of api.socketed(characterId)) {
        const gem = api.gem(characterId, item_id);
        if (gem && GEMS[gem] && (count[gem] = (count[gem] ?? 0) + 1) <= GEM.maxSame) sum += GEMS[gem][key] ?? 0;
      }
      return sum;
    },
    // 중복 지급 없이 시범 장비를 보장한다(INSERT OR IGNORE + 메모리 캐시).
    ensure(characterId) {
      if (typeof characterId !== 'string' || !characterId || granted.has(characterId)) return;
      for (const itemId of STARTER_ITEMS) if (!kept.get(characterId, itemId)) give.run(characterId, itemId);
      if (!inTransaction(db)) granted.add(characterId);   // 되돌려질 수 있으면 다음에 다시 확인
    },
    // 검·방패를 든 적 없는 근접 캐릭터에게 기본 검과 방패를 끼운다. 한 번만 하므로 뒤에 해제하면 그대로 남는다.
    defaultLoadout(characterId) {
      api.ensure(characterId);
      if (markDefault.run(characterId).changes !== 1) return;
      const { main, off } = api.gear(characterId);
      if (main || off) return;
      setSlot.run(characterId, 'mainhand', 'training-weapon');
      setSlot.run(characterId, 'offhand', 'knight-shield');
    },
    plus: (characterId, itemId) => once(plusRow, characterId + ' ' + itemId, () => Math.min(ENHANCE.max, plusRow.get(characterId, itemId)?.level ?? 0)),
    setPlus(characterId, itemId, level) { putPlus.run(characterId, itemId, level); },
    // 제작 장비의 { quality, craftedBy }. 제작 장비가 아니면 null
    mark: (characterId, itemId) => CATALOG[itemId]?.crafted ? once(markRow, characterId + ' ' + itemId, () => markRow.get(characterId, itemId) ?? null) : null,
    setMark(characterId, itemId, mark) { if (mark) putMark.run(characterId, itemId, mark.quality, mark.craftedBy); },
    // 화면에 덧붙일 품질 정보
    craftView(characterId, itemId) {
      const mark = api.mark(characterId, itemId);
      return mark && { quality: mark.quality, ...(engraving(mark) && { craftedBy: mark.craftedBy, engraving: engraving(mark) }) };
    },
    // 그 사람이 가진 장비의 지금 능력치(강화·품질 포함)
    stats(characterId, itemId, level = CATALOG[itemId].grow ? api.plus(characterId, itemId) : 0) {
      return statsOfItem(CATALOG[itemId], level, api.mark(characterId, itemId)?.quality);
    },
    owns: (characterId, itemId) => Boolean(owns.get(characterId, itemId) || kept.get(characterId, itemId)),
    // 가진 장비 id 전부(창고 포함)를 한 번에
    ownedIds: characterId => new Set([...ownedRows.all(characterId), ...keptRows.all(characterId)].map(r => r.item_id)),
    grant(characterId, itemId) { give.run(characterId, itemId); },
    equipped: (characterId, itemId) => slotsOf(characterId).some(r => r.item_id === itemId),
    revoke: (characterId, itemId) => drop.run(characterId, itemId).changes === 1,
    // 완전히 없앤다: 착용·소유·강화 단계 모두(다시 사면 +0 부터)
    remove(characterId, itemId) {
      // 가방에 없으면(창고에 맡긴 것 포함) 강화 단계도 건드리지 않는다
      if (!owns.get(characterId, itemId)) return false;
      for (const { slot, item_id } of slotsOf(characterId)) if (item_id === itemId) clearSlot.run(characterId, slot);
      db.prepare('DELETE FROM equipment_plus WHERE character_id=? AND item_id=?').run(characterId, itemId);
      dropMark.run(characterId, itemId);
      const gem = api.gem(characterId, itemId);
      if (gem) { dropGem.run(characterId, itemId); addGem.run(characterId, gem); }   // 각성석은 잃지 않는다
      return drop.run(characterId, itemId).changes === 1;
    },
    // 착용 중인 물건 id (없으면 null)
    worn: (characterId, slot) => slotsOf(characterId).find(r => r.slot === slot)?.item_id ?? null,
    // 착용 장비의 한 능력치 합(강화 포함)
    total(characterId, key) {
      let sum = 0, sun = 0;
      for (const { item_id } of slotsOf(characterId)) {
        if (CATALOG[item_id]) sum += api.stats(characterId, item_id)[key];
        if ([SUN_ITEMS, ABYSS_ITEMS, DESERT_GEAR, DEEP_GEAR, SKY_ITEMS].some(set => Object.hasOwn(set, item_id))) sun++;
      }
      return sum + (SUN_SET[Math.min(sun, 3)]?.[key] ?? 0);
    },
    hpBonus: characterId => api.total(characterId, 'hp'),
    anyMaxed: characterId => Boolean(db.prepare('SELECT 1 FROM equipment_plus WHERE character_id=? AND level>=? LIMIT 1').get(characterId, ENHANCE.max)),
    critBonus: characterId => api.total(characterId, 'crit'),
    skillPower: characterId => api.total(characterId, 'skillPower'),
    mpBonus: characterId => api.total(characterId, 'mp'),
    // 착용 장비의 받는 피해 감소(0~1)
    defenseBonus(characterId) {
      let sum = 0;
      for (const { slot, item_id } of slotsOf(characterId)) if (slot === 'offhand') sum += ENHANCE.defense[api.plus(characterId, item_id)];
      return sum + api.total(characterId, 'defense');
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
      const equipped = new Map(slotsOf(characterId).map(r => [r.slot, r.item_id]));
      return { main: equipped.get('mainhand') ?? null, off: equipped.get('offhand') ?? null };
    },
    items(characterId) {
      api.ensure(characterId);
      return ownedRows.all(characterId).map(r => CATALOG[r.item_id]).filter(Boolean)
        .map(c => { const craft = api.craftView(characterId, c.id);
          return { id: c.id, ...(c.art && { art: c.affix ? c.affix.base : c.art }), ...(c.affix && { random: true }), name: c.name, slot: c.slot, quantity: 1,
            description: craft ? [craft.engraving, '[' + QUALITY[craft.quality].label + ']', statText(api.stats(characterId, c.id)) + ' · ' + c.trait].filter(Boolean).join(' ') : c.description, ...(c.rarity && { rarity: c.rarity }), ...craft }; });
    },
    // weapon: 주무기 공격력×강화배율, flat: 그 밖의 장비 공격력
    attackParts(characterId) {
      let weapon = 0, flat = 0;
      for (const { slot, item_id } of slotsOf(characterId)) {
        const item = CATALOG[item_id];
        if (!item) continue;
        const level = api.plus(characterId, item_id), attack = api.stats(characterId, item_id).attack;
        if (slot === 'mainhand') weapon += attack * ENHANCE.rate[level]; else flat += attack;
      }
      return { weapon: Math.round(weapon * 10) / 10, flat };
    },
    attackBonus(characterId) { const { weapon, flat } = api.attackParts(characterId); return Math.round(weapon + flat); },
    state(characterId) {
      api.ensure(characterId);
      const equipped = new Map(slotsOf(characterId).map(r => [r.slot, r.item_id]));
      const owned = new Set(ownedRows.all(characterId).map(r => r.item_id));
      const slots = SLOTS.map(([slot, label]) => {
        const id = equipped.get(slot);
        const it = id && CATALOG[id];
        const view = c => {
          if (!c) return c;
          const level = api.plus(characterId, c.id);
          const own = api.stats(characterId, c.id), craft = api.craftView(characterId, c.id);
          const gem = api.gem(characterId, c.id);
          return { ...(c.tier && { tier: c.tier }), ...(gem && GEMS[gem] && { gem: { id: gem, short: GEMS[gem].short, color: GEMS[gem].color, description: GEMS[gem].description, status: api.gemStatus(characterId, c.id) } }), id: c.id, art: c.affix ? c.affix.base : artOf(c.id), ...(c.affix && { random: true }), plus: level, name: c.name + (level ? ' +' + level : ''), attack: Math.round((own.attack ?? 0) * (c.slot === 'mainhand' ? ENHANCE.rate[level] : 1)), hp: own.hp, defense: own.defense + (c.slot === 'offhand' ? ENHANCE.defense[level] : 0), ...(own.mp && { mp: own.mp }), ...(own.crit && { crit: own.crit }), ...(own.skillPower && { skillPower: own.skillPower }), ...(c.level && { level: c.level }), trait: c.trait, description: c.description,
            ...((c.grow || c.crafted) && { stat: statText({ ...own, attack: Math.round(own.attack * (c.slot === 'mainhand' ? ENHANCE.rate[level] : 1)) }) }), ...(c.rarity && { rarity: c.rarity }), ...craft };
        };
        const options = Object.values(CATALOG).filter(c => c.slot === slot && owned.has(c.id) && c.id !== id).map(view);
        return { slot, label, item: view(it) ?? null, available: it ? null : options[0] ?? null, options };
      });
      return { slots, attackBonus: api.attackBonus(characterId) };
    },
  };
  return api;
}

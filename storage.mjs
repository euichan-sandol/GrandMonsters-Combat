// 24칸 가방과 여관 창고(32칸). 장착 중인 장비는 칸을 쓰지 않고, 물약·마정석 조각은 종류마다 1칸(겹침),
// 장착하지 않은 장비와 꺼 둔 변형 무기는 하나마다 1칸이다. 판정은 전부 서버에서 한다.
// 창고에 맡긴 것은 inn_storage 표로 옮긴다(같은 저장 파일이라 보관 코드·6시간 백업에 함께 담긴다).
// 강화 단계는 equipment_plus 에 그대로 남으므로 꺼내면 +N 이 유지된다.
import { GEMS, ITEMS, BAG_SIZE, STORAGE_SIZE, POTION_MAX, VARIANTS, RARITY, QUALITY } from './balance.mjs';
import { CATALOG, STORAGE_TABLE, artOf, statText, statsOfItem } from './equipment.mjs';
import { kit, isHandSlot, styleOf } from './combat.mjs';
import { variantFor } from './variants.mjs';

export const SHARD = 'acorn-shard';
const RANK = { rare: 1, legend: 2, variant: 3 };

export function createStorage(db, { rewards, equipment }) {
  db.exec(STORAGE_TABLE);
  db.exec('CREATE TABLE IF NOT EXISTS potions (character_id TEXT NOT NULL, item_id TEXT NOT NULL, qty INTEGER NOT NULL, PRIMARY KEY (character_id,item_id))');
  db.exec('CREATE TABLE IF NOT EXISTS weapon_variants (character_id TEXT NOT NULL, variant TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (character_id,variant))');
  db.exec('CREATE TABLE IF NOT EXISTS inn_migrated (character_id TEXT PRIMARY KEY)');
  const rows = db.prepare('SELECT kind,item_id,qty FROM inn_storage WHERE character_id=? ORDER BY rowid');
  const row = db.prepare('SELECT qty FROM inn_storage WHERE character_id=? AND kind=? AND item_id=?');
  const put = db.prepare('INSERT INTO inn_storage (character_id,kind,item_id,qty) VALUES (?,?,?,?) ON CONFLICT(character_id,kind,item_id) DO UPDATE SET qty=qty+excluded.qty');
  const lower = db.prepare('UPDATE inn_storage SET qty=qty-? WHERE character_id=? AND kind=? AND item_id=? AND qty>=?');
  const erase = db.prepare('DELETE FROM inn_storage WHERE character_id=? AND kind=? AND item_id=?');
  const potionRows = db.prepare('SELECT item_id,qty FROM potions WHERE character_id=? AND qty>0');
  const potionQty = db.prepare('SELECT qty FROM potions WHERE character_id=? AND item_id=?');
  const addPotion = db.prepare('INSERT INTO potions (character_id,item_id,qty) VALUES (?,?,?) ON CONFLICT(character_id,item_id) DO UPDATE SET qty=qty+excluded.qty');
  const takePotion = db.prepare('UPDATE potions SET qty=qty-? WHERE character_id=? AND item_id=? AND qty>=?');
  const variantRow = db.prepare('SELECT enabled FROM weapon_variants WHERE character_id=? AND variant=?');
  const dropVariant = db.prepare('DELETE FROM weapon_variants WHERE character_id=? AND variant=?');
  const addVariant = db.prepare('INSERT OR IGNORE INTO weapon_variants (character_id,variant,enabled) VALUES (?,?,0)');

  const gearEntry = (id, itemId) => {
    const c = CATALOG[itemId], plus = equipment.plus(id, itemId), craft = equipment.craftView(id, itemId);
    const gem = GEMS[equipment.gem(id, itemId)];
    return { ...craft, ...(gem && { gem: gem.short }), kind: 'gear', id: itemId, art: c.affix ? c.affix.base : c.crafted ? itemId : artOf(itemId), name: c.name + (plus ? ' +' + plus : ''), slot: c.slot, plus, tier: c.tier ?? 1, ...(c.rarity && { rarity: c.rarity }),
      note: craft ? [craft.engraving, '[' + QUALITY[craft.quality].label + ']', statText(equipment.stats(id, itemId))].filter(Boolean).join(' ') : c.grow || c.rarity ? statText(statsOfItem(c, plus)) : c.description, ...(gem && { name: c.name + (plus ? ' +' + plus : '') + ' ◆' + gem.short }), qty: 1 };
  };
  const variantEntry = variant => ({ kind: 'variant', id: variant, name: VARIANTS[variant].name, slot: 'mainhand', rarity: 'variant', tier: 1, plus: 0, note: '[' + RARITY.variant.label + '] 이펙트 변형 무기', qty: 1 });
  const stackEntry = (kind, itemId, qty) => kind === 'shard'
    ? { kind, id: SHARD, name: '마정석 조각', qty, note: '대장간에서 장비를 강화할 때 쓴다.' }
    : { kind, id: itemId, name: ITEMS[itemId]?.name ?? itemId, qty, note: ITEMS[itemId]?.description ?? '' };
  // 이 직업이 쓸 수 없는 손 장비(활·지팡이 종족의 시범 검 등)는 화면에도 칸에도 없다. 제작 무기는 선물·거래용이라 보인다.
  const visible = (id, species) => equipment.items(id).map(i => i.id).filter(i => !isHandSlot(CATALOG[i].slot) || !kit(species, equipment, id).fixed || CATALOG[i].style === styleOf(species) || CATALOG[i].crafted);

  function bag(player) {
    const { id, species } = player, entries = [];
    for (const itemId of visible(id, species)) entries.push({ ...gearEntry(id, itemId), equipped: equipment.equipped(id, itemId) });
    const variant = variantFor(species), owned = variant && variantRow.get(id, variant);
    if (owned) entries.push({ ...variantEntry(variant), equipped: Boolean(owned.enabled) });
    const { shards } = rewards.progress(id);
    if (shards > 0) entries.push(stackEntry('shard', SHARD, shards));
    for (const p of potionRows.all(id)) entries.push(stackEntry('potion', p.item_id, p.qty));
    return { entries, used: entries.filter(e => !e.equipped).length, max: BAG_SIZE };
  }
  function stored(id) {
    const entries = rows.all(id).map(r => r.kind === 'gear' ? (CATALOG[r.item_id] ? gearEntry(id, r.item_id) : null)
      : r.kind === 'variant' ? (VARIANTS[r.item_id] ? variantEntry(r.item_id) : null) : stackEntry(r.kind, r.item_id, r.qty)).filter(Boolean);
    return { entries, used: rows.all(id).length, max: STORAGE_SIZE };
  }
  const room = (id, kind, itemId) => Boolean(row.get(id, kind, itemId)) || rows.all(id).length < STORAGE_SIZE;

  // 가방 → 창고. 트랜잭션 안에서 '있는 것을 지운 만큼만' 넣어 복사가 생기지 않는다.
  function deposit(player, kind, itemId) {
    const id = player.id;
    if (typeof itemId !== 'string') return { ok: false, reason: 'item' };
    return rewards.transact(() => {
      const have = bag(player).entries.find(e => e.kind === kind && e.id === itemId);
      if (!have) return { ok: false, reason: 'none' };
      if (have.equipped) return { ok: false, reason: 'equipped' };
      if (!room(id, kind, itemId)) return { ok: false, reason: 'full' };
      if (kind === 'gear') { if (!equipment.revoke(id, itemId)) return { ok: false, reason: 'none' }; }
      else if (kind === 'variant') { if (dropVariant.run(id, itemId).changes !== 1) return { ok: false, reason: 'none' }; }
      else if (kind === 'shard') { if (!rewards.spendShards(id, have.qty)) return { ok: false, reason: 'none' }; }
      else if (takePotion.run(have.qty, id, itemId, have.qty).changes !== 1) return { ok: false, reason: 'none' };
      put.run(id, kind, itemId, have.qty);
      return { ok: true, moved: have.qty, name: have.name };
    });
  }
  // 창고 → 가방. 새 칸이 필요한데 가방이 가득 차면 거절한다.
  function withdraw(player, kind, itemId) {
    const id = player.id;
    if (typeof itemId !== 'string' || typeof kind !== 'string') return { ok: false, reason: 'item' };
    return rewards.transact(() => {
      const have = row.get(id, kind, itemId);
      if (!have) return { ok: false, reason: 'none' };
      const now = bag(player), stacked = (kind === 'shard' || kind === 'potion') && now.entries.some(e => e.kind === kind && e.id === itemId);
      if (!stacked && now.used >= BAG_SIZE) return { ok: false, reason: 'bag' };
      let moved = have.qty;
      if (kind === 'potion') {
        moved = Math.min(have.qty, POTION_MAX - (potionQty.get(id, itemId)?.qty ?? 0));
        if (moved <= 0) return { ok: false, reason: 'stack' };
      }
      if (lower.run(moved, id, kind, itemId, moved).changes !== 1) return { ok: false, reason: 'none' };
      if (moved === have.qty) erase.run(id, kind, itemId);
      if (kind === 'gear') equipment.grant(id, itemId);
      else if (kind === 'variant') addVariant.run(id, itemId);
      else if (kind === 'shard') rewards.grant({ characterId: id, xp: 0, gold: 0, shards: moved });
      else addPotion.run(id, itemId, moved);
      return { ok: true, moved };
    });
  }
  // 방금 얻은 장비·변형 무기 때문에 가방이 넘치면 창고로 보낸다. 창고도 가득하면 가방에 그대로 둔다(버리지 않는다).
  function overflow(player, kind, itemId) {
    if (bag(player).used <= BAG_SIZE && !(kind === 'variant' && bag(player).used >= BAG_SIZE)) return false;
    return rewards.transact(() => {
      if (kind === 'variant') db.prepare('UPDATE weapon_variants SET enabled=0 WHERE character_id=? AND variant=?').run(player.id, itemId);
      return deposit(player, kind, itemId).ok;
    });
  }
  // 예전 캐릭터 한 번 정리: 24칸을 넘는 미장착 장비를 낮은 것부터 창고로. 창고도 넘치면 그대로 둔다.
  function migrate(player) {
    if (db.prepare('SELECT 1 FROM inn_migrated WHERE character_id=?').get(player.id)) return 0;
    const spare = bag(player).entries.filter(e => e.kind === 'gear' && !e.equipped)
      .sort((a, b) => (RANK[a.rarity] ?? 0) - (RANK[b.rarity] ?? 0) || a.tier - b.tier || a.plus - b.plus);
    let moved = 0;
    for (const e of spare) {
      if (bag(player).used <= BAG_SIZE || !deposit(player, e.kind, e.id).ok) break;
      moved++;
    }
    db.prepare('INSERT OR IGNORE INTO inn_migrated (character_id) VALUES (?)').run(player.id);
    return moved;
  }
  // 상점에서 새 칸이 필요한 물건을 살 수 없는가
  function full(player, itemId) {
    const now = bag(player);
    return now.used >= BAG_SIZE && (Boolean(ITEMS[itemId]?.slot) || !now.entries.some(e => e.kind === 'potion' && e.id === itemId));
  }
  return { bag, stored, deposit, withdraw, overflow, migrate, full, view: player => ({ bag: bag(player), storage: stored(player.id) }) };
}

// 상점 구매와 포션. 모든 판정은 서버에서 한다.
import { ITEMS, SHOPS, SHOP_RANGE, POTION_MAX, POTION_COOLDOWN_MS, sellPrice } from './balance.mjs';
import { styleOf, isHandSlot } from './combat.mjs';

export const inRange = (player, shop) => Math.hypot((player.x - shop.x) * 4.8, (player.y - shop.y) * 2.7) <= SHOP_RANGE;
const own = (table, key) => typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : null;

export function createShop(db, { rewards, equipment, battle }) {
  db.exec('CREATE TABLE IF NOT EXISTS potions (character_id TEXT NOT NULL, item_id TEXT NOT NULL, qty INTEGER NOT NULL, PRIMARY KEY (character_id,item_id))');
  const count = db.prepare('SELECT qty FROM potions WHERE character_id=? AND item_id=?');
  const add = db.prepare('INSERT INTO potions (character_id,item_id,qty) VALUES (?,?,?) ON CONFLICT(character_id,item_id) DO UPDATE SET qty=qty+excluded.qty');
  const take = db.prepare('UPDATE potions SET qty=qty-1 WHERE character_id=? AND item_id=? AND qty>0');
  const remove = db.prepare('UPDATE potions SET qty=qty-? WHERE character_id=? AND item_id=? AND qty>=?');
  const usedAt = new Map();
  const quantity = (id, item) => count.get(id, item)?.qty ?? 0;

  return {
    quantity,
    potions(id) {
      return Object.entries(ITEMS).filter(([, i]) => i.heal).map(([item, i]) => ({ id: item, name: i.name, quantity: quantity(id, item), description: i.description, usable: true })).filter(p => p.quantity > 0);
    },
    // player: {id, species, zone, x, y}
    buy({ player, shop: shopId, item: itemId, qty = 1 }) {
      const fail = reason => ({ ok: false, reason, gold: rewards.progress(player.id).gold });
      const shop = own(SHOPS, shopId);
      if (!shop) return fail('shop');
      if (player.zone !== 'village' || !inRange(player, shop)) return fail('far');
      if (!shop.items.includes(itemId)) return fail('not-sold');
      const item = ITEMS[itemId];
      if (!Number.isInteger(qty) || qty < 1 || qty > (item.slot ? 1 : POTION_MAX)) return fail('quantity');
      if (item.slot) {
        if (isHandSlot(item.slot) && styleOf(player.species) !== 'melee') return fail('species');
        equipment.ensure(player.id);
        if (equipment.owns(player.id, itemId)) return fail('owned');
      } else if (quantity(player.id, itemId) + qty > POTION_MAX) return fail('stack');
      const paid = rewards.transact(() => {
        if (!rewards.spendGold(player.id, item.price * qty)) return false;
        if (item.slot) equipment.grant(player.id, itemId); else add.run(player.id, itemId, qty);
        return true;
      });
      return paid ? { ok: true, gold: rewards.progress(player.id).gold } : fail('gold');
    },
    // 그 상점에서 파는 물건만 되팔 수 있다. 장착 중인 장비는 먼저 벗어야 한다.
    sell({ player, shop: shopId, item: itemId, qty = 1 }) {
      const fail = reason => ({ ok: false, reason, gold: rewards.progress(player.id).gold });
      const shop = own(SHOPS, shopId);
      if (!shop) return fail('shop');
      if (player.zone !== 'village' || !inRange(player, shop)) return fail('far');
      if (!shop.items.includes(itemId)) return fail('not-sold');
      const item = ITEMS[itemId];
      if (!Number.isInteger(qty) || qty < 1 || qty > (item.slot ? 1 : POTION_MAX)) return fail('quantity');
      if (item.slot) {
        if (!equipment.owns(player.id, itemId)) return fail('none');
        if (equipment.equipped(player.id, itemId)) return fail('equipped');
      } else if (quantity(player.id, itemId) < qty) return fail('none');
      const sold = rewards.transact(() => {
        if (item.slot ? !equipment.revoke(player.id, itemId) : remove.run(qty, player.id, itemId, qty).changes !== 1) return false;
        rewards.addGold(player.id, sellPrice(item) * qty);
        return true;
      });
      return sold ? { ok: true, gold: rewards.progress(player.id).gold } : fail('none');
    },
    use({ player, item: itemId, now }) {
      const item = own(ITEMS, itemId);
      if (!item?.heal) return { ok: false, reason: 'item' };
      if (!quantity(player.id, itemId)) return { ok: false, reason: 'none' };
      if (battle.isDown(player.id)) return { ok: false, reason: 'down' };
      if (now - (usedAt.get(player.id) ?? -Infinity) < POTION_COOLDOWN_MS) return { ok: false, reason: 'cooldown' };
      const { hp, maxHp } = battle.view(player.id, now);
      if (hp >= maxHp) return { ok: false, reason: 'full' };
      take.run(player.id, itemId);
      usedAt.set(player.id, now);
      return { ok: true, healed: battle.heal(player.id, item.heal) };
    },
  };
}

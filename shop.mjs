// 상점 구매와 포션. 모든 판정은 서버에서 한다.
import { gearLevel } from './rewards.mjs';
import { ITEMS, SHOPS, SHOP_RANGE, POTION_MAX, POTION_COOLDOWN_MS, MP_POTION_COOLDOWN_MS, SALVAGE, sellPrice, MATERIALS, MATERIAL_SELL, FOOD_SHOP, FOOD_BUFF_MS, COLD } from './balance.mjs';
import { styleOf, isHandSlot } from './combat.mjs';
import { INN_PLACES, near } from './maps.mjs';

export const inRange = (player, shop) => Math.hypot((player.x - shop.x) * 4.8, (player.y - shop.y) * 2.7) <= SHOP_RANGE;
const own = (table, key) => typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : null;

export function createShop(db, { rewards, equipment, battle, skills, stats, bagFull = () => false, ailments = null, warmth = null }) {
  db.exec('CREATE TABLE IF NOT EXISTS potions (character_id TEXT NOT NULL, item_id TEXT NOT NULL, qty INTEGER NOT NULL, PRIMARY KEY (character_id,item_id))');
  const count = db.prepare('SELECT qty FROM potions WHERE character_id=? AND item_id=?');
  const add = db.prepare('INSERT INTO potions (character_id,item_id,qty) VALUES (?,?,?) ON CONFLICT(character_id,item_id) DO UPDATE SET qty=qty+excluded.qty');
  const take = db.prepare('UPDATE potions SET qty=qty-1 WHERE character_id=? AND item_id=? AND qty>0');
  const remove = db.prepare('UPDATE potions SET qty=qty-? WHERE character_id=? AND item_id=? AND qty>=?');
  const usedAt = new Map();
  const quantity = (id, item) => count.get(id, item)?.qty ?? 0;

  return {
    quantity,
    // 스크롤처럼 상점 밖 규칙이 쓰는 물건 1개 차감. 없으면 false
    take: (id, itemId) => take.run(id, itemId).changes === 1,
    // 상점을 거치지 않는 지급(생선 꼬치 등). 한도를 넘으면 false
    give(id, itemId, qty) { if (quantity(id, itemId) + qty > POTION_MAX) return false; add.run(id, itemId, qty); return true; },
    potions(id) {
      return Object.entries(ITEMS).filter(([, i]) => i.heal || i.healPct || i.mana || i.learn || i.reset || i.food || i.gem || i.summon || i.scroll).map(([item, i]) => ({ id: item, name: i.name, kind: i.gem || i.summon || i.scroll ? 'gem' : i.food ? 'food' : i.reset ? 'reset' : i.learn ? 'book' : i.mana ? 'mp' : 'hp', quantity: quantity(id, item), description: i.description, usable: !i.gem && !i.summon })).filter(p => p.quantity > 0);
    },
    // player: {id, species, zone, x, y}
    buy({ player, shop: shopId, item: itemId, qty = 1 }) {
      const fail = reason => ({ ok: false, reason, gold: rewards.progress(player.id).gold });
      // 음식은 여관 안 여관주인 앞에서만, 나머지는 마을 상점 앞에서만
      const inn = shopId === 'inn', shop = inn ? FOOD_SHOP : own(SHOPS, shopId);
      if (!shop) return fail('shop');
      if (inn ? !near(player, INN_PLACES.rest) : player.zone !== 'village' || !inRange(player, shop)) return fail('far');
      if (!shop.items.includes(itemId)) return fail('not-sold');
      const item = ITEMS[itemId];
      if (item.learn && (skills?.has(player.id) || quantity(player.id, itemId))) return fail('owned');
      if (!Number.isInteger(qty) || qty < 1 || qty > (item.slot || item.learn || item.reset ? 1 : POTION_MAX)) return fail('quantity');
      if (item.slot) {
        if (isHandSlot(item.slot) && styleOf(player.species) !== (item.style ?? 'melee')) return fail('species');
        equipment.ensure(player.id);
        if (equipment.owns(player.id, itemId)) return fail('owned');
        if (item.level && gearLevel(rewards.progress(player.id)) < item.level) return fail('level');
        if (item.shards && rewards.progress(player.id).shards < item.shards) return fail('shards');
      } else if (quantity(player.id, itemId) + qty > POTION_MAX) return fail('stack');
      else if (item.shards && rewards.progress(player.id).shards < item.shards) return fail('shards');
      if (bagFull(player, itemId)) return fail('bag');
      const paid = rewards.transact(() => {
        if (!rewards.spendGold(player.id, item.price * qty)) return false;
        if (item.shards && !rewards.spendShards(player.id, item.shards)) throw new Error('shards');
        if (item.slot) equipment.grant(player.id, itemId); else add.run(player.id, itemId, qty);
        return true;
      });
      return paid ? { ok: true, gold: rewards.progress(player.id).gold } : fail('gold');
    },
    // 그 상점에서 파는 물건만 되팔 수 있다(음식은 여관주인). 재료는 대장장이가 산다. 장착 중인 장비는 먼저 벗어야 한다.
    sell({ player, shop: shopId, item: itemId, qty = 1, confirm = false }) {
      const fail = reason => ({ ok: false, reason, gold: rewards.progress(player.id).gold });
      const inn = shopId === 'inn', shop = inn ? FOOD_SHOP : own(SHOPS, shopId);
      if (!shop) return fail('shop');
      if (inn ? !near(player, INN_PLACES.rest) : player.zone !== 'village' || !inRange(player, shop)) return fail('far');
      if (shopId === 'blacksmith' && own(MATERIAL_SELL, itemId)) {
        if (!Number.isInteger(qty) || qty < 1) return fail('quantity');
        let done;
        try {
          done = rewards.transact(() => {
            if (!rewards.spendMaterial(player.id, itemId, qty)) return false;
            rewards.addGold(player.id, MATERIAL_SELL[itemId] * qty);
            return true;
          });
        } catch (error) { console.error('판매 실패', error); return fail('error'); }
        return done ? { ok: true, gold: rewards.progress(player.id).gold, materials: Object.fromEntries(Object.keys(MATERIALS).map(k => [k, rewards.material(player.id, k)])) } : fail('none');
      }
      if (!shop.items.includes(itemId)) return fail('not-sold');
      const item = ITEMS[itemId];
      if (!Number.isInteger(qty) || qty < 1 || qty > (item.slot ? 1 : POTION_MAX)) return fail('quantity');
      if (item.slot) {
        if (!equipment.owns(player.id, itemId)) return fail('none');
        if (equipment.equipped(player.id, itemId)) return fail('equipped');
        if (confirm !== true && equipment.plus(player.id, itemId) >= SALVAGE.guardPlus) return fail('confirm');
      } else if (quantity(player.id, itemId) < qty) return fail('none');
      let sold;
      try {
        sold = rewards.transact(() => {
          if (item.slot ? !equipment.remove(player.id, itemId) : remove.run(qty, player.id, itemId, qty).changes !== 1) return false;
          rewards.addGold(player.id, sellPrice(item) * qty);
          return true;
        });
      } catch (error) { console.error('판매 실패', error); return fail('error'); }   // 트랜잭션은 이미 되돌려졌다
      return sold ? { ok: true, gold: rewards.progress(player.id).gold } : fail('none');
    },
    use({ player, item: itemId, now }) {
      const item = own(ITEMS, itemId);
      if (item?.scroll) return { ok: false, reason: 'raid' };   // 천공 성채 안에서만 쓴다
      if (item?.learn) {
        if (!quantity(player.id, itemId)) return { ok: false, reason: 'none' };
        if (skills.has(player.id)) return { ok: false, reason: 'learned' };
        rewards.transact(() => { take.run(player.id, itemId); skills.learn(player.id); });
        return { ok: true, learned: item.learn };
      }
      if (item?.reset) {
        if (!quantity(player.id, itemId)) return { ok: false, reason: 'none' };
        if (!stats.invested(player.id)) return { ok: false, reason: 'nothing' };   // 되돌릴 것이 없으면 아낀다
        rewards.transact(() => { take.run(player.id, itemId); stats.reset(player.id); });
        return { ok: true, reset: true };
      }
      if (item?.food) {
        if (!quantity(player.id, itemId)) return { ok: false, reason: 'none' };
        if (battle.isDown(player.id)) return { ok: false, reason: 'down' };
        // 풀 것이 없으면 아낀다
        if (item.food === 'status' && !ailments?.has(player.id)) return { ok: false, reason: 'healthy' };
        if (item.food === 'weak' && !warmth && !battle.weakLeft(player.id, now)) return { ok: false, reason: 'notweak' };
        return rewards.transact(() => {
          take.run(player.id, itemId);
          if (item.food === 'status') { ailments.cure(player.id); return { ok: true, food: itemId, cured: 'status' }; }
          if (item.food === 'weak') { rewards.cureWeak(player.id); warmth?.drink(player.id, 'stew', now); return { ok: true, food: itemId, cured: 'weak' }; }
          if (item.food === 'ginger') { warmth?.drink(player.id, 'ginger', now); battle.heal(player.id, Math.round(battle.view(player.id, now).maxHp * COLD.gingerHeal), now); return { ok: true, food: itemId, warm: true }; }
          const before = battle.food(player.id, now)?.id;
          rewards.setFood(player.id, itemId, now + (item.durationMs ?? FOOD_BUFF_MS));
          return { ok: true, food: itemId, buff: itemId, ...(before && before !== itemId && { replaced: before }) };
        });
      }
      if (!item?.heal && !item?.healPct && !item?.mana) return { ok: false, reason: 'item' };
      const kind = item.mana ? 'mp' : 'hp', slot = player.id + ':' + kind;   // 물약 종류마다 따로 재사용 대기
      if (!quantity(player.id, itemId)) return { ok: false, reason: 'none' };
      if (battle.isDown(player.id)) return { ok: false, reason: 'down' };
      if (now - (usedAt.get(slot) ?? -Infinity) < (kind === 'mp' ? MP_POTION_COOLDOWN_MS : POTION_COOLDOWN_MS)) return { ok: false, reason: 'cooldown' };
      const { hp, maxHp, mp, maxMp } = battle.view(player.id, now);
      if (kind === 'hp' ? hp >= maxHp : mp >= maxMp) return { ok: false, reason: kind === 'hp' ? 'full' : 'mpfull' };
      take.run(player.id, itemId);
      usedAt.set(slot, now);
      return kind === 'hp' ? { ok: true, healed: battle.heal(player.id, item.healPct ? Math.floor(maxHp * item.healPct) : item.heal) } : { ok: true, mana: battle.gainMp(player.id, Math.round(maxMp * item.mana), now) };
    },
  };
}

// 공용 상자·우편·제작 의뢰가 함께 쓰는 '물건 꾸러미'. take·give 는 반드시 rewards.transact 안에서 부른다.
import { gearLevel } from './rewards.mjs';
import { BAG_SIZE, POTION_MAX, MATERIALS } from './balance.mjs';
import { CATALOG, STARTER_ITEMS } from './equipment.mjs';
import { styleOf, isHandSlot } from './combat.mjs';

export class Refused extends Error { constructor(reason) { super(reason); this.reason = reason; } }

export function createParcels(db, { rewards, equipment, storage, trade }) {
  const potionQty = db.prepare('SELECT qty FROM potions WHERE character_id=? AND item_id=?');
  const addPotion = db.prepare('INSERT INTO potions (character_id,item_id,qty) VALUES (?,?,?) ON CONFLICT(character_id,item_id) DO UPDATE SET qty=qty+excluded.qty');
  const takePotion = db.prepare('UPDATE potions SET qty=qty-? WHERE character_id=? AND item_id=? AND qty>=?');

  // 건넬 수 있는 것은 거래와 같다(착용·연습 장비 제외)
  const list = id => trade.tradable(id);

  function take(player, request) {
    const { kind, id } = request ?? {}, qty = request?.qty ?? 1;
    const mine = list(player.id).find(e => e.kind === kind && e.id === id);
    if (!mine) throw new Refused('gone');
    if (!Number.isSafeInteger(qty) || qty < 1 || qty > mine.qty) throw new Refused('quantity');
    const part = { kind, id, qty, name: mine.name };
    if (kind === 'gear') {
      if (STARTER_ITEMS.includes(id) || equipment.equipped(player.id, id)) throw new Refused('gone');
      Object.assign(part, { plus: equipment.plus(player.id, id), mark: equipment.mark(player.id, id), gem: equipment.gem(player.id, id) });
      equipment.setGem(player.id, id, null);   // 끼운 각성석은 장비와 함께 옮겨 간다
      if (!equipment.remove(player.id, id)) throw new Refused('gone');
    } else if (kind === 'potion') {
      if (takePotion.run(qty, player.id, id, qty).changes !== 1) throw new Refused('gone');
    } else if (kind === 'shard') {
      if (!rewards.spendShards(player.id, qty)) throw new Refused('gone');
    } else if (!rewards.spendMaterial(player.id, kind, qty)) throw new Refused('gone');
    return part;
  }

  function give(player, part) {
    const { kind, id, qty } = part;
    if (kind === 'gold') return rewards.addGold(player.id, qty);
    if (kind === 'shard') return rewards.grant({ characterId: player.id, xp: 0, gold: 0, shards: qty });
    if (kind === 'potion') {
      if ((potionQty.get(player.id, id)?.qty ?? 0) + qty > POTION_MAX) throw new Refused('stack');
      const before = storage.bag(player).used;
      addPotion.run(player.id, id, qty);
      if (storage.bag(player).used > Math.max(BAG_SIZE, before)) throw new Refused('bag');
      return;
    }
    if (kind !== 'gear') {
      if (!Object.hasOwn(MATERIALS, kind) && !kind.startsWith('token:')) throw new Refused('gone');
      return rewards.addMaterial(player.id, kind, qty);
    }
    const item = CATALOG[id];
    if (!item) throw new Refused('gone');
    equipment.ensure(player.id);
    if (equipment.owns(player.id, id)) throw new Refused('owned');
    if (!item.crafted && isHandSlot(item.slot) && styleOf(player.species) !== (item.style ?? 'melee')) throw new Refused('species');
    if (item.level && gearLevel(rewards.progress(player.id)) < item.level) throw new Refused('level');
    const before = storage.bag(player).used;
    equipment.grant(player.id, id);
    equipment.setPlus(player.id, id, part.plus ?? 0);
    equipment.setMark(player.id, id, part.mark ?? null);
    equipment.setGem(player.id, id, part.gem ?? null);
    if (storage.bag(player).used > Math.max(BAG_SIZE, before)) throw new Refused('bag');
  }

  // 한 트랜잭션으로 처리하고, 거절되면 전부 되돌린다
  function attempt(fn) {
    try { return { ok: true, ...rewards.transact(fn) }; }
    catch (error) {
      if (error instanceof Refused) return { ok: false, reason: error.reason };
      throw error;
    }
  }
  return { list, take, give, attempt };
}

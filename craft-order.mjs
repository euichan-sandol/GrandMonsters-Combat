// 제작 의뢰 게시판: 의뢰자가 재료·제작비·수고비를 맡기고, 다른 사람이 수락해 만들면 완성품은 우편으로 간다.
import { SMITH_ITEMS, MATERIALS, CRAFT_ORDER } from './balance.mjs';
import { CATALOG } from './equipment.mjs';
import { tokenKey, rollQuality, BOSS_NAMES } from './forge.mjs';
import { Refused } from './parcel.mjs';

// 맡겨야 하는 것
export function orderCost(item, fee = 0) {
  const { tokens = {}, gold = 0 } = SMITH_ITEMS[item].cost;
  return [{ kind: 'gold', id: 'gold', qty: gold + fee, name: '골드' },
    ...Object.entries(tokens).map(([boss, qty]) => ({ kind: tokenKey(boss), id: tokenKey(boss), qty, name: BOSS_NAMES[boss] + ' 증표' })),
    ...Object.keys(MATERIALS).filter(k => SMITH_ITEMS[item].cost[k]).map(k => ({ kind: k, id: k, qty: SMITH_ITEMS[item].cost[k], name: MATERIALS[k] }))];
}

export function createCraftOrders(db, { rewards, equipment, parcels, mail, random = Math.random }) {
  db.exec('CREATE TABLE IF NOT EXISTS craft_orders (id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id TEXT NOT NULL, owner_name TEXT NOT NULL, item TEXT NOT NULL, fee INTEGER NOT NULL, escrow TEXT NOT NULL, taker_id TEXT, taker_name TEXT, taken_at INTEGER)');
  const rows = db.prepare('SELECT * FROM craft_orders ORDER BY id DESC');
  const row = db.prepare('SELECT * FROM craft_orders WHERE id=?');
  const insert = db.prepare('INSERT INTO craft_orders (owner_id,owner_name,item,fee,escrow) VALUES (?,?,?,?,?)');
  const claim = db.prepare('UPDATE craft_orders SET taker_id=?, taker_name=?, taken_at=? WHERE id=? AND taker_id IS NULL');
  const erase = db.prepare('DELETE FROM craft_orders WHERE id=?');
  const stale = db.prepare('SELECT * FROM craft_orders WHERE taken_at<=?');
  const refund = (order, note, now) => { erase.run(order.id); mail.system(order.owner_id, JSON.parse(order.escrow), note, now); };

  function sweep(now) {
    const old = stale.all(now - CRAFT_ORDER.expireMs);
    if (old.length) rewards.transact(() => { for (const order of old) refund(order, '제작 의뢰 만료: 맡긴 재료와 골드를 돌려드려요', now); });
    return old.length;
  }
  return {
    sweep,
    view(player, now) {
      sweep(now);
      return {
        recipes: Object.entries(SMITH_ITEMS).map(([id, r]) => ({ id, name: r.name, cost: orderCost(id) })),
        orders: rows.all().map(o => ({ id: o.id, item: o.item, name: CATALOG[o.item]?.name ?? o.item, fee: o.fee, owner: o.owner_name, mine: o.owner_id === player.id,
          taker: o.taker_name, taking: o.taker_id === player.id, left: o.taken_at ? Math.max(0, o.taken_at + CRAFT_ORDER.expireMs - now) : null })),
      };
    },
    post(player, { item, fee }) {
      if (typeof item !== 'string' || !Object.hasOwn(SMITH_ITEMS, item)) return { ok: false, reason: 'invalid' };
      if (!Number.isSafeInteger(fee) || fee < 0 || fee > CRAFT_ORDER.maxFee) return { ok: false, reason: 'quantity' };
      equipment.ensure(player.id);
      return parcels.attempt(() => {
        if (equipment.owns(player.id, item)) throw new Refused('owned');
        if (rows.all().filter(o => o.owner_id === player.id).length >= CRAFT_ORDER.maxMine) throw new Refused('limit');
        const escrow = orderCost(item, fee);
        for (const part of escrow) {
          const paid = part.kind === 'gold' ? rewards.spendGold(player.id, part.qty) : rewards.spendMaterial(player.id, part.kind, part.qty);
          if (!paid) throw new Refused(part.kind === 'gold' ? 'gold' : 'material');
        }
        insert.run(player.id, player.name, item, fee, JSON.stringify(escrow));
        return { name: CATALOG[item].name };
      });
    },
    cancel(player, id, now) {
      return parcels.attempt(() => {
        const order = Number.isSafeInteger(id) && row.get(id);
        if (!order || order.owner_id !== player.id) throw new Refused('gone');
        if (order.taker_id) throw new Refused('taken');
        refund(order, '제작 의뢰 취소: 맡긴 재료와 골드를 돌려드려요', now);
        return {};
      });
    },
    accept(player, id, now) {
      sweep(now);
      return parcels.attempt(() => {
        const order = Number.isSafeInteger(id) && row.get(id);
        if (!order) throw new Refused('gone');
        if (order.owner_id === player.id) throw new Refused('self');
        if (rows.all().filter(o => o.taker_id === player.id).length >= CRAFT_ORDER.maxTaken) throw new Refused('limit');
        if (claim.run(player.id, player.name, now, id).changes !== 1) throw new Refused('taken');
        return {};
      });
    },
    complete(player, id, now) {
      sweep(now);
      return parcels.attempt(() => {
        const order = Number.isSafeInteger(id) && row.get(id);
        if (!order || order.taker_id !== player.id) throw new Refused('gone');
        erase.run(id);
        const quality = rollQuality(random()), name = CATALOG[order.item].name;
        mail.system(order.owner_id, [{ kind: 'gear', id: order.item, qty: 1, name, plus: 0, mark: { quality, craftedBy: player.name } }], player.name + '님이 만들어 보냈어요', now);
        if (order.fee) rewards.addGold(player.id, order.fee);
        return { name, quality, fee: order.fee };
      });
    },
  };
}

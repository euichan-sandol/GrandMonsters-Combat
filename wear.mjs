// 치장 소품(등·머리 장식, 발자국): 보유(owned_cosmetics)와 부위별 착용(equipped_cosmetics).
// 가격·부위·그림 위치는 balance.mjs COSMETICS. 직업 제한 없이 캐릭터마다 따로 사고, 능력치는 바뀌지 않는다.
import { COSMETICS, ticketCostOf } from './balance.mjs';
import { payLook } from './skins.mjs';

const items = COSMETICS.items;
const has = id => Object.hasOwn(items, id ?? '');
export const WEAR_TABS = { deco: ['back', 'head'], trail: ['trail'] };

export function createWear(db, { rewards }) {
  db.exec('CREATE TABLE IF NOT EXISTS owned_cosmetics (character_id TEXT NOT NULL, item TEXT NOT NULL, PRIMARY KEY (character_id,item))');
  db.exec('CREATE TABLE IF NOT EXISTS equipped_cosmetics (character_id TEXT NOT NULL, slot TEXT NOT NULL, item TEXT NOT NULL, PRIMARY KEY (character_id,slot))');
  const owned = db.prepare('SELECT 1 FROM owned_cosmetics WHERE character_id=? AND item=?');
  const add = db.prepare('INSERT INTO owned_cosmetics (character_id,item) VALUES (?,?)');
  const worn = db.prepare('SELECT slot,item FROM equipped_cosmetics WHERE character_id=?');
  const put = db.prepare('INSERT INTO equipped_cosmetics (character_id,slot,item) VALUES (?,?,?) ON CONFLICT(character_id,slot) DO UPDATE SET item=excluded.item');
  const take = db.prepare('DELETE FROM equipped_cosmetics WHERE character_id=? AND slot=?');
  const owns = (id, item) => Boolean(owned.get(id, item));
  // { back, head, trail } 중 착용한 것만. 아무것도 없으면 null
  const active = id => {
    const on = worn.all(id).filter(r => has(r.item) && items[r.item].slot === r.slot && owns(id, r.item));
    return on.length ? Object.fromEntries(on.map(r => [r.slot, r.item])) : null;
  };
  return {
    owns, active,
    // 레이드 드랍·교환 지급. 이미 있으면 false
    grant(id, item) { if (!has(item) || owns(id, item)) return false; add.run(id, item); return true; },
    buy(id, item, pay = 'gold') {
      if (!has(item) || items[item].drop) return { ok: false, reason: 'invalid' };
      return rewards.transact(() => {
        if (owns(id, item)) return { ok: false, reason: 'owned' };
        const short = payLook(rewards, id, pay, items[item].price, items[item]);
        if (short) return { ok: false, reason: short };
        add.run(id, item);
        return { ok: true, name: items[item].name };
      });
    },
    // on 이 false 면 벗는다. 같은 부위의 다른 것은 바꿔 낀다
    set(id, item, on = true) {
      if (!has(item)) return { ok: false, reason: 'invalid' };
      if (!owns(id, item)) return { ok: false, reason: 'owner' };
      if (on) put.run(id, items[item].slot, item);
      else if (active(id)?.[items[item].slot] === item) take.run(id, items[item].slot);
      return { ok: true };
    },
    shop(id, tab) {
      const now = active(id) ?? {};
      return Object.entries(items).filter(([item, c]) => WEAR_TABS[tab].includes(c.slot) && (!c.drop || owns(id, item)))
        .map(([item, c]) => ({ id: item, name: c.name, note: c.note, slot: c.slot, price: c.price, tickets: ticketCostOf(c), owned: owns(id, item), on: now[c.slot] === item }));
    },
  };
}

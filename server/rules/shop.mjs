import { CATALOG, SHOP } from "./equipment.mjs";

// Village shop: buys gear with acorn shards. One transaction per purchase: the price is taken and the item given together,
// and a character can only own one of each item, so a double click never charges twice.
export function createShop(db, rewards, equipment) {
  const transact = fn => {
    db.exec("BEGIN IMMEDIATE");
    try { const r = fn(); db.exec("COMMIT"); return r; } catch (err) { db.exec("ROLLBACK"); throw err; }
  };
  return {
    state(characterId) {
      return {
        shards: rewards.progress(characterId).shards,
        items: SHOP.map(({ id, price }) => {
          const c = CATALOG[id];
          return { id, name: c.name, slot: c.slot, price, attack: c.attack, hp: c.hp ?? 0, description: c.description, owned: equipment.owned(characterId, id) };
        })
      };
    },
    buy(characterId, itemId) {
      const entry = typeof itemId === "string" ? SHOP.find(s => s.id === itemId) : null;
      if (!entry) return { ok: false, reason: "item" };
      return transact(() => {
        if (equipment.owned(characterId, itemId)) return { ok: false, reason: "owned" };
        if (!rewards.spendShards(characterId, entry.price)) return { ok: false, reason: "shards" };
        equipment.grant(characterId, itemId);
        return { ok: true, itemId, price: entry.price };
      });
    }
  };
}

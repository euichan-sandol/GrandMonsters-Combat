import { CATALOG } from "./equipment.mjs";
import { MAX_PLUS, enhanceCost, sellPrice, RECIPES, SHARD_EXCHANGE, STARTER_IDS } from "../../shared/economy.mjs";

// Selling, enhancing and crafting. Every change happens in one transaction: the price is taken and the result given together,
// so a double click or a failed step never charges without giving or gives without charging.
export function createEconomy(db, rewards, equipment) {
  const transact = fn => {
    db.exec("BEGIN IMMEDIATE");
    try { const r = fn(); db.exec("COMMIT"); return r; } catch (err) { db.exec("ROLLBACK"); throw err; }
  };
  const have = (id) => ({ gold: rewards.gold(id), shards: rewards.progress(id).shards, fragments: rewards.rareOwned(id) });
  const costRows = (cost, owned) => Object.entries(cost).filter(([, n]) => n > 0).map(([kind, need]) => ({ kind, need, have: owned[kind] }));
  // Takes every part of a cost, or nothing (the caller is inside a transaction).
  const pay = (id, cost) => {
    if (cost.gold && !rewards.spendGold(id, cost.gold)) return "gold";
    if (cost.shards && !rewards.spendShards(id, cost.shards)) return "shards";
    if (cost.fragments && !rewards.spendRare(id, cost.fragments)) return "fragments";
    return null;
  };
  const rollbackSafe = (fn) => transact(() => { const r = fn(); if (!r.ok) throw Object.assign(new Error("refused"), { result: r }); return r; });
  const run = (fn) => { try { return rollbackSafe(fn); } catch (err) { if (err.result) return err.result; throw err; } };

  return {
    state(id) {
      const owned = have(id);
      return {
        ...owned,
        recipes: [
          ...RECIPES.map(r => ({ id: r.id, name: r.name, kind: "craft", itemId: r.itemId, done: equipment.owned(id, r.itemId), costs: costRows(r.cost, owned),
            can: !equipment.owned(id, r.itemId) && Object.entries(r.cost).every(([k, n]) => owned[k] >= n) })),
          { id: SHARD_EXCHANGE.id, name: SHARD_EXCHANGE.name, kind: "exchange", description: SHARD_EXCHANGE.description, costs: costRows(SHARD_EXCHANGE.cost, owned),
            gives: { gold: SHARD_EXCHANGE.gold }, can: owned.shards >= SHARD_EXCHANGE.cost.shards },
        ],
      };
    },
    sell(id, itemId) {
      const item = typeof itemId === "string" && Object.hasOwn(CATALOG, itemId) ? CATALOG[itemId] : null;
      if (!item) return { ok: false, reason: "item" };
      return run(() => {
        if (!equipment.owned(id, itemId)) return { ok: false, reason: "owner" };
        if (STARTER_IDS.includes(itemId)) return { ok: false, reason: "starter" };
        if (equipment.isWorn(id, itemId)) return { ok: false, reason: "worn" };
        const price = sellPrice(item, equipment.plusOf(id, itemId));
        equipment.remove(id, itemId); rewards.addGold(id, price);
        return { ok: true, itemId, gold: price };
      });
    },
    // Sells every unworn common item that is not the starter. Enhanced items stay (plus would be lost by accident).
    sellCommon(id) {
      return run(() => {
        let total = 0, count = 0;
        for (const item of Object.values(CATALOG)) {
          if (item.rarity !== "common" || STARTER_IDS.includes(item.id) || !equipment.owned(id, item.id) || equipment.isWorn(id, item.id) || equipment.plusOf(id, item.id) > 0) continue;
          total += sellPrice(item, 0); count++; equipment.remove(id, item.id);
        }
        if (!count) return { ok: false, reason: "none" };
        rewards.addGold(id, total);
        return { ok: true, count, gold: total };
      });
    },
    enhance(id, itemId) {
      const item = typeof itemId === "string" && Object.hasOwn(CATALOG, itemId) ? CATALOG[itemId] : null;
      if (!item) return { ok: false, reason: "item" };
      return run(() => {
        if (!equipment.owned(id, itemId)) return { ok: false, reason: "owner" };
        const plus = equipment.plusOf(id, itemId), cost = enhanceCost(plus);
        if (!cost || plus >= MAX_PLUS) return { ok: false, reason: "max" };
        const lack = pay(id, cost);
        if (lack) return { ok: false, reason: lack };
        equipment.setPlus(id, itemId, plus + 1);
        return { ok: true, itemId, plus: plus + 1 };
      });
    },
    craft(id, recipeId) {
      if (recipeId === SHARD_EXCHANGE.id) {
        return run(() => {
          if (!rewards.spendShards(id, SHARD_EXCHANGE.cost.shards)) return { ok: false, reason: "shards" };
          rewards.addGold(id, SHARD_EXCHANGE.gold);
          return { ok: true, recipeId, gold: SHARD_EXCHANGE.gold };
        });
      }
      const recipe = typeof recipeId === "string" ? RECIPES.find(r => r.id === recipeId) : null;
      if (!recipe) return { ok: false, reason: "recipe" };
      return run(() => {
        if (equipment.owned(id, recipe.itemId)) return { ok: false, reason: "owned" };
        const lack = pay(id, recipe.cost);
        if (lack) return { ok: false, reason: lack };
        equipment.grant(id, recipe.itemId);
        return { ok: true, recipeId, itemId: recipe.itemId };
      });
    },
  };
}

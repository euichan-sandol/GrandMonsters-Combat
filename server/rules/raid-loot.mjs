import { randomInt } from "node:crypto";

// Provisional shared raid loot (기획 84·85): one list per clear, a 1-100 roll per item.
// Values are trial values pending balance approval. The server rolls; clients only ask to roll or pass.
export const RAID_LOOT_ITEMS = Object.freeze([
  { id: "kkureutan-horn", name: "꾸르탄의 뿔", description: "꾸르탄의 머리에서 떨어진 단단한 뿔. 공용 전리품 주사위로 얻는다." },
  { id: "kkureutan-scale", name: "꾸르탄의 비늘", description: "꾸르탄의 몸에서 떨어진 질긴 비늘. 공용 전리품 주사위로 얻는다." },
  // Gear drop: the winner gets the equipment item itself (see CATALOG in rules/equipment.mjs).
  { id: "kkureutan-crown", name: "꾸르탄의 금관", equipmentId: "kkureutan-crown", description: "꾸르탄이 쓰던 금관. 머리 장비로 장착할 수 있다." }
]);
export const RAID_LOOT_ROLL_MS = 20_000;
export const rollDie = () => randomInt(1, 101);

// One RaidLoot per cleared raid. `members` are {id, name}. `award` persists a winner (idempotent per clear and item).
export class RaidLoot {
  constructor({ clearId, members, items = RAID_LOOT_ITEMS, now = Date.now(), rollMs = RAID_LOOT_ROLL_MS, roll = rollDie, award = () => {} }) {
    this.clearId = clearId;
    this.members = members.map(m => ({ id: m.id, name: m.name }));
    this.rollMs = rollMs; this.rng = roll; this.awardFn = award;
    this.items = items.map(item => ({ ...item, choices: new Map(), result: null, deadline: now + rollMs }));
    for (const item of this.items) if (!this.members.length) item.result = { winnerId: null, rolls: [] };
  }
  #item(itemId) { return this.items.find(item => item.id === itemId); }
  // choice: "roll" or "pass". A member may answer once per item.
  choose(memberId, itemId, choice) {
    const item = this.#item(itemId);
    if (!item || item.result || !this.members.some(m => m.id === memberId) || item.choices.has(memberId)) return false;
    if (choice !== "roll" && choice !== "pass") return false;
    item.choices.set(memberId, { roll: choice === "roll" ? this.rng() : 0 });
    if (this.members.every(m => item.choices.has(m.id))) this.#finish(item);
    return true;
  }
  tick(now = Date.now()) {
    let changed = false;
    for (const item of this.items) {
      if (!item.result && now >= item.deadline) { this.#finish(item); changed = true; }
    }
    return changed;
  }
  #finish(item) {
    // Anyone who never answered passes. Ties for the top roll are re-rolled by the server until one remains.
    let contenders = this.members.filter(m => (item.choices.get(m.id)?.roll ?? 0) > 0)
      .map(m => ({ id: m.id, roll: item.choices.get(m.id).roll }));
    const rolls = contenders.map(c => ({ ...c }));
    while (contenders.length > 1) {
      const top = Math.max(...contenders.map(c => c.roll));
      contenders = contenders.filter(c => c.roll === top);
      if (contenders.length > 1) {
        for (const c of contenders) { c.roll = this.rng(); rolls.find(r => r.id === c.id).roll = c.roll; }
      }
    }
    const winnerId = contenders[0]?.id ?? null;
    item.result = { winnerId, rolls };
    if (winnerId) this.awardFn({ clearId: this.clearId, itemId: item.id, characterId: winnerId, roll: contenders[0].roll });
  }
  get done() { return this.items.every(item => item.result); }
  snapshot(now = Date.now()) {
    const nameOf = id => this.members.find(m => m.id === id)?.name ?? "";
    return {
      clearId: this.clearId, done: this.done,
      items: this.items.map(item => ({
        id: item.id, name: item.name,
        remainingMs: item.result ? 0 : Math.max(0, item.deadline - now),
        answered: [...item.choices.keys()],
        result: item.result && {
          winnerId: item.result.winnerId, winnerName: nameOf(item.result.winnerId),
          rolls: item.result.rolls.map(r => ({ id: r.id, name: nameOf(r.id), roll: r.roll }))
        }
      }))
    };
  }
}

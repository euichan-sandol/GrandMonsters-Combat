// Gold, selling, enhancement and crafting rules. The server applies them; the client only displays the numbers it is sent.
export const GOLD_PER_KILL = 2;
export const GOLD_PER_RAID_CLEAR = 100;
export const MAX_PLUS = 5;
export const SELL_BASE = Object.freeze({ common: 8, fine: 30, rare: 120 });
export const STARTER_IDS = Object.freeze(["training-weapon"]); // not sellable: it would be handed out again

export function sellPrice(item, plus = 0) {
  if (!item || STARTER_IDS.includes(item.id)) return null;
  return (SELL_BASE[item.rarity] ?? SELL_BASE.common) + (item.attack ?? 0) * 3 + (item.hp ?? 0) + plus * 10;
}
// Cost to go from `plus` to `plus + 1`. fragments = Kkureutan fragments (the advanced material), shards = acorn shards.
const STEPS = [
  { gold: 30, shards: 3 }, { gold: 60, shards: 5 }, { gold: 100, shards: 8 },
  { gold: 160, shards: 6, fragments: 1 }, { gold: 250, shards: 8, fragments: 1 },
];
export const enhanceCost = (plus) => (plus >= 0 && plus < MAX_PLUS ? { gold: 0, shards: 0, fragments: 0, ...STEPS[plus] } : null);
// Each plus: +1 attack on items that give attack, +3 max HP on items that give HP.
export function plusBonus(item, plus) {
  if (!item || !plus) return { attack: 0, hp: 0 };
  return { attack: (item.attack ?? 0) > 0 ? plus : 0, hp: (item.hp ?? 0) > 0 ? plus * 3 : 0 };
}
export const SHARD_EXCHANGE = Object.freeze({ id: "shard-exchange", name: "도토리 조각 교환", description: "도토리 조각 5개를 골드 25로 바꿉니다.", cost: { shards: 5 }, gold: 25 });
export const RECIPES = Object.freeze([
  Object.freeze({ id: "craft-fang-sword", name: "꾸르탄의 송곳니 검", itemId: "boss-fang-sword", cost: { gold: 250, fragments: 2 } }),
  Object.freeze({ id: "craft-boss-plate", name: "꾸르탄의 흉갑", itemId: "boss-plate", cost: { gold: 250, fragments: 2 } }),
]);

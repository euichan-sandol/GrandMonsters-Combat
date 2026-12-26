// 대장장이 장비 강화. 판정·차감은 모두 서버에서 한다. 실패해도 장비와 단계는 그대로이고 골드·재료만 쓴다.
import { SKINS } from './weapon-skins.mjs';
import { baseOf } from './balance.mjs';
import { ENHANCE, SHOPS, MATERIALS } from './balance.mjs';
import { kit, FIXED_WEAPONS } from './combat.mjs';
import { CATALOG, statsOfItem, statText, artOf } from './equipment.mjs';
import { inRange } from './shop.mjs';

export const ENHANCE_SLOTS = ['mainhand', 'offhand', 'head', 'body', 'boots', 'necklace', 'ring'];
const HAND = ['mainhand', 'offhand'];
const nameOf = id => CATALOG[id]?.name ?? Object.values(FIXED_WEAPONS).find(w => w.id === id)?.name ?? id;

export function createEnhance({ rewards, equipment, random = Math.random }) {
  // 지금 손에 든 장비의 id (없으면 null)
  const held = (player, slot) => {
    if (!HAND.includes(slot)) { const id = equipment.worn(player.id, slot); return CATALOG[id]?.grow ? id : null; }   // 방어구·장신구는 보스 장비만 강화
    const gear = kit(player.species, equipment, player.id).gear(); return (slot === 'mainhand' ? gear.main : gear.off) ?? null;
  };
  const entry = (player, slot) => {
    const id = held(player, slot);
    if (!id) return null;
    const level = equipment.plus(player.id, id), item = CATALOG[id];
    const text = n => statText(equipment.stats(player.id, id, n));
    return { id, art: item?.affix ? item.affix.base : artOf(id), name: nameOf(id), level, ...equipment.craftView(player.id, id), ...(item?.grow && { rarity: item.rarity, now: text(level), ...(level < ENHANCE.max && { next: text(level + 1) }) }) };
  };
  return {
    view: player => Object.fromEntries(ENHANCE_SLOTS.map(slot => [slot, entry(player, slot)]).filter(([slot, item]) => item || HAND.includes(slot))),
    // 다른 화면에 그릴 손 장비와 강화 단계
    gear(player) {
      const own = kit(player.species, equipment, player.id), gear = own.gear();
      return { ...own.art(), ...(gear.main?.endsWith('-abyss') && { abyss: true }), ...(SKINS[baseOf(gear.main)] && { skin: baseOf(gear.main) }), mainPlus: gear.main ? equipment.plus(player.id, gear.main) : 0, offPlus: gear.off ? equipment.plus(player.id, gear.off) : 0 };
    },
    // level 은 화면이 알고 있던 단계. 다르면 거절해 두 번 눌러도 한 번만 처리한다.
    attempt({ player, shop, slot, level }) {
      const wallet = () => { const p = rewards.progress(player.id); return { gold: p.gold, shards: p.shards, materials: rewards.materials(player.id) }; };
      const fail = reason => ({ ok: false, reason, ...wallet() });
      if (shop !== 'blacksmith') return fail('shop');
      if (player.zone !== 'village' || !inRange(player, SHOPS.blacksmith)) return fail('far');
      if (!ENHANCE_SLOTS.includes(slot)) return fail('slot');
      equipment.ensure(player.id);
      const item = entry(player, slot);
      if (!item) return fail('empty');
      if (item.level >= ENHANCE.max) return fail('max');
      if (level !== item.level) return fail('stale');
      const cost = ENHANCE.steps[item.level];
      let result;
      rewards.transact(() => {
        const have = rewards.progress(player.id);
        if (have.gold < cost.gold) { result = 'gold'; return; }
        if (have.shards < cost.shards) { result = 'shards'; return; }
        const short = Object.keys(MATERIALS).find(key => rewards.material(player.id, key) < (cost[key] ?? 0));
        if (short) { result = short; return; }
        for (const key of Object.keys(MATERIALS)) rewards.spendMaterial(player.id, key, cost[key] ?? 0);
        rewards.spendGold(player.id, cost.gold);
        rewards.spendShards(player.id, cost.shards);
        result = random() < cost.chance;
        if (result) equipment.setPlus(player.id, item.id, item.level + 1);
      });
      if (typeof result === 'string') return fail(result);
      return { ok: true, success: result, item: item.id, level: item.level + (result ? 1 : 0), ...wallet() };
    },
  };
}

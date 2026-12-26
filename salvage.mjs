// 안 쓰는 장비 정리: 판매(골드) 또는 분해(마정석 조각). 판정은 서버에서만 한다.
import { ENHANCE, SHOPS, SELL_RATE, SALVAGE, MATERIALS, GEMS, GEM } from './balance.mjs';
import { CATALOG, STARTER_ITEMS } from './equipment.mjs';
import { inRange } from './shop.mjs';

const spent = (level, key) => ENHANCE.steps.slice(0, level).reduce((sum, step) => sum + step[key], 0);

// 한 장비를 팔거나 분해할 때 받는 값(강화에 쓴 것의 일부도 돌려준다). 산 값보다 항상 적다.
export function worth(item, level = 0) {
  if (item.crafted) {
    // 제작 장비: 판매는 만든 골드 일부, 분해는 넣은 재료 일부(증표는 돌려주지 않는다)
    const back = materialsOf(item, level);
    return { gold: Math.floor(item.cost.gold * SALVAGE.goldBack) + Math.floor(spent(level, 'gold') * SALVAGE.goldBack), shards: SALVAGE.crafted.shards + Math.floor(spent(level, 'shards') * SALVAGE.shardBack), ...back };
  }
  const loot = SALVAGE.loot[item.rarity];
  const gold = (loot?.gold ?? Math.floor((item.price ?? 0) * SELL_RATE)) + Math.floor(spent(level, 'gold') * SALVAGE.goldBack);
  const base = loot?.shards ?? Math.max(1, Math.floor((item.shards ?? 0) * SALVAGE.shardBack) + Math.floor((item.price ?? 0) / SALVAGE.pricePerShard));
  return { gold, shards: base + Math.floor(spent(level, 'shards') * SALVAGE.shardBack), ...materialsOf(item, level) };
}
// 분해에서 나오는 재료: 설원 장비는 얼음 결정, 나머지는 금속 파편. 싼 연습용 장비(100골드 미만)는 나오지 않는다.
export function materialsOf(item, level = 0) {
  const out = { metal: Math.floor(spent(level, 'metal') * SALVAGE.shardBack), ice: Math.floor(spent(level, 'ice') * SALVAGE.shardBack) };
  if (item.crafted) {
    for (const key of ['metal', 'ice']) out[key] += Math.floor((item.cost[key] ?? 0) * SALVAGE.shardBack);
    return out;
  }
  const frosty = item.boss === 'giant' || item.name?.startsWith('[설원의]');
  const base = item.rarity === 'legend' ? 6 : item.rarity === 'rare' ? 3 : (item.price ?? 0) >= 100 ? item.tier ?? 1 : 0;
  out[frosty ? 'ice' : 'metal'] += base;
  return out;
}

export function createSalvage({ rewards, equipment, rollGem = () => null }) {
  // 장착 중·+3 이상·보스 장비는 확인을 받아야 한다. 처음 주는 연습 장비는 목록에 없다.
  const entry = (id, itemId) => {
    const item = CATALOG[itemId], plus = equipment.plus(id, itemId), craft = equipment.craftView(id, itemId), equipped = equipment.equipped(id, itemId);
    return { id: itemId, name: item.name, slot: item.slot, tier: item.tier ?? 1, ...(item.rarity && { rarity: item.rarity }), ...(item.affix && { random: true }), plus, equipped,
      ...craft, ...(item.crafted && { crafted: true }), ...(equipment.gem(id, itemId) && { gem: GEMS[equipment.gem(id, itemId)]?.short }), guarded: equipped || plus >= SALVAGE.guardPlus || Boolean(item.rarity) || Boolean(item.crafted), ...worth(item, plus) };
  };
  const list = id => equipment.items(id).map(i => i.id).filter(i => !STARTER_ITEMS.includes(i) && CATALOG[i]).map(i => entry(id, i));
  return {
    list,
    // ids: 한 번에 여러 개. 하나라도 안 되면 아무것도 처리하지 않는다.
    run({ player, mode, ids, confirm = false }) {
      const fail = reason => ({ ok: false, reason, items: list(player.id) });
      if (mode !== 'sell' && mode !== 'dismantle') return fail('mode');
      if (player.zone !== 'village' || !inRange(player, SHOPS.blacksmith)) return fail('far');
      if (!Array.isArray(ids) || !ids.length || ids.length > 60 || new Set(ids).size !== ids.length) return fail('invalid');
      const mine = new Map(list(player.id).map(e => [e.id, e]));
      if (!ids.every(i => mine.has(i))) return fail('none');
      const picked = ids.map(i => mine.get(i));
      if (confirm !== true && picked.some(e => e.guarded)) return fail('confirm');
      const total = picked.reduce((sum, e) => sum + (mode === 'sell' ? e.gold : e.shards), 0);
      const gained = Object.fromEntries(Object.keys(MATERIALS).map(key => [key, mode === 'dismantle' ? picked.reduce((sum, e) => sum + (e[key] ?? 0), 0) : 0]));
      const recovered = picked.map(e => equipment.gem(player.id, e.id)).filter(Boolean), found = [];
      try {
        rewards.transact(() => {
          for (const e of picked) equipment.remove(player.id, e.id);
          if (mode === 'dismantle') for (const e of picked) {
            const gem = rollGem(player.id, GEM.salvageChance[e.crafted ? 'crafted' : e.rarity] ?? GEM.salvageChance.other);
            if (gem) found.push(gem);
          }
          rewards.grant({ characterId: player.id, xp: 0, gold: mode === 'sell' ? total : 0, shards: mode === 'dismantle' ? total : 0 });
          for (const [key, qty] of Object.entries(gained)) rewards.addMaterial(player.id, key, qty);
        });
      } catch (error) { console.error('정리 실패', error); return fail('error'); }
      return { ok: true, mode, ...(recovered.length && { recovered: recovered.map(g => GEMS[g].name) }), ...(found.length && { found: found.map(g => GEMS[g].name) }), count: picked.length, gold: mode === 'sell' ? total : 0, shards: mode === 'dismantle' ? total : 0, ...gained, items: list(player.id) };
    },
  };
}

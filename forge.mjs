// 확정 제작(천장): 보스 처치 때 받는 증표와 재료를 모아 원하는 전용 장비를 반드시 만든다. 판정·차감은 서버에서만.
import { BOSS_LOOT, CRAFT, MATERIALS, SHOPS, FORGE_DROPS, SMITH_ITEMS, QUALITY, GEMS, GEM, ANUBIS } from './balance.mjs';
import { CATALOG, statsOfItem, statText } from './equipment.mjs';
import { inRange } from './shop.mjs';

export const BOSS_NAMES = { kkurtan: '꾸르탄', mush: '포자왕 버섯킹', golem: '심연의 골렘 로드', giant: '빙결 거인', anubis: '태양신 아누비스', warden: '심해 감시자' };
export const tokenKey = boss => 'token:' + boss;

// 0 이상 1 미만의 난수 하나로 품질을 정한다
export function rollQuality(roll) {
  let edge = 0;
  for (const [key, q] of Object.entries(QUALITY)) if (roll < (edge += q.chance)) return key;
  return 'normal';
}

export function createForge({ rewards, equipment, bagFull = () => false, random = Math.random }) {
  const recipes = Object.entries(BOSS_LOOT).map(([id, item]) => ({ id, boss: item.boss, rarity: item.rarity, slot: item.slot, cost: CRAFT[item.rarity] }));
  // 보스 처치 한 번: 증표(챌린지는 2개)와 재료
  function bossClear(characterId, boss, tokens = 1, materials = null) {
    rewards.transact(() => {
      rewards.addMaterial(characterId, tokenKey(boss), tokens);
      if (materials) for (const [kind, qty] of Object.entries(materials)) rewards.addMaterial(characterId, kind, qty);
      else if (boss === 'anubis') { rewards.addMaterial(characterId, 'sunshard', ANUBIS.sunshard * tokens); rewards.addMaterial(characterId, 'seal', ANUBIS.seal); }
      else rewards.addMaterial(characterId, boss === 'giant' ? 'ice' : 'metal', FORGE_DROPS.boss);
    });
  }
  // 화면에 보낼 고정 설명은 한 번만 만든다(/move 응답마다 부른다)
  const signature = Object.entries(SMITH_ITEMS).map(([id, item]) => ({ id, group: item.crafted === 'claw' ? 'weapon' : item.crafted, name: item.name, slot: item.slot, ...(item.species !== undefined && { species: item.species }),
    stat: statText(statsOfItem(CATALOG[id])), trait: item.trait, gold: item.cost.gold }));
  const chances = Object.values(QUALITY).map(({ label, chance, bonus }) => ({ label, chance, bonus })).reverse();
  const view = characterId => {
    const have = rewards.materials(characterId), mine = equipment.ownedIds(characterId);
    return {
      materials: Object.fromEntries(Object.keys(MATERIALS).map(k => [k, have[k] ?? 0])),
      odds: chances,
      signature: signature.map(s => { const { cost } = SMITH_ITEMS[s.id]; return { ...s,
        tokens: Object.entries(cost.tokens).map(([boss, need]) => ({ name: BOSS_NAMES[boss], have: have[tokenKey(boss)] ?? 0, need })),
        materials: Object.keys(MATERIALS).filter(k => cost[k]).map(k => ({ name: MATERIALS[k], have: have[k] ?? 0, need: cost[k] })),
        owned: mine.has(s.id) }; }),
      recipes: recipes.map(r => ({ ...r, name: CATALOG[r.id].name, bossName: BOSS_NAMES[r.boss], tokens: have[tokenKey(r.boss)] ?? 0,
        stat: statText(statsOfItem(CATALOG[r.id])), owned: mine.has(r.id) })),
    };
  };
  function craft({ player, id }) {
    const fail = reason => ({ ok: false, reason, ...view(player.id) });
    if (player.zone !== 'village' || !inRange(player, SHOPS.blacksmith)) return fail('far');
    if (Object.hasOwn(SMITH_ITEMS, id)) return craftSignature(player, id, fail);
    const recipe = recipes.find(r => r.id === id);
    if (!recipe) return fail('invalid');
    equipment.ensure(player.id);
    let reason = null;
    rewards.transact(() => {
      if (equipment.owns(player.id, id)) { reason = 'owned'; return; }
      if (bagFull(player, id)) { reason = 'bag'; return; }
      const { cost } = recipe, wallet = rewards.progress(player.id);
      if (rewards.material(player.id, tokenKey(recipe.boss)) < cost.token) { reason = 'token'; return; }
      if (wallet.gold < cost.gold) { reason = 'gold'; return; }
      if (wallet.shards < cost.shards) { reason = 'shards'; return; }
      reason = Object.keys(MATERIALS).find(k => rewards.material(player.id, k) < (cost[k] ?? 0)) ?? null;
      if (reason) return;
      rewards.spendGold(player.id, cost.gold);
      rewards.spendShards(player.id, cost.shards);
      rewards.spendMaterial(player.id, tokenKey(recipe.boss), cost.token);
      for (const k of Object.keys(MATERIALS)) rewards.spendMaterial(player.id, k, cost[k] ?? 0);
      equipment.grant(player.id, id);
    });
    return reason ? fail(reason) : { ok: true, item: id, name: CATALOG[id].name, ...view(player.id) };
  }
  // 제작 전용 장비. 직업 무기도 누구나 만들 수 있고(선물·거래용) 장착만 해당 직업. 실패는 없고 품질만 정해진다. 차감·지급·각인은 한 트랜잭션.
  function craftSignature(player, id, fail) {
    const item = SMITH_ITEMS[id];
    equipment.ensure(player.id);
    let reason = null, quality = null;
    rewards.transact(() => {
      const { tokens, gold } = item.cost;
      if (equipment.owns(player.id, id)) { reason = 'owned'; return; }
      if (bagFull(player, id)) { reason = 'bag'; return; }
      if (Object.entries(tokens).some(([boss, need]) => rewards.material(player.id, tokenKey(boss)) < need)) { reason = 'token'; return; }
      if (rewards.progress(player.id).gold < gold) { reason = 'gold'; return; }
      reason = Object.keys(MATERIALS).find(k => rewards.material(player.id, k) < (item.cost[k] ?? 0)) ?? null;
      if (reason) return;
      rewards.spendGold(player.id, gold);
      for (const [boss, need] of Object.entries(tokens)) rewards.spendMaterial(player.id, tokenKey(boss), need);
      for (const k of Object.keys(MATERIALS)) rewards.spendMaterial(player.id, k, item.cost[k] ?? 0);
      quality = rollQuality(random());
      equipment.grant(player.id, id);
      equipment.setMark(player.id, id, { quality, craftedBy: player.name });
    });
    return reason ? fail(reason) : { ok: true, item: id, name: item.name, quality, ...view(player.id) };
  }
  const gemView = characterId => ({
    cost: { socket: GEM.socketCost, extract: GEM.extractCost },
    gems: Object.entries(GEMS).map(([id, g]) => ({ id, name: g.name, color: g.color, description: g.description, count: equipment.gemCount(characterId, id) })),
    // 착용 중인 장비와, 각성석이 끼워진 가방 속 장비
    items: equipment.items(characterId).map(i => ({ id: i.id, name: i.name + (equipment.plus(characterId, i.id) ? ' +' + equipment.plus(characterId, i.id) : ''), slot: i.slot,
      equipped: equipment.socketed(characterId).includes(i.id), gem: equipment.gem(characterId, i.id), status: equipment.gemStatus(characterId, i.id) }))
      .concat((base => base ? [{ id: base.id, name: base.name, slot: 'mainhand', equipped: equipment.socketed(characterId).includes(base.id), gem: equipment.gem(characterId, base.id), status: equipment.gemStatus(characterId, base.id) }] : [])(equipment.baseHand(characterId)))
      .filter(i => i.equipped || i.gem),
  });
  // mode: insert(끼우기) · extract(빼기). 실패 확률은 없다.
  function gem({ player, mode, item, gemId }) {
    const fail = reason => ({ ok: false, reason, ...gemView(player.id) });
    if (mode !== 'insert' && mode !== 'extract') return fail('mode');
    if (player.zone !== 'village' || !inRange(player, SHOPS.blacksmith)) return fail('far');
    const isBase = typeof item === 'string' && item === equipment.baseHand(player.id)?.id;
    if (!isBase && (typeof item !== 'string' || !Object.hasOwn(CATALOG, item) || !equipment.holds(player.id, item))) return fail('none');
    const price = mode === 'insert' ? GEM.socketCost : GEM.extractCost;
    let reason = null, moved = null;
    rewards.transact(() => {
      const inside = equipment.gem(player.id, item);
      if (mode === 'insert') {
        if (inside) { reason = 'filled'; return; }
        if (typeof gemId !== 'string' || !Object.hasOwn(GEMS, gemId) || !equipment.gemCount(player.id, gemId)) { reason = 'nogem'; return; }
      } else {
        if (!inside) { reason = 'empty'; return; }
        if (bagFull(player, inside)) { reason = 'bag'; return; }
      }
      if (!rewards.spendGold(player.id, price)) { reason = 'gold'; return; }
      if (mode === 'insert') { equipment.takeGem(player.id, gemId); equipment.setGem(player.id, item, gemId); moved = gemId; }
      else { equipment.setGem(player.id, item, null); equipment.giveGem(player.id, inside); moved = inside; }
    });
    return reason ? fail(reason) : { ok: true, mode, name: GEMS[moved].name, ...gemView(player.id) };
  }
  // 확률로 각성석 하나. 얻으면 id, 아니면 null
  function rollGem(characterId, chance, boss = null) {
    if (random() >= chance) return null;
    // boss 가 정해진 각성석은 그 보스에게서만
    const ids = Object.keys(GEMS).filter(id => !GEMS[id].boss || GEMS[id].boss === boss), id = ids[Math.min(ids.length - 1, Math.floor(random() * ids.length))];
    equipment.giveGem(characterId, id);
    return id;
  }
  return { view, craft, bossClear, gem, gemView, rollGem };
}

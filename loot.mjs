// 보스 전용 드롭: 처치에 참여한 사람마다 장비별로 따로 추첨한다. 이미 가진 장비는 마정석 조각으로 바꾼다.
import { BOSS_LOOT, RARITY, VARIANTS } from './balance.mjs';
import { variantFor } from './variants.mjs';

export function createLoot({ rewards, equipment, variants, random = Math.random }) {
  return {
    // 참여자 직업의 변형이 이 보스에게서 나오는 것이면 한 번 추첨한다. 이미 있으면 마정석 조각으로.
    rollVariant(characterId, boss, species, mult = 1) {
      const id = variantFor(species);
      if (!variants || !id || VARIANTS[id].boss !== boss || random() >= RARITY.variant.chance * mult) return null;
      return rewards.transact(() => {
        const duplicate = !variants.grant(characterId, id);
        if (duplicate) rewards.grant({ characterId, xp: 0, gold: 0, shards: RARITY.variant.shards });
        return { item: 'variant:' + id, variant: id, name: VARIANTS[id].name, rarity: 'variant', duplicate, shards: duplicate ? RARITY.variant.shards : 0 };
      });
    },
    // 돌려주는 값: 이번에 나온 것 [{ item, name, rarity, duplicate, shards }]
    roll(characterId, boss, mult = 1) {
      const won = [];
      for (const [id, item] of Object.entries(BOSS_LOOT)) {
        if (item.boss !== boss) continue;
        const rarity = RARITY[item.rarity];
        if (random() >= rarity.chance * mult) continue;
        equipment.ensure(characterId);
        rewards.transact(() => {
          const duplicate = equipment.owns(characterId, id);
          if (duplicate) rewards.grant({ characterId, xp: 0, gold: 0, shards: rarity.shards });
          else equipment.grant(characterId, id);
          won.push({ item: id, name: item.name, rarity: item.rarity, duplicate, shards: duplicate ? rarity.shards : 0 });
        });
      }
      return won;
    },
  };
}
const object = word => (word.charCodeAt(word.length - 1) - 0xac00) % 28 ? '을' : '를';
export const lootLine = (nickname, drop) => `${nickname}님이 [${RARITY[drop.rarity].label}] ${drop.name}${object(drop.name)} 획득했습니다!`;

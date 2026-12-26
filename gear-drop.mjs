// 사냥터 몬스터의 방어구·장신구·제작 재료 드롭. 표는 balance.mjs GEAR_DROPS.
import { GEAR_DROPS, MATERIALS } from './balance.mjs';

export function createGearDrop({ rewards, equipment, random = Math.random }) {
  return {
    // 돌려주는 값: { item } 새 장비 id, { material } 재료 id (없으면 빈 객체)
    roll(characterId, zone, mult = 1) {
      const table = GEAR_DROPS[zone], won = {};
      if (!table) return won;
      if (table.material && random() < table.material.chance * mult && Object.hasOwn(MATERIALS, table.material.id)) {
        rewards.addMaterial(characterId, table.material.id, 1);
        won.material = table.material.id;
      }
      if (random() < table.chance * mult) {
        equipment.ensure(characterId);
        const pool = table.items.filter(id => !equipment.owns(characterId, id));
        if (pool.length) {
          won.item = pool[Math.floor(random() * pool.length)];
          equipment.grant(characterId, won.item);
        }
      }
      return won;
    },
  };
}

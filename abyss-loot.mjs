// 심해 감시자 처치 보상(골드·경험치는 abyssal.mjs): 증표·재료, 낮은 확률의 6단계 장비, 도전의 칭호와 상위 각성석. 수치는 balance.mjs.
import { ABYSSAL, ABYSS_ITEMS, MATERIALS, GEMS } from './balance.mjs';

export function createAbyssLoot({ rewards, equipment, forge, storage, dex, random = Math.random }) {
  // modeKey: 'normal'|'challenge', luck: 행운 음식 배율. 돌려주는 값: 얻은 것의 이름 목록
  function clear({ id, species }, modeKey, luck = 1) {
    const mode = ABYSSAL.modes[modeKey], trial = modeKey === 'challenge', who = { id, species };
    return rewards.transact(() => {
      // 첫 도전 처치는 상위 각성석 확정: 칭호 표시를 남기기 전에 본다
      const first = trial && !dex.flagged(id, ABYSSAL.challengeTitle);
      if (trial) dex.flag(id, ABYSSAL.challengeTitle);
      forge.bossClear(id, ABYSSAL.token, mode.tokens, mode.materials);
      const got = Object.entries(mode.materials).map(([key, n]) => MATERIALS[key] + ' ' + n + '개');
      if (random() < mode.gearChance * luck) {
        equipment.ensure(id);
        const pool = Object.keys(ABYSS_ITEMS).filter(item => (ABYSS_ITEMS[item].species ?? species) === species && !equipment.owns(id, item));
        const item = pool[Math.floor(random() * pool.length)];
        if (item) { equipment.grant(id, item); storage.overflow(who, 'gear', item); got.push('[' + ABYSS_ITEMS[item].name + ']'); }
      }
      if (first || random() < mode.abyssGemChance) {
        equipment.giveGem(id, ABYSSAL.challengeGem);
        storage.overflow(who, 'potion', ABYSSAL.challengeGem);
        got.push('💎 ' + GEMS[ABYSSAL.challengeGem].name);
      }
      return got;
    });
  }
  return { clear };
}

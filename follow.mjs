// 보스방 원클릭 재합류·재도전과 초반 목표 단계. 마을·여관에서만 쓰며 누를 때 서버가 다시 검사한다.
import { pct, baseZone } from './maps.mjs';
import { ROOM_ZONES } from './rooms.mjs';

export const RETRY_MS = 600_000;
const room = zone => pct(ROOM_ZONES[zone].ENTRY.x, ROOM_ZONES[zone].ENTRY.y);
// 들어가는 자리(보스방 입구)
export const FOLLOW_SPOTS = {
  boss: { name: '꾸르탄', ...pct(240, 204) },
  mushroom: { name: '버섯킹', ...room('mushroom') },
  altar: { name: '골렘 로드', ...room('altar') },
  throne: { name: '빙결 거인', ...room('throne') },
};
const SAFE = ['village', 'inn'];

/** fighting(zone, p): 그 사람이 살아 있는 보스와 싸우는 자리인가 · alive(zone, player): 이 사람이 그 보스를 다시 만날 수 있는가
 *  보스방의 zone 은 'boss#3' 처럼 번호가 붙어 있다 */
export function createFollow({ party, find, isDown, fighting, alive, allowed, unlocked }) {
  const wipes = new Map();   // 캐릭터 id → { zone, at }
  const canEnter = (player, zone) => unlocked(player.id, zone) && allowed({ ...player, zone, ...FOLLOW_SPOTS[zone] });

  function option(player, now) {
    if (!SAFE.includes(player.zone) || isDown(player.id)) return null;
    for (const id of party.members(player.id)) {
      const mate = id === player.id ? null : find(id);
      const zone = baseZone(mate?.zone);
      if (mate && Object.hasOwn(FOLLOW_SPOTS, zone) && !isDown(id) && fighting(mate.zone, mate) && canEnter(player, zone))
        return { kind: 'follow', zone, boss: FOLLOW_SPOTS[zone].name, name: mate.name };
    }
    const wipe = wipes.get(player.id);
    if (wipe && now - wipe.at < RETRY_MS && alive(wipe.zone, player) && canEnter(player, wipe.zone))
      return { kind: 'retry', zone: wipe.zone, boss: FOLLOW_SPOTS[wipe.zone].name };
    return null;
  }

  return {
    option,
    // 매 틱: 보스전에서 쓰러진 사람을 적어 두고, 살아서 그 자리에 다시 가면 지운다
    step(players, now) {
      for (const p of players) {
        const zone = baseZone(p.zone);
        if (isDown(p.id)) { if (Object.hasOwn(FOLLOW_SPOTS, zone) && fighting(p.zone, p)) wipes.set(p.id, { zone, at: now }); }
        else if (wipes.get(p.id)?.zone === zone) wipes.delete(p.id);
      }
    },
    go(player, now) {
      const found = option(player, now);
      if (!found) return { ok: false, reason: isDown(player.id) ? 'down' : SAFE.includes(player.zone) ? 'none' : 'where' };
      const { x, y } = FOLLOW_SPOTS[found.zone];
      Object.assign(player, { zone: found.zone, x, y, moving: false, charge: null, slide: null, atTravel: false });
      return { ok: true, ...found };
    },
  };
}

// 화면 위 한 줄 목표: 1 마을 준비 → 2 꾸르탄 → 3 버섯킹 → 4 골렘 로드 → 5 빙결 거인·대장간
export function goalStep(count, xp) {
  if (count('frost_giant') > 0 || (count('kkurtan') > 0 && count('mush') > 0 && count('golem_lord') > 0)) return 5;
  if (count('kkurtan') > 0) return count('mush') > 0 ? 4 : 3;
  return xp > 0 ? 2 : 1;
}

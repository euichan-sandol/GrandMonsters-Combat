// 쉼터 캠핑 소품의 상호작용(서버 권위): 통나무 의자에 앉기, 돗자리 휴식, 단상 포즈, 어항 구경.
// 상태는 메모리에만 둔다. 앉아 있는 동안 저장 위치는 앉기 전 자리(player.lounge.from)다.
import { CAMPPROPS } from './balance.mjs';
import { SHORE_PLACES, near, pct } from './maps.mjs';

export function createLounge({ random = Math.random } = {}) {
  // 일어선다. 앉았던 자리에 그대로 있을 때만 원래 서 있던 곳으로 돌려놓는다(귀환·포탈로 이미 옮겨졌으면 둔다)
  function leave(player) {
    const state = player?.lounge;
    if (!state) return false;
    player.lounge = null;
    if (player.zone === 'shore' && player.x === state.at.x && player.y === state.at.y) Object.assign(player, state.from);
    return true;
  }
  return {
    leave,
    use(player, spotId, now, others = []) {
      if (!Object.hasOwn(CAMPPROPS.spots, spotId)) return { ok: false, status: 400 };
      const spot = CAMPPROPS.spots[spotId];
      if (player.lounge?.spot === spotId) { leave(player); return { ok: true, up: true }; }
      if (!near(player, SHORE_PLACES[spotId]) && !player.lounge) return { ok: false, status: 409, text: spot.name + '에 더 가까이 가세요.' };
      if (spot.kind === 'look') return { ok: true, line: CAMPPROPS.aquariumLines[Math.floor(random() * CAMPPROPS.aquariumLines.length)] };
      leave(player);
      if (!near(player, SHORE_PLACES[spotId])) return { ok: false, status: 409, text: spot.name + '에 더 가까이 가세요.' };
      if (others.some(o => o !== player && o.lounge?.spot === spotId)) return { ok: false, status: 409, text: '다른 모험가가 쓰고 있어요.' };
      const from = { x: player.x, y: player.y }, at = pct(spot.x, spot.y);
      Object.assign(player, at, { dir: spot.dir, flip: spot.flip, facing: spot.flip ? -1 : 1, moving: false, riding: false, slide: null });
      player.lounge = { spot: spotId, kind: spot.kind, from, at, since: now };
      return { ok: true, kind: spot.kind };
    },
    step(player, now, hurtAt = 0) {
      const state = player.lounge;
      if (!state) return;
      if (player.zone !== 'shore' || player.x !== state.at.x || player.y !== state.at.y || hurtAt > state.since || (state.kind === 'pose' && now - state.since >= CAMPPROPS.poseMs)) leave(player);
    },
    // 앉거나 누워 쉬는 중이면 HP·MP 가 조금 더 찬다
    resting: player => player?.lounge?.kind === 'sit' || player?.lounge?.kind === 'rest',
  };
}

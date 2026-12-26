// 원거리 공격 감속: 평타·기술을 쏘는 순간부터 잠깐 걷는 속도를 줄인다. 겹치지 않고 시간만 새로 잰다.
// 이동 거리는 서버만 계산하므로(클라이언트는 받은 좌표를 이어 그린다) 여기 한 곳에서만 적용한다.
import { ATTACK_SLOW } from './balance.mjs';

export function markAttackSlow(player, now) {
  const rule = ATTACK_SLOW[player.species];
  if (!rule) return;
  const active = now < (player.slowSelf?.until ?? 0);
  player.slowSelf = { from: active ? player.slowSelf.from : now, until: now + rule.ms };
}
// 이번 이동이 덮는 시간 [now-ms, now] 중 감속에 걸친 만큼만 느려진다(요청 간격과 상관없이 같은 거리).
export function attackSlowFactor(player, now, ms) {
  const rule = ATTACK_SLOW[player.species], slow = player.slowSelf;
  if (!rule || !slow || ms <= 0) return 1;
  const overlap = Math.max(0, Math.min(now, slow.until) - Math.max(now - ms, slow.from));
  return 1 - (1 - rule.speed) * overlap / ms;
}

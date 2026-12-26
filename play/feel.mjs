// 손맛 연출의 규칙(화면 전용). 서버는 이 파일을 쓰지 않는다.
// 히트스톱: 치명타·분쇄자 강공격·그로기 적 타격에만, 그리는 프레임만 잠깐 붙잡는다.
export const HITSTOP = { crit: 55, crusher: 45, groggy: 70, strong: 40, dragon: 60 };   // strong: 무기 스킬·3타, dragon: 변신 공격·브레스
export function hitStop({ crit, crusherHeavy, groggy, strong, dragon, tick }) {
  if (tick) return 0;   // 장판 지속 피해
  return Math.max(0, crit ? HITSTOP.crit : 0, crusherHeavy ? HITSTOP.crusher : 0, groggy ? HITSTOP.groggy : 0, strong ? HITSTOP.strong : 0, dragon ? HITSTOP.dragon : 0);
}
export const SHAKE = { attack: { px: 1, ms: 100 }, crit: { px: 3, ms: 150 }, finish: { px: 3, ms: 150 }, skill: { px: 3, ms: 150 }, hurt: { px: 3, ms: 110 }, slam: { px: 6, ms: 250 }, big: { px: 6, ms: 250 } };
export const BOSS_SHAKE_STATES = new Set(['slam_impact', 'leap_impact', 'flop_impact', 'groggy']);
// 저사양 모드·설정 끔·동작 줄이기면 흔들지 않는다
export const shakeSpec = (spec, { lite, off, reduced }) => lite || off || reduced ? null : spec;
export function damageLook({ crit, groggy, kind, hot }) {
  return [crit ? 'crit' : kind !== 'attack' ? kind : groggy ? '' : 'plain', groggy && 'stagger', hot && 'hot'].filter(Boolean).join(' ');
}

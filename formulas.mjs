// 전투 수식. 서버 판정과 화면의 미리보기가 같이 쓴다.
import { BARD, GROWTH, soften } from './balance.mjs';

// 바드의 복합 주스탯: INT 와 DEX 를 함께 올릴수록 크다
export const bardStat = ({ int = 0, dex = 0 }) => int * BARD.scaling.int + dex * BARD.scaling.dex + Math.min(int, dex) * BARD.scaling.both;
export const STAT_RATE = 0.04;   // 주스탯 1당 공격력 +4%
export const DEF_K = 100;        // 점감 방어 상수

// (직업 기본공격 + 레벨 + 고정 공격력 + 무기 공격력×강화배율) × (1 + 주스탯×0.04)
export const finalAttack = ({ base, flat = 0, weapon = 0, stat = 0 }) => Math.round((base + flat + weapon) * (1 + soften(stat, GROWTH.statKnee, GROWTH.statK) * STAT_RATE));
export const skillDamage = (attack, coefficient) => Math.max(1, Math.round(attack * coefficient));
// 받는 피해 = 적공격력 × 100/(100+방어력), 최소 1
export const damageTaken = (attack, defense) => Math.max(1, Math.round(attack * (DEF_K / (DEF_K + defense))));
export const reduction = defense => 1 - DEF_K / (DEF_K + defense);

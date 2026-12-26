// 무기 종류와 종류별 Q 스킬. coef 는 타격 1번의 스킬계수, 거리 px, 시간 ms.
import { ITEMS, SMITH_ITEMS, baseOf, BARD, DRAGON, WEAPON_Q, SPECIES } from './balance.mjs';

export const KIND_NAME = { sword: '한손검', greatsword: '대검', shortbow: '단궁', longbow: '장궁', fire: '불 지팡이', ice: '얼음 지팡이',
  mace: '철퇴', axe: '전투도끼', tome: '치유 성서', wand: '축복의 지팡이', claw: '건틀렛', lute: '기타', harp: '하프' };
// 상점에 없는 기본 지급 무기의 종류
const BASE_KIND = { 'training-weapon': 'sword', greatsword: 'greatsword', 'elf-bow': 'shortbow', 'bone-staff': 'fire', hammer_wood: 'mace', cross_wood: 'tome', 'claw-dragonkin': 'claw', 'lute-t1': 'lute' };
export const kindOf = id => ITEMS[baseOf(id)]?.kind ?? SMITH_ITEMS[id]?.kind ?? BASE_KIND[baseOf(id)] ?? 'sword';

export const WEAPON_SKILL = {
  lute:       { id: 'riff',    name: '속주 연타',     icon: '🎸', shots: 5, everyMs: 90, ...BARD.q.riff },
  // 하프: 겨눈 곳에 음파 장판. coef 는 1틱, slow 는 적 속도 배율, haste 는 파티원 이동 속도 배율
  harp:       { id: 'melody',  name: '선율의 장판',   icon: '🎶', radius: 52, range: 140, forward: 70, durationMs: 4000, tickMs: 500, slow: 0.65, haste: 1.2, ...BARD.q.melody },
  claw:       { id: 'triple',  name: '용조 연격',     icon: '🐾', cooldownMs: 3000, hits: 3, everyMs: 100, ...DRAGON.clawQ },
  sword:      { id: 'triple',  name: '삼연속 베기',   icon: '⚔️', cooldownMs: 3000, coef: 0.65, hits: 3, everyMs: 110 },
  greatsword: { id: 'crush',   name: '대지 내려찍기', icon: '🗡️', cooldownMs: 4500, coef: 2.5, forward: 32, radius: 48, knockback: 26 },
  shortbow:   { id: 'rapid',   name: '속사',          icon: '🏹', shots: 5, everyMs: 80, ...WEAPON_Q.rapid },
  longbow:    { id: 'pierce',  name: '관통 강사격',   icon: '➶',  extraRange: 30, ...WEAPON_Q.pierce },
  fire:       { id: 'blast',   name: '화염 폭발',     icon: '🔥', ...WEAPON_Q.blast },
  ice:        { id: 'frost',   name: '서리 파동',     icon: '❄️', ...WEAPON_Q.frost, radius: 56, forward: 60, range: 120 },
  // 몬스터에는 방어 수치가 없어 '방어 무시'는 높은 계수와 기절로 표현한다
  mace:       { id: 'breaker', name: '갑주 파쇄',     icon: '🔨', ...WEAPON_Q.breaker, forward: 28, radius: 32, stunMs: 1000, knockback: 24 },
  axe:        { id: 'spin',    name: '회전 베기',     icon: '🪓', ...WEAPON_Q.spin, radius: 54, knockback: 18 },
  tome:       { id: 'circle',  name: '성스러운 치유진', icon: '✨', cooldownMs: SPECIES.slime_nun.skill.cooldownMs },
  wand:       { id: 'blessing', name: '축복 파동',    icon: '🔆', cooldownMs: 10000, mp: 0.2, buffMs: 6000, range: 160 },
};
export const weaponSkill = id => WEAPON_SKILL[kindOf(id)];

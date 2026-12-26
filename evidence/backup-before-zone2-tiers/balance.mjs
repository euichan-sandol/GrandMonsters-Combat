// 전투 밸런스 한곳 모음. 값을 바꾼 뒤에는 서버를 다시 시작한다.
// 거리는 480x270 논리 픽셀, 시간은 ms, 투사체 속도는 px/ms.

import { SPAWN, NPC_SPOTS } from './maps.mjs';

export const ATTACK_INTERVAL_MS = 450;          // 평타·스킬 공통 최소 간격

export const SPECIES = {
  human: {
    species: 0, style: 'melee', baseAttack: 10,
    range: 75, halfAngle: 65,
    skill: { multiplier: 2, cooldownMs: 3000 },
  },
  elf: {
    species: 10, style: 'bow', baseAttack: 10,
    range: 150, projectileSpeed: 0.36,
    skill: { multiplier: 1, cooldownMs: 3000, range: 150, spread: [-18, 0, 18] },  // multiplier 는 화살 1발당
    weapon: { attack: 2 },
  },
  skeleton: {
    species: 4, style: 'staff', baseAttack: 10,
    range: 130, projectileSpeed: 0.24,
    skill: { multiplier: 2, cooldownMs: 3000, range: 95, blastRadius: 42 },
    weapon: { attack: 2 },
  },
};
// 기타 종족은 인간 수치를 쓴다.
export const statsFor = species => Object.values(SPECIES).find(s => s.species === species) ?? SPECIES.human;

// 이동기(Space·Shift·버튼). 거리는 px.
export const DASH = {
  cooldownMs: 4000,
  human:    { kind: 'dash',  distance: 70 },
  elf:      { kind: 'roll',  distance: 45, invulnMs: 300 },
  skeleton: { kind: 'blink', distance: 80 },
};
// 기타 종족은 인간과 같다.
export const dashFor = species => DASH[Object.keys(SPECIES).find(key => SPECIES[key].species === species) ?? 'human'];

// 수동 스탯: 포인트 1당 효과. damage 는 해당 전투 방식의 공격력.
export const STATS = {
  pointsPerLevel: 3,
  str: { style: 'melee', damage: 1 },
  dex: { style: 'bow',   damage: 1 },
  int: { style: 'staff', damage: 1 },
  vit: { hp: 8 },
};

export const MONSTER = {
  hp: 30,
  respawnMs: 10000,
  hitRadius: 13,
  gold: 5,                                    // spawns 에 값이 없을 때의 처치 골드
  spawns: [[27, 35, 4], [40, 29, 4], [63, 42, 6], [73, 65, 8], [45, 60, 6]],   // [화면 %x, %y, 처치 골드]
  // 추적·복귀 (거리 px, 속도 px/ms. 플레이어는 가로 0.036, 세로 0.02)
  aggroRange: 72,          // 이 안에 들어오면 쫓아온다
  deaggroRange: 120,       // 이보다 멀어지면 포기
  leashRange: 160,         // 스폰에서 이보다 멀어지면 돌아간다
  provokeMs: 5000,         // 맞으면 이 시간 동안은 멀리 있어도 때린 사람을 쫓는다
  speed: 0.014,
  stopRange: 18,           // 이만큼 붙으면 멈추고 때린다
  targetTimeoutMs: 3000,   // 이 시간 넘게 응답 없는 접속자는 노리지 않는다
  // 몬스터의 반격
  attack: { enabled: true, damage: 6, range: 24, intervalMs: 1500 },
};

// ZONE 3 보스 '꾸르탄'. 거리 px, 시간 ms, 속도 px/ms.
export const BOSS = {
  hp: 800,                  // 1명 기준
  hpPerExtraPlayer: 600,    // 아레나에 한 명 늘 때마다
  radius: 28,               // 평타·투사체가 닿는 몸 크기
  foot: { rx: 20, ry: 11 }, // 벽·기둥 충돌용 발밑
  wallMargin: 14,
  aggroRange: 80,           // 이 안에 들어오거나 때리면 전투 시작
  targetTimeoutMs: 3000,
  speed: 0.022,
  stopRange: 34,
  firstDelayMs: 1200,
  patternDelayMs: 2200,
  recoverMs: 600,
  charge: { windupMs: 1000, speed: 0.3, distance: 230, hitRadius: 28, damage: 35, knockback: 42 },
  groggyMs: 1500,
  groggyMultiplier: 1.5,
  flop: { windupMs: 1500, crouchMs: 500, impactMs: 500, radius: 56, damage: 30, knockback: 36 },
  resetMs: 5000,            // 아레나가 비면 체력 복구
  respawnMs: 30000,
  reward: { xp: 120, gold: 100 },   // 피해를 준 사람 모두에게
};

export const PLAYER = {
  hp: 100,
  hpPerLevel: 10,
  respawnMs: 5000,
  respawnAt: { zone: 'village', ...SPAWN },      // 마을 분수대 앞
};

export const PROGRESSION = {
  killXp: 12,
  attackPerLevel: 1,
  needFor: level => 50 * level + 50,            // 레벨 L → L+1 필요 경험치
};

// 상점 품목. slot 이 있으면 장비(한 개만 소유), heal 이 있으면 포션.
export const ITEMS = {
  'iron-sword':      { name: '철검', slot: 'mainhand', attack: 5, price: 60, description: '벼려 낸 한손검. 공격력 +5. 인간 전용.' },
  'leather-cap':     { name: '가죽 모자', slot: 'head', attack: 0, hp: 10, price: 30, description: '최대 체력 +10.' },
  'leather-armor':   { name: '가죽 갑옷', slot: 'body', attack: 0, hp: 25, price: 70, description: '최대 체력 +25.' },
  'leather-boots':   { name: '가죽 신발', slot: 'boots', attack: 0, hp: 10, price: 35, description: '최대 체력 +10.' },
  'hp-potion-small': { name: '작은 물약', heal: 40, price: 15, description: '체력을 40 회복한다.' },
  'hp-potion-large': { name: '큰 물약', heal: 100, price: 35, description: '체력을 100 회복한다.' },
};
// 상인 위치는 maps.mjs
export const SHOPS = {
  blacksmith: { name: '대장장이', title: '무기·방어구 상점', sprite: 'blacksmith', ...NPC_SPOTS.blacksmith, items: ['iron-sword', 'leather-cap', 'leather-armor', 'leather-boots'] },
  potion:     { name: '물약 상인', title: '포션 상점', sprite: 'potion', ...NPC_SPOTS.potion, items: ['hp-potion-small', 'hp-potion-large'] },
};
export const SHOP_RANGE = 40;          // NPC 와 거래할 수 있는 거리(px)
export const POTION_MAX = 99;
export const POTION_COOLDOWN_MS = 1000;

// 전투 밸런스 한곳 모음. 값을 바꾼 뒤에는 서버를 다시 시작한다.
// 거리는 480x270 논리 픽셀, 시간은 ms, 투사체 속도는 px/ms.

import { SPAWN, NPC_SPOTS } from './maps.mjs';
import { FIELD_SPAWNS } from './field-terrain.mjs';

export const ATTACK_INTERVAL_MS = 450;          // 평타·스킬 공통 최소 간격

// 근접(전사) 판정과 검 이펙트가 함께 쓰는 값. reach 는 발에서 칼날 끝까지(px),
// 여기에 몬스터 몸 반지름(MONSTER.hitRadius)이 더해진 중심 거리까지 맞는다.
export const MELEE = {
  halfAngle: 60,                                   // 전방 120°
  reach: {
    attack: { sword: 24, iron: 30, greatsword: 36 },
    skill:  { sword: 30, iron: 36, greatsword: 46 },   // 강타는 호 이펙트만큼 더 길다
  },
  greatswordHalfAngle: 75,                         // 대검만 전방 150°
  greatswordIntervalMs: 650,                       // 대검만 느리게
};
const bladeOf = weapon => /greatsword/.test(weapon ?? '') ? 'greatsword' : /iron-sword|weapon_iron/.test(weapon ?? '') ? 'iron' : 'sword';
export const meleeReach = (type = 'attack', weapon = null) => MELEE.reach[type][bladeOf(weapon)];
export const meleeHalfAngle = weapon => bladeOf(weapon) === 'greatsword' ? MELEE.greatswordHalfAngle : MELEE.halfAngle;
export const attackInterval = weapon => bladeOf(weapon) === 'greatsword' ? MELEE.greatswordIntervalMs : ATTACK_INTERVAL_MS;

// 치명타. 확률 = base + LUK × STATS.luk.crit (상한 max). 대검만 배율이 조금 더 높다.
export const CRIT = { base: 0.05, max: 0.5, multiplier: 1.5, greatswordMultiplier: 1.6 };
export const critMultiplier = weapon => bladeOf(weapon) === 'greatsword' ? CRIT.greatswordMultiplier : CRIT.multiplier;
// 완벽 회피: 장판이 터지기 windowMs 안에 이동기를 썼고, 그 덕에 안 맞으면 다음 평타 1회(critMs 안)가 확정 치명타.
export const DODGE = { windowMs: 600, critMs: 5000 };

export const SPECIES = {
  human: {
    species: 0, style: 'melee', baseAttack: 10,
    // 버티는 탱커: 높은 체력과 기본 피해 감소
    hp: 150, hpPerLevel: 14, defense: 0.15, basic: 1, finisher: 1.35,
    skill: { multiplier: 1.8, cooldownMs: 3000 },
  },
  elf: {
    species: 10, style: 'bow', baseAttack: 10,
    // 카이팅: 한 발은 약하지만 멀리, 빠르게
    hp: 100, hpPerLevel: 10, defense: 0, basic: 0.55, finisher: 1.3,
    range: 190, projectileSpeed: 0.44,
    skill: { multiplier: 0.45, cooldownMs: 3000, range: 190, spread: [-18, 0, 18] },  // multiplier 는 화살 1발당
    weapon: { attack: 2 },
  },
  skeleton: {
    species: 4, style: 'staff', baseAttack: 10,
    // 물몸 폭딜: 가장 낮은 체력, 큰 폭발
    hp: 75, hpPerLevel: 7, defense: 0, basic: 1.15, finisher: 1.8,
    range: 130, projectileSpeed: 0.24,
    skill: { multiplier: 2.7, cooldownMs: 3000, range: 95, blastRadius: 54 },
    weapon: { attack: 2 },
  },
};
// 2번째 액티브 스킬(E). multiplier 는 타격 1번(화살 1발, 장판 1틱)당. 거리 px, 시간 ms.
export const SKILL2 = {
  human:    { id: 'whirl', cooldownMs: 7000, multiplier: 1.6, knockback: 20, radius: { sword: 40, iron: 44, greatsword: 56 } },
  elf:      { id: 'fan', cooldownMs: 7000, multiplier: 0.75, spread: [-32, 0, 32] },     // 화살이 적을 관통한다
  skeleton: { id: 'frost', cooldownMs: 9000, multiplier: 0.65, radius: 56, upgradedRadius: 68,
              durationMs: 2500, tickMs: 500, slow: 0.5, range: 110, forward: 60 },
};
export const skill2For = species => SKILL2[Object.keys(SPECIES).find(key => SPECIES[key].species === species) ?? 'human'];
export const whirlRadius = weapon => SKILL2.human.radius[bladeOf(weapon)];

// 기타 종족은 인간 수치를 쓴다.
export const statsFor = species => Object.values(SPECIES).find(s => s.species === species) ?? SPECIES.human;

// 이동기(Space·Shift·버튼). 거리는 px.
export const DASH = {
  cooldownMs: 4000,
  human:    { kind: 'dash',  distance: 60 },
  elf:      { kind: 'roll',  distance: 44, invulnMs: 420 },
  skeleton: { kind: 'blink', distance: 70 },
};
// 기타 종족은 인간과 같다.
export const dashFor = species => DASH[Object.keys(SPECIES).find(key => SPECIES[key].species === species) ?? 'human'];

// 수동 스탯: 포인트 1당 효과. damage 는 해당 전투 방식의 공격력.
export const STATS = {
  pointsPerLevel: 3,
  luk: { crit: 0.02 },                             // 1당 치명타 확률 +2%
  str: { style: 'melee', damage: 1 },
  dex: { style: 'bow',   damage: 1 },
  int: { style: 'staff', damage: 1 },
  vit: { hp: 8 },
};

export const critChance = luk => Math.min(CRIT.max, Math.round((CRIT.base + luk * STATS.luk.crit) * 1000) / 1000);
export const LUK_MAX = Math.ceil(Math.round((CRIT.max - CRIT.base) * 1000) / Math.round(STATS.luk.crit * 1000));

export const MONSTER = {
  hp: 30,
  respawnMs: 10000,
  hitRadius: 13,
  gold: 5,                                    // spawns 에 값이 없을 때의 처치 골드
  // 티어별 수치. 위치는 field-terrain.mjs 의 FIELD_SPAWNS. size 는 화면 그림 크기(px).
  types: {
    slime:       { tier: 1, hp: 24,  damage: 4,  speed: 0.017, respawnMs: 8000,  xp: 10,  gold: 4, windupMs: 500, shape: 'circle' },
    acorn:       { tier: 1, hp: 30,  damage: 6,  speed: 0.020, respawnMs: 10000, xp: 12,  gold: 5, windupMs: 450, shape: 'circle' },
    mushroom:    { tier: 2, hp: 70,  damage: 10, speed: 0.017, respawnMs: 12000, xp: 28,  gold: 12, windupMs: 500, shape: 'circle' },
    goblin:      { tier: 2, hp: 85,  damage: 12, speed: 0.025, respawnMs: 12000, xp: 34,  gold: 15, windupMs: 400, shape: 'cone' },
    armedGoblin: { tier: 3, hp: 160, damage: 20, speed: 0.025, respawnMs: 15000, xp: 75,  gold: 32, windupMs: 400, shape: 'cone' },
    boar:        { tier: 3, hp: 140, damage: 22, speed: 0.036, respawnMs: 15000, xp: 80,  gold: 34, windupMs: 350, shape: 'line' },
    golem:       { tier: 4, hp: 380, damage: 30, speed: 0.020, respawnMs: 20000, xp: 200, gold: 90, windupMs: 500, shape: 'circle' },
    skeletonKnight:      { tier: 4, hp: 300, damage: 36, speed: 0.031, respawnMs: 20000, xp: 220, gold: 95, windupMs: 400, shape: 'cone' },
  },
  spawns: FIELD_SPAWNS.map(([type, px, py]) => ({ type, x: px / 4.8, y: py / 2.7 })),
  // 추적·복귀 (거리 px, 속도 px/ms. 플레이어는 가로 0.078, 세로 0.044)
  aggroRange: 72,          // 이 안에 들어오면 쫓아온다
  deaggroRange: 138,       // 이보다 멀어지면 포기
  leashRange: 200,         // 스폰에서 이보다 멀어지면 돌아간다
  provokeMs: 5000,         // 맞으면 이 시간 동안은 멀리 있어도 때린 사람을 쫓는다
  speed: 0.020,
  stopRange: 18,           // 이만큼 붙으면 멈추고 때린다
  targetTimeoutMs: 3000,   // 이 시간 넘게 응답 없는 접속자는 노리지 않는다
  // 공격 예고 장판 모양(거리 px). 예고 시간(windupMs)과 모양은 types 에. 사거리에 들어오면 예고하고, 끝날 때 장판 안에 있으면 맞는다.
  telegraph: {
    circle: { radius: 30 },                 // 몬스터 둘레
    cone:   { radius: 34, halfAngle: 55 },  // 노린 방향 부채꼴(도)
    line:   { radius: 42, halfWidth: 13 },  // 노린 방향 돌진 띠
  },
  // 몬스터의 반격
  attack: { enabled: true, damage: 6, range: 24, intervalMs: 1500 },
};

// ZONE 3 보스 '꾸르탄'. 거리 px, 시간 ms, 속도 px/ms.
export const BOSS = {
  hp: 1200,                 // 1명 기준
  hpPerExtraPlayer: 900,    // 아레나에 한 명 늘 때마다
  radius: 28,               // 평타·투사체가 닿는 몸 크기
  foot: { rx: 20, ry: 11 }, // 벽·기둥 충돌용 발밑
  wallMargin: 14,
  aggroRange: 80,           // 이 안에 들어오거나 때리면 전투 시작
  targetTimeoutMs: 3000,
  speed: 0.031,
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
  reward: { xp: 240, gold: 200 },   // 피해를 준 사람 모두에게
};

// 걷기 속도(화면 % / ms). 0.0075 → 0.012 → 0.0162 (현재 = 처음의 2.16배).
// maxStepMs: 요청이 늦게 와도 이 시간만큼은 따라 걷는다(휴대폰 지연 때 느려지지 않게).
export const WALK = { perMs: 0.0162, maxStepMs: 200, animRate: 1.9 };   // animRate: 걸음 그림 배속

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
  'iron-sword':      { name: '철검', slot: 'mainhand', attack: 5, price: 60, trait: '빠른 은빛 베기 · 긴 사거리', description: '빠른 은빛 베기 · 긴 사거리. 공격력 +5. 인간 전용.' },
  'iron-shield':     { name: '철 방패', slot: 'offhand', attack: 0, hp: 30, defense: 0.18, price: 50, trait: '받는 피해 -18% · 최대 체력 +30', description: '받는 피해 -18% · 최대 체력 +30. 인간 전용.' },
  'elf-longbow':     { name: '에메랄드 롱보우', slot: 'mainhand', style: 'bow', attack: 5, price: 80, trait: '긴 사거리 · 빠른 초록 화살', description: '긴 사거리 · 빠른 초록 화살. 공격력 +5. 엘프 전용.' },
  'flame-staff':     { name: '푸른 화염 지팡이', slot: 'mainhand', style: 'staff', attack: 5, price: 80, trait: '큰 청록 마법구 · 넓은 폭발', description: '큰 청록 마법구 · 넓은 폭발. 공격력 +5. 스켈레톤 전용.' },
  'leather-cap':     { name: '가죽 모자', slot: 'head', attack: 0, hp: 10, price: 30, description: '최대 체력 +10.' },
  'leather-armor':   { name: '가죽 갑옷', slot: 'body', attack: 0, hp: 25, price: 70, description: '최대 체력 +25.' },
  'leather-boots':   { name: '가죽 신발', slot: 'boots', attack: 0, hp: 10, price: 35, description: '최대 체력 +10.' },
  'hp-potion-small': { name: '작은 물약', heal: 40, price: 15, description: '체력을 40 회복한다.' },
  'hp-potion-large': { name: '큰 물약', heal: 100, price: 35, description: '체력을 100 회복한다.' },
};
// 상인 위치는 maps.mjs
export const SHOPS = {
  blacksmith: { name: '대장장이', title: '무기·방어구 상점', sprite: 'blacksmith', ...NPC_SPOTS.blacksmith, items: ['iron-sword', 'iron-shield', 'elf-longbow', 'flame-staff', 'leather-cap', 'leather-armor', 'leather-boots'] },
  potion:     { name: '물약 상인', title: '포션 상점', sprite: 'potion', ...NPC_SPOTS.potion, items: ['hp-potion-small', 'hp-potion-large'] },
};
// 대장장이 강화. steps[n] 은 +n → +(n+1) 비용과 성공 확률, attack/defense[n] 은 +n 의 누적 보너스.
export const ENHANCE = {
  max: 5,
  material: '도토리 조각',
  steps: [
    { gold: 30,  shards: 10,  chance: 1 },
    { gold: 60,  shards: 20,  chance: 1 },
    { gold: 120, shards: 35,  chance: 0.8 },
    { gold: 220, shards: 60, chance: 0.6 },
    { gold: 400, shards: 100, chance: 0.4 },
  ],
  attack:  [0, 1, 2, 4, 6, 8],                       // 무기
  defense: [0, 0.02, 0.04, 0.06, 0.08, 0.10],        // 방패: 받는 피해 감소
};
export const SELL_RATE = 0.5;          // 되팔 때는 산 값의 절반(버림)
export const sellPrice = item => Math.floor(item.price * SELL_RATE);
export const SHOP_RANGE = 40;          // NPC 와 거래할 수 있는 거리(px)
export const POTION_MAX = 99;
export const POTION_COOLDOWN_MS = 1000;
// 상위 활·지팡이의 투사체 차이(없으면 combat.mjs SHOTS 그대로)
export const WEAPON_SHOT = {
  'elf-longbow': { speed: 0.52, range: 220, skillRange: 220 },
  'flame-staff': { speed: SPECIES.skeleton.projectileSpeed * 1.15, range: SPECIES.skeleton.range + 20, skillRange: SPECIES.skeleton.skill.range + 20, blast: SPECIES.skeleton.skill.blastRadius + 10 },
};

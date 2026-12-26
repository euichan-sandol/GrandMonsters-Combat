// 전투 밸런스 한곳 모음. 값을 바꾼 뒤에는 서버를 다시 시작한다.
// 거리는 480x270 논리 픽셀, 시간은 ms, 투사체 속도는 px/ms.

// maps.mjs 가 이 파일을 읽으므로 여기서는 maps.mjs 를 읽지 않는다(서로 물리면 시작할 때 깨진다)
export const SPAWN = { x: 240 / 4.8, y: 182 / 2.7 };   // 분수대 앞: 최초 접속·부활 지점
export const NPC_SPOTS = { blacksmith: { x: 124 / 4.8, y: 134 / 2.7 }, potion: { x: 350 / 4.8, y: 134 / 2.7 } };
import { FIELD_SPAWNS } from './field-terrain.mjs';

export const ATTACK_INTERVAL_MS = 450;          // 평타·스킬 공통 최소 간격

// 근접(전사) 판정과 검 이펙트가 함께 쓰는 값. reach 는 발에서 칼날 끝까지(px),
// 여기에 몬스터 몸 반지름(MONSTER.hitRadius)이 더해진 중심 거리까지 맞는다.
export const MELEE = {
  halfAngle: 77,                                   // 전방 154°
  reach: {
    attack: { sword: 36, iron: 43, greatsword: 50 },
    skill:  { sword: 44, iron: 51, greatsword: 62 },   // 강타는 호 이펙트만큼 더 길다
  },
  greatswordHalfAngle: 85,                         // 대검만 전방 170°
  greatswordIntervalMs: 650,                       // 대검만 느리게
};
// 고블린 분쇄자의 둔기·도끼: 전방 160° 넓은 범위, 3타는 220° 에 reach +8. 전사보다 조금 느리다.
export const CLUB = { halfAngle: 80, finisherHalfAngle: 110, finisherReach: 8, intervalMs: 520, warIntervalMs: 660,
  knockback: 24, stunMs: 700, leapRange: 100 };
export const isClubWeapon = weapon => /hammer_|axe_/.test(weapon ?? '');
MELEE.reach.attack.hammer_wood = 40; MELEE.reach.attack.axe_iron = 46; MELEE.reach.attack.hammer_war = 52;
MELEE.reach.skill.hammer_wood = 48; MELEE.reach.skill.axe_iron = 54; MELEE.reach.skill.hammer_war = 62;
// 슬라임 수녀의 십자가 등급(이펙트·치유 범위)
export const holyTier = weapon => weapon === 'cross_gold' ? 'cross_gold' : weapon === 'cross_silver' ? 'cross_silver' : 'cross_wood';
const bladeOf = weapon => isClubWeapon(weapon) ? weapon.match(/hammer_wood|axe_iron|hammer_war/)?.[0] ?? 'hammer_wood' : /greatsword/.test(weapon ?? '') ? 'greatsword' : /iron-sword|weapon_iron/.test(weapon ?? '') ? 'iron' : 'sword';
export const meleeReach = (type = 'attack', weapon = null) => MELEE.reach[type][bladeOf(weapon)];
export const meleeHalfAngle = weapon => isClubWeapon(weapon) ? CLUB.halfAngle : bladeOf(weapon) === 'greatsword' ? MELEE.greatswordHalfAngle : MELEE.halfAngle;
export const attackInterval = weapon => /claw/.test(weapon ?? '') ? DRAGON.clawIntervalMs : isClubWeapon(weapon) ? (/hammer_war/.test(weapon) ? CLUB.warIntervalMs : CLUB.intervalMs) : bladeOf(weapon) === 'greatsword' ? MELEE.greatswordIntervalMs : ATTACK_INTERVAL_MS;

// 치명타. 확률 = base + LUK × STATS.luk.crit (상한 max). 대검만 배율이 조금 더 높다.
export const CRIT = { base: 0.05, max: 0.5, multiplier: 1.5, greatswordMultiplier: 1.5 };
export const critMultiplier = weapon => bladeOf(weapon) === 'greatsword' ? CRIT.greatswordMultiplier : CRIT.multiplier;
// 완벽 회피: 장판이 터지기 windowMs 안에 이동기를 썼고, 그 덕에 안 맞으면 다음 평타 1회(critMs 안)가 확정 치명타.
export const DODGE = { windowMs: 600, critMs: 5000 };
// 저스트 회피 보상: hasteMs 동안 이동 속도 speed 배. cooldownMs 안에는 다시 주지 않는다.
export const JUST = { hasteMs: 1500, speed: 1.15, cooldownMs: 3000 };
// 원거리 공격 감속(종족 번호: 10 궁수, 4 마법사, 11 힐러). speed 는 걷는 속도 배율, ms 는 지속 시간. 없는 직업은 영향 없음.
// ms 는 평타 간격(450)보다 길어야 연사하는 동안 감속이 끊기지 않는다.
export const ATTACK_SLOW = { 10: { speed: 0.65, ms: 500 }, 4: { speed: 0.55, ms: 550 }, 11: { speed: 0.65, ms: 500 }, 12: { speed: 0.65, ms: 500 } };
// 원거리(활·지팡이·성서) 조준 보정: 바라보는 방향에서 좌우 half 도 안의 적만 자동으로 겨눈다. 밖이면 정면으로 나간다.
export const AIM = { half: 60 };
// 전사(종족 0)의 디버프 저항: 빙결 시간·한기 축적·독·화상에 곱하는 배율. 빙결이 풀린 뒤 immuneMs 동안은 다시 얼지 않는다.
export const TOUGH = { species: 0, freeze: 0.5, immuneMs: 3000, chill: 0.6, dot: 0.6 };

export const SPECIES = {
  human: {
    species: 0, style: 'melee', baseAttack: 10,
    // 버티는 탱커: 높은 체력과 기본 피해 감소
    hp: 150, hpPerLevel: 14, defense: 18, basic: 1, finisher: 1.35,
    skill: { multiplier: 1.8, cooldownMs: 3000 },
  },
  elf: {
    species: 10, style: 'bow', baseAttack: 10,
    // 카이팅: 한 발은 약하지만 멀리, 빠르게
    hp: 100, hpPerLevel: 10, defense: 0, basic: 0.73, finisher: 1.3,
    range: 200, projectileSpeed: 0.48,
    skill: { multiplier: 0.45, cooldownMs: 3000, range: 200, spread: [-18, 0, 18] },  // multiplier 는 화살 1발당
    weapon: { attack: 2 },
  },
  skeleton: {
    species: 4, style: 'staff', baseAttack: 10,
    // 물몸 폭딜: 가장 낮은 체력, 큰 폭발
    hp: 75, hpPerLevel: 7, defense: 0, basic: 1.05, finisher: 1.5,
    range: 130, projectileSpeed: 0.24,
    skill: { multiplier: 2.4, cooldownMs: 3000, range: 95, blastRadius: 54 },
    weapon: { attack: 2 },
  },
  goblin: {
    species: 2, style: 'melee', baseAttack: 10,
    // 범위 딜러: 전사보다 덜 단단하지만 넓게 때리고 밀친다
    hp: 125, hpPerLevel: 12, defense: 9, basic: 1.0, finisher: 1.35,
    // Q 대지 강타: 앞 forward px 지점 원형(반지름은 무기별)
    skill: { multiplier: 1.7, cooldownMs: 5000, forward: 28, radius: { hammer_wood: 40, axe_iron: 46, hammer_war: 54 } },
    weapon: { attack: 2 },
  },
  slime_nun: {
    species: 11, style: 'holy', baseAttack: 10,
    // 힐러·서포터: 단일 딜은 가장 낮고, 파티를 살린다. 체력은 궁수와 마법사 사이
    hp: 88, hpPerLevel: 9, defense: 0, basic: 0.43, finisher: 1.35,
    range: 140, projectileSpeed: 0.34, finisherBlast: 30,
    // Q 성스러운 치유진: tickMs 마다 ticks 번, 최대 체력의 heal 비율 회복
    skill: { cooldownMs: 8000, ticks: 3, tickMs: 1000,
      radius: { cross_wood: 66, cross_silver: 76, cross_gold: 90 }, heal: { cross_wood: 0.12, cross_silver: 0.15, cross_gold: 0.18 } },
    weapon: { attack: 2 },
  },
  dragon_kin: {
    species: 3, style: 'dragon_fighter', baseAttack: 10,
    // 브루저: 건틀렛 연타. 공격력은 STR+VIT 를 함께 올릴 때 가장 크다(DRAGON.scaling)
    hp: 135, hpPerLevel: 13, defense: 10, basic: 0.81, finisher: 1.45,
    skill: { multiplier: 1.7, cooldownMs: 3000 },
    weapon: { attack: 2 },
  },
  elf_bard: {
    species: 12, style: 'bard', baseAttack: 10,
    // 원거리 음표 딜러 + 파티 버퍼. 체력은 슬라임 수녀와 같다. 3타는 굵은 화음(finisher 배) + 작은 음파 폭발
    hp: 88, hpPerLevel: 9, defense: 0, basic: 0.74, finisher: 1.35,
    range: 160, projectileSpeed: 0.38, finisherBlast: 24,
    skill: { cooldownMs: 3800 },
    weapon: { attack: 2 },
  },
};
// 엘프 바드. 공격력에 더하는 스탯 = INT*int + DEX*dex + min(INT,DEX)*both → 반반이 가장 세다
export const BARD = {
  species: 12,
  scaling: { int: 0.8, dex: 0.4, both: 0.8 },
  buffLingerMs: 1000,           // 장판에서 벗어난 뒤 파티 버프가 남는 시간
  slideNote: { multiplier: 0.76 },   // 백스텝 슬라이드가 출발점에서 쏘는 견제 음표
  selfEffect: 0.95,              // 자기 버프(이동 속도·재사용 감소·치명타·MP 회복) 중 본인에게 적용되는 비율. 파티원은 100%
  // 악기 Q 의 계수·재사용 시간(나머지 모양은 weapon-skills.mjs)
  q: { riff: { coef: 0.43, cooldownMs: 3800 }, melody: { coef: 0.36, cooldownMs: 6300 } },
};
// 용족 격투가: R 변신(durationMs) → 풀린 뒤부터 cooldownMs. 용폼 평타는 화염 브레스(부채꼴, 여러 대상).
export const DRAGON = {
  species: 3, durationMs: 15000, cooldownMs: 25000,
  // 공격력에 더하는 스탯 = STR*str + VIT*vit + min(STR,VIT)*both → 반반이 가장 세다
  scaling: { str: 0.8, vit: 0.4, both: 0.8 },
  buff: { attack: 0.15, guard: 0.15, speed: 1.12 },
  // multiplier: 공격력 배율, hpRatio: 최대 체력 비례 추가 피해
  breath: { range: 105, halfAngle: 32, multiplier: 0.90, hpRatio: 0.015 },
  clawQ: { coef: 0.655 },   // 인간폼 Q 용조 연격 1타 계수
  // 혈염 공명: 근처 파티원 체력을 ratio 만큼 흡수(HP 가 skipBelow 이하인 사람은 건너뜀). 흡수한 사람 수만큼 브레스 강화
  resonance: { radius: 90, ratio: 0.04, skipBelow: 0.30, everyMs: 2000, buffMs: 6000, damagePerAlly: 0.15, rangePerAlly: 0.1, max: 4 },
  clawIntervalMs: 380,
  // R(용의 각성): 시전 기술이 아니라 변신이라 RSKILL 과 따로 둔다. 재사용 시간은 cooldownMs(변신이 풀린 뒤부터)
  rskill: { id: 'dragon', name: '용의 각성', icon: '🐉', mp: 30, cooldownMs: 25000, multiplier: 0 },
};
// 2번째 액티브 스킬(E). multiplier 는 타격 1번(화살 1발, 장판 1틱)당. 거리 px, 시간 ms.
export const SKILL2 = {
  human:    { id: 'whirl', cooldownMs: 7000, multiplier: 1.6, knockback: 20, radius: { sword: 40, iron: 44, greatsword: 56 } },
  elf:      { id: 'fan', cooldownMs: 7000, multiplier: 1.05, spread: [-32, 0, 32] },     // 화살이 적을 관통한다
  skeleton: { id: 'frost', cooldownMs: 9000, multiplier: 0.59, radius: 56, upgradedRadius: 68,
              durationMs: 2500, tickMs: 500, slow: 0.5, range: 110, forward: 60 },
  // E 도약 찍기: 가까운 적(없으면 바라보는 쪽)으로 distance 까지 뛰어 착지 주변 360°
  goblin:   { id: 'leap', cooldownMs: 8000, multiplier: 1.9, knockback: 28, distance: 70, radius: { hammer_wood: 46, axe_iron: 52, hammer_war: 60 } },
  // E 신성 파동: 주변 적을 밀치며 피해, 아군은 buffMs 동안 이동 속도 speed 배 + 받는 피해 감소 defense
  slime_nun: { id: 'wave', cooldownMs: 9000, multiplier: 0.92, knockback: 34, buffMs: 5000, speed: 1.2, defense: 0.20,
    radius: { cross_wood: 58, cross_silver: 66, cross_gold: 76 } },
  // E 용조 회전: 발밑 360°
  dragon_kin: { id: 'whirl', cooldownMs: 7000, multiplier: 1.52, knockback: 22 },
  // E 리듬 웨이브: 주변 360° 음파 폭발 + 범위 안 아군(본인 포함) MP 를 최대치의 mpShare 만큼 회복
  elf_bard: { id: 'rhythm', cooldownMs: 8000, multiplier: 1.55, knockback: 16, radius: 64, mpShare: 0.10 },
};
export const clubRadius = (table, weapon) => table.radius[bladeOf(weapon)] ?? table.radius.hammer_wood;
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
  // 어깨 치기: 지나간 길 width px 안의 적을 밀쳐내고 약한 피해
  goblin:   { kind: 'bash', distance: 52, width: 24, knockback: 26, multiplier: 0.6 },
  // 물방울 미끄러짐: 짧게 미끄러지며 잠깐 무적
  slime_nun: { kind: 'glide', distance: 56, invulnMs: 300 },
  // 백스텝 돌진(1단계): 바라보는 반대쪽으로 도약. 무적은 이 구간에만 있다. 2단계는 BACKSTEP
  dragon_kin: { kind: 'backstep', distance: 56, invulnMs: 320 },
  // 백스텝 슬라이드: 바라보는 반대로 미끄러지며 잠깐 무적, 출발점에서 앞으로 음표 1발(BARD.slideNote)
  elf_bard: { kind: 'slide', distance: 52, invulnMs: 300 },
};
// 용족 백스텝 돌진. comboMs 안에 평타를 누르면 인간폼은 돌진 펀치, 용폼은 강화 브레스
export const BACKSTEP = {
  comboMs: 1300,
  // aim: 이 거리(px) 안의 가까운 적에게 파고든다. 없으면 바라보는 쪽으로 distance
  lunge: { distance: 90, aim: 130, multiplier: 2.7, reach: 46, halfAngle: 60, knockback: 18 },
  surge: { multiplier: 2.1, range: 30, halfAngle: 40 },
  // 용폼 백스텝이 출발점에 남기는 잔열. ratio: 공격력 배율(한 번), stunMs: 처음 닿은 적 경직
  ember: { radius: 34, tickMs: 500, ticks: 4, ratio: 0.25, stunMs: 300 },
  // 저스트 회피: 다음 2단계 타격 damage 배 + 확정 치명타, 변신 재사용 시간 단축(인간폼)
  just: { damage: 1.5, keepMs: 5000, transformCutMs: 1800 },
};
// 기타 종족은 인간과 같다.
export const dashFor = species => DASH[Object.keys(SPECIES).find(key => SPECIES[key].species === species) ?? 'human'];

// 수동 스탯: 포인트 1당 효과. damage 는 해당 전투 방식의 공격력.
export const STATS = {
  pointsPerLevel: 3,
  luk: { crit: 0.02 },                             // 1당 치명타 확률 +2%
  str: { style: 'melee', damage: 1 },
  dex: { style: 'bow',   damage: 1 },
  int: { style: 'staff', damage: 1 },   // 슬라임 수녀(holy)도 INT 를 쓴다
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
    slime:       { tier: 1, hp: 24,  damage: 3,  speed: 0.017, respawnMs: 8000,  xp: 8,  gold: 4, windupMs: 500, shape: 'circle' },
    acorn:       { tier: 1, hp: 30,  damage: 5,  speed: 0.020, respawnMs: 10000, xp: 9,  gold: 5, windupMs: 450, shape: 'circle' },
    mushroom:    { tier: 2, hp: 70,  damage: 9, speed: 0.017, respawnMs: 12000, xp: 21,  gold: 12, windupMs: 500, shape: 'circle' },
    goblin:      { tier: 2, hp: 85,  damage: 10, speed: 0.025, respawnMs: 12000, xp: 26,  gold: 15, windupMs: 400, shape: 'cone' },
    armedGoblin: { tier: 3, hp: 160, damage: 17, speed: 0.025, respawnMs: 15000, xp: 56,  gold: 32, windupMs: 400, shape: 'cone' },
    boar:        { tier: 3, hp: 140, damage: 19, speed: 0.036, respawnMs: 15000, xp: 60,  gold: 34, windupMs: 350, shape: 'line' },
    golem:       { tier: 4, hp: 380, damage: 26, speed: 0.020, respawnMs: 20000, xp: 150, gold: 90, windupMs: 500, shape: 'circle' },
    skeletonKnight:      { tier: 4, hp: 300, damage: 31, speed: 0.031, respawnMs: 20000, xp: 165, gold: 95, windupMs: 400, shape: 'cone' },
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

// ZONE 4 어두운 숲(Lv.4~8). 위치는 dark-terrain.mjs. shards: 처치 때 떨어지는 마정석 조각 개수.
export const DARK_MOBS = {
  poison_slime: { hp: 360, damage: 36, speed: 0.023, respawnMs: 13000, xp: 34, gold: 20, windupMs: 440, intervalMs: 1200, shape: 'circle', shards: 2 },
  moss_goblin:  { hp: 480, damage: 46, speed: 0.031, respawnMs: 14000, xp: 49, gold: 28, windupMs: 380, intervalMs: 1200, shape: 'cone', shards: 2 },
};

// ZONE 6 화산 고대 유적: 같은 종류의 선공 몬스터를 강화해 배치한다.
export const VOLCANO_MOBS = {
  poison_slime: { hp: 1100, damage: 68, speed: 0.027, respawnMs: 14000, xp: 77, gold: 42, windupMs: 420, intervalMs: 1100, shape: 'circle', shards: 3 },
  moss_goblin:  { hp: 1500, damage: 85, speed: 0.034, respawnMs: 15000, xp: 105, gold: 58, windupMs: 380, intervalMs: 1100, shape: 'cone', shards: 3 },
};
// ZONE 5 서리바람 고개(골렘 로드 처치 후 해금)
export const SNOW_MOBS = {
  frost_slime:  { hp: 2900, damage: 96, speed: 0.032, respawnMs: 15000, xp: 305, gold: 170, windupMs: 600, intervalMs: 2000, shards: 6, range: 150 },
  snow_charger: { hp: 4000, damage: 140, speed: 0.035, respawnMs: 16000, xp: 390, gold: 210, windupMs: 640, intervalMs: 2200, shards: 6, range: 140 },
};
export const SNOW_ATTACKS = {
  frost_slime:  { range: 190, halfWidth: 9, boltSpeed: 0.17, boltRange: 190, hitRadius: 11, freezeMs: 1200 },
  snow_charger: { range: 170, halfWidth: 15, distance: 170, speed: 0.24, hitRadius: 17, knockback: 42, groggyMs: 2200, groggyDamage: 1.5 },
};
// 한기: gainMs 마다 1단계. speed·cooldown·dash 는 [0~3단계] 배율
export const COLD = {
  max: 3, gainMs: 9000, fireThawMs: 1200, outThawMs: 4000, maxStepMs: 2000,
  speed: [1, 0.9, 0.8, 0.8], cooldown: [1, 1, 1.15, 1.15], dash: [1, 1, 1, 1.5],
  dot: { everyMs: 3000, hpRatio: 0.03 },
  stewMs: 600000, stewMult: 0.5, gingerMs: 900000, gingerHeal: 0.15,
};
// ZONE 6 보스 '심연의 골렘 로드'. 거리 px, 시간 ms, 속도 px/ms.
export const GOLEM = {
  hp: 14000,                // 1명 기준
  hpPerExtraPlayer: 8000,
  radius: 34,
  aggroRange: 170,
  targetTimeoutMs: 3000,
  speed: 0.028,
  stopRange: 46,
  firstDelayMs: 900,
  patternDelayMs: 1500,
  recoverMs: 450,
  // 마그마 피스트 슬램: 대상 쪽(최대 reach)에 원형 예고 뒤 충격파 + 화상
  slam: { windupMs: 800, impactMs: 600, reach: 90, radius: 100, damage: 145, knockback: 46 },
  burn: { damage: 20, tickMs: 600, ticks: 4 },
  // 군단 소환: 살아 있는 소환수는 cap 마리까지
  summon: { windupMs: 950, impactMs: 400, count: 2, cap: 5, every: 3, types: ['poison_slime', 'moss_goblin'],
    stats: { poison_slime: { hp: 600, damage: 55, speed: 0.029, xp: 18, gold: 9 }, moss_goblin: { hp: 800, damage: 68, speed: 0.034, xp: 24, gold: 12 } },
    reach: 26, windupMsAdd: 500, everyMs: 1500 },
  // 핵 노출(2페이즈): 슬램 every 번마다. 룬 점멸 → 용암 균열 3줄 → openMs 동안 핵이 열려 multiplier 배로 맞는다
  core: { every: 3, runeMs: 1200, crackMs: 900, impactMs: 500, length: 220, width: 14, spreadDeg: 35, damage: 90, openMs: 4000, multiplier: 1.4, walk: 0.5 },
  // 2페이즈: 예고·대기 18% 단축. 소환수를 잡으면 회복 구슬(최대 체력의 heal)과 마정석
  enrage: { at: 0.5, roarMs: 1100, tempo: 1.25, orb: { heal: 0.08, shards: 1 } },
  resetMs: 6000,
  respawnMs: 20 * 60 * 1000,
  reward: { xp: 1400, gold: 1000, shards: 40 },   // 피해를 준 사람 모두에게
};

// ZONE 4 보스 '포자왕 버섯킹'. 거리 px, 시간 ms, 속도 px/ms.
export const MUSH = {
  hp: 5500,                 // 1명 기준
  hpPerExtraPlayer: 3500,
  radius: 30,
  aggroRange: 100,
  targetTimeoutMs: 3000,
  speed: 0.030,
  stopRange: 40,
  firstDelayMs: 900,
  patternDelayMs: 1600,
  recoverMs: 450,
  // 독 포자 브레스: 전방 부채꼴(반각 halfAngle 도). 맞으면 피해 + 중독
  breath: { windupMs: 680, impactMs: 600, range: 150, halfAngle: 32, damage: 48, knockback: 18 },
  poison: { damage: 11, tickMs: 600, ticks: 4 },
  // 점프 내려찍기: 원 안에 피해, 그 자리에 독 장판이 남는다
  slam: { windupMs: 720, crouchMs: 250, impactMs: 500, radius: 72, damage: 72, knockback: 44 },
  pool: { radius: 58, ms: 3500, tickMs: 500, damage: 15 },
  // 포자 고리(2페이즈): 안쪽 inner 는 안전, inner~outer 는 피해 + 중독. windupMs 는 2페이즈 템포 적용 전
  ring: { windupMs: 900, impactMs: 500, inner: 40, outer: 150, damage: 50 },
  // 2페이즈: 체력이 at 이하가 되는 순간 한 번 포효. tempo 배만큼 예고·대기가 짧고 걷기가 빠르다.
  enrage: { at: 0.5, roarMs: 900, tempo: 1.3,
    adds: { waves: [0.5, 0.25], count: 2, cap: 4, type: 'poison_slime', hp: 200, damage: 24, speed: 0.027,
      reach: 26, windupMs: 500, everyMs: 1500, xp: 9, gold: 5 } },
  resetMs: 5000,
  respawnMs: 15 * 60 * 1000,
  reward: { xp: 500, gold: 500, shards: 18 },   // 피해를 준 사람 모두에게
};

// 보스방은 개인·파티별 인스턴스라 공용 리젠이 없다. 처치한 캐릭터에게만 보스별 재도전 대기가 걸리고,
// 방에 남아 있으면 같은 시간 뒤에 보스가 다시 나온다. (BOSS·MUSH 등의 respawnMs 는 인스턴스에서 덮어쓴다)
export const BOSS_PERSONAL_COOLDOWN = { boss: 3 * 60 * 1000, mushroom: 4 * 60 * 1000, altar: 5 * 60 * 1000, throne: 5 * 60 * 1000, anubis: 5 * 60 * 1000, abyssal_lair: 5 * 60 * 1000, sky_citadel: 0 };   // 천공 성채는 대기 대신 하루 횟수로 막는다
// 보스 재등장 알림(상단 토스트): holdMs 동안 보이고 앞뒤 fadeMs 로 서서히, 기다리는 알림은 queue 개까지(넘치면 최신으로 교체)
export const BOSS_NOTICE = { holdMs: 3500, fadeMs: 250, queue: 1, checkMs: 1000, keepMs: 10000 };
// 스킬 해금: Q 는 처음부터, E 는 레벨, R 은 레벨 또는 스킬북(SKILL_UNLOCK_LEVEL)
export const SKILL2_UNLOCK_LEVEL = 3;
// 보스 장비를 차고 있는 동안만 켜지는 효과
export const GEAR_SKILLS = {
  'kkur-rage-ring':       { name: '분노의 일격', text: 'Q 공격 스킬이 반드시 치명타' },
  'kkur-hide-armor':      { name: '멧돼지 뚝심', text: 'HP 35% 이하일 때 받는 피해 추가 -15%', hpBelow: 0.35, defense: 0.15 },
  'spore-crown-necklace': { name: '포자 공명', text: 'R 스킬 재사용 시간 -15%', cooldown: 0.85 },
  'mush-lord-ring':       { name: '군주의 가호', text: '독 피해 -60% · MP 회복 +50%', poison: 0.4, mpRegen: 1.5 },
  'golem-rock-armor':     { name: '용암 외피', text: 'HP 40% 이하일 때 받는 피해 추가 -18%', hpBelow: 0.4, defense: 0.18 },
  'abyss-core-necklace':  { name: '핵의 맥동', text: 'MP 회복 +40%', mpRegen: 1.4 },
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
  // 2페이즈(광폭화): 체력이 at 이하가 되는 순간 한 번. tempo 배만큼 걷기·돌진이 빠르고 예고·대기가 짧다.
  enrage: { at: 0.5, roarMs: 900, tempo: 1.18,
    leap: { count: 3, windupMs: 750, crouchMs: 250, impactMs: 250, radius: 68, damage: 34, knockback: 60 },
    // 가시 3갈래: 보스에서 부채꼴로 뻗는 좁은 선 셋이 동시에 터진다
    spikes: { windupMs: 850, impactMs: 300, spreadDeg: 32, length: 240, halfWidth: 12, damage: 24, knockback: 24 },
    // 소환: 광폭화 직후 한 번, 체력이 waves 의 다음 값 이하일 때 한 번 더. 살아 있는 잡몹이 cap 이상이면 건너뛴다.
    adds: { waves: [0.5, 0.25], count: 2, cap: 4, types: ['slime', 'acorn'], hp: 40, damage: 7, speed: 0.022,
      reach: 24, windupMs: 500, everyMs: 1500, xp: 6, gold: 3 } },
  resetMs: 5000,            // 아레나가 비면 체력 복구
  respawnMs: 10 * 60 * 1000,
  reward: { xp: 180, gold: 240, shards: 10 },   // 피해를 준 사람 모두에게
};

// 걷기 속도(화면 % / ms). 0.0075 → 0.012 → 0.0162 (현재 = 처음의 2.16배).
// maxStepMs: 요청이 늦게 와도 이 시간만큼은 따라 걷는다(휴대폰 지연 때 느려지지 않게).
// 마을 귀환: 시전 시간과 성공 뒤 재사용 대기
export const RECALL = { castMs: 2500, cooldownMs: 20000 };

// 근접 3직업(전사·고블린 분쇄자·용족 격투가)의 기본 이동 속도 보정
export const MELEE_MOVE = { species: [0, 2, 3], bonus: 0.05 };
export const WALK = { perMs: 0.0162, maxStepMs: 200, animRate: 1.9 };   // animRate: 걸음 그림 배속

// 지키는 직업. 위협도 배율은 보스의 표적 선정에만 쓴다(보상·기여도는 실제 피해)
export const THREAT = { 0: 2.0 };
// 전사 '투지': 받은 피해로 차고, 가득 차면 다음 E 가 '도발 함성'
export const FURY = { max: 100, takenRate: 0.6, restMs: 3500, decayPerSec: 8, radius: 64, tauntMs: 4000, selfMs: 5000, selfGuard: 0.2, partyGuard: 0.1, holdMs: 3000 };
// 수녀 '기도로 일으키기'
export const REVIVE = { species: 11, waitMs: 12000, range: 30, castMs: 2000, hp: 0.3, mp: 0.2, cooldownMs: 30000, waivePenalty: true };
// 엘프 '바람 걸음': 구르기가 끝난 뒤 windowMs 안의 평타 shots 발
export const WINDSTEP = { species: 10, windowMs: 1500, shots: 3, multiplier: 1.4, pierce: 1, range: 30 };
// 스켈레톤 지팡이 Q '충전 폭발'. at: 그 단계가 되는 누른 시간
export const CHARGE = { species: 4, autoMs: 1600, moveMult: 0.5, frostSlowMult: 1.5,
  tiers: [{ at: 0, mult: 1, radius: 0, mp: 1 }, { at: 400, mult: 1.4, radius: 8, mp: 1 }, { at: 900, mult: 1.9, radius: 20, mp: 1.2 }] };
// 고블린 '분노 → 광분'
export const RAGE = { species: 2, max: 100, perHit: 4, perHitCap: 12, takenRate: 0.3, restMs: 3500, decayPerSec: 5, frenzyMs: 6000, intervalMult: 0.8, finisherRadius: 12, stunMs: 1000 };
export const PLAYER = {
  hp: 100,
  hpPerLevel: 10,
  respawnMs: 5000,
  respawnAt: { zone: 'village', ...SPAWN },      // 마을 분수대 앞
};

// 성장 수확 체감. Lv.10(오른 레벨 9, 주스탯 27)까지는 그대로고, 그 뒤 1단계의 몫이 1/(1+k×초과분) 로 줄어든다(합은 로그).
// 저장된 레벨·스탯 포인트는 그대로 두고 공격력·체력을 계산할 때만 적용한다.
export const GROWTH = { knee: 9, k: 0.03, statKnee: 27, statK: 0.01 };   // 스탯은 레벨당 3포인트라 knee×3, k÷3
export const soften = (n, knee, k) => n <= knee ? n : knee + Math.log1p(k * (n - knee)) / k;
export const growthLevels = level => soften(level - 1, GROWTH.knee, GROWTH.k);
// 활·지팡이·둔기 Q 계수·재사용 시간(나머지 모양은 weapon-skills.mjs)
export const WEAPON_Q = { rapid: { coef: 0.375, cooldownMs: 3500 }, pierce: { coef: 2.31, cooldownMs: 4500 },
  blast: { coef: 2.42, cooldownMs: 3000 }, frost: { coef: 1.62, cooldownMs: 4000 }, breaker: { coef: 2.5, cooldownMs: 5000 }, spin: { coef: 1.8, cooldownMs: 4500 } };

export const PROGRESSION = {
  killXp: 12,
  attackPerLevel: 1,
  // 레벨 L → L+1 필요 경험치. Lv.10 부터 한 레벨마다 25% 씩 더 붙는다(노가다 구간)
  needFor: level => Math.round((50 * level + 50) * (1 + 0.25 * Math.max(0, level - 9))),
  death: { xp: 0.4, gold: 0.2, weakMs: 300000, weak: 0.2 },   // 사망: 필요치의 40%(레벨은 안 내려감)·골드 20%·5분간 공격력·체력 -20%
};

// 상점 품목. slot 이 있으면 장비(한 개만 소유), heal 이 있으면 포션.
export const ITEMS = {
  'iron-sword':      { name: '철검', slot: 'mainhand', kind: 'sword', attack: 5, price: 60, trait: '빠른 은빛 베기 · 긴 사거리', description: '빠른 은빛 베기 · 긴 사거리. 공격력 +5. 인간 전용.' },
  'iron-shield':     { name: '철 방패', slot: 'offhand', attack: 0, hp: 30, defense: 22, price: 50, trait: '방어력 +22 · 최대 체력 +30', description: '방어력 +22 · 최대 체력 +30. 인간 전용.' },
  'elf-longbow':     { name: '에메랄드 롱보우', slot: 'mainhand', kind: 'longbow', style: 'bow', attack: 5, price: 80, trait: '긴 사거리 · 빠른 초록 화살', description: '긴 사거리 · 빠른 초록 화살. 공격력 +5. 엘프 전용.' },
  'flame-staff':     { name: '푸른 화염 지팡이', slot: 'mainhand', kind: 'fire', style: 'staff', attack: 5, price: 80, trait: '큰 청록 마법구 · 넓은 폭발', description: '큰 청록 마법구 · 넓은 폭발. 공격력 +5. 스켈레톤 전용.' },
  'axe_iron':        { name: '철제 전투도끼', slot: 'mainhand', kind: 'axe', style: 'club', attack: 5, price: 70, trait: '넓고 날카로운 참격 · 은/호박빛', description: '넓고 날카로운 참격. 공격력 +5. 고블린 전용.' },
  'hammer_war':      { name: '거대 철 워해머', slot: 'mainhand', kind: 'mace', style: 'club', attack: 8, price: 160, trait: '가장 큰 지진 충격파 · 느림', description: '가장 큰 지진 충격파 · 느림. 공격력 +8. 고블린 전용.' },
  cross_silver: { name: '은빛 성스러운 십자가', slot: 'mainhand', kind: 'tome', style: 'holy', attack: 4, price: 70, trait: '선명한 민트·은빛 신성탄', description: '선명한 민트·은빛 신성탄, 치유 범위·회복량 증가. 공격력 +4. 슬라임 수녀 전용.' },
  cross_gold: { name: '황금 날개 십자가', slot: 'mainhand', kind: 'tome', style: 'holy', attack: 7, price: 160, trait: '황금 오라 · 큰 치유 링', description: '황금 오라와 큰 치유 링. 공격력 +7. 슬라임 수녀 전용.' },
  'sword-t2': { name: '흑철 장검', slot: 'mainhand', kind: 'sword', tier: 2, level: 4, art: 'iron-sword', attack: 14, price: 600, shards: 30, trait: 'T2 한손검', description: 'T2 한손검 · Lv.4+. 공격력 +14. 인간 전용.' },
  'sword-t3': { name: '용염 장검', slot: 'mainhand', kind: 'sword', tier: 3, level: 8, art: 'iron-sword', attack: 30, price: 2500, shards: 80, trait: 'T3 한손검', description: 'T3 한손검 · Lv.8+. 공격력 +30. 인간 전용.' },
  'greatsword-t2': { name: '흑철 대검', slot: 'mainhand', kind: 'greatsword', tier: 2, level: 4, twoHanded: true, art: 'greatsword', attack: 18, price: 600, shards: 30, trait: 'T2 대검', description: 'T2 대검 · Lv.4+. 공격력 +18. 인간 전용.' },
  'greatsword-t3': { name: '용골 대검', slot: 'mainhand', kind: 'greatsword', tier: 3, level: 8, twoHanded: true, art: 'greatsword', attack: 38, price: 2500, shards: 80, trait: 'T3 대검', description: 'T3 대검 · Lv.8+. 공격력 +38. 인간 전용.' },
  'shortbow-t2': { name: '사냥꾼의 단궁', slot: 'mainhand', kind: 'shortbow', tier: 2, level: 4, style: 'bow', art: 'elf-bow', attack: 14, price: 600, shards: 30, trait: 'T2 단궁', description: 'T2 단궁 · Lv.4+. 공격력 +14. 엘프 전용.' },
  'shortbow-t3': { name: '불새 단궁', slot: 'mainhand', kind: 'shortbow', tier: 3, level: 8, style: 'bow', art: 'elf-bow', attack: 30, price: 2500, shards: 80, trait: 'T3 단궁', description: 'T3 단궁 · Lv.8+. 공격력 +30. 엘프 전용.' },
  'longbow-t2': { name: '흑목 장궁', slot: 'mainhand', kind: 'longbow', tier: 2, level: 4, style: 'bow', art: 'elf-longbow', attack: 17, price: 600, shards: 30, trait: 'T2 장궁', description: 'T2 장궁 · Lv.4+. 공격력 +17. 엘프 전용.' },
  'longbow-t3': { name: '용뼈 장궁', slot: 'mainhand', kind: 'longbow', tier: 3, level: 8, style: 'bow', art: 'elf-longbow', attack: 36, price: 2500, shards: 80, trait: 'T3 장궁', description: 'T3 장궁 · Lv.8+. 공격력 +36. 엘프 전용.' },
  'fire-t2': { name: '잿불 지팡이', slot: 'mainhand', kind: 'fire', tier: 2, level: 4, style: 'staff', art: 'bone-staff', attack: 17, price: 600, shards: 30, trait: 'T2 불 지팡이', description: 'T2 불 지팡이 · Lv.4+. 공격력 +17. 스켈레톤 전용.' },
  'fire-t3': { name: '용암 지팡이', slot: 'mainhand', kind: 'fire', tier: 3, level: 8, style: 'staff', art: 'bone-staff', attack: 36, price: 2500, shards: 80, trait: 'T3 불 지팡이', description: 'T3 불 지팡이 · Lv.8+. 공격력 +36. 스켈레톤 전용.' },
  'ice-t2': { name: '서리 지팡이', slot: 'mainhand', kind: 'ice', tier: 2, level: 4, style: 'staff', art: 'flame-staff', attack: 15, price: 600, shards: 30, trait: 'T2 얼음 지팡이', description: 'T2 얼음 지팡이 · Lv.4+. 공격력 +15. 스켈레톤 전용.' },
  'ice-t3': { name: '빙결 왕홀', slot: 'mainhand', kind: 'ice', tier: 3, level: 8, style: 'staff', art: 'flame-staff', attack: 32, price: 2500, shards: 80, trait: 'T3 얼음 지팡이', description: 'T3 얼음 지팡이 · Lv.8+. 공격력 +32. 스켈레톤 전용.' },
  'mace-t2': { name: '흑철 철퇴', slot: 'mainhand', kind: 'mace', tier: 2, level: 4, style: 'club', art: 'hammer_wood', attack: 17, price: 600, shards: 30, trait: 'T2 철퇴', description: 'T2 철퇴 · Lv.4+. 공격력 +17. 고블린 전용.' },
  'mace-t3': { name: '화산 분쇄추', slot: 'mainhand', kind: 'mace', tier: 3, level: 8, style: 'club', art: 'hammer_war', attack: 36, price: 2500, shards: 80, trait: 'T3 철퇴', description: 'T3 철퇴 · Lv.8+. 공격력 +36. 고블린 전용.' },
  'axe-t2': { name: '흑철 거대 도끼', slot: 'mainhand', kind: 'axe', tier: 2, level: 4, style: 'club', art: 'axe_iron', attack: 15, price: 600, shards: 30, trait: 'T2 전투도끼', description: 'T2 전투도끼 · Lv.4+. 공격력 +15. 고블린 전용.' },
  'axe-t3': { name: '용아 거대 도끼', slot: 'mainhand', kind: 'axe', tier: 3, level: 8, style: 'club', art: 'axe_iron', attack: 32, price: 2500, shards: 80, trait: 'T3 전투도끼', description: 'T3 전투도끼 · Lv.8+. 공격력 +32. 고블린 전용.' },
  'tome-t2': { name: '치유의 성서', slot: 'mainhand', kind: 'tome', tier: 2, level: 4, style: 'holy', art: 'cross_silver', attack: 13, price: 600, shards: 30, trait: 'T2 치유 성서', description: 'T2 치유 성서 · Lv.4+. 공격력 +13. 슬라임 수녀 전용.' },
  'tome-t3': { name: '대천사의 성서', slot: 'mainhand', kind: 'tome', tier: 3, level: 8, style: 'holy', art: 'cross_gold', attack: 28, price: 2500, shards: 80, trait: 'T3 치유 성서', description: 'T3 치유 성서 · Lv.8+. 공격력 +28. 슬라임 수녀 전용.' },
  'wand-t2': { name: '축복의 지팡이', slot: 'mainhand', kind: 'wand', tier: 2, level: 4, style: 'holy', art: 'cross_silver', attack: 13, price: 600, shards: 30, trait: 'T2 축복의 지팡이', description: 'T2 축복의 지팡이 · Lv.4+. 공격력 +13. 슬라임 수녀 전용.' },
  'wand-t3': { name: '성광의 지팡이', slot: 'mainhand', kind: 'wand', tier: 3, level: 8, style: 'holy', art: 'cross_gold', attack: 28, price: 2500, shards: 80, trait: 'T3 축복의 지팡이', description: 'T3 축복의 지팡이 · Lv.8+. 공격력 +28. 슬라임 수녀 전용.' },
  'lute-t2': { name: '덩굴 기타', slot: 'mainhand', kind: 'lute', tier: 2, style: 'bard', attack: 14, price: 600, level: 4, shards: 30, trait: 'T2 기타', description: 'T2 기타 · Lv.4+. 공격력 +14. 엘프 바드 전용.' },
  'lute-t3': { name: '용암 가시 기타', slot: 'mainhand', kind: 'lute', tier: 3, style: 'bard', attack: 30, price: 2500, level: 8, shards: 80, trait: 'T3 기타', description: 'T3 기타 · Lv.8+. 공격력 +30. 엘프 바드 전용.' },
  'harp-t1': { name: '은빛 입문 하프', slot: 'mainhand', kind: 'harp', tier: 1, style: 'bard', attack: 2, price: 30, trait: 'T1 하프', description: 'T1 하프. 공격력 +2. 엘프 바드 전용.' },
  'harp-t2': { name: '덩굴 하프', slot: 'mainhand', kind: 'harp', tier: 2, style: 'bard', attack: 13, price: 600, level: 4, shards: 30, trait: 'T2 하프', description: 'T2 하프 · Lv.4+. 공격력 +13. 엘프 바드 전용.' },
  'harp-t3': { name: '화룡 하프', slot: 'mainhand', kind: 'harp', tier: 3, style: 'bard', attack: 28, price: 2500, level: 8, shards: 80, trait: 'T3 하프', description: 'T3 하프 · Lv.8+. 공격력 +28. 엘프 바드 전용.' },
  'leather-cap':     { name: '가죽 모자', slot: 'head', attack: 0, hp: 10, price: 30, description: '최대 체력 +10.' },
  'leather-armor':   { name: '가죽 갑옷', slot: 'body', attack: 0, hp: 25, defense: 10, price: 70, description: 'T1. 방어력 +10 · 최대 체력 +25. 대장간에서 강화할 수 있다.',
    grow: { hp: [0, 5, 11, 18, 26, 36], defense: [0, 2, 4, 6, 9, 12] } },
  'chain-armor':     { name: '흑철 사슬 갑옷', slot: 'body', tier: 2, level: 4, attack: 0, hp: 80, defense: 35, price: 500, shards: 30, description: 'T2 · Lv.4+. 방어력 +35 · 최대 체력 +80.',
    grow: { hp: [0, 12, 26, 42, 60, 84], defense: [0, 3, 6, 10, 14, 19] } },
  'dragon-armor':    { name: '화산 용린 판금 갑옷', slot: 'body', tier: 3, level: 8, attack: 0, hp: 220, defense: 80, price: 2200, shards: 80, description: 'T3 · Lv.8+. 방어력 +80 · 최대 체력 +220.',
    grow: { hp: [0, 25, 52, 82, 118, 160], defense: [0, 5, 11, 18, 26, 35] } },
  'leather-boots':   { name: '가죽 신발', slot: 'boots', attack: 0, hp: 10, price: 35, description: '최대 체력 +10.' },
  'hp-potion-small': { name: '작은 물약', heal: 40, price: 15, description: '체력을 40 회복한다.' },
  'hp-potion-large': { name: '큰 물약', heal: 100, price: 35, description: '체력을 100 회복한다.' },
  'hp-potion-percent': { name: '상급 물약', healPct: 0.5, price: 100, description: '최대 체력의 50%를 회복한다.' },
  'mp-potion-small': { name: '작은 MP 물약', mana: 0.47, price: 20, description: 'MP를 최대치의 47% 회복한다.' },
  'mp-potion-large': { name: '큰 MP 물약', mana: 0.9, price: 36, description: 'MP를 최대치의 90% 회복한다.' },
  'stat-reset':      { name: '스탯 초기화 물약', reset: true, price: 1500, shards: 5, description: '나눠 준 능력치 포인트를 모두 돌려받는다. 마정석 조각 5개도 든다.' },
  'skillbook-r':     { name: '비전 스킬북', learn: 'r', price: 400, description: '읽으면 R 스킬을 바로 배운다. Lv.5 가 되면 책 없이도 배운다.' },
};
// 무기 외 장비 기본 라인(입문): 상점에서 사거나 초반 사냥터에서 드물게 나온다
export const COMMON_GEAR = {
  'iron-helm':         { name: '가죽 철 투구', slot: 'head', tier: 1, attack: 0, hp: 30, defense: 6, price: 120, description: '방어력 +6 · 최대 체력 +30.' },
  'adventurer-armor':  { name: '모험가 갑옷', slot: 'body', tier: 1, attack: 0, hp: 50, defense: 18, price: 220, description: '방어력 +18 · 최대 체력 +50.' },
  'copper-ring':       { name: '구리 반지', slot: 'ring', tier: 1, attack: 3, hp: 0, price: 180, description: '공격력 +3.', grow: { attack: [0, 1, 1, 2, 3, 4] } },
  'traveler-necklace': { name: '여행자의 목걸이', slot: 'necklace', tier: 1, attack: 0, hp: 30, mp: 10, price: 160, description: '최대 체력 +30 · 최대 MP +10.', grow: { hp: [0, 5, 11, 18, 26, 36] } },
};
Object.assign(ITEMS, COMMON_GEAR);

// 여관 음식. 가방에는 종류마다 1칸(겹침). 버프 음식은 한 번에 하나만 유지되고 사망하면 사라진다.
export const FOOD_BUFF_MS = 600000;
export const FOODS = {
  'food-tea':  { name: '따끈한 해독 차', food: 'status', price: 40, description: '중독·화상·한기·빙결을 바로 푼다.' },
  'food-stew': { name: '보양 버섯 스튜', food: 'weak', price: 120, description: '사망 후 약화를 풀고, 10분간 한기가 절반만 쌓인다.' },
  'food-meat': { name: '고소한 구운 고기', food: 'buff', buff: { attack: 0.08 }, price: 80, description: '10분간 공격력 +8%.' },
  'food-milk': { name: '달콤한 꿀 우유', food: 'buff', buff: { hp: 0.1 }, price: 80, description: '10분간 최대 체력 +10%.' },
  'food-ginger': { name: '매운 생강탕', food: 'ginger', price: 50, description: '15분간 한기 면역 + 체력 조금 회복.' },
};
Object.assign(ITEMS, FOODS);
export const FOOD_SHOP = { name: '여관주인', title: '여관 음식', items: Object.keys(FOODS) };

// 상인 위치는 maps.mjs
export const SHOPS = {
  blacksmith: { name: '대장장이', title: '무기·방어구 상점', sprite: 'blacksmith', ...NPC_SPOTS.blacksmith, items: ['iron-helm', 'adventurer-armor', 'copper-ring', 'traveler-necklace', 'sword-t2', 'sword-t3', 'lute-t2', 'lute-t3', 'harp-t1', 'harp-t2', 'harp-t3', 'greatsword-t2', 'greatsword-t3', 'shortbow-t2', 'shortbow-t3', 'longbow-t2', 'longbow-t3', 'fire-t2', 'fire-t3', 'ice-t2', 'ice-t3', 'mace-t2', 'mace-t3', 'axe-t2', 'axe-t3', 'tome-t2', 'tome-t3', 'wand-t2', 'wand-t3', 'chain-armor', 'dragon-armor', 'iron-sword', 'iron-shield', 'elf-longbow', 'flame-staff', 'axe_iron', 'hammer_war', 'cross_silver', 'cross_gold', 'leather-cap', 'leather-armor', 'leather-boots'] },
  potion:     { name: '물약 상인', title: '포션 상점', sprite: 'potion', ...NPC_SPOTS.potion, items: ['hp-potion-small', 'hp-potion-large', 'hp-potion-percent', 'mp-potion-small', 'mp-potion-large', 'skillbook-r', 'stat-reset', 'revive-scroll'] },
};
// 대장장이 강화. steps[n] 은 +n → +(n+1) 비용과 성공 확률, attack/defense[n] 은 +n 의 누적 보너스.
export const ENHANCE = {
  max: 5,
  material: '마정석 조각',
  steps: [
    { gold: 30,  shards: 10,  chance: 1 },
    { gold: 60,  shards: 20,  chance: 1 },
    { gold: 120, shards: 35,  metal: 2, chance: 0.8 },           // metal: 금속 파편, ice: 얼음 결정
    { gold: 220, shards: 60,  metal: 4, ice: 1, chance: 0.6 },
    { gold: 400, shards: 100, metal: 6, ice: 3, chance: 0.4 },
  ],
  rate:    [1, 1.2, 1.4, 1.65, 1.95, 2.3],           // 무기: 공격력 배율
  defense: [0, 2, 4, 6, 9, 12],                      // 방패: 방어력
};
// 보스 전용 드롭 장비. chance: 처치 참여자마다 장비별 추첨 확률, shards: 이미 가졌을 때 대신 받는 마정석 조각.
export const RARITY = { rare: { label: '희귀', chance: 0.22, shards: 10 }, legend: { label: '전설', chance: 0.09, shards: 25 }, variant: { label: '변형', chance: 0.05, shards: 30 } };
// 이펙트 변형 무기(직업별 1종). 그림·능력치는 그대로고 이펙트 색만 바뀐다. boss 를 잡은 그 직업 참여자만 추첨한다.
export const VARIANTS = {
  abyss:  { name: '심연의 흑염', species: 0,  boss: 'kkurtan', bossName: '꾸르탄' },
  sakura: { name: '벚꽃 질풍',   species: 10, boss: 'mush',    bossName: '포자왕 버섯킹' },
  nebula: { name: '성운의 허공', species: 4,  boss: 'golem',   bossName: '심연의 골렘 로드' },
  magma:  { name: '마그마 균열', species: 2,  boss: 'golem',   bossName: '심연의 골렘 로드' },
  moon:   { name: '달빛 성녀',   species: 11, boss: 'mush',    bossName: '포자왕 버섯킹' },
};
// grow: +n 강화의 누적 보너스. crit·skillPower·cooldownCut 은 비율(0.08 = 8%).
const RING_GROW = [0, 1, 2, 3, 5, 7];
export const BOSS_LOOT = {
  'kkur-hide-armor': { name: '꾸르탄의 멧돼지 가죽 갑옷', boss: 'kkurtan', rarity: 'rare', slot: 'body', attack: 0, hp: 80, defense: 14,
    grow: { hp: [0, 10, 22, 36, 52, 72], defense: [0, 2, 5, 8, 11, 14] }, trait: '단단한 가죽 · 방어력과 체력 대폭 증가 · ✨멧돼지 뚝심: HP 35% 이하 받는 피해 -15%' },
  'kkur-rage-ring': { name: '꾸르탄의 분노 반지', boss: 'kkurtan', rarity: 'legend', slot: 'ring', attack: 5, crit: 0.08,
    grow: { attack: RING_GROW }, trait: '분노 · 공격력과 치명타 확률 · ✨분노의 일격: Q 공격 스킬 확정 치명타' },
  'spore-crown-necklace': { name: '포자 왕관 조각 목걸이', boss: 'mush', rarity: 'rare', slot: 'necklace', attack: 0, mp: 30, skillPower: 0.12,
    grow: { mp: [0, 4, 8, 14, 21, 30], skillPower: [0, 0.02, 0.04, 0.06, 0.09, 0.12] }, trait: '포자의 힘 · 최대 MP와 스킬 피해·회복 · ✨포자 공명: R 재사용 -15%' },
  'mush-lord-ring': { name: '버섯킹의 군주 반지', boss: 'mush', rarity: 'legend', slot: 'ring', attack: 5, hp: 60, mp: 30,
    grow: { attack: RING_GROW, hp: [0, 6, 12, 20, 30, 42], mp: [0, 3, 6, 10, 15, 21] }, trait: '군주의 위엄 · 공격력과 최대 체력·MP · ✨군주의 가호: 독 피해 -60%, MP 회복 +50%' },
  'golem-rock-armor': { name: '심연의 골렘 암석 갑주', boss: 'golem', rarity: 'rare', slot: 'body', attack: 0, hp: 200, defense: 60,
    grow: { hp: [0, 16, 34, 56, 82, 112], defense: [0, 4, 9, 15, 22, 30] }, trait: '용암 암석 · 방어력과 체력 대폭 증가 · ✨용암 외피: HP 40% 이하 받는 피해 -18%' },
  'abyss-core-necklace': { name: '심연의 핵 목걸이', boss: 'golem', rarity: 'legend', slot: 'necklace', attack: 8, mp: 50, skillPower: 0.18,
    grow: { attack: RING_GROW, mp: [0, 5, 10, 17, 25, 36], skillPower: [0, 0.02, 0.04, 0.06, 0.09, 0.12] }, trait: '심연의 핵 · 공격력과 MP·스킬 피해 · ✨핵의 맥동: MP 회복 +40%' },
};
export const SELL_RATE = 0.5;
// 장비 정리. guardPlus 이상 강화·장착 중·보스 장비는 확인 필요. 강화에 쓴 골드 goldBack, 조각 shardBack 만큼 돌려준다.
export const SALVAGE = { guardPlus: 3, goldBack: 0.3, shardBack: 0.4, pricePerShard: 50, crafted: { shards: 10 },
  loot: { rare: { gold: 150, shards: 10 }, legend: { gold: 400, shards: 25 } } };
// 몬스터 도감: 처치 수를 채우면 영구 보너스. 일반 20/50마리, 보스 1/5회.
const goals = (needs, ...bonus) => bonus.map(([stat, value], i) => ({ need: needs[i], stat, value }));
const normal = (name, a, b) => ({ name, goals: goals([20, 50], a, b) });
const bossEntry = (name, a, b) => ({ name, boss: true, goals: goals([1, 5], a, b) });
export const DEX = {
  slime: normal('슬라임', ['hp', 5], ['attack', 1]),
  acorn: normal('도토리', ['hp', 5], ['mp', 5]),
  mushroom: normal('포자 버섯', ['mp', 5], ['hp', 5]),
  goblin: normal('고블린', ['hp', 5], ['attack', 1]),
  boar: normal('멧돼지', ['hp', 5], ['hp', 10]),
  golem: normal('골렘', ['hp', 10], ['attack', 1]),
  skeletonKnight: normal('해골 기사', ['mp', 5], ['attack', 1]),
  poison_slime: normal('독 슬라임', ['mp', 5], ['mp', 5]),
  moss_goblin: normal('이끼 고블린', ['hp', 5], ['attack', 1]),
  kkurtan: bossEntry('꾸르탄', ['hp', 10], ['attack', 1]),
  mush: bossEntry('포자왕 버섯킹', ['mp', 10], ['attack', 1]),
  frost_slime: normal('서리 슬라임', ['mp', 5], ['hp', 5]),
  snow_charger: normal('돌진 눈사람', ['hp', 10], ['attack', 1]),
  golem_lord: bossEntry('심연의 골렘 로드', ['hp', 10], ['attack', 1]),
  frost_giant: bossEntry('빙결 거인', ['hp', 10], ['attack', 1]),
  anubis: bossEntry('태양신 아누비스', ['hp', 15], ['attack', 2]),
  abyssal_warden: bossEntry('심해 감시자', ['hp', 15], ['attack', 2]),
};
export const TITLES = [
  { id: 'meadow', name: '초원 청소부', color: '#3f9d46', hint: '슬라임·도토리 30마리', need: { kinds: ['slime', 'acorn'], count: 30 } },
  { id: 'forest', name: '숲의 개척자', color: '#2e7d74', hint: '독 슬라임·이끼 고블린 30마리', need: { kinds: ['poison_slime', 'moss_goblin'], count: 30 } },
  { id: 'kkurtan', name: '멧돼지 학살자', color: '#c0562c', hint: '꾸르탄 1회 처치', need: { kinds: ['kkurtan'], count: 1 } },
  { id: 'mush', name: '포자 정복자', color: '#8a4fd0', hint: '버섯킹 1회 처치', need: { kinds: ['mush'], count: 1 } },
  { id: 'golem', name: '용암 군주', color: '#d93a2b', hint: '골렘 로드 1회 처치', need: { kinds: ['golem_lord'], count: 1 } },
  { id: 'plus5', name: '+5의 전설', color: '#c98a00', hint: '장비 +5 강화', need: { flag: 'plus5' } },
  { id: 'angler', name: '강태공', color: '#1f7fb5', hint: '희귀 어종 낚기 또는 일반 어종 모두 낚기', need: { flag: 'angler' } },
  { id: 'guardian', name: '파티의 수호자', color: '#2a7fd4', hint: '파티 상태로 보스 처치 1회', need: { flag: 'partyboss' } },
  // 챌린지(하드) 최초 처치 칭호
  { id: 'hard-kkurtan', name: '둥지의 지배자', color: '#b3261e', hint: '[챌린지] 꾸르탄 처치', need: { flag: 'hard-kkurtan' } },
  { id: 'hard-mush', name: '맹독의 지배자', color: '#6a2fa8', hint: '[챌린지] 버섯킹 처치', need: { flag: 'hard-mush' } },
  { id: 'hard-golem', name: '화산의 지배자', color: '#a81f10', hint: '[챌린지] 골렘 로드 처치', need: { flag: 'hard-golem' } },
  { id: 'hard-giant', name: '서리 정복자', color: '#1f6fb0', hint: '[챌린지] 빙결 거인 처치', need: { flag: 'hard-giant' } },
  { id: 'hard-anubis', name: '태양 정복자', color: '#c98a00', hint: '[챌린지] 태양신 아누비스 처치', need: { flag: 'hard-anubis' } },
  { id: 'hard-warden', name: '심해 정복자', color: '#1d5fd1', hint: '[도전] 심해 감시자 처치', need: { flag: 'hard-warden' } },
];
export const ACHIEVEMENTS = [
  { id: 'first', name: '첫 사냥', need: { count: 1 }, gold: 50, shards: 5 },
  { id: 'hundred', name: '몬스터 100마리', need: { count: 100 }, gold: 150, shards: 15 },
  { id: 'fivehundred', name: '몬스터 500마리', need: { count: 500 }, gold: 500, shards: 50 },
  { id: 'meadow', name: '초원 30마리', need: { kinds: ['slime', 'acorn'], count: 30 }, gold: 100, shards: 10 },
  { id: 'goblins', name: '고블린 50마리', need: { kinds: ['goblin'], count: 50 }, gold: 150, shards: 15 },
  { id: 'forest', name: '어두운 숲 30마리', need: { kinds: ['poison_slime', 'moss_goblin'], count: 30 }, gold: 150, shards: 20 },
  { id: 'kkurtan1', name: '꾸르탄 첫 처치', need: { kinds: ['kkurtan'], count: 1 }, gold: 200, shards: 20 },
  { id: 'kkurtan5', name: '꾸르탄 5회', need: { kinds: ['kkurtan'], count: 5 }, gold: 500, shards: 50 },
  { id: 'mush1', name: '버섯킹 첫 처치', need: { kinds: ['mush'], count: 1 }, gold: 250, shards: 25 },
  { id: 'mush5', name: '버섯킹 5회', need: { kinds: ['mush'], count: 5 }, gold: 600, shards: 60 },
  { id: 'plus5', name: '장비 +5 달성', need: { flag: 'plus5' }, gold: 300, shards: 30 },
  { id: 'guardian', name: '파티로 보스 처치', need: { flag: 'partyboss' }, gold: 200, shards: 20 },
];
// 파티: 최대 인원, 초대 유효 시간. 같은 구역에 파티원이 있을 때 몬스터 처치 경험치에 처치자 +bonus, 다른 파티원 share.
export const PARTY = { max: 5, inviteMs: 20000, bonus: 0.2, share: 0.5 };
// MP: Q·E 만 쓴다. 평타·이동기는 무료. 초당 regen, 평타가 맞을 때마다 onHit 만큼(최대치 비율) 찬다.
export const MP = {
  // 초당 최대치 대비 회복. 마을 밖 전투 중에는 0, 공격·스킬·피격 뒤 restMs 가 지나야 rest.
  village: 0.1, rest: 0.02, restMs: 3500, villageHp: 0.1,
  weak: 0.65,   // MP 가 없을 때 마법·신성 평타의 피해 배율
  // skill·skill2 는 1레벨 값. 레벨이 오르면 최대치와 같은 비율로 는다. basic 은 평타 [1·2타, 3타]
  // onHit 은 평타가 적에게 맞았을 때 돌려받는 MP [1·2타, 3타]. 마법·신성은 basic 을 빼면 +2 / +3 이 남고, 전사·고블린은 평타가 무료라 그대로 남는다.
  // rest 가 직업에 있으면 비전투 회복에 그 값을 쓴다.
  0:  { max: 70,  perLevel: 4, skill: 15, skill2: 23, onHit: [2, 4], rest: 0.04 },   // 인간
  10: { max: 70,  perLevel: 4, skill: 15, skill2: 23 },   // 엘프
  4:  { max: 135, perLevel: 9, skill: 20, skill2: 29, basic: [2, 3], onHit: [4, 6] },   // 스켈레톤
  3:  { max: 70,  perLevel: 4, skill: 15, skill2: 23, onHit: [3, 5], rest: 0.04 },   // 용족 격투가
  2:  { max: 70,  perLevel: 4, skill: 16, skill2: 23, onHit: [2, 4], rest: 0.04 },   // 고블린
  11: { max: 135, perLevel: 8, skill: 28, skill2: 29, basic: [2, 3], onHit: [4, 6] },   // 슬라임 수녀
  12: { max: 120, perLevel: 8, skill: 28, skill2: 36, onHit: [2, 3], rest: 0.03 },      // 엘프 바드: 평타는 무료, 맞으면 조금 회복
};
export const mpFor = species => MP[species] ?? MP[0];          // 되팔 때는 산 값의 절반(버림)
export const sellPrice = item => Math.floor(item.price * SELL_RATE);
export const SHOP_RANGE = 40;          // NPC 와 거래할 수 있는 거리(px)
export const POTION_MAX = 99;
export const POTION_COOLDOWN_MS = 1000;
export const MP_POTION_COOLDOWN_MS = 2500;
// 상위 활·지팡이의 투사체 차이(없으면 combat.mjs SHOTS 그대로)
export const WEAPON_SHOT = {
  'elf-longbow': { speed: 0.56, range: 230, skillRange: 230 },
  'flame-staff': { speed: SPECIES.skeleton.projectileSpeed * 1.15, range: SPECIES.skeleton.range + 20, skillRange: SPECIES.skeleton.skill.range + 20, blast: SPECIES.skeleton.skill.blastRadius + 10 },
};

// 바닥에 떨어진 마정석 조각: 유지 시간, 사라지기 전 점멸 시간, 구역당 최대 개수
export const DROPS = { ttlMs: 30000, blinkMs: 5000, max: 60 };

// R 스킬(Lv.5 또는 스킬북). mp 는 1레벨 값(레벨이 오르면 최대치 비율로 는다), multiplier 는 공격력 배율.
export const SKILL_UNLOCK_LEVEL = 5;
export const RSKILL = {
  0:  { id: 'iron',   name: '철벽 회전격', icon: '🛡️', mp: 35, cooldownMs: 15000, multiplier: 2.4, radius: 58, knockback: 30, guardMs: 5000, guard: 0.25 },
  10: { id: 'rain',   name: '화살 비',     icon: '🌧️', mp: 35, cooldownMs: 16000, multiplier: 1.0, radius: 46, waves: 4, everyMs: 250, range: 170, forward: 100 },
  4:  { id: 'meteor', name: '메테오 낙하', icon: '☄️', mp: 60, cooldownMs: 20000, multiplier: 4.0, radius: 66, delayMs: 700, knockback: 26, range: 170, forward: 100 },
  2:  { id: 'quake',  name: '대지 강타',   icon: '🌋', mp: 35, cooldownMs: 16000, multiplier: 2.6, radius: 32, steps: [30, 68, 106], stunMs: 1500, knockback: 14 },
  // flatMp: 레벨이 올라도 소모량 그대로. 즉시 회복(heal·gain) 뒤 buffMs 동안 tickMs 마다 tickHeal·tickGain(최대치 비율). 자신의 MP 는 selfGain 배만.
  11: { id: 'angel',  name: '천사의 축복', icon: '👼', mp: 10, flatMp: true, cooldownMs: 24000, multiplier: 0,
    heal: 0.55, gain: 0.3, tickHeal: 0.10, tickGain: 0.06, tickMs: 1000, buffMs: 10000, selfGain: 0.5, range: 200 },
  // 무대 장판: tickMs 마다 음표 폭격(multiplier 배), 안의 파티원에게 buff
  12: { id: 'finale', name: '그랜드 피날레', icon: '🎼', mp: 45, cooldownMs: 20000, multiplier: 0.71, radius: 96,
    durationMs: 6000, tickMs: 1000, buff: { speed: 1.15, cooldownCut: 0.20, crit: 0.10 } },
};

// 선공 여부. 선공은 aggroRange 안에 들어오면 '!' 를 띄우고 chaseSpeed(px/ms)로 쫓아오며 leashRange 를 넘으면 돌아간다.
// 비선공(aggroRange 0)은 맞기 전에는 먼저 덤비지 않는다. 여기 없는 종류는 가까이(72px) 가야 덤빈다.
export const AGGRO = {
  acorn:        { aggroRange: 0 },
  slime:        { aggroRange: 0 },
  boar:         { aggroRange: 190, deaggroRange: 420, leashRange: 420, chaseSpeed: 0.075, alert: true },
  poison_slime: { aggroRange: 180, deaggroRange: 420, leashRange: 420, chaseSpeed: 0.055, alert: true },
  moss_goblin:  { aggroRange: 200, deaggroRange: 420, leashRange: 420, chaseSpeed: 0.068, alert: true },
  frost_slime:  { aggroRange: 190, deaggroRange: 420, leashRange: 420, chaseSpeed: 0.045, stopRange: 115, alert: true },
  snow_charger: { aggroRange: 200, deaggroRange: 420, leashRange: 420, chaseSpeed: 0.052, stopRange: 80, alert: true },
};
// 협동 연계: 같은 구역에 파티원이 둘 이상일 때만
export const LINKS = {
  burst: { damage: 1.25, radius: 8 },                 // 붙잡아 터뜨리기: 도발당한 적 + 지팡이 폭발
  opening: { elfCrit: 0.25, crit: 0.10 },             // 흔들린 틈: 기절·그로기 적 치명타 확률 +
  shatter: { bonus: 0.5 },                            // 얼음 깨기: 둔화 적 + 전사·고블린 3타
  mark: { arrows: 5, windowMs: 8000, markMs: 6000, damage: 1.1 },   // 바람 표식
  grace: { extendMs: 3000, mp: 0.05, everyMs: 1000 }, // 은총의 회피
  sameMs: 500,
};
// 완벽 회피: 보스전에서 need 번 이상이면 그 사람의 마정석 보상 +shards 비율
export const DODGE_BONUS = { need: 5, shards: 0.2 };

// 가방과 여관 창고 칸 수
export const BAG_SIZE = 24;
export const STORAGE_SIZE = 32;

// ZONE 5 보스 '빙결 거인'(열린 사냥터 보스: 파티 독점 없음). 거리 px, 시간 ms, 속도 px/ms.
export const FROST_GIANT = {
  hp: 32000, hpPerExtraPlayer: 16000, radius: 34,
  aggroRange: 150, targetTimeoutMs: 3000, speed: 0.035, stopRange: 46,
  firstDelayMs: 900, patternDelayMs: 1300, recoverMs: 500,
  order: ['charge', 'slam', 'prison', 'charge', 'slam', 'blizzard'],
  // 빙결 돌진: 벽·얼음 바위에 박으면 groggyMs 동안 그로기(받는 피해 1.5배 = 눈사람과 같은 규칙)
  charge: { windupMs: 1000, speed: 0.36, distance: 300, hitRadius: 30, damage: 205, knockback: 55, chill: 1, groggyMs: 2500, impactMs: 450 },
  // 서리 내려찍기: 원형 예고 뒤 얼음 장판. 밟으면(장판마다 한 번) 빙결 + 한기
  slam: { windupMs: 1100, impactMs: 600, reach: 120, radius: 80, damage: 155, iceMs: 6000, freezeMs: 1200, chill: 1 },
  // 얼음 감옥: 표식이 followMs 까지 따라오고 멈춘 뒤 갇힌다. 동료가 hits 번 때리면 깨지고, holdMs 면 저절로 풀린다
  prison: { windupMs: 1500, followMs: 900, radius: 26, hits: 5, holdMs: 4000, tickMs: 1000, tickRatio: 0.03, impactMs: 500 },
  // 눈보라: 모닥불 밖에서는 gainMs 마다 한기 1단계
  blizzard: { windupMs: 1200, stormMs: 3600, gainMs: 1400 },
  resetMs: 6000, respawnMs: 20 * 60 * 1000,
  reward: { xp: 5400, gold: 3400, shards: 88 },
  // 참여자마다 따로 받는 소모품(chance 확률로 qty 개)
  supplies: [{ item: 'hp-potion-percent', qty: 3, chance: 1 }, { item: 'food-ginger', qty: 1, chance: 0.5 }],
};
Object.assign(BOSS_LOOT, {
  'frost-giant-armor': { name: '빙결 거인의 서리 갑주', boss: 'giant', rarity: 'rare', slot: 'body', attack: 0, hp: 260, defense: 76,
    grow: { hp: [0, 20, 44, 72, 104, 142], defense: [0, 5, 11, 18, 27, 37] }, trait: '만년설 갑주 · 방어력과 체력 대폭 증가' },
  'frost-heart-ring': { name: '서리 심장 반지', boss: 'giant', rarity: 'legend', slot: 'ring', attack: 11, hp: 100, crit: 0.06,
    grow: { attack: [0, 1, 3, 5, 7, 10], hp: [0, 8, 18, 30, 44, 62] }, trait: '얼어붙은 심장 · 공격력과 치명타 확률·체력' },
});

// 사냥터 돌발 이벤트 (1) 야생 변이 개체: 일반 몬스터가 다시 나올 때 chance 확률로 우두머리가 된다.
export const VARIANT_MOB = { chance: 0.08, hp: 2.5, damage: 1.3, size: 1.25, xp: 2.5, gold: 2.5,
  radius: 16,      // 커진 몸에 맞춘 피격 반경(px)
  chestMult: 3,    // 희귀 보물상자(AFFIX.mob) 확률 배수
  // 처치한 사람에게 확정 지급하는 재료(구역별). 설원은 얼음 결정, 나머지는 금속 파편
  materials: { field: { metal: 3 }, dark: { metal: 4 }, volcano: { metal: 5 }, snow: { ice: 3 } } };
// 사냥터 돌발 이벤트 (2) 황금 보물 고블린: 접속자가 있을 때만 시계가 돈다. 때리면 도망만 친다.
export const GOBLIN = {
  intervalMs: [15 * 60000, 25 * 60000],
  lifeMs: 20000,          // 이 안에 못 잡으면 포탈로 도주
  leaveMs: 1500,          // 처치·도주 연출이 남는 시간
  zones: ['field', 'dark', 'volcano', 'snow'],
  speed: 0.046,           // px/ms (플레이어: 가로 0.078, 세로 0.044)
  wanderSpeed: 0.014,
  fearRange: 210,         // 이 안에 사람이 있으면 반대쪽으로 달아난다(px)
  appearGap: 90,          // 사람에게서 이만큼 떨어진 자리에 나타난다(px)
  size: 1.15, radius: 16,
  chestChance: 0.05,      // 보상 때 희귀 보물상자 추가 확률(기여자마다)
  // 구역별 체력과 기여자 1인당 보상
  zone: {
    field:   { hp: 360,   gold: 300,  shards: 8,  metal: 5 },
    dark:    { hp: 1600,  gold: 600,  shards: 15, metal: 7 },
    volcano: { hp: 4500,  gold: 1200, shards: 25, metal: 10 },
    snow:    { hp: 11000, gold: 2200, shards: 40, ice: 6 },
  },
};

// 희귀 랜덤 옵션 장비(affix.mjs). 확률은 처치 1회·보스 참여 1회당이며 0.5% 미만으로 둔다.
export const AFFIX = { mob: 0.0025, boss: 0.0045, critChance: 0.3,
  weapon: { attack: [1, 5], crit: [1, 3] }, armor: { hp: [5, 30], crit: [1, 2] },
  prefix: { snow: '설원의', volcano: '고대의', altar: '고대의', throne: '설원의', other: '명품' },
  zoneTier: { field: 1, boss: 2, dark: 2, mushroom: 2, volcano: 3, altar: 3, snow: 3, throne: 3, oasis: 3, canyon: 3, sphinx: 3, anubis: 3, abyssal_sanctum: 3 } };
// 인스턴스 id(aff.<바탕>.<난수>) → 바탕 장비 id
export const baseOf = id => typeof id === 'string' && id.startsWith('aff.') ? id.split('.')[1] : id;

// 대장간 재료. 얻는 곳: 장비 분해, 보스 처치(증표+파편, 빙결 거인은 결정), 설원 몬스터(가끔 결정)
export const MATERIALS = { metal: '금속 파편', ice: '얼음 결정', sunshard: '태양의 파편', seal: '파라오의 인장', abyssshard: '심해 파편', abysstablet: '해저 석판', sky_feather: '천공의 깃털' };
export const MATERIAL_SELL = { metal: 10, ice: 25, sunshard: 80, seal: 200, abyssshard: 120, abysstablet: 350 };   // 대장장이에게 파는 값(개당)
export const FORGE_DROPS = { boss: 3, snowIceChance: 0.08 };
// 확정 제작(천장): 그 보스의 증표를 모으면 원하는 전용 장비를 반드시 만든다
export const CRAFT = {
  rare:   { token: 5,  gold: 300,  shards: 40,  metal: 10 },
  legend: { token: 10, gold: 1000, shards: 100, metal: 20, ice: 5 },
};
// 상점 방어구도 강화하면 체력·방어력이 오른다(보스 장비의 grow 가 없는 방어구에 적용)
export const ARMOR_GROW = { hpPerLevel: 0.12, minHp: 4, defensePerLevel: 0.12, minDefense: 1 };

// 거래: 신청 유효 시간, 한 번에 올리는 칸 수, 이만큼(논리 px) 넘게 움직이면 취소
export const TRADE = {
  requestMs: 20000, slots: 8, moveTolerance: 3,
  reasons: { gold: '골드 부족', gone: '물건이 없어졌어요', owned: '이미 가진 장비', species: '그 직업이 못 쓰는 무기', level: '레벨 부족', stack: '물약 최대 개수 초과', bag: '가방이 가득' },
};
// 5직업 협동 기술. range: 동료와의 거리(논리 px), 직업 번호별 설정
export const COOP = {
  range: 100, cooldownMs: 18000, residualMs: 200,   // range: 기본 근접 거리(밧줄 낚시는 직업 설정의 range)
  0:  { kind: 'throw',  name: '동료 투척',     ms: 600,  distance: 120, radius: 54, multiplier: 2.4, knockback: 22 },
  2:  { kind: 'ride',   name: '업고 돌진',     ms: 800,  distance: 150, width: 30,  multiplier: 1.8, knockback: 26 },
  10: { kind: 'rope',   name: '밧줄 화살 낚시', ms: 500, range: 200,  beside: 22,    radius: 56, multiplier: 0.8, ticks: 3, everyMs: 250, rescue: true },
  11: { kind: 'bubble', name: '쫀득 젤리 방울', ms: 1500, tickMs: 300,  heal: 0.06, rescue: true, radius: 46, knockback: 24, multiplier: 0 },   // 터질 때 밀어내기만
  3:  { kind: 'resonance', name: '혈염 공명', ms: 600, range: 90, multiplier: 0 },   // 용폼에서만
  // 앙코르!: 바드는 ms 동안 공격·스킬 불가, 같은 구역 아군(파티원 또는 range 안)은 공격력·R 재사용 혜택
  12: { kind: 'encore', name: '앙코르!', ms: 3000, range: 180, buffMs: 5000, attack: 0.20, ultCut: 0.30, multiplier: 0 },
  4:  { kind: 'tether', name: '마력 공명선',   ms: 3500, tickMs: 500,   width: 16,  multiplier: 0.6, breakRange: 300, stunMs: 250 },
};

// 제작 전용 시그니처 장비: 상점·드랍에는 없고 대장간에서만 만든다. main: 품질 보정을 받는 주 스탯.
// species: 직업 전용 무기를 장착할 수 있는 직업 번호. cost.tokens: 보스 증표(bossLoot 와 같은 id).
const craftedWeapon = (name, kind, species, art, attack, extra) => ({ name, slot: 'mainhand', kind, species, art, attack, main: 'attack', tier: 3, crafted: 'weapon', ...extra });
export const CRAFT_ITEMS = {
  'kkur-boots': { name: '꾸르탄 가죽 장화', slot: 'boots', attack: 0, hp: 40, defense: 20, main: 'defense', tier: 3, crafted: 'gear',
    cost: { tokens: { kkurtan: 3 }, metal: 15, gold: 300 }, trait: '이동속도 +6% · 회피기 재사용 -0.4초' },
  'spore-ring': { name: '포자왕의 맹독 반지', slot: 'ring', attack: 10, hp: 0, defense: 0, main: 'attack', tier: 3, crafted: 'gear',
    grow: { attack: [0, 1, 2, 3, 5, 7] }, cost: { tokens: { mush: 3 }, metal: 25, gold: 500 }, trait: '공격 시 15% 확률로 독 피해 · 중독 면역' },
  'golem-pauldron': { name: '골렘 대지 견갑', slot: 'body', attack: 0, hp: 120, defense: 60, main: 'defense', tier: 3, crafted: 'gear',
    cost: { tokens: { golem: 3 }, metal: 35, gold: 800 }, trait: '최대 체력 +12% · 맞을 때 20% 확률로 2초 보호막' },
  'giant-heart': { name: '서리 거인의 심장', slot: 'necklace', attack: 10, hp: 0, defense: 0, crit: 0.08, main: 'attack', tier: 3, crafted: 'gear',
    grow: { attack: [0, 1, 2, 3, 5, 7] }, cost: { tokens: { giant: 3 }, ice: 20, gold: 1200 }, trait: '한기 축적 -30% · 둔화·빙결 적에게 피해 +12%' },
  'greatsword-frost': craftedWeapon('서리철벽 대검', 'greatsword', 0, 'greatsword', 43, { twoHanded: true,
    cost: { tokens: { giant: 2, golem: 2 }, metal: 30, ice: 15, gold: 1000 }, trait: '투지 충전 +20% · 도발 함성 지속 +1초' }),
  'longbow-frost': craftedWeapon('서리바람 장궁', 'longbow', 10, 'elf-longbow', 41, { style: 'bow',
    cost: { tokens: { giant: 2, mush: 2 }, metal: 30, ice: 15, gold: 1000 }, trait: '바람 걸음 강화 화살 +1발 · 치명타 피해 +12%' }),
  'ice-frost': craftedWeapon('혹한 결정 지팡이', 'ice', 4, 'flame-staff', 40, { style: 'staff',
    cost: { tokens: { giant: 2, mush: 2 }, metal: 30, ice: 15, gold: 1000 }, trait: 'Q 충전 속도 +20% · 3단 충전 추가 MP 절반' }),
  'mace-frost': craftedWeapon('거인의 빙결 망치', 'mace', 2, 'hammer_war', 41, { style: 'club',
    cost: { tokens: { giant: 2, golem: 2 }, metal: 30, ice: 15, gold: 1000 }, trait: '광분 지속 +1.5초 · 광분 중 공격력 +10%' }),
  'tome-frost': craftedWeapon('성스러운 빙결 성서', 'tome', 11, 'cross_gold', 32, { style: 'holy',
    cost: { tokens: { giant: 2, kkurtan: 2 }, metal: 30, ice: 15, gold: 1000 }, trait: '기도로 일으키기 1.5초 · 치유·축복 효과 +15%' }),
};
// 용족 건틀렛 4종(일반·희귀·영웅·전설). 품질·강화(+5)·각성석은 다른 제작 장비와 같다.
const claw = (name, tier, attack, extra) => ({ name, slot: 'mainhand', kind: 'claw', style: 'dragon_fighter', species: 3, attack, main: 'attack', tier, crafted: 'claw', ...extra });
export const CLAW_ITEMS = {
  'claw-iron': claw('무쇠 발톱 (일반)', 1, 8, { cost: { tokens: {}, metal: 10, gold: 200 }, trait: '가볍고 단단한 무쇠 건틀렛' }),
  'claw-obsidian': claw('흑요석 발톱 (희귀)', 2, 18, { crit: 0.05, cost: { tokens: { kkurtan: 3 }, metal: 20, gold: 600 }, trait: '치명타 확률 +5%' }),
  'claw-molten': claw('용암 발톱 (영웅)', 3, 30, { hp: 40, cost: { tokens: { golem: 2, mush: 2 }, metal: 30, gold: 1000 }, trait: '최대 체력 +40' }),
  'claw-frost': claw('서리 발톱 건틀렛 (영웅)', 3, 37, { hp: 50, crit: 0.04, cost: { tokens: { giant: 2, mush: 2 }, metal: 30, ice: 15, gold: 1000 }, trait: '빙결 거인 재료 · 치명타 +4% · 최대 체력 +50' }),
  'claw-inferno': claw('화룡의 발톱 (전설)', 3, 43, { hp: 60, crit: 0.06, cost: { tokens: { giant: 2, golem: 2 }, metal: 30, ice: 15, gold: 1500 }, trait: '치명타 +6% · 최대 체력 +60' }),
};
// 대장간이 만드는 것 전부
// 엘프 바드의 서리 악기(영웅). 비용은 다른 직업의 서리 무기와 같다.
Object.assign(CRAFT_ITEMS, {
  'lute-frost': craftedWeapon('서리 선율 기타', 'lute', 12, undefined, 35, { style: 'bard',
    cost: { tokens: { giant: 2, mush: 2 }, metal: 30, ice: 15, gold: 1000 }, trait: '치명타 피해 +12% · 서리 음표' }),
  'harp-frost': craftedWeapon('서리 결정 하프', 'harp', 12, undefined, 33, { style: 'bard',
    cost: { tokens: { giant: 2, kkurtan: 2 }, metal: 30, ice: 15, gold: 1000 }, trait: '파티 버프 지속 +1초 · 서리 음표' }),
});
// 태양의 사막 세트(최고 티어). 증표는 아누비스, 재료는 태양의 파편·파라오의 인장. 금빛 전용 그림·이펙트.
const sunCost = { tokens: { anubis: 3 }, sunshard: 9, seal: 2, gold: 3000 };
export const SUN_ITEMS = {
  'greatsword-sun': craftedWeapon('태양왕의 대검', 'greatsword', 0, 'greatsword', 58, { twoHanded: true, tier: 4, cost: sunCost, trait: '투지 충전 +35% · 도발 함성 +1.5초' }),
  'longbow-sun': craftedWeapon('태양빛 장궁', 'longbow', 10, 'elf-longbow', 56, { style: 'bow', tier: 4, cost: sunCost, trait: '바람 걸음 화살 +2발 · 치명타 피해 +18%' }),
  'ice-sun': craftedWeapon('태양핵 지팡이', 'ice', 4, 'flame-staff', 54, { style: 'staff', tier: 4, cost: sunCost, trait: 'Q 충전 속도 +30% · 3단 추가 MP -60%' }),
  'mace-sun': craftedWeapon('태양 분쇄 망치', 'mace', 2, 'hammer_war', 56, { style: 'club', tier: 4, cost: sunCost, trait: '광분 +2초 · 광분 중 공격력 +15%' }),
  'tome-sun': craftedWeapon('태양의 성서', 'tome', 11, 'cross_gold', 44, { style: 'holy', tier: 4, cost: sunCost, trait: '기도 시전 1.2초 · 치유·축복 +22%' }),
  'lute-sun': craftedWeapon('태양의 기타', 'lute', 12, undefined, 47, { style: 'bard', tier: 4, cost: sunCost, trait: '치명타 피해 +18% · 금빛 음표' }),
  'harp-sun': craftedWeapon('태양의 하프', 'harp', 12, undefined, 44, { style: 'bard', tier: 4, cost: sunCost, trait: '파티 버프 지속 +1.5초 · 금빛 음표' }),
  'claw-sun': claw('태양 발톱 (신화)', 4, 59, { hp: 80, crit: 0.08, cost: sunCost, trait: '치명타 +8% · 최대 체력 +80 · 치명타 피해 +18%' }),
  'sun-armor': { name: '태양의 흉갑', slot: 'body', attack: 0, hp: 220, defense: 90, main: 'defense', tier: 4, crafted: 'gear',
    cost: { tokens: { anubis: 2 }, sunshard: 8, seal: 1, gold: 2500 }, trait: '최대 체력 +15% · 맞으면 25% 확률로 2초 보호막' },
  'sun-crown': { name: '파라오의 왕관', slot: 'head', attack: 8, hp: 90, defense: 30, crit: 0.05, main: 'defense', tier: 4, crafted: 'gear',
    cost: { tokens: { anubis: 2 }, sunshard: 6, seal: 1, gold: 2000 }, trait: '회피기 재사용 -0.5초 · 이동속도 +5%' },
};
// 6단계 심해 장비: 태양(5단계) 장비 수치에 statMult 만 곱한다(치명타·고유 효과는 같다). 그림은 artFrom 단계 것을 빌린다.
export const ABYSS_TIER = { tier: 5, statMult: 1.2,
  cost: { weapon: { tokens: { warden: 3 }, abyssshard: 18, abysstablet: 3, gold: 6000 },
    'sun-armor': { tokens: { warden: 2 }, abyssshard: 14, abysstablet: 2, gold: 5000 }, 'sun-crown': { tokens: { warden: 2 }, abyssshard: 12, abysstablet: 2, gold: 4000 } } };
export const abyssId = id => id.startsWith('sun-') ? id.replace('sun-', 'abyss-') : id.replace(/-sun$/, '-abyss');
const ABYSS_NAMES = { 'greatsword-sun': '심해왕의 대검', 'longbow-sun': '해류 장궁', 'ice-sun': '심연핵 지팡이', 'mace-sun': '해구 분쇄 망치', 'tome-sun': '심해의 성서',
  'lute-sun': '심해의 기타', 'harp-sun': '심해의 하프', 'claw-sun': '심해 발톱 (신화)', 'sun-armor': '심해의 흉갑', 'sun-crown': '감시자의 관' };
const boosted = v => Math.round((v ?? 0) * ABYSS_TIER.statMult);
// 전용 그림이 없는 것만 빌려 쓸 그림(나머지는 태양 장비의 art 를 그대로 물려받는다)
const ABYSS_ART = { 'lute-sun': 'lute-t3', 'harp-sun': 'harp-t3', 'claw-sun': 'claw-sun' };
export const ABYSS_ITEMS = Object.fromEntries(Object.entries(SUN_ITEMS).map(([id, i]) => [abyssId(id), { ...i, name: ABYSS_NAMES[id], tier: ABYSS_TIER.tier, ...(ABYSS_ART[id] && { art: ABYSS_ART[id] }),
  attack: boosted(i.attack), ...(i.hp && { hp: boosted(i.hp) }), ...(i.defense && { defense: boosted(i.defense) }),
  cost: ABYSS_TIER.cost[id] ?? ABYSS_TIER.cost.weapon }]));
// 세트 효과: 착용한 태양·심해 장비 수에 따른 추가 능력치
export const SUN_SET = { 2: { hp: 100 }, 3: { hp: 100, attack: 10, crit: 0.05 } };
// 사막·심해 방어구/장신구(대장간 제작, 보스 증표 + 보스 재료 + 금속 파편 + 골드). 사막 갑옷은 기존 '태양의 흉갑'을 쓴다.
// 모두 위 세트 효과의 부위 수에 포함된다.
const zoneGear = (name, slot, tier, stats, cost, main, trait) => ({ name, slot, attack: 0, hp: 0, defense: 0, ...stats, main, tier, crafted: 'gear', cost, trait });
const RING_UP = [0, 1, 2, 3, 5, 7], NECK_UP = [0, 10, 22, 36, 52, 72];
const SET_TRAIT = '태양·심해 장비 2부위부터 세트 효과';
const desertCost = { tokens: { anubis: 1 }, sunshard: 5, seal: 1, metal: 20, gold: 1500 };
const deepCost = { tokens: { warden: 1 }, abyssshard: 10, abysstablet: 1, metal: 30, gold: 3000 };
export const DESERT_GEAR = {
  'anubis-hood':     zoneGear('아누비스의 두건', 'head', 4, { hp: 150, defense: 22, crit: 0.04 }, desertCost, 'defense', SET_TRAIT),
  'sandstorm-ring':  { ...zoneGear('모래폭풍 반지', 'ring', 4, { attack: 14, crit: 0.07 }, desertCost, 'attack', SET_TRAIT), grow: { attack: RING_UP } },
  'sandstorm-boots': zoneGear('모래바람 장화', 'boots', 4, { hp: 130, defense: 30, crit: 0.03 }, desertCost, 'defense', '이동속도 +8% · 회피기 재사용 -0.6초 · ' + SET_TRAIT),
  'oasis-necklace':  { ...zoneGear('오아시스 목걸이', 'necklace', 4, { attack: 6, hp: 120, mp: 40, skillPower: 0.08 }, desertCost, 'attack', SET_TRAIT), grow: { hp: NECK_UP } },
};
export const DEEP_GEAR = {
  'tide-crown':      zoneGear('심해의 면류관', 'head', 5, { attack: 8, hp: 170, defense: 28, crit: 0.07 }, deepCost, 'defense', SET_TRAIT),
  'tide-boots':      zoneGear('해류 장화', 'boots', 5, { hp: 160, defense: 38, crit: 0.05 }, deepCost, 'defense', '이동속도 +10% · 회피기 재사용 -0.7초 · ' + SET_TRAIT),
  'coral-plate':     zoneGear('산호 판금갑옷', 'body', 5, { hp: 360, defense: 90 }, { ...deepCost, abyssshard: 12, gold: 4000 }, 'defense', SET_TRAIT),
  'tide-ring':       { ...zoneGear('조류의 반지', 'ring', 5, { attack: 17, crit: 0.08 }, deepCost, 'attack', SET_TRAIT), grow: { attack: RING_UP } },
  'pearl-necklace':  { ...zoneGear('발광 진주 목걸이', 'necklace', 5, { attack: 7, hp: 145, mp: 48, skillPower: 0.1 }, deepCost, 'attack', SET_TRAIT), grow: { hp: NECK_UP } },
};
// 사냥터 몬스터의 장비·제작 재료 드롭(처치 1회당). 이미 가진 장비는 다시 나오지 않는다.
const commonDrop = { chance: 0.02, items: Object.keys(COMMON_GEAR) };
const desertDrop = { chance: 0.004, items: Object.keys(DESERT_GEAR), material: { id: 'sunshard', chance: 0.04 } };
export const GEAR_DROPS = {
  field: commonDrop, dark: commonDrop, volcano: commonDrop, snow: commonDrop,
  oasis: desertDrop, canyon: desertDrop, sphinx: desertDrop,
  abyssal_sanctum: { chance: 0.004, items: Object.keys(DEEP_GEAR), material: { id: 'abyssshard', chance: 0.04 } },
};
export const SMITH_ITEMS = { ...CRAFT_ITEMS, ...CLAW_ITEMS, ...SUN_ITEMS, ...ABYSS_ITEMS, ...DESERT_GEAR, ...DEEP_GEAR };
// 제작 품질(실패는 없다). 위에서부터 확률을 차례로 본다. bonus: 주 스탯 비율
export const QUALITY = {
  master: { label: '명품', chance: 0.05, bonus: 0.2 },
  fine:   { label: '상급', chance: 0.25, bonus: 0.1 },
  normal: { label: '일반', chance: 0.70, bonus: 0 },
};
// 착용했을 때의 고유 효과(서버 판정). 장비창 '스킬 해금' 안내도 이 표를 읽는다.
Object.assign(GEAR_SKILLS, {
  'kkur-boots':       { name: '멧돼지 발놀림', text: '이동속도 +6% · 회피기 재사용 -0.4초', move: 1.06, dashCut: 400 },
  'spore-ring':       { name: '맹독 가시', text: '공격 시 15% 확률로 3초 독 피해 · 중독 면역', toxic: { chance: 0.15, ticks: 3, everyMs: 1000, ratio: 0.2 }, poisonImmune: true },
  'golem-pauldron':   { name: '대지의 보호막', text: '최대 체력 +12% · 맞으면 20% 확률로 2초 보호막', hpPct: 0.12, barrier: { chance: 0.2, ms: 2000, ratio: 0.15 } },
  'giant-heart':      { name: '얼어붙은 고동', text: '한기 축적 -30% · 둔화·빙결 적에게 피해 +12%', chillCut: 0.3, vsSlow: 1.12 },
  'greatsword-frost': { name: '서리철벽', text: '투지 충전 +20% · 도발 함성 +1초', furyRate: 1.2, tauntMs: 1000 },
  'longbow-frost':    { name: '서리바람', text: '바람 걸음 화살 +1발 · 치명타 피해 +12%', arrows: 1, critDmg: 0.12 },
  'ice-frost':        { name: '혹한 결정', text: 'Q 충전 속도 +20% · 3단 추가 MP 절반', chargeRate: 1.2, tierMpCut: 0.5 },
  'mace-frost':       { name: '거인의 분노', text: '광분 +1.5초 · 광분 중 공격력 +10%', frenzyMs: 1500, frenzyAtk: 0.1 },
  'tome-frost':       { name: '빙결의 기도', text: '기도 시전 1.5초 · 치유·축복 +15%', reviveMs: 1500, healBoost: 1.15 },
});

Object.assign(GEAR_SKILLS, {
  'greatsword-sun': { name: '태양왕의 위엄', text: '투지 충전 +35% · 도발 함성 +1.5초', furyRate: 1.35, tauntMs: 1500 },
  'longbow-sun':    { name: '태양살', text: '바람 걸음 화살 +2발 · 치명타 피해 +18%', arrows: 2, critDmg: 0.18 },
  'ice-sun':        { name: '태양핵', text: 'Q 충전 속도 +30% · 3단 추가 MP -60%', chargeRate: 1.3, tierMpCut: 0.6 },
  'mace-sun':       { name: '태양의 광분', text: '광분 +2초 · 광분 중 공격력 +15%', frenzyMs: 2000, frenzyAtk: 0.15 },
  'tome-sun':       { name: '태양의 축복', text: '기도 시전 1.2초 · 치유·축복 +22%', reviveMs: 1200, healBoost: 1.22 },
  'claw-sun':       { name: '태양의 발톱', text: '치명타 피해 +18%', critDmg: 0.18 },
  'lute-frost':     { name: '서리 선율', text: '치명타 피해 +12%', critDmg: 0.12 },
  'harp-frost':     { name: '서리 자장가', text: '파티 버프 지속 +1초', songMs: 1000 },
  'lute-sun':       { name: '태양의 선율', text: '치명타 피해 +18%', critDmg: 0.18 },
  'harp-sun':       { name: '태양의 성가', text: '파티 버프 지속 +1.5초', songMs: 1500 },
  'sun-armor':      { name: '태양의 가호', text: '최대 체력 +15% · 맞으면 25% 확률로 2초 보호막', hpPct: 0.15, barrier: { chance: 0.25, ms: 2000, ratio: 0.18 } },
  'sun-crown':      { name: '파라오의 질주', text: '회피기 재사용 -0.5초 · 이동속도 +5%', move: 1.05, dashCut: 500 },
});
// 상위 신발. 이동속도·회피 재사용은 착용한 것 중 가장 큰 값 하나만 적용한다
Object.assign(GEAR_SKILLS, {
  'sandstorm-boots': { name: '모래바람 걸음', text: '이동속도 +8% · 회피기 재사용 -0.6초', move: 1.08, dashCut: 600 },
  'tide-boots':      { name: '해류의 발놀림', text: '이동속도 +10% · 회피기 재사용 -0.7초', move: 1.10, dashCut: 700 },
  'sky-boots':       { name: '구름걸음', text: '이동속도 +10% · 회피기 재사용 -0.7초', move: 1.10, dashCut: 700 },
});
// 심해 장비의 고유 효과는 같은 자리의 태양 장비와 같다
for (const id of Object.keys(SUN_ITEMS)) if (GEAR_SKILLS[id]) GEAR_SKILLS[abyssId(id)] = GEAR_SKILLS[id];

// 보스 챌린지(하드) 모드. 일반을 1번 이상 잡은 사람만 원정 포탈에서 고를 수 있다.
export const CHALLENGE = {
  hp: 5.5,          // 보스 체력(1명 기준)
  partyHp: 6.5,     // 인원이 늘 때마다 더하는 체력
  damage: 2.6,      // 보스 공격(패턴·장판·중독·화상·소환수)
  windup: 0.85,     // 장판 예고 시간(피할 틈은 남긴다)
  cooldown: 0.72,   // 패턴 사이 대기·소환수 공격 간격(28% 단축)
  reward: { xp: 2.5, gold: 3, shards: 3 },
  tokens: 4,        // 보스 증표 개수
  gemChance: 0.75,  // 각성석
  loot: 2.5,        // 보스 전용 장비(희귀·전설·변형) 확률 배율
  affix: 3,         // 랜덤 옵션 장비 확률 배율
  supplies: 2,      // 소모품 수량 배율
  // 광폭화: 전투 시작 뒤 afterMs 안에 못 잡으면 공격이 damage 배 더 세진다
  berserk: { damage: 2, afterMs: { boss: 150000, mushroom: 210000, altar: 300000, throne: 360000, anubis: 420000 } },
  // 2페이즈 추가 기믹·광역 강화. [보스 수치 경로, 'set' | 'mul' | 'add', 값]
  extra: {
    boss: [['enrage.at', 'set', 0.65], ['enrage.adds.waves', 'set', [0.65, 0.45, 0.25]], ['enrage.adds.cap', 'add', 2], ['enrage.leap.radius', 'mul', 1.15], ['enrage.spikes.halfWidth', 'mul', 1.3]],
    mushroom: [['enrage.at', 'set', 0.65], ['enrage.adds.waves', 'set', [0.65, 0.45, 0.25]], ['enrage.adds.cap', 'add', 2], ['ring.outer', 'mul', 1.15], ['pool.radius', 'mul', 1.2]],
    altar: [['enrage.at', 'set', 0.65], ['summon.every', 'set', 2], ['summon.cap', 'add', 2], ['core.width', 'mul', 1.3], ['burn.ticks', 'add', 2]],
    throne: [['slam.radius', 'mul', 1.15], ['slam.iceMs', 'mul', 1.5], ['blizzard.stormMs', 'mul', 1.3]],
    anubis: [['summon.extra', 'add', 2], ['thrust.halfWidth', 'mul', 1.3], ['beam.radius', 'mul', 1.2], ['roar.radius', 'mul', 1.15]],
  },
  // 보스방 구역 → 원정 포탈 목적지, 도감의 처치 이름, 칭호 표시
  bosses: {
    boss: { dest: 'kkurtan', kind: 'kkurtan', flag: 'hard-kkurtan' },
    mushroom: { dest: 'mush', kind: 'mush', flag: 'hard-mush' },
    altar: { dest: 'golem', kind: 'golem_lord', flag: 'hard-golem' },
    throne: { dest: 'giant', kind: 'frost_giant', flag: 'hard-giant' },
    anubis: { kind: 'anubis', flag: 'hard-anubis' },   // 원정 포탈 없음: 신전 안에서 전투 시작 전에 고른다
  },
};
// 명예의 전당: 보스·난이도마다 보여 주는 최단 클리어 기록 수
// wallTop: 큰 게시판 순위 수, rotateMs: 면 넘김, newMs: NEW 리본을 다는 기간
export const FAME = { top: 5, wallTop: 3, rotateMs: 6000, newMs: 24 * 60 * 60 * 1000, wallPortraitTop: 1 };

// 장비 각성석: 착용 장비마다 1칸. 같은 각성석을 여러 칸에 끼워도 효과는 maxSame 번까지만 더한다.
export const GEMS = {
  'gem-vamp':  { name: '흡혈의 각성석', short: '흡혈', color: '#e0455a', vamp: 0.015, description: '공격이 맞으면 최대 HP의 1.5%를 회복한다(0.5초에 한 번).' },
  'gem-swift': { name: '신속의 각성석', short: '신속', color: '#35b6e8', moveSpeed: 0.06, dashCd: 0.12, description: '이동 속도 +6%, 회피기 재사용 대기 -12%.' },
  'gem-ruin':  { name: '파괴의 각성석', short: '파괴', color: '#f08a24', crit: 0.05, critDmg: 0.18, description: '치명타 확률 +5%, 치명타 피해 +18%.' },
  // 아누비스만 떨어뜨리는 각성석
  'gem-sun':   { name: '태양의 각성석', short: '태양', color: '#ffc43d', boss: 'anubis', crit: 0.04, critDmg: 0.10, hpPct: 0.06, description: '최대 HP +6%, 치명타 확률 +4%, 치명타 피해 +10%.' },
  // 심해 신전 도전에서만 얻는 상위 각성석
  'gem-abyss': { name: '심해의 각성석', short: '심해', color: '#2f7bff', boss: 'abyssal-hard', crit: 0.05, critDmg: 0.14, hpPct: 0.08, description: '최대 HP +8%, 치명타 확률 +5%, 치명타 피해 +14%.' },
  // skillCd: Q·E·R 재사용 대기 감소, mpBoost: MP 자연 회복·평타 회수량 증가(물약 제외)
  'gem-arcane': { name: '비전의 각성석', short: '비전', color: '#8a63e8', skillCd: 0.08, mpBoost: 0.15, description: '스킬(Q·E·R) 재사용 대기 -8%, MP 회복량 +15%.' },
  // coopCd: 협동 기술(G) 재사용 대기 감소, linkDmg: 협동 기술 피해와 협동 연계가 붙은 타격의 피해 증가
  'gem-link':  { name: '연계의 각성석', short: '연계', color: '#2fc4a8', coopCd: 0.20, linkDmg: 0.10, description: '협동 기술(G) 재사용 대기 -20%, 협동 연계 피해 +10%.' },
  'gem-ward':  { name: '수호의 각성석', short: '수호', color: '#4fb05a', hpPct: 0.10, guard: 0.05, description: '최대 HP +10%, 받는 피해 -5%.' },
};
export const GEM = {
  socketCost: 100, extractCost: 100, maxSame: 1, vampCdMs: 500,
  bossChance: 0.25,                                                  // 보스 처치 참여자마다(챌린지는 CHALLENGE.gemChance)
  salvageChance: { legend: 0.15, rare: 0.08, crafted: 0.10, other: 0.02 },   // 장비 1개 분해마다
};
// 물약과 같은 겹침 물건이라 가방·창고·거래·선물을 그대로 쓴다
for (const [id, g] of Object.entries(GEMS)) ITEMS[id] = { name: g.name, gem: true, color: g.color, description: g.description };

// 직업별 핵심 특성 2택 1. 마을(여관 포함)에서만 무료로 바꾼다. 키는 종족 번호.
export const TRAITS = {
  3: [
    { id: 'dk-clawfury', name: '용조 난무', text: '인간폼: 평타 속도 +15% · 평타·E 피해 +15% · 3타에 출혈', clawDmg: 0.15, clawHaste: 0.15, bleed: 0.12 },
    { id: 'dk-wyrmheart', name: '화룡의 심장', text: '변신 +5초 · 브레스 피해 +20%·범위 +15% · 공명 효율 +50%', formMs: 5000, breathDmg: 0.2, breathRange: 0.15, resonance: 0.5 },
  ],
  0: [
    { id: 'human-bulwark', name: '철벽 수호', text: '받는 피해 -10%, 도발 함성 범위 +16', guard: 0.10, tauntRadius: 16 },
    { id: 'human-berserk', name: '반격 광전사', text: '투지 50 이상이면 공격력 +15%, 평타 속도 +10%', furyAt: 50, furyAtk: 0.15, furyHaste: 0.10 },
  ],
  10: [
    { id: 'elf-gale', name: '질풍 연사', text: '바람 걸음 1.5초 → 2.5초, 이동 속도 +5%', windowMs: 1000, moveSpeed: 0.05 },
    { id: 'elf-sniper', name: '정밀 저격', text: '적이 100px 이상이면 화살 피해 +18%, 치명타 +6%', sniperRange: 100, sniperDmg: 0.18, sniperCrit: 0.06 },
  ],
  4: [
    { id: 'skeleton-overload', name: '비전 과부하', text: '충전 2·3단 피해 +15%, 충전 속도 +15%', chargeDmg: 0.15, chargeRate: 0.15 },
    { id: 'skeleton-cycle', name: '마력 순환', text: '스킬 MP 소모 -20%, 서리 장판 대기 -1.5초', mpCut: 0.20, frostCdMs: 1500 },
  ],
  2: [
    { id: 'goblin-rampage', name: '광폭화 유지', text: '광분 +2초, 광분 중 준 피해의 2% 흡혈', frenzyMs: 2000, frenzyLeech: 0.02 },
    { id: 'goblin-quake', name: '대지 분쇄', text: '3타·E 기절 +0.3초(E는 0.3초 기절), 기절한 적에게 피해 +20%', stunMs: 300, stunnedDmg: 0.20 },
  ],
  12: [
    { id: 'bard-soloist', name: '솔로이스트', text: '평타·기타 Q 음표 피해 +15%, 치명타 확률 +5%', noteDmg: 0.15, crit: 0.05 },
    { id: 'bard-conductor', name: '지휘자', text: '하프 Q·R·앙코르 파티 버프 +2초, E 아군 MP 회복 +5%', buffMs: 2000, mpShare: 0.05 },
  ],
  11: [
    { id: 'nun-saint', name: '자애의 성녀', text: '치유·축복 +20%, 일으킨 대상 3초 무적', healRate: 0.20, reviveInvulnMs: 3000 },
    { id: 'nun-judge', name: '심판의 수녀', text: '평타·E 피해 +35%, E가 맞으면 주변 아군 5% 회복', strikeDmg: 0.35, waveHeal: 0.05 },
  ],
};

export const CAMP = { radius: 60, regen: 0.08, dwellMs: 20000, buffMs: 20 * 60000, xp: 0.10, gold: 0.10, cozyCount: 2 };
export const DUEL = { DAMAGE_SCALE: 0.45, countdownMs: 3000, limitMs: 90000, requestMs: 15000 };

// ── Lv.99 이후: 2차 각성 · 선택형 환생 ──────────────────
export const LEVEL_CAP = 99;
// 직업 공통 패시브(2택 1). 무기가 아니라 직업 동작에 걸려 어떤 무기를 들어도 유지된다
//  finisherDmg 3타 마무리 피해 / skillDmg 스킬 피해 / dealtDmg 모든 피해 / lifesteal 준 피해 흡혈(최대 HP 비율)
//  formAtk 변신 중 공격력 / humanAtk·humanGuard 인간형일 때 / moveShield 이동기 후 보호막(최대 HP 비율)
//  pierceArrows 기본 화살 관통 / projRange 투사체 사거리(px)
export const AWAKEN = {
  level: 99, zone: 'shore', changeCost: 150000,
  options: {
    0: [
      { id: 'war-berserker', name: '광전사', text: '삼연격 마무리(3타) 피해 +25%', finisherDmg: 0.25 },
      { id: 'war-guardian', name: '수호자', text: '이동기(대시) 후 2.5초 동안 최대 HP 12% 보호막', moveShield: 0.12, moveShieldMs: 2500 },
    ],
    10: [
      { id: 'elf-deadeye', name: '저격수', text: '화살 사거리 +60, 치명타 +5%, 치명타 피해 +30%', projRange: 60, crit: 0.05, critDmg: 0.3 },
      { id: 'elf-volley', name: '연사수', text: '기본 화살이 적을 관통, 사거리 +20', pierceArrows: 1, projRange: 20 },
    ],
    3: [
      { id: 'dk-inferno', name: '겁화의 용', text: '변신 중 공격력 +12%', formAtk: 0.12 },
      { id: 'dk-scale', name: '용린 무인', text: '인간형일 때 공격력 +10%, 받는 피해 -8%', humanAtk: 0.10, humanGuard: 0.08 },
    ],
    12: [
      { id: 'bard-maestro', name: '지원가', text: '파티 버프 +3초, E 아군 MP 회복 +3%', buffMs: 3000, mpShare: 0.03 },
      { id: 'bard-warsong', name: '전투 악사', text: '내가 주는 음파 피해 +12%', dealtDmg: 0.12 },
    ],
    4: [
      { id: 'mage-destroyer', name: '파괴 술사', text: '스킬 피해 +12%', skillDmg: 0.12 },
      { id: 'mage-sage', name: '마력 현자', text: '스킬 MP 소모 -15%, MP 회복 +25%', mpCut: 0.15, mpBoost: 0.25 },
    ],
    2: [
      { id: 'goblin-reaver', name: '약탈자', text: '3타 피해 +12%, 준 피해로 흡혈(타격당 최대 HP 1%)', finisherDmg: 0.12, lifesteal: 0.01 },
      { id: 'goblin-warlord', name: '파쇄 대장', text: '최대 HP +12%, 받는 피해 -4%', hpPct: 0.12, guard: 0.04 },
    ],
    11: [
      { id: 'nun-bishop', name: '대사제', text: '치유·축복 +15%', healRate: 0.15 },
      { id: 'nun-inquisitor', name: '이단 심문관', text: '내가 주는 피해 +18%', dealtDmg: 0.18 },
    ],
  },
};
// 환생: 레벨만 1 로. 경험치 보너스는 환생 횟수별, 전투 보너스는 공격력·최대 HP 만(콜로세움 제외)
export const REBIRTH = { level: 99, max: 3, xpBonus: [0.30, 0.40, 0.50], statPerRebirth: 0.02 };

// ── 태양의 사막(5단계) ──────────────────────────────
export const DESERT_MOBS = {
  mummy:      { hp: 6200, damage: 165, speed: 0.040, respawnMs: 15000, xp: 520, gold: 260, windupMs: 620, intervalMs: 2100, shards: 8, range: 110 },
  scorpion:   { hp: 5600, damage: 155, speed: 0.036, respawnMs: 15000, xp: 500, gold: 250, windupMs: 680, intervalMs: 2000, shards: 8, range: 150 },
  sandworm:   { hp: 7200, damage: 210, speed: 0.030, respawnMs: 17000, xp: 620, gold: 300, windupMs: 900, intervalMs: 2800, shards: 9, range: 170 },
  sand_golem: { hp: 9800, damage: 215, speed: 0.024, respawnMs: 20000, xp: 720, gold: 340, windupMs: 950, intervalMs: 2600, shards: 10, range: 66 },
};
export const DESERT_ATTACKS = {
  // 미라: 직선 돌진 뒤 붕대 속박
  mummy: { halfWidth: 14, dash: 96, speed: 0.3, hitRadius: 18, rootMs: 1100 },
  // 스콜피온: 독침 투사체와 꼬리 찍기(부채꼴)를 번갈아
  scorpion: { halfWidth: 9, boltSpeed: 0.19, boltRange: 190, hitRadius: 12, tailRange: 70, tailAngle: 55, tailDamage: 1.3 },
  // 샌드웜: 잠수해서 발밑 예고 뒤 솟구친다
  sandworm: { radius: 36, damage: 1 },
  // 모래골렘: 내려찍기 두 번마다 한 번 방어 태세
  sand_golem: { radius: 74, guardMs: 3000, guardTaken: 0.4 },
};
export const DESERT_AGGRO = {
  mummy:      { aggroRange: 170, deaggroRange: 380, leashRange: 380, chaseSpeed: 0.055, stopRange: 60, alert: true },
  scorpion:   { aggroRange: 180, deaggroRange: 380, leashRange: 380, chaseSpeed: 0.048, stopRange: 100, alert: true },
  sandworm:   { aggroRange: 180, deaggroRange: 380, leashRange: 380, chaseSpeed: 0.034, stopRange: 130, alert: true },
  sand_golem: { aggroRange: 150, deaggroRange: 340, leashRange: 340, chaseSpeed: 0.034, stopRange: 46, alert: true },
};
export const DESERT = {
  need: 'frost_giant', partyMin: 2, guardKills: 6, relicRange: 42,
  storm: { periodMs: 16000, warnMs: 3000, stormMs: 6000, tickMs: 1000, ratio: 0.05, slow: 0.55, cover: 46 },
  quiz: { count: 3, range: 110, cooldownMs: 2500 },
  // 스핑크스의 저주: 스택당 깎이는 비율(치명타는 %p)
  curse: { max: 5, hp: 0.07, move: 0.04, damage: 0.06, crit: 0.04 },
};
export const ANUBIS = {
  hp: 140000, hpPerExtraPlayer: 60000, partyBase: 2, radius: 30,
  aggroRange: 200, targetTimeoutMs: 3000, speed: 0.04, stopRange: 70,
  firstDelayMs: 1500, patternDelayMs: 1100, recoverMs: 500, resetMs: 8000, respawnMs: 20 * 60 * 1000,
  order: ['melee', 'wave', 'thrust', 'teleport', 'summon', 'melee', 'beam', 'roar', 'brand', 'storm'],
  // 무적 단계에서 쓰는 가벼운 패턴
  barrierOrder: ['wave', 'summon', 'thrust', 'brand'],
  barrierAt: [0.7, 0.4], plateNeed: 2, plateHoldMs: 800, stunMs: 6000, stunTaken: 1.5,
  melee: [ { windupMs: 650, radius: 96, halfAngle: 70, damage: 170 }, { windupMs: 480, radius: 112, halfAngle: 100, damage: 180 }, { windupMs: 800, radius: 88, halfAngle: 180, damage: 270, knockback: 50 } ],
  wave: { windupMs: 1000, radius: 300, halfAngle: 50, damage: 230, knockback: 36 },
  thrust: { windupMs: 850, radius: 340, halfWidth: 24, damage: 260 },
  teleport: { windupMs: 700 },
  summon: { windupMs: 1200, radius: 46, extra: 3, damage: 220 },
  beam: { windupMs: 1700, followMs: 1100, radius: 54, damage: 330 },
  roar: { windupMs: 900, radius: 170, damage: 150, knockback: 90 },
  // 파라오의 낙인: 대상이 협동 기술의 보호를 받거나 파티원이 곁에 서서 나눠 받지 않으면 치명적
  brand: { windupMs: 4200, radius: 52, ratio: 0.95, shareRatio: 0.3 },
  storm: { windupMs: 900, stormMs: 5000, tickMs: 1000, ratio: 0.07 },
  reward: { xp: 9000, gold: 4200, shards: 90 }, sunshard: 3, seal: 1,
};

// ── 남쪽 쉼터 2차: 낚시·요리·랭킹·소셜 이벤트. 수치는 여기서만 고친다. ──
// 낚시: 데크 곁에서 던지고 3~6초 뒤 입질, windowMs 안에 챔질. graceMs 는 통신 지연 보정.
export const FISHING = {
  biteMin: 2500, biteMax: 6000, windowMs: 1800, graceMs: 250, moveCancel: 6,   // moveCancel: 이 px 넘게 움직이면 취소
  popMs: 2000,                                                                // 머리 위 어획 표시 시간(화면)
  dock: { left: 30, right: 10, top: 34, bottom: 20 },                         // 데크 사각형에서 넓혀 주는 px
  // weight: 뽑힐 비중(합 100: 일반 70 · 희귀 25 · 상자 5), cm: 크기 범위, gold: 팔 때 값. rare: 희귀(도감·칭호)
  fish: {
    sardine:        { name: '정어리', weight: 25, cm: [10, 24], gold: 8 },
    carp:           { name: '잉어', weight: 20, cm: [20, 60], gold: 14 },
    trout:          { name: '송어', weight: 15, cm: [25, 55], gold: 22 },
    puffer:         { name: '복어', weight: 10, cm: [12, 35], gold: 34 },
    jelly:          { name: '아기 해파리', weight: 10, cm: [8, 28], gold: 30, rare: true },
    golden_koi:     { name: '황금 왕관 비단잉어', weight: 4, cm: [35, 95], gold: 160, rare: true },
    angler:         { name: '발광 심해 아귀', weight: 6, cm: [30, 110], gold: 70, rare: true },
    crystal_shrimp: { name: '무지개 크리스탈 새우', weight: 5, cm: [6, 22], gold: 100, rare: true },
    // 예전 어종: 더는 낚이지 않는다. 주머니에 남은 것을 팔고 굽고, 지난 기록을 보여 주려고 둔다
    minnow:    { name: '은빛 피라미', weight: 0, cm: [6, 15], gold: 6, legacy: true },
    perch:     { name: '줄무늬 농어', weight: 0, cm: [15, 45], gold: 18, legacy: true },
    catfish:   { name: '메기', weight: 0, cm: [30, 90], gold: 32, legacy: true },
    goldtrout: { name: '황금 송어', weight: 0, cm: [30, 75], gold: 220, rare: true, legacy: true },
    star:      { name: '별 불가사리', weight: 0, cm: [8, 30], gold: 160, rare: true, legacy: true },
    ancient:   { name: '고대 바위고기', weight: 0, cm: [60, 140], gold: 500, rare: true, legacy: true },
  },
  junk: { weight: 0, items: { boot: '낡은 장화', weed: '물풀', can: '빈 깡통' }, gold: 1 },
  pouch: { weight: 5, name: '황금 보물상자', gold: [60, 180], shards: [1, 5], metal: [1, 3] },
  title: { hp: 20 },                     // [강태공]: 희귀 어종을 처음 낚으면 영구 최대 HP
  weekly: { top: 5, shards: [150, 100, 70, 50, 30], gold: [30000, 20000, 12000, 8000, 5000], keepWeeks: 5 },   // 한국 시간 월요일 0시에 새 주
};
// 희귀 어종을 한 번이라도 낚으면 그 어종마다 영구 추가 스탯(crit 은 치명타 확률)
FISHING.speciesBonus = { jelly: { mp: 30 }, angler: { hp: 50 }, crystal_shrimp: { crit: 0.02 }, golden_koi: { attack: 4 } };
// 낚싯대. rareBonus: 희귀 어종+보물상자가 뽑힐 확률에 더하는 %p(0.12 = 30% → 42%), sizeBonus: 어종 크기에 더하는 비율 범위
FISHING.RODS = {
  basic:  { name: '나무 낚싯대', price: 0, biteMin: FISHING.biteMin, biteMax: FISHING.biteMax, windowMs: FISHING.windowMs, rareBonus: 0, sizeBonus: [0, 0] },
  golden: { name: '황금 낚싯대', price: 100000, biteMin: 1700, biteMax: 4200, windowMs: 2500, rareBonus: 0.12, sizeBonus: [0.10, 0.20],
    text: '입질 -30% | 반응 유예 +0.7초 | 희귀/보물상자 확률 대폭 증가 | 신기록 보정' },
};
// 생선 꼬치: 모닥불에서 굽는다. 음식 버프는 한 번에 하나(여관 음식과 서로 덮어쓴다)
export const SKEWER = { durationMs: 15 * 60000, attack: 0.10, crit: 0.04 };
export const SKEWERS = {
  'food-skewer':      { name: '생선 꼬치', food: 'buff', buff: { attack: SKEWER.attack }, durationMs: SKEWER.durationMs, price: 0, description: '15분간 공격력 +10%.' },
  'food-skewer-salt': { name: '소금 생선 꼬치', food: 'buff', buff: { crit: SKEWER.crit }, durationMs: SKEWER.durationMs, price: 0, description: '15분간 치명타 확률 +4%.' },
};
Object.assign(FOODS, SKEWERS);   // 상점 목록(FOOD_SHOP)에는 넣지 않는다
Object.assign(ITEMS, SKEWERS);
// GM 보물상자 쟁탈전
export const CHEST_EVENT = { count: 10, durationMs: 60000, reach: 46, gold: [40, 160], shards: [1, 4], metal: [0, 2] };
// 모닥불 합동 축제: count 명 이상이 함께 머물면 [축제의 온기]
export const FESTIVAL = { count: 4, buffMs: 30 * 60000, xp: 0.15, gold: 0.15 };
// 콜로세움 연승 왕관과 관전 응원
export const ARENA_CHEER = { crownStreak: 3, cooldownMs: 3000, showMs: 2500 };
// 말풍선 이모티콘 12종(assets/emotes-v1). 순서는 팔레트 4×3 과 같다.
export const EMOTE = {
  list: [['emote_exclaim', '느낌표'], ['emote_question', '물음표'], ['emote_heart', '하트'], ['emote_smile', '웃음'],
    ['emote_sweat', '땀방울'], ['emote_angry', '화남'], ['emote_thumbs', '엄지척'], ['emote_zzz', '졸음'],
    ['emote_crown', '왕관'], ['emote_dizzy', '어지러움'], ['emote_fire', '모닥불'], ['emote_duel', '결투']],
  showMs: 2500,          // 머리 위에 떠 있는 시간
  autoMs: 2500,          // 상황에 따라 자동으로 뜨는 시간
  cooldownMs: 1500,      // 도배 방지(퀵 채팅·핑과 함께 쓴다)
  lowHp: 0.15,           // 이 비율 아래로 떨어지면 어지러움
  bossLift: 62,          // 보스 기절 표시 높이(논리 px)
  legacy: { wave: 'emote_smile', like: 'emote_thumbs', heart: 'emote_heart', warn: 'emote_exclaim' },
};
// 1v1 콜로세움 바닥·소품(assets/colosseum-v1). 좌표는 결투장 중심(SHORE.ring) 기준 논리 px, 각도는 0=동쪽·90=남쪽.
export const COLOSSEUM = {
  // 결투장 담(충돌): ring+2 부터 이 타원까지가 막힌다. 동·서 게이트로만 드나든다(openSouth: 남쪽 돌계단 열기)
  wall: { rx: 126, ry: 92, openSouth: false },
  sand: { rx: 118, ry: 85, tile: 72, feather: 5 },
  emblem: { rx: 66, ry: 47 },
  border: { rx: 119, ry: 87, width: 14, segment: 34 },
  gate: { dx: 122, dy: 21, width: 58 },
  fence: { rx: 122, ry: 89, width: 42, maxSlope: 0.75, degrees: [28, 50, 72, 90, 108, 130, 152, 208, 230, 252, 270, 288, 310, 332] },
  pillar: { rx: 127, ry: 93, width: 20, degrees: [39, 141, 219, 321] },
  // 화로 불빛: prop_fence_flat 밑변 가운데에서의 위치(기울이기 전)와 크기
  flame: { x: -9, y: -21, size: 18 },
};

// ── GM 보고서 07: 마을 소셜·외형 상점. 가격·수수료·버프 수치는 여기서만 바꾼다. ──
export const CAT_PAJAMA_PRICE = 100000;
// ROK CQB 전투복 스킨(외형 상점 [스킨])
export const CQB_SKIN_PRICE = 400000;
// 치장 소품(외형 상점 [장식]·[발자국]). parts 의 dx 는 캐릭터 가운데에서, dy 는 정수리(headTop)에서 잰 캔버스(160x144) px
export const COSMETICS = {
  items: {
    back_jelly:     { slot: 'back', name: '꼬마 해파리 등불', note: '어깨 뒤를 둥실 따라다녀요', price: 250000, parts: [{ dx: 0, side: 23, dy: 8, scale: 0.95, motion: { bob: 3, ms: 1700, sway: 0.13, glow: '#8ff3ff' } }] },
    wing_ice_flame: { slot: 'back', name: '얼음 날개와 꼬마 불꽃', note: '서리 날개와 머리 위 불꽃', price: 500000, parts: [{ dx: 0, dy: 9, scale: 1.3, motion: { bob: 2, ms: 1440, flap: 0.08, glow: '#9fe0ff' },
        upView: { dy: 20, scale: 1.05 }, sideView: { half: true, edge: true, x: 1, dy: 15, scale: 1.25 } },
        { suffix: '_top', dx: 0, dy: -5, scale: 0.95, layer: 'front', motion: { bob: 2, ms: 1100, sway: 0.1, glow: '#ffb347' } }] },
    crown_coral:    { slot: 'head', name: '심해 산호 뿔 왕관', note: '진주와 불가사리 장식', price: 500000, parts: [{ dx: 0, dy: 5, scale: 0.75, layer: 'front', sideView: { half: true, x: 5 } }] },
    wing_sky_citadel: { slot: 'back', name: '천공 날개', note: '천공 성채의 레이드 보상', price: 0, drop: true, parts: [{ dx: 0, dy: 9, scale: 1.3, motion: { bob: 2, ms: 1500, flap: 0.1, glow: '#fff1b0' },
        upView: { dy: 20, scale: 1.05 }, sideView: { half: true, edge: true, x: 1, dy: 15, scale: 1.25 } }] },
    step_star:      { slot: 'trail', name: '별빛 발자국', note: '천공 성채의 레이드 보상', price: 0, drop: true },
    step_gold:      { slot: 'trail', name: '황금 발자국', note: '천공 성채의 레이드 보상', price: 0, drop: true },
    step_flame:     { slot: 'trail', name: '푸른 불꽃 발자국', note: '천공 성채의 레이드 보상', price: 0, drop: true },
    trail_water:    { slot: 'trail', name: '물웅덩이 발자국', note: '걸을 때마다 찰방', price: 120000 },
    trail_snow:     { slot: 'trail', name: '눈꽃 발자국', note: '하얀 눈 결정', price: 120000 },
    trail_sakura:   { slot: 'trail', name: '벚꽃잎 발자국', note: '분홍 꽃잎', price: 120000 },
    trail_paw:      { slot: 'trail', name: '고양이 발바닥 발자국', note: '말랑한 젤리 자국', price: 120000 },
  },
  frameMs: 180,
  // 장식 미세 움직임: 갱신 간격(ms)과 번지는 빛 크기. part.motion 의 bob·sway·flap 은 캔버스 px·라디안·비율
  motionStepMs: 90, glowBlur: 6,
  headTop: { human: 53, elf: 51, elf_bard: 54, dragon_kin: 56, dragon_kin_dragon: 46, skeleton: 52, goblin: 53, slime_nun: 55, gm: 46 },
  // 거리·크기는 480x270 화면 px. ms 동안 옅어지며 사라진다
  trail: { spacing: 16, size: 15, ms: 1800, max: 80, jump: 60 },
};
// 외형상점 [무기/방패] 코믹 스킨. 모든 직업이 쓰는 겉모습이라 능력치·판정은 바뀌지 않는다. 개당 price 골드 또는 교환권 ticketCost 장.
export const SKIN_TICKET = { id: 'skin_ticket', name: '스킨 교환권', ticketCost: 1, grantMax: 99 };
// 외형상점의 모든 품목(스킨·탈것·장식·발자국·무기/방패)은 교환권으로도 바꾼다. 다르게 받을 품목만 항목에 tickets 를 적는다.
export const ticketCostOf = item => item?.tickets ?? SKIN_TICKET.ticketCost;
export const COSMETIC_SKINS = {
  price: 400000,
  items: {
    skin_wpn_leek:   { slot: 'weapon', name: '싱싱한 대파' },
    skin_wpn_mallet: { slot: 'weapon', name: '고무 뿅망치' },
    skin_wpn_pan:    { slot: 'weapon', name: '후라이팬' },
    skin_wpn_catpaw: { slot: 'weapon', name: '고양이 발 젤리봉' },
    skin_shd_potlid: { slot: 'shield', name: '냄비 뚜껑' },
    skin_shd_board:  { slot: 'shield', name: '나무 도마' },
    skin_shd_panlid: { slot: 'shield', name: '후라이팬 뚜껑' },
    skin_shd_toast:  { slot: 'shield', name: '버터 식빵 방패' },
    // 천공 성채 전용(7직업): 상점 판매 없이 레이드 드랍·깃털 교환. species 직업만 낀다
    skin_wpn_sky_warrior: { slot: 'weapon', name: '천공 대검', drop: true, species: 0 },
    skin_wpn_sky_bow:     { slot: 'weapon', name: '폭풍 장궁', drop: true, species: 10 },
    skin_wpn_sky_claw:    { slot: 'weapon', name: '뇌전 용 건틀릿', drop: true, species: 3 },
    skin_wpn_sky_staff:   { slot: 'weapon', name: '천사 날개 지팡이', drop: true, species: 4 },
    skin_wpn_sky_hammer:  { slot: 'weapon', name: '룬 대리석 해머', drop: true, species: 2 },
    skin_wpn_sky_wand:    { slot: 'weapon', name: '성스러운 깃털 완드', drop: true, species: 11 },
    skin_wpn_sky_lute:    { slot: 'weapon', name: '황금 날개 류트', drop: true, species: 12 },
  },
};
export const MAIL_FEE = 500;
export const MAIL = { fee: MAIL_FEE, ttlMs: 7 * 24 * 60 * 60 * 1000, noteMax: 40 };
export const CIRCLE = { slots: 24, logs: 20, weeklyKills: 20, attack: 0.05 };
export const PARTY_AWAY_MS = 3 * 60 * 1000;
export const CRAFT_ORDER = { expireMs: 24 * 60 * 60 * 1000, maxFee: 10000000, maxMine: 3, maxTaken: 3 };
export const SUMMON_STONE = { id: 'summon-stone', shards: 150, gold: 3000 };
export const WISH = { gold: 500, ms: 60 * 60 * 1000, titleAt: 5000,
  buffs: { xp: { name: '경험치 +20%', value: 0.2 }, gold: { name: '골드 +20%', value: 0.2 }, drop: { name: '드랍률 +20%', value: 0.2 }, speed: { name: '이동 속도 +8%', value: 0.08 } } };
ITEMS[SUMMON_STONE.id] = { name: '보스 소환석', summon: true, price: 0, description: '처치한 보스가 있는 방에서 쓰면 보스가 바로 다시 나타난다. 심해 신전에서는 봉인 없이 감시자를 불러낸다.' };
TITLES.push({ id: 'patron', name: '분수의 후원자', color: '#58c7f3', hint: '마을 분수대에 누적 ' + WISH.titleAt + 'G 기부', need: { flag: 'patron' } });

// ── 6단계 심해 신전(abyssal_sanctum). 일반/도전 수치는 modes 에서만 다르게 둔다. 거리 px, 시간 ms ──
export const ABYSSAL = {
  zone: 'abyssal_sanctum', need: 'anubis',   // 아누비스를 한 번 처치해야 들어간다
  lair: 'abyssal_lair',   // 감시자가 있는 독립 보스방. 신전의 봉인 3종을 풀면 북쪽 문으로 들어간다
  respawnMs: 5 * 60 * 1000, resetMs: 10000,
  lamp: { need: 2, range: 34 },
  chalice: { range: 24, respawnMs: 2500, vortexRadius: 30, vortexHitMs: 1200, knockback: 46, orbitRadius: 112, orbitMs: 9000 },
  tablet: { radius: 36, cycleMs: 8000, warnMs: 2600, needMax: 2, hitRatio: 0.3 },
  challengeTitle: 'hard-warden', token: 'warden', challengeGem: 'gem-abyss',
  pressure: { max: 100, clearRange: 52, slow: 0.6, slowMs: 3000 },
  // 조류: warnMs 예고 → pushMs 넉백. fx 는 화면 연출용(물줄기·기포 수, 흔들림 px/간격). lite* 는 저사양 모드.
  current: { warnMs: 2000, pushMs: 1200, fx: { streaks: 36, liteStreaks: 10, bubbles: 30, liteBubbles: 8, shakePx: 2, shakeEveryMs: 150 } },
  igniteUrgentSec: 3,   // 동시 점화 남은 시간이 이 이하면 화면에서 붉게 강조
  jellyField: { radius: 52, ms: 5000, slow: 0.55 },
  guard: { halfAngle: 70, taken: 0.25 },
  dodge: { distance: 52, counterMs: 420, afterimageMs: 450 },
  mobs: {
    abyss_scout:  { name: '해구 정찰병', hp: 14000, damage: 250, speed: 0.040, range: 52, windupMs: 650, intervalMs: 2100 },
    abyss_squid:  { name: '촉수병',      hp: 15000, damage: 270, speed: 0.026, range: 190, windupMs: 1000, intervalMs: 2600, retreat: 110, halfWidth: 20 },
    coral_golem:  { name: '산호 골렘',   hp: 24000, damage: 320, speed: 0.020, range: 70, windupMs: 1100, intervalMs: 3000 },
    abyss_jelly:  { name: '심해 해파리', hp: 11000, damage: 180, speed: 0.018, range: 90, windupMs: 900, intervalMs: 3200 },
  },
  mobAggro: 230, mobRespawnMs: 25000,
  mobReward: { xp: 1100, gold: 520, shards: 14 },
  warden: {
    radius: 34, aggroRange: 620, speed: 0.030, stopRange: 82, firstDelayMs: 1800, recoverMs: 500,
    phase2At: 0.5, stunMs: 7000, stunTaken: 1.5, coreRing: 150,
    vortex: { windupMs: 1300, radius: 74, damage: 230, knockback: -60 },
    trident: { windupMs: 850, radius: 330, halfWidth: 26, damage: 290 },
    slam: { windupMs: 1000, radius: 150, damage: 260, knockback: 80 },
    beam: { windupMs: 1700, radius: 460, halfWidth: 34, damage: 420 },
    order: ['trident', 'vortex', 'slam', 'vortex'], order2: ['beam', 'vortex', 'trident', 'beam', 'slam'],
  },
  modes: {
    normal: { name: '일반', igniteWindowMs: 10000, chaliceGoal: 3, chaliceLoss: [0, 1], vortexCount: 2, pressurePerSec: 2.5, pressureDamage: 0.08,
      currentMs: 15000, currentPush: 56, mobHp: 1, mobDamage: 1, dodgeCooldownMs: 6500, counterMult: 1.2, rewardMult: 1,
      wardenHp: 220000, wardenHpPerExtra: 90000, patternDelayMs: 1300, windupMult: 1, wardenDamage: 1, cores: 2, coreHp: 9000,
      reward: { xp: 14000, gold: 7000, shards: 150 }, gemChance: 0.12,
      tokens: 1, materials: { abyssshard: 6, abysstablet: 1 }, gearChance: 0.03, abyssGemChance: 0 },
    // 동시 점화 창(igniteWindowMs): 첫 등불부터 잰다. 도전을 더 빡빡하게 하려면 아래 도전 값만 줄이면 된다.
    challenge: { name: '도전', igniteWindowMs: 10000, chaliceGoal: 5, chaliceLoss: [1, 1], vortexCount: 3, pressurePerSec: 4.5, pressureDamage: 0.16,
      currentMs: 11000, currentPush: 112, mobHp: 1.9, mobDamage: 1.5, dodgeCooldownMs: 3500, counterMult: 1.7, rewardMult: 1.8,
      wardenHp: 620000, wardenHpPerExtra: 260000, patternDelayMs: 900, windupMult: 0.85, wardenDamage: 1.6, cores: 4, coreHp: 16000,
      reward: { xp: 26000, gold: 13000, shards: 280 }, gemChance: 0.45,
      tokens: 2, materials: { abyssshard: 12, abysstablet: 2 }, gearChance: 0.08, abyssGemChance: 0.35 },   // 상위 각성석: 첫 처치는 확정
  },
};

// GM 전용 운영자 스킬(gm_admins 캐릭터만, 서버 판정). 거리는 px, 시간은 ms.
export const GM_SKILLS = {
  judgment: { key: 'Q', name: '심판의 천벌', damage: 999999, radius: 600, cooldownMs: 3000, fxMs: 1600, bolts: 7, liteBolts: 4 },
  timestop: { key: 'E', name: '시간 정지', durationMs: 10000, radius: 600, cooldownMs: 15000 },
  authority: { key: 'R', name: '운영자의 권능', stunMs: 6000, radius: 600, cooldownMs: 10000, fxMs: 1800, rings: 3, liteRings: 1 },   // bolts·rings: 화면 연출 상한(lite* 는 저사양)
};

// 탈것(남쪽 쉼터 외형 상점). speedBonus 는 걷는 속도에 곱하는 1+값. 콜로세움에서도 그대로 적용된다.
export const MOUNTS = {
  mount_slime:   { name: '튜브 슬라임',         note: '물놀이 튜브를 낀 슬라임',   price: 60000,  speedBonus: 0.15 },
  mount_cat:     { name: '뚱냥이 쿠션',         note: '뚱냥이 잠옷 세트',          price: 144000, speedBonus: 0.18 },
  mount_anubis:  { name: '미니 아누비스 양탄자', note: '날개 달린 하늘 양탄자',     price: 240000, speedBonus: 0.22 },
  mount_cloud_board: { name: '구름 보드',       note: '천공 성채의 레이드 보상',   price: 0,      speedBonus: 0.25, drop: true },
  mount_abyssal: { name: '아기 심해 감시자',     note: '등껍질 안장을 얹은 아기',   price: 300000, speedBonus: 0.25 },
};
// 전투(공격·스킬·회피·변신·피격)하면 내리고, 이만큼 조용하면 다시 탄다. 탈것 목록에 섞이지 않게 열거되지 않는 값으로 둔다
Object.defineProperty(MOUNTS, 'remountDelayMs', { value: 4000 });
// 남쪽 축제 쉼터 캠핑 소품(960x540 논리 px). x,y 는 밑변 가운데, box·oval 은 그 점에서 잰 충돌(maps.mjs 형식)
export const CAMPPROPS = {
  objects: [
    // 모닥불 세트: 화덕 충돌은 maps.mjs 의 모닥불 타원이 맡는다
    { sprite: 'prop_campfire', x: 633, y: 383, flat: true },
    { sprite: 'prop_tripod', x: 612, y: 351, oval: [0, -4, 10, 6] },
    { sprite: 'prop_stick', x: 672, y: 350 },
    { sprite: 'prop_stump_l', x: 590, y: 370, oval: [0, -7, 11, 7] },
    { sprite: 'prop_stump_r', x: 690, y: 370, oval: [0, -7, 11, 7] },
    { sprite: 'prop_logs', x: 680, y: 402, oval: [0, -6, 10, 6] },
    { sprite: 'prop_twig', x: 618, y: 394, flat: true },
    // 대형 어항(북동쪽, 외형 상점 위)
    { sprite: 'prop_aquarium', x: 766, y: 202, box: [-48, -38, 96, 38] },
    // 황금 단상(북서쪽): 그림은 바닥에 깔고 뒤 난간과 줄 기둥만 막는다
    { sprite: 'prop_pedestal', x: 446, y: 164, flat: true },
    { x: 446, y: 164, hidden: true, box: [-52, -96, 104, 22] },
    { x: 386, y: 164, hidden: true, oval: [0, -17, 5, 5] }, { x: 407, y: 170, hidden: true, oval: [0, -13, 5, 5] },
    { x: 489, y: 170, hidden: true, oval: [0, -13, 5, 5] }, { x: 510, y: 164, hidden: true, oval: [0, -17, 5, 5] },
    // 텐트 세트(남동쪽): 천막 본체와 팻말만 막고 돗자리는 밟고 올라간다
    { sprite: 'prop_tent', x: 728, y: 462, box: [-34, -32, 74, 28] },
    { sprite: 'prop_sign', x: 656, y: 452, oval: [0, -3, 6, 4] },
    { sprite: 'prop_mat', x: 690, y: 482, flat: true },
  ],
  // 상호작용 자리: 누르면 그 자리에 앉는다(to). range 는 다가가야 하는 거리
  spots: {
    seatLeft:  { kind: 'sit', name: '통나무 의자', action: '앉기', x: 590, y: 371, range: 30, dir: 'right', flip: false },
    seatRight: { kind: 'sit', name: '통나무 의자', action: '앉기', x: 690, y: 371, range: 30, dir: 'right', flip: true },
    mat:       { kind: 'rest', name: '캠핑 텐트', action: '휴식', x: 686, y: 470, range: 30, dir: 'down', flip: false },
    podium:    { kind: 'pose', name: '포토존 황금 단상', action: '포즈 잡기', x: 446, y: 99, range: 46, dir: 'down', flip: false },
    aquarium:  { kind: 'look', name: '대형 도트 어항', action: '구경하기', x: 766, y: 214, range: 34 },
  },
  // 앉아 쉬는 동안 초당 최대치의 이 비율만큼 HP·MP 를 더 채운다. 포즈는 poseMs 뒤에 끝난다
  regen: 0.02,
  poseMs: 4000,
  // 불꽃·빛무리·불티는 화덕 그림(prop_campfire) 기준점에서 이만큼 떨어진 화덕 중앙에 붙는다(그림 속 불꽃 자리와 같은 곳)
  fire: { offsetX: 8, offsetY: -31, width: 29 },
  aquariumLines: ['말랑한 해파리와 복어가 헤엄치고 있다!', '심해 신전의 추억이 떠오른다.', '작은 물고기가 코를 콩 부딪혔다.', '산호 사이에서 공기 방울이 올라온다.'],
};
// ── 동시 접속 30~100명 대비 ──
export const MAX_PLAYERS = 30;         // 서버 한 곳의 접속 상한(올리기 전에 tools/stress_test.mjs 로 잰다)
export const CHANNEL_SOFT_CAP = 30;    // 채널당 권장 정원(채널 분리를 만들 때 쓴다. 지금은 막지 않는다)
export const AOI_RADIUS = 640;         // 논리 px. 이 안의 플레이어만 위치·이모티콘·이펙트를 보낸다(가장 넓은 화면보다 크게)
// from 명을 넘으면 켜진다: 시뮬레이션 최소 간격 · 회복 계산 간격 · 남의 모습 재사용 · 내 가방/장비 창 정보 재사용 시간(ms)
// 접속자가 이만큼 넘으면 화면의 동기화 간격(ms)을 늘린다. 이동 속도는 서버가 지난 시간으로 셈해 그대로다
export const SYNC_STEPS = [[70, 180], [40, 130]];
export const CROWD = { from: 10, advanceMs: 25, regenMs: 200, peerMs: 90, heavyMs: 600, snapshotMs: 30 };
// /move 응답이 이 글자 수보다 작으면 압축하지 않는다
export const GZIP_MIN = 1024;
export const DB_PRAGMA = { busyMs: 5000, synchronous: 'NORMAL' };
// 화면에 동시에 그리는 '남의' 효과 상한(저사양 모드는 lite). 내 것은 세지 않는다
// projectiles: 동시에 · bursts: 남의 타격 연출 초당 · dust: 남의 발밑 먼지 초당 · steps: 남의 발자국 동시에. 파티클 총량은 combat-fx 의 고정 풀.
export const CROWD_FX = { full: { projectiles: 24, bursts: 20, dust: 30, steps: 24 }, lite: { projectiles: 10, bursts: 8, dust: 0, steps: 8 } };

// ───────── 7단계 4인 레이드 '천공 성채'. 판정은 sky-guardian.mjs · sky-entry.mjs, 수치는 여기서만 고친다. ─────────
export const SKY = {
  zone: 'sky_citadel', need: 'abyssal_warden',        // 심해 감시자 처치 후
  level: 99, partySize: 4, gatherRange: 150, daily: 3,  // 4명이 입구에 모여 있어야 한다. 하루 3회(00:00 KST), 입장 순간 차감
  deaths: 2,                                          // 파티가 함께 쓰는 데스 카운트
  scroll: { id: 'revive-scroll', price: 30000, perRaid: 1 },
  boss: {
    hp: 4200000, radius: 34, firstDelayMs: 3000, patternDelayMs: 1600,
    // 피해는 최대 체력 비율(방어력·보호막은 그대로 적용된다)
    slash: { windupMs: 1100, radius: 150, ratio: 0.4 },
    gust: { windupMs: 2200, push: 240, shelter: 80, lateral: 30 },      // 기둥 뒤이거나 백스텝 무적이면 안 밀린다
    storm: { windupMs: 3500, spreadRange: 96, blast: 0.8, strike: 0.15, stackRange: 74, stack: 1.6 },
    rod: { followMs: 1400, lockMs: 800, radius: 70, ratio: 0.55 },
    order: ['slash', 'gust', 'storm', 'rod', 'slash', 'storm', 'gust', 'rod'],
    shieldAt: 0.3, shieldHp: 260000, shieldMs: 15000, groggyMs: 6000, groggyTaken: 1.3, wipe: 60,
  },
  reward: { xp: 40000, gold: 20000, shards: 400 },
  feather: { id: 'sky_feather', per: 1, exchange: 15 },
  // 완제품 드랍 확률(처치 1회, 사람마다 따로)
  drops: { mount_cloud_board: 0.004, wing_sky_citadel: 0.004, step_star: 0.008, step_flame: 0.008, step_gold: 0.008,
    skin_wpn_sky_warrior: 0.008, skin_wpn_sky_bow: 0.008, skin_wpn_sky_claw: 0.008, skin_wpn_sky_staff: 0.008, skin_wpn_sky_hammer: 0.008, skin_wpn_sky_wand: 0.008, skin_wpn_sky_lute: 0.008, 'sky-crown': 0.006, 'sky-plate': 0.006, 'sky-boots': 0.006, 'sky-ring': 0.006 },
  respawnMs: 60000,
};
// 천공 세트: 제작·상점에 없고 레이드 드랍과 깃털 교환으로만 얻는다. 태양·심해 세트와 함께 센다
export const SKY_ITEMS = {
  'sky-crown': { name: '천공의 면류관', slot: 'head', level: 6, attack: 10, hp: 200, defense: 34, crit: 0.08, trait: '천공 세트 · 레이드 전용' },
  'sky-plate': { name: '천공 성갑', slot: 'body', level: 6, hp: 420, defense: 104, trait: '천공 세트 · 레이드 전용' },
  'sky-boots': { name: '구름걸음 장화', slot: 'boots', level: 6, hp: 190, defense: 44, crit: 0.06, trait: '이동속도 +10% · 회피기 재사용 -0.7초 · 천공 세트' },
  'sky-ring': { name: '폭풍의 반지', slot: 'ring', level: 6, attack: 20, crit: 0.09, trait: '천공 세트 · 레이드 전용' },
};
ITEMS[SKY.scroll.id] = { name: '부활 스크롤', scroll: true, price: SKY.scroll.price, description: '천공 성채에서 쓰러진 파티원 한 명을 일으킨다. 한 번의 공략에서 파티 전체가 1번만 쓸 수 있다.' };

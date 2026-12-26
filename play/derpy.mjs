// 멍충한 SD 연출: 몬스터 프레임 선택과 몸짓(키프레임). 판정은 서버가 하고 여기는 보이는 것만 정한다.
export const DERPY = new Set(['slime', 'acorn', 'mushroom', 'goblin', 'armedGoblin', 'boar', 'skeletonKnight', 'golem']);
export const SANDY = new Set(['mummy', 'scorpion', 'sandworm', 'sand_golem']);   // 사막 4종: 같은 5프레임(그림은 assets/desert-v1)
// 심해 신전 4종과 촉수 코어: 같은 5프레임(그림은 assets/abyssal-v1, 'hit' 자리는 회피 자세)
for (const type of ['abyss_scout', 'abyss_squid', 'coral_golem', 'abyss_jelly', 'abyss_core']) SANDY.add(type);
export const SNOWY = new Set(['frost_slime', 'snow_charger']);   // 설원 2종: 예고·돌진·그로기 컷이 따로 있다
export const WALKERS = new Set(['poison_slime', 'moss_goblin', ...SNOWY]);   // 어두운 숲 2종: 걷기 2컷까지 있는 7프레임
export const WALK_MS = 180;   // 5프레임 그림이 있는 종류
export const FRAMES = ['idle_0', 'idle_1', 'attack_0', 'attack_1', 'hit'];
export const WINDUP_MS = 160, STRIKE_MS = 420, HIT_MS = 280, IDLE_MS = 520;

// 우선순위: 쓰러짐 > 그로기 > 맞음 > 돌진 > 예고 > 공격 > 이동 > 대기 2컷.
// 맞음 그림은 실제 피해(hitAt)에서만 나온다. 이동 방향(대각선 포함)은 그림 선택에 쓰지 않고 좌우 반전만 한다.
export function mobFrame({ now, id = 0, down = false, hitAt = -1e9, attackAt = -1e9, walking = false, moving = false, windup = false, charging = false, groggy = false }) {
  if (down) return 'hit';
  if (groggy) return 'groggy';
  if (now - hitAt < HIT_MS) return 'hit';
  if (charging) return 'attack_1';
  if (windup) return 'attack_0';
  const since = now - attackAt;
  if (since >= 0 && since < WINDUP_MS) return 'attack_0';
  if (since >= 0 && since < WINDUP_MS + STRIKE_MS) return 'attack_1';
  if (walking) return 'walk_' + (Math.floor((now + id * 137) / WALK_MS) % 2);
  // 걷기 컷이 없는 종류는 이동 중에 대기 2컷을 빠르게 넘긴다
  return 'idle_' + (Math.floor((now + id * 137) / (moving ? WALK_MS : IDLE_MS)) % 2);
}
export const frameUrl = (type, frame) => '/mobs/' + type + '/' + frame + '.png';

// f = 보는 방향(1 오른쪽, -1 왼쪽). 모두 발밑을 축으로 움직인다.
export const bonk = f => [   // 뒤로 젖혔다가 앞으로 철퍼덕
  { rotate: '0deg', scale: '1 1', translate: '0 0' },
  { rotate: -16 * f + 'deg', scale: '.9 1.14', translate: -4 * f + 'px -3px', offset: .22 },
  { rotate: 24 * f + 'deg', scale: '1.08 .94', translate: 9 * f + 'px -2px', offset: .42 },
  { rotate: 34 * f + 'deg', scale: '1.3 .66', translate: 11 * f + 'px 0', offset: .6 },
  { rotate: -7 * f + 'deg', scale: '.92 1.1', translate: '0 -3px', offset: .84 },
  { rotate: '0deg', scale: '1 1', translate: '0 0' },
];
// 종류별 공격 몸짓. 없는 종류는 bonk(고꾸라지기). 치켜들기(0~0.28) → 내지르기 → 제자리.
const ATTACKS = {
  slime: f => [   // 납작하게 모았다가 통통 튀어 철썩
    { scale: '1 1', translate: '0 0' }, { scale: '1.35 .65', translate: '0 0', offset: .25 },
    { scale: '.78 1.3', translate: 6 * f + 'px -14px', offset: .48 }, { scale: '1.5 .55', translate: 11 * f + 'px 0', offset: .66 },
    { scale: '.9 1.12', translate: 3 * f + 'px -4px', offset: .84 }, { scale: '1 1', translate: '0 0' },
  ],
  mushroom: f => [   // 볼을 부풀렸다가 푸슉, 반동으로 갓이 뒤로 젖혀진다
    { rotate: '0deg', scale: '1 1', translate: '0 0' }, { rotate: -5 * f + 'deg', scale: '1.28 1.12', offset: .27 },
    { rotate: 12 * f + 'deg', scale: '.92 .94', translate: 4 * f + 'px 0', offset: .4 },
    { rotate: -24 * f + 'deg', scale: '.9 1.08', translate: -6 * f + 'px 0', offset: .66 },
    { rotate: 7 * f + 'deg', scale: '1.08 .92', offset: .86 }, { rotate: '0deg', scale: '1 1', translate: '0 0' },
  ],
  goblin: f => [   // 낑낑 들어 올려 휘두르고 휘청
    { rotate: '0deg', scale: '1 1' }, { rotate: -9 * f + 'deg', scale: '1.06 .9', offset: .09 },
    { rotate: -15 * f + 'deg', scale: '.95 1.06', offset: .16 }, { rotate: -11 * f + 'deg', scale: '1.05 .94', offset: .24 },
    { rotate: 28 * f + 'deg', scale: '1.2 .8', translate: 9 * f + 'px 0', offset: .48 },
    { rotate: 36 * f + 'deg', scale: '1.15 .82', translate: 11 * f + 'px 0', offset: .68 }, { rotate: '0deg', scale: '1 1', translate: '0 0' },
  ],
};
const SAME = { poison_slime: 'slime', moss_goblin: 'goblin' };
export const attackMotion = (type, f) => (ATTACKS[SAME[type] ?? type] ?? bonk)(f);
export const squish = () => [{ scale: '1.42 .62' }, { scale: '.74 1.3', offset: .35 }, { scale: '1.14 .88', offset: .68 }, { scale: '1 1' }];
export const faceplant = f => [   // 돌진: 몸을 쭉 뻗었다가 코부터 박기
  { rotate: -12 * f + 'deg', scale: '.8 1.2' },
  { rotate: 26 * f + 'deg', scale: '1.35 .72', offset: .45 },
  { rotate: 38 * f + 'deg', scale: '1.25 .68', offset: .65 },
  { rotate: -8 * f + 'deg', scale: '.9 1.12', offset: .85 },
  { rotate: '0deg', scale: '1 1' },
];
export const tumble = f => [   // 구르기: 공처럼 말려 두 바퀴 반 비틀거리기
  { rotate: '0deg', scale: '1 1' },
  { rotate: 360 * f + 'deg', scale: '1.2 .78', offset: .65 },
  { rotate: 372 * f + 'deg', scale: '1.3 .7', offset: .78 },
  { rotate: 352 * f + 'deg', scale: '.9 1.1', offset: .9 },
  { rotate: 360 * f + 'deg', scale: '1 1' },
];
export const popIn = () => [   // 텔레포트: 길쭉하게 나타나 납작해졌다가 돌아오기
  { scale: '.15 2', opacity: 0 }, { scale: '.5 1.6', opacity: 1, offset: .3 },
  { scale: '1.5 .55', offset: .58 }, { scale: '.85 1.18', offset: .8 }, { scale: '1 1', opacity: 1 },
];
export const ouch = f => [
  { rotate: '0deg', scale: '1 1' }, { rotate: -20 * f + 'deg', scale: '1.3 .7', offset: .25 },
  { rotate: 14 * f + 'deg', scale: '.82 1.2', offset: .55 }, { rotate: -6 * f + 'deg', scale: '1.06 .94', offset: .8 }, { rotate: '0deg', scale: '1 1' },
];

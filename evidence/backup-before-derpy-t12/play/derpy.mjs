// 멍충한 SD 연출: 몬스터 프레임 선택과 몸짓(키프레임). 판정은 서버가 하고 여기는 보이는 것만 정한다.
export const DERPY = new Set(['armedGoblin', 'boar', 'skeletonKnight', 'golem']);   // 5프레임 그림이 있는 종류
export const FRAMES = ['idle_0', 'idle_1', 'attack_0', 'attack_1', 'hit'];
export const WINDUP_MS = 160, STRIKE_MS = 420, HIT_MS = 280, IDLE_MS = 520;

// 우선순위: 쓰러짐 > 맞음 > 공격(치켜들기 → 고꾸라지기) > 대기 2컷
export function mobFrame({ now, id = 0, down = false, hitAt = -1e9, attackAt = -1e9 }) {
  if (down || now - hitAt < HIT_MS) return 'hit';
  const since = now - attackAt;
  if (since >= 0 && since < WINDUP_MS) return 'attack_0';
  if (since >= 0 && since < WINDUP_MS + STRIKE_MS) return 'attack_1';
  return 'idle_' + (Math.floor((now + id * 137) / IDLE_MS) % 2);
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

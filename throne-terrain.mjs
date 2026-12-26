// 빙결 거인의 전용 보스방 '얼음 왕좌'. 타원 빙판 전투장 + 서쪽 귀환 포탈. 잡몹은 없다.
// 캐릭터 좌표는 다른 구역과 같은 단위(x% = px/4.8, y% = px/2.7). 다른 보스방(rooms.mjs)과 같은 모양의 값을 낸다.
import { slideOn } from './snow-terrain.mjs';

export const W = 730, H = 405;
const SX = 4.8, SY = 2.7, MID = 208;
export const LAIR = { x: 400, y: MID, rx: 300, ry: 168 };
export const EXIT = { x: 36, y: MID }, ENTRY = { x: 124, y: MID };
export const inLair = (px, py, margin = 0) => ((px - LAIR.x) / (LAIR.rx - margin)) ** 2 + ((py - LAIR.y) / (LAIR.ry - margin)) ** 2 <= 1;
const inPorch = (px, py) => px >= 20 && px <= LAIR.x - LAIR.rx + 40 && Math.abs(py - MID) <= 34;
// 모닥불(안전 지대). 눈보라는 아래쪽 큰 불 곁에서 피한다. 입구 불은 몸을 녹이는 자리
export const BOSS_FIRE = [415, 328];
export const FIRES = [BOSS_FIRE, [175, 138]];
export const FIRE_RADIUS = 62;
export const nearFire = (px, py) => FIRES.some(([x, y]) => Math.hypot(px - x, py - y) <= FIRE_RADIUS);
export const ICE = [[415, 100, 115, 40], [235, 280, 78, 38], [602, 262, 74, 40]];   // 얼음 바닥(미끄러짐) [x, y, rx, ry]
export const onIce = (px, py) => ICE.some(([x, y, rx, ry]) => ((px - x) / rx) ** 2 + ((py - y) / ry) ** 2 <= 1);
// 장애물: 돌진이 부딪히면 그로기가 되는 얼음 기둥 넷, 밟고 지나가는 모닥불
const crystal = (x, y) => ({ sprite: 'crystal', x, y, oval: [0, -5, 11, 7] });
export const OBJECTS = [
  crystal(292, 132), crystal(552, 118), crystal(316, 318), crystal(548, 322),
  ...FIRES.map(([x, y]) => ({ sprite: 'fire', x, y: y + 8, oval: [0, -5, 11, 7], low: true })),
];
const inOval = (px, py, { x, y, oval }) => ((px - x - oval[0]) / oval[2]) ** 2 + ((py - y - oval[1]) / oval[3]) ** 2 <= 1;
const outside = (px, py) => !inLair(px, py) && !inPorch(px, py);
export const isBlocked = (px, py) => outside(px, py) || OBJECTS.some(o => inOval(px, py, o));
export const blocksProjectile = (px, py) => outside(px, py) || OBJECTS.some(o => !o.low && inOval(px, py, o));
export const stopsCharge = (px, py) => !inLair(px, py) || OBJECTS.some(o => o.sprite !== 'fire' && inOval(px, py, o));
export function move(x, y, dx, dy) {
  let px = x * SX, py = y * SY;
  const mx = dx * SX, my = dy * SY, n = Math.max(1, Math.ceil(Math.max(Math.abs(mx), Math.abs(my))));
  const sx = mx / n, sy = my / n;
  for (let i = 0; i < n; i++) {
    const stuck = isBlocked(px, py);
    if (stuck || !isBlocked(px + sx, py + sy)) { px += sx; py += sy; }
    else if (!isBlocked(px + sx, py)) px += sx;
    else if (!isBlocked(px, py + sy)) py += sy;
    else break;
  }
  return { x: px / SX, y: py / SY };
}
export const slide = slideOn(onIce, move);

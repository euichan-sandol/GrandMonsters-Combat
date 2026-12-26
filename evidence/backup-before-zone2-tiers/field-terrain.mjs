// 도토리 초원 지형: 480x270 픽셀 좌표계. 서버 이동과 렌더러가 공유한다.
export const W = 480, H = 270;
const SX = W / 100, SY = H / 100;

export const MAIN_ROAD = [[240,269],[240,230],[185,174],[173,150],[253,110],[347,57],[365,0]];
export const WEST_BRANCH = [[0,124],[62,132],[110,142],[173,150]];
export const EAST_BRANCH = [[253,110],[330,150],[479,151]];

export const waterCenter = y => 10 + 0.30 * y + 10 * Math.sin(y / 30);
export const waterHalf = y => 11 + 3 * Math.sin(y / 17 + 1);
export const CLIFF = 4;
export const BRIDGE = { top: 126, bottom: 140 };

// 나무 발밑 위치(x,y), 크기 배율, 좌우 반전
export const TREES = [
  [90,40,.30,0],[140,26,.32,1],[190,18,.28,0],[270,20,.30,1],[320,32,.32,0],[420,26,.30,1],[458,62,.28,0],
  [462,112,.32,1],[440,195,.30,0],[455,235,.30,1],[150,250,.32,1],[330,256,.28,0],[385,248,.30,1],
];
export const TREE_RX = 6, TREE_RY = 5;

// 장식(비충돌): [종류, x, y]
export const DECOR = [
  ['bush',120,60],['bush',400,70],['bush',60,200],['bush',420,210],['bush',330,235],['bush',250,15],
  ['flower',150,95],['flower',380,110],['flower',100,190],['flower',400,175],['flower',290,205],['flower',330,70],['flower',140,235],
  ['rock',130,120],['rock',410,130],['rock',370,215],['rock',120,170],['rock',200,40],
  ['mushroom',160,225],['mushroom',440,150-30],['mushroom',110,80],['mushroom',360,235],
];

export function hash(x, y, s = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function isBridge(px, py) {
  return py >= BRIDGE.top && py <= BRIDGE.bottom;
}
export function waterDistance(px, py) {
  return Math.abs(px - waterCenter(py)) - waterHalf(py); // <0 물, <CLIFF 절벽
}
export const isWater = (px, py) => waterDistance(px, py) < CLIFF && !isBridge(px, py);
export const isTree = (px, py) => TREES.some(([x, y]) => ((px - x) / TREE_RX) ** 2 + ((py - y) / TREE_RY) ** 2 <= 1);

// 나무 밑동과 바위는 이동과 투사체를 모두 막는다. 덤불·꽃·버섯은 통과.
// 바위는 렌더러가 (x,y)를 밑변 가운데로 그리는 약 22x14 그림이다.
export const ROCKS = DECOR.filter(([kind]) => kind === 'rock').map(([, x, y]) => [x, y]);
export const isRock = (px, py) => ROCKS.some(([x, y]) => ((px - x) / 11) ** 2 + ((py - (y - 6)) / 6) ** 2 <= 1);
export const isSolid = (px, py) => isTree(px, py) || isRock(px, py);
// 이동은 물에도 막히고, 투사체는 물 위를 날아가는 대신 맵 끝에서 멈춘다.
export const isBlocked = (px, py) => isWater(px, py) || isSolid(px, py);
export const blocksProjectile = (px, py) => px < 0 || px > W || py < 0 || py > H || isSolid(px, py);

// 퍼센트 좌표 이동. 작은 단계로 검사하고 막히면 축별로 미끄러진다.
export function moveInField(x, y, dx, dy) {
  let px = x * SX, py = y * SY;
  const mx = dx * SX, my = dy * SY;
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(mx), Math.abs(my))));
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

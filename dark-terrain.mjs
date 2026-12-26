// ZONE 4 어두운 숲: 1820x405 논리 px. 서쪽 남단이 입구(사냥터), 좁은 길목 세 곳을 지나면 동쪽 끝이 버섯킹 구역.
// 배치 좌표는 예전 1200 폭 기준이고 X() 로 벌린다(입구 근처는 그대로, 공터 둘레는 통째로 옮긴다).
// 캐릭터 좌표는 다른 구역과 같은 단위(x% = px/4.8, y% = px/2.7).
export const X = x => Math.round(x <= 140 ? x : x <= 870 ? 140 + (x - 140) * 1350 / 730 : x + 620);
export const W = X(1200), H = 405;
const SX = 4.8, SY = 2.7;
export const GATE = { left: 70, right: 130 };                 // 남쪽 입구(사냥터로)
export const LAIR = { x: X(1010), y: 210, rx: 165, ry: 140 };    // 버섯킹 공터
export const LOOK = { poison_slime: ['독 슬라임', 61], moss_goblin: ['이끼 고블린', 47] };   // [이름, 그림 폭(논리 px)]
export const MOB_BOUNDS = [130, X(800)];                         // 일반 몬스터의 가로 범위
export const SPAWNS = [
  ['poison_slime', 230, 160], ['poison_slime', 300, 320], ['poison_slime', 470, 100], ['poison_slime', 600, 300], ['poison_slime', 730, 150],
  ['moss_goblin', 360, 215], ['moss_goblin', 520, 280], ['moss_goblin', 640, 130], ['moss_goblin', 760, 300],
].map(([type, x, y]) => [type, X(x), y]).concat([
  // 길목 지킴이(이미 벌린 좌표)
  ['moss_goblin', 600, 130], ['poison_slime', 960, 310], ['moss_goblin', 1300, 140], ['poison_slime', 1400, 240],
]);
// 길목: 위아래를 가로막고 gap(y 범위)만 열린 나무 벽
export const CHOKES = [{ x: 530, gap: [80, 165] }, { x: 900, gap: [270, 355] }, { x: 1350, gap: [90, 175] }];

const raw = (sprite, x, y, extra = {}) => ({ sprite, x, y, ...extra });
const o = (sprite, x, y, extra) => raw(sprite, X(x), y, extra);
const tree = (sprite, x, y) => o(sprite, x, y, { oval: [0, -4, 7, 5] });
const rock = (sprite, x, y) => o(sprite, x, y, { oval: [0, -7, 11, 7] });
const soft = (sprite, x, y) => o(sprite, x, y);
const log = (x, y) => [-13, 13].map(d => raw('log', X(x) + d, y, { box: [-14, -10, 28, 10], hidden: true })).concat(o('log_long', x, y));
// 보이지 않는 벽 하나에 나무를 겹쳐 그린다
function choke({ x, gap: [top, bottom] }) {
  const wall = (from, to) => raw('log', x, to, { box: [-12, from - to, 24, to - from], hidden: true });
  const trees = [];
  for (let y = 40; y <= H; y += 24) if (y < top || y - 14 > bottom) trees.push(raw(y % 48 ? 'pine_0' : 'pine_1', x + (y % 48 ? -5 : 5), y));
  return [wall(0, top), wall(bottom, H), ...trees];
}

export const OBJECTS = [
  // 위·아래 숲 울타리
  ...[20, 75, 135, 200, 262, 330, 395, 468, 540, 610, 682, 755, 822, 880].map((x, i) => tree(i % 2 ? 'pine_0' : 'pine_1', x, i % 3 ? 52 : 66)),
  ...[22, 185, 250, 318, 388, 455, 530, 600, 668, 738, 808, 872].map((x, i) => tree(i % 2 ? 'pine_1' : 'pine_0', x, i % 3 ? 398 : 386)),
  tree('pine_0', 24, 140), tree('pine_1', 20, 220), tree('pine_0', 26, 300),
  // 안쪽 장애물
  ...log(420, 170), ...log(680, 225), rock('rock_2', 280, 110), rock('rock_0', 560, 205), rock('rock_1', 410, 335),
  tree('oak_1', 330, 140), tree('pine_1', 700, 345),
  // 버섯과 덤불(통과)
  ...[[170, 120], [255, 250], [345, 90], [450, 300], [505, 140], [585, 355], [655, 90], [725, 260], [800, 190], [840, 320]].map(([x, y], i) => soft('mushroom_' + i % 3, x, y)),
  soft('bush_0', 200, 345), soft('bush_2', 540, 85), soft('bush_1', 790, 110),
  // 공터 둘레: 입구(서쪽)만 열린 돌기둥과 나무
  o('pillar_0', 880, 108, { oval: [0, -6, 10, 7] }), o('pillar_2', 880, 318, { oval: [0, -6, 10, 7] }),
  tree('pine_0', 938, 62), tree('pine_1', 1010, 54), tree('pine_0', 1085, 64), tree('pine_1', 1150, 108), tree('pine_0', 1180, 160),
  tree('pine_1', 1140, 326), tree('pine_0', 1085, 366), tree('pine_1', 1010, 388), tree('pine_0', 938, 370),
  soft('mushroom_0', 920, 100), soft('mushroom_2', 1120, 150), soft('mushroom_1', 1110, 320),
  ...CHOKES.flatMap(choke),
];

// 충돌 물체만 80px 칸에 나눠 담아 근처 것만 검사한다(그림뿐인 것까지 매번 훑지 않는다).
const CELL = 80, buckets = new Map();
for (const item of OBJECTS) {
  const { x, box, oval } = item;
  if (!box && !oval) continue;
  const from = box ? x + box[0] : x + oval[0] - oval[2], to = box ? from + box[2] : x + oval[0] + oval[2];
  for (let c = Math.floor(from / CELL); c <= Math.floor(to / CELL); c++) {
    if (!buckets.has(c)) buckets.set(c, []);
    buckets.get(c).push(item);
  }
}
export function isSolid(px, py) {
  const near = buckets.get(Math.floor(px / CELL));
  if (near) for (const { x, y, box, oval } of near) {
    if (box ? px >= x + box[0] && px <= x + box[0] + box[2] && py >= y + box[1] && py <= y + box[1] + box[3]
      : ((px - x - oval[0]) / oval[2]) ** 2 + ((py - y - oval[1]) / oval[3]) ** 2 <= 1) return true;
  }
  return false;
}
export const isBlocked = (px, py) => px < 10 || px > W - 8 || py < 8 || py > H - 4 || isSolid(px, py);
export const blocksProjectile = (px, py) => px < 0 || px > W || py < 0 || py > H || isSolid(px, py);
export const inLair = (px, py, margin = 0) => ((px - LAIR.x) / (LAIR.rx - margin)) ** 2 + ((py - LAIR.y) / (LAIR.ry - margin)) ** 2 <= 1;

export function move(x, y, dx, dy) {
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

// ZONE 2 사냥터: 서(초원) → 동(폐허) 4단계. 1600x405 논리 px, 서버 이동·몬스터·화면이 함께 쓰는 데이터.
// 캐릭터 좌표는 다른 구역과 같은 단위(x% = px/4.8, y% = px/2.7)라서 100 을 넘을 수 있다.
// 배치 좌표는 예전 1600 폭 기준이고 X() 로 1.4배 벌린다(물체 크기는 그대로, 사이만 넓어진다).
export const STRETCH = 1.4;
export const X = x => Math.round(x * STRETCH);
export const W = X(1600), H = 405;
const SX = 4.8, SY = 2.7;

export const TIERS = [
  { id: 1, name: '초원', en: 'MEADOW', x0: 0, x1: X(400), levels: 'Lv.1', ground: ['#91c451', '#88ba4a'] },
  { id: 2, name: '숲', en: 'WOODS', x0: X(400), x1: X(800), levels: 'Lv.2', ground: ['#5f9a44', '#568e3e'] },
  { id: 3, name: '깊은 숲', en: 'DEEP GROVE', x0: X(800), x1: X(1200), levels: 'Lv.3', ground: ['#3b6e45', '#35633f'] },
  { id: 4, name: '폐허', en: 'RUINS', x0: X(1200), x1: W, levels: 'Lv.4', ground: ['#4a4358', '#423c4f'] },
];
export const tierAt = px => TIERS.find(t => px < t.x1) ?? TIERS.at(-1);

// 서쪽 입구(마을)에서 북동쪽 출구(보스방)까지 이어지는 흙길
export const ROAD = [[0, 220], [90, 220], [210, 198], [320, 214], [430, 232], [540, 206], [650, 194], [760, 216], [870, 232], [980, 212], [1090, 204], [1200, 226], [1300, 232], [1400, 200], [1460, 160], [1520, 118], [1600, 108]].map(([x, y]) => [X(x), y]);

// 숲에서 북쪽(어두운 숲)으로 올라가는 갈림길
export const NORTH_ROAD = [[X(702), 208], [X(696), 160], [X(708), 100], [X(702), 40], [X(702), 0]];

// 몬스터가 벗어나지 않는 가로 범위(티어 안쪽)
export const MOB_BOUNDS = [[90, 390], [412, 788], [812, 1188], [1212, 1530]].map(b => b.map(X));

// [종류, x, y] — 앞의 것부터 티어 1
export const FIELD_SPAWNS = [
  ['acorn', 150, 135], ['acorn', 300, 295], ['slime', 170, 305], ['slime', 315, 130], ['slime', 250, 160],
  ['mushroom', 470, 115], ['mushroom', 545, 285], ['mushroom', 710, 105], ['goblin', 530, 165], ['goblin', 660, 260], ['goblin', 750, 290],
  ['armedGoblin', 865, 150], ['armedGoblin', 1060, 110], ['armedGoblin', 1140, 250], ['boar', 905, 270], ['boar', 1030, 310], ['boar', 955, 355],
  ['golem', 1285, 165], ['golem', 1325, 335], ['golem', 1455, 270], ['skeletonKnight', 1360, 150], ['skeletonKnight', 1430, 85], ['skeletonKnight', 1520, 200],
].map(([type, x, y]) => [type, X(x), y]);

// 그림 크기는 원본 ÷ 2.5. box:[왼쪽, 위, 너비, 높이], oval:[dx, dy, rx, ry] — 물체 밑변 가운데 기준.
const raw = (sprite, x, y, extra = {}) => ({ sprite, x, y, ...extra });
const o = (sprite, x, y, extra) => raw(sprite, X(x), y, extra);
const tree = (sprite, x, y) => o(sprite, x, y, { oval: [0, -4, 7, 5], kind: 'tree' });
const rock = (sprite, x, y) => o(sprite, x, y, { oval: [0, -7, 11, 7], kind: 'rock' });
const bigRock = (x, y) => [rock('rock_0', x, y), { ...rock('rock_1', x, y + 6), x: X(x) + 22 }];
// hidden: 충돌만 있고 그리지 않는다. 통나무·석조 아치는 큰 그림 한 장에 충돌 두 곳.
const log = (x, y) => [-13, 13].map(d => raw('log', X(x) + d, y, { box: [-14, -10, 28, 10], kind: 'log', hidden: true })).concat(o('log_long', x, y));
// 울타리는 한 줄(세 칸)이 붙어 있게, 줄의 가운데만 옮긴다
const fence = (x, y, mid) => raw('fence', X(mid) + x - mid, y, { box: [-16, -6, 32, 6], kind: 'fence' });
const pillar = (sprite, x, y) => o(sprite, x, y, { oval: [0, -6, 10, 7], kind: 'pillar' });
const wall = (x, y) => o('castle_wall', x, y, { box: [-62, -14, 124, 14], kind: 'wall' });
const soft = (sprite, x, y) => o(sprite, x, y);   // 덤불·꽃·버섯: 통과

export const FIELD_OBJECTS = [
  // 티어 1 초원: 드문 나무와 바위
  tree('oak_0', 55, 85), tree('oak_1', 130, 60), tree('oak_0', 345, 75), tree('oak_1', 60, 345), tree('oak_0', 330, 345), tree('oak_1', 105, 390),
  rock('rock_2', 225, 52), rock('rock_0', 372, 392),
  soft('bush_0', 100, 110), soft('bush_1', 215, 80), soft('bush_2', 190, 370), soft('bush_berry', 300, 385), soft('mushroom_0', 90, 150),
  // 티어 경계의 큰 바위
  ...bigRock(392, 48), ...bigRock(390, 398), ...bigRock(792, 402), ...bigRock(1190, 48), ...bigRock(1186, 400),
  // 티어 2 숲: 울타리·나무·바위
  tree('oak_0', 452, 70), tree('oak_1', 515, 52), tree('pine_1', 600, 68), tree('oak_1', 655, 88), tree('oak_0', 742, 62), tree('oak_1', 775, 138),
  tree('oak_1', 462, 362), tree('oak_0', 525, 392), tree('pine_1', 690, 372), tree('oak_0', 765, 345), tree('oak_1', 610, 398),
  fence(448, 160, 480), fence(480, 160, 480), fence(512, 146, 480), fence(590, 132, 622), fence(622, 146, 622), fence(654, 146, 622),
  fence(448, 290, 480), fence(480, 290, 480), fence(512, 304, 480), fence(602, 318, 634), fence(634, 302, 634), fence(666, 302, 634),
  rock('rock_2', 560, 120), rock('rock_2', 428, 208), rock('rock_0', 575, 348), rock('rock_2', 752, 176),
  soft('bush_1', 545, 90), soft('bush_3', 720, 320), soft('mushroom_1', 470, 330), soft('mushroom_2', 640, 70),
  // 티어 3 깊은 숲: 침엽수·통나무·큰 바위·석조 아치
  tree('pine_0', 832, 75), tree('pine_1', 862, 112), tree('pine_0', 910, 58), tree('pine_1', 1122, 62), tree('pine_0', 1158, 92), tree('pine_1', 1172, 150),
  tree('pine_0', 838, 342), tree('pine_1', 872, 388), tree('pine_0', 1112, 352), tree('pine_1', 1150, 308), tree('pine_0', 1080, 395),
  ...log(922, 122), ...log(1095, 165), ...log(880, 312), ...log(1070, 355), ...log(1125, 290),
  ...bigRock(1000, 68), ...bigRock(940, 395),
  { ...pillar('pillar_1', 990, 180), x: X(990) - 20, hidden: true }, { ...pillar('pillar_1', 990, 180), x: X(990) + 23, hidden: true }, soft('stone_arch', 990, 181),
  soft('bush_0', 830, 180), soft('mushroom_0', 1000, 300), soft('mushroom_2', 1140, 190),
  // 티어 4 폐허: 무너진 성벽과 기둥, 북동쪽 출구
  wall(1272, 54), wall(1420, 40), wall(1268, 398), wall(1404, 394), wall(1532, 372),
  pillar('pillar_0', 1262, 118), pillar('pillar_2', 1392, 112), pillar('pillar_2', 1262, 300), pillar('pillar_0', 1392, 312), pillar('pillar_2', 1330, 76), pillar('pillar_0', 1500, 296),
  pillar('pillar_2', 1220, 180), pillar('pillar_2', 1222, 290),
  pillar('pillar_2', 1582, 40), pillar('pillar_0', 1582, 72), pillar('pillar_0', 1582, 158), pillar('pillar_2', 1584, 200), pillar('pillar_2', 1584, 250), pillar('pillar_2', 1584, 300),
  o('torch_0', 1558, 74), o('torch_1', 1558, 150),
];
export const PONDS = [[250, 110, 30, 15], [272, 345, 34, 17]].map(([x, ...rest]) => [X(x), ...rest]);   // 물은 통과한다

// 충돌 물체를 80px 칸에 나눠 담아 근처 것만 검사한다.
const CELL = 80, buckets = new Map();
for (const item of FIELD_OBJECTS) {
  const shape = item.box ?? (item.oval && [item.oval[0] - item.oval[2], item.oval[1] - item.oval[3], item.oval[2] * 2, item.oval[3] * 2]);
  if (!shape) continue;
  for (let cx = Math.floor((item.x + shape[0] - 6) / CELL); cx <= Math.floor((item.x + shape[0] + shape[2] + 6) / CELL); cx++)
    for (let cy = Math.floor((item.y + shape[1] - 4) / CELL); cy <= Math.floor((item.y + shape[1] + shape[3] + 4) / CELL); cy++) {
      const key = cx + ',' + cy;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(item);
    }
}
// 이동·투사체·몬스터가 같은 판정을 쓴다(발 여유 없이 물체 모양 그대로).
export function isSolid(px, py) {
  return (buckets.get(Math.floor(px / CELL) + ',' + Math.floor(py / CELL)) ?? []).some(({ x, y, box, oval }) =>
    box ? px >= x + box[0] && px <= x + box[0] + box[2] && py >= y + box[1] && py <= y + box[1] + box[3]
      : ((px - x - oval[0]) / oval[2]) ** 2 + ((py - y - oval[1]) / oval[3]) ** 2 <= 1);
}
export const isBlocked = (px, py) => px < 0 || px > W || py < 0 || py > H || isSolid(px, py);
export const blocksProjectile = isBlocked;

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

export function hash(x, y, s = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// 화면과 서버가 같이 쓰는 몬스터 이름·그림 크기(논리 px).
// [이름, 캔버스 폭]: monsters_v2.3.json 의 logicalWidth (동작까지 담은 폭). 몸 키는 티어 순서대로 26→48
export const MOB_LOOK = {
  slime: ['슬라임', 41], acorn: ['도토리 몬스터', 31], mushroom: ['포자 버섯', 38], goblin: ['고블린', 46],
  armedGoblin: ['무장 고블린', 47], boar: ['야생 멧돼지', 72], golem: ['폐허 룬 골렘', 78], skeletonKnight: ['폐허 해골 기사', 68],
};

// ZONE 5 서리바람 고개: 1200x405 논리 px. 동쪽 끝(초보자 마을 서쪽 관문)에서 들어와 서쪽으로 오른다.
// 캐릭터 좌표는 다른 구역과 같은 단위(x% = px/4.8, y% = px/2.7).
// balance.mjs 는 maps.mjs 를 거쳐 이 파일을 읽으므로, 여기서는 balance 를 불러오지 않는다(순환).
// 얼음 바닥(플레이어만). 속도를 일정한 비율로 바꾼다. speed: 기준 걷기 속도(%/ms, WALK.perMs 와 같은 값),
// stopMs: 손을 떼고 완전히 설 때까지, turnMs: 반대 방향으로 완전히 돌아설 때까지
export const ICE_SLIDE = { speed: 0.0162, stopMs: 220, turnMs: 220 };
export const W = 1200, H = 405;
const SX = 4.8, SY = 2.7;
export const FLOOR = { top: 62, bottom: 372, left: 14, right: W - 8 };
export const ENTRY = { x: 1120, y: 220 };
export const EXIT = { x: W - 14, y: 220, half: 42 };
// 빙결 거인의 전용 보스방(얼음 왕좌, throne-terrain.mjs)으로 들어가는 문 자리와 그 곁의 모닥불
export const GATE = { x: 470, y: 128 };
export const GATE_FIRE = [580, 205];
export const FIRES = [[985, 150], [600, 312], [235, 165], GATE_FIRE];    // 모닥불(안전 지대)
export const FIRE_RADIUS = 62;
export const nearFire = (px, py) => FIRES.some(([x, y]) => Math.hypot(px - x, py - y) <= FIRE_RADIUS);
export const ICE = [[830, 250, 112, 50], [480, 190, 124, 56], [250, 300, 100, 42]];   // 얼음 바닥(미끄러짐) [x, y, rx, ry]
export const onIce = (px, py) => ICE.some(([x, y, rx, ry]) => ((px - x) / rx) ** 2 + ((py - y) / ry) ** 2 <= 1);
export const LOOK = { frost_slime: ['서리 슬라임', 57], snow_charger: ['돌진 눈사람', 52] };
export const MOB_BOUNDS = [60, 1090];
export const SPAWNS = [
  ['frost_slime', 800, 320], ['snow_charger', 870, 250], ['frost_slime', 770, 95], ['snow_charger', 200, 120],
  ['frost_slime', 420, 320], ['snow_charger', 230, 260], ['frost_slime', 130, 300], ['snow_charger', 330, 110],
];
// 장애물: [그림, x, 밑변 y, 충돌]. low 는 이동만 막고 투사체는 넘어간다.
const pine = (s, x, y) => ({ sprite: s, x, y, oval: [0, -6, s === 'pine_big' ? 12 : 9, 8] });
const rock = (x, y) => ({ sprite: 'rock', x, y, oval: [0, -10, 18, 11] });
const fence = (x, y) => ({ sprite: 'fence', x, y, box: [-21, -9, 42, 9], low: true });
export const OBJECTS = [
  pine('pine_big', 1060, 130), pine('pine_mid', 1100, 330), pine('pine_small', 900, 360), pine('pine_big', 660, 230),
  pine('pine_mid', 560, 72), pine('pine_small', 312, 100),
  // 왕좌 문 둘레의 얼음 바위
  { sprite: 'crystal', x: 322, y: 205, oval: [0, -5, 11, 7] }, { sprite: 'crystal', x: 632, y: 130, oval: [0, -5, 11, 7] }, pine('pine_big', 300, 340), pine('pine_mid', 60, 220), pine('pine_small', 720, 360),
  rock(890, 110), rock(700, 290), rock(450, 260), rock(180, 230),
  fence(1010, 268), fence(1052, 268), fence(560, 250), fence(160, 100),
  { sprite: 'sign', x: 1120, y: 178, oval: [0, -3, 5, 3], low: true },
  { sprite: 'crystal', x: 380, y: 96, oval: [0, -5, 11, 7] }, { sprite: 'crystal', x: 80, y: 340, oval: [0, -5, 11, 7] },
  { sprite: 'stones', x: 840, y: 90, oval: [0, -7, 13, 8] },
  { sprite: 'crate', x: 955, y: 118, box: [-11, -10, 22, 10], low: true }, { sprite: 'barrel', x: 628, y: 290, oval: [0, -5, 9, 6], low: true },
  ...FIRES.map(([x, y]) => ({ sprite: 'fire', x, y: y + 8, oval: [0, -5, 11, 7], low: true })),
];
const hits = (px, py, forShot) => OBJECTS.some(({ x, y, box, oval, low }) => {
  if (forShot && low) return false;
  return box ? px >= x + box[0] && px <= x + box[0] + box[2] && py >= y + box[1] && py <= y + box[1] + box[3]
    : ((px - x - oval[0]) / oval[2]) ** 2 + ((py - y - oval[1]) / oval[3]) ** 2 <= 1;
});
const outside = (px, py) => px < FLOOR.left - 6 || px > FLOOR.right || py < FLOOR.top || py > FLOOR.bottom;
export const isSolid = (px, py) => outside(px, py) || hits(px, py, false);
export const isBlocked = isSolid;
export const blocksProjectile = (px, py) => outside(px, py) || hits(px, py, true);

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

// 한 번의 이동 요청을 처리한다. (tx, ty) 는 입력이 원하는 속도(%/ms), v 는 지난 속도.
// 얼음 위에서는 속도가 짧게 따라오고, 손을 떼도 조금 미끄러진다. 눈밭에서는 바로 따른다.
export const slideOn = (icy, walk) => function slide(x, y, v, tx, ty, ms) {
  let vx = tx, vy = ty, mx = tx * ms, my = ty * ms;
  if (icy(x * SX, y * SY)) {
    const x0 = v?.vx ?? 0, y0 = v?.vy ?? 0, gap = Math.hypot(tx - x0, ty - y0);
    const most = ms * (tx || ty ? 2 * ICE_SLIDE.speed / ICE_SLIDE.turnMs : ICE_SLIDE.speed / ICE_SLIDE.stopMs);
    const part = most > 0 ? Math.min(1, gap / most) : 0;   // 이번 시간 중 속도가 변하는 비율
    if (gap > most) { vx = x0 + (tx - x0) * most / gap; vy = y0 + (ty - y0) * most / gap; }
    // 이동 거리: 변하는 동안은 평균 속도, 목표에 닿은 뒤에는 새 속도
    mx = ((x0 + vx) / 2 * part + vx * (1 - part)) * ms;
    my = ((y0 + vy) / 2 * part + vy * (1 - part)) * ms;
  }
  const to = walk(x, y, mx, my);
  // 벽·바위에 막힌 방향의 속도는 버린다
  if (ms > 0 && mx && Math.abs(to.x - x) < 1e-9) vx = 0;
  if (ms > 0 && my && Math.abs(to.y - y) < 1e-9) vy = 0;
  return { x: to.x, y: to.y, v: Math.hypot(vx, vy) > 1e-6 ? { vx, vy } : null };
};
export const slide = slideOn(onIce, move);

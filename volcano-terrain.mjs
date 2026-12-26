// ZONE 6 화산 고대 유적: 1440x405 논리 px. 서쪽 입구(어두운 숲) → 유적 회랑 → 용암 위 돌다리 → 골렘 로드의 제단.
// 캐릭터 좌표는 다른 구역과 같은 단위(x% = px/4.8, y% = px/2.7).
export const W = 1440, H = 405;
const SX = 4.8, SY = 2.7;
export const FLOOR = { top: 56, bottom: 356 };                  // 회랑의 위·아래 성벽
export const RIVER = { left: 770, right: 880 };                 // 용암 물길
export const BRIDGE = { left: RIVER.left, right: RIVER.right, top: 178, bottom: 242 };
export const LAIR = { x: 1150, y: 208, rx: 260, ry: 160 };      // 골렘 로드 제단
export const WALLS = [                                          // [왼쪽, 위, 너비, 높이] 회랑의 끊어진 성벽
  { x: 372, y: 56, w: 30, h: 150 },
  { x: 592, y: 214, w: 30, h: 142 },
];
export const PILLARS = [[1010, 118], [1290, 118], [1010, 316], [1290, 316]];
export const LOOK = { poison_slime: ['화염 독 슬라임', 61], moss_goblin: ['유적 고블린', 47] };
export const MOB_BOUNDS = [150, 735];
export const SPAWNS = [
  ['poison_slime', 250, 150], ['poison_slime', 300, 300], ['moss_goblin', 450, 260], ['moss_goblin', 480, 120],
  ['poison_slime', 540, 300], ['moss_goblin', 660, 150], ['poison_slime', 700, 290], ['moss_goblin', 720, 200],
];

export const OBJECTS = [
  ...PILLARS.map(([x, y]) => ({ x, y, oval: [0, -6, 13, 8] })),
  ...WALLS.map(({ x, y, w, h }) => ({ x: x + w / 2, y: y + h, box: [-w / 2, -h, w, h] })),
];

const inBridge = (px, py) => px >= BRIDGE.left - 2 && px <= BRIDGE.right + 2 && py >= BRIDGE.top && py <= BRIDGE.bottom;
export const inLair = (px, py, margin = 0) => ((px - LAIR.x) / (LAIR.rx - margin)) ** 2 + ((py - LAIR.y) / (LAIR.ry - margin)) ** 2 <= 1;
const hitsObject = (px, py) => OBJECTS.some(({ x, y, box, oval }) =>
  box ? px >= x + box[0] && px <= x + box[0] + box[2] && py >= y + box[1] && py <= y + box[1] + box[3]
    : ((px - x - oval[0]) / oval[2]) ** 2 + ((py - y - oval[1]) / oval[3]) ** 2 <= 1);
// 성벽 바깥(투사체도 막힌다)
function outside(px, py) {
  if (px < 10 || px > W - 8 || py < 8 || py > H - 4) return true;
  if (px <= RIVER.right) return py < FLOOR.top || py > FLOOR.bottom;
  // 용암 건너편: 제단 타원과 다리에서 이어지는 발판만
  return !inLair(px, py) && !(px <= 930 && py >= BRIDGE.top && py <= BRIDGE.bottom);
}
export const isSolid = (px, py) => outside(px, py) || hitsObject(px, py);
// 용암: 걸어서는 못 지나가지만 화살·마법은 넘어간다
export const inLava = (px, py) => px > RIVER.left && px < RIVER.right && !inBridge(px, py);
export const isBlocked = (px, py) => isSolid(px, py) || inLava(px, py);
export const blocksProjectile = (px, py) => isSolid(px, py);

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

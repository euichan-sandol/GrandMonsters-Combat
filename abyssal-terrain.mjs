// 6단계 '심해 신전'의 배치·충돌. 좌표는 논리 px, 캐릭터 위치는 x% = px/4.8, y% = px/2.7.
// balance.mjs → maps.mjs → rooms.mjs 순으로 읽히므로 여기서는 balance 를 불러오지 않는다(순환).
const SX = 4.8, SY = 2.7;
export const W = 960, H = 540;
export const EXIT = { x: 58, y: 300 }, ENTRY = { x: 138, y: 300 };
export const LAMPS = [[280, 160], [430, 118], [350, 262]];
export const ALTAR = [700, 190];
export const FRAGMENTS = [[612, 130], [790, 128], [846, 214], [756, 278], [620, 262], [700, 96], [830, 300], [566, 196]];
export const PLATES = [['plate_tide', 500, 420], ['plate_sun', 640, 452], ['plate_moon', 780, 420]];
export const BUBBLES = [[180, 420], [884, 370]];   // 수압을 씻어 내는 버블 존(등불 곁도 같다)
export const LAIR = { x: 520, y: 300 };
export const SPAWNS = [['abyss_scout', 390, 428], ['abyss_scout', 690, 350], ['abyss_squid', 560, 120], ['abyss_squid', 868, 450], ['coral_golem', 480, 300], ['abyss_jelly', 340, 150], ['abyss_jelly', 620, 370]];
const prop = (sprite, x, y, rx, ry, low = false) => ({ sprite, x, y, oval: [0, -ry, rx, ry], low });
export const objects = [
  prop('door_sealed', 520, 66, 44, 12), prop('obelisk', 200, 112, 18, 10), prop('obelisk', 880, 112, 18, 10), prop('obelisk', 216, 506, 18, 10),
  prop('coral', 90, 130, 26, 14), prop('coral', 912, 500, 26, 14), prop('coral', 400, 506, 26, 14), prop('jars', 318, 82, 24, 10, true), prop('jars', 884, 260, 24, 10, true),
  prop('altar', 700, 190, 26, 14, true), prop('obelisk', 178, 232, 14, 8, true),
];
const inOval = (px, py, x, y, rx, ry) => ((px - x) / rx) ** 2 + ((py - y) / ry) ** 2 <= 1;
const outside = (px, py) => px < 30 || px > W - 22 || py < 56 || py > H - 18;
const hit = (px, py, o) => inOval(px, py, o.x + o.oval[0], o.y + o.oval[1], o.oval[2], o.oval[3]);
export const isBlocked = (px, py) => outside(px, py) || objects.some(o => hit(px, py, o));
export const blocksProjectile = (px, py) => outside(px, py) || objects.some(o => !o.low && hit(px, py, o));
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

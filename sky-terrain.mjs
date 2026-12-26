// 7단계 '천공 성채'의 배치·충돌. 구름 난간 안의 타원 전투장과 대리석 기둥 4개. 좌표는 논리 px.
// maps.mjs → rooms.mjs 순으로 읽히므로 balance 를 불러오지 않는다.
const SX = 4.8, SY = 2.7;
export const W = 720, H = 405;
export const LAIR = { x: 360, y: 208, rx: 300, ry: 176 };
export const PILLARS = [{ x: 250, y: 140 }, { x: 470, y: 140 }, { x: 250, y: 280 }, { x: 470, y: 280 }];
export const PILLAR = { rx: 20, ry: 12 };
export const EXIT = { x: 80, y: 208 }, ENTRY = { x: 160, y: 208 };
export const inLair = (px, py, margin = 0) => ((px - LAIR.x) / (LAIR.rx - margin)) ** 2 + ((py - LAIR.y) / (LAIR.ry - margin)) ** 2 <= 1;
const inPillar = (px, py) => PILLARS.some(p => ((px - p.x) / PILLAR.rx) ** 2 + ((py - p.y) / PILLAR.ry) ** 2 <= 1);
export const isBlocked = (px, py) => !inLair(px, py) || inPillar(px, py);
export const blocksProjectile = isBlocked;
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

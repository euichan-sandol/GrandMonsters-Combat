// 독립 보스방: 버섯킹의 공터, 심연의 제단, 얼음 왕좌. 타원 전투장 + 서쪽 귀환 포탈.
// 캐릭터 좌표는 다른 구역과 같은 단위(x% = px/4.8, y% = px/2.7).
import * as THRONE from './throne-terrain.mjs';
import * as ABYSS from './abyssal-terrain.mjs';
import * as SKY from './sky-terrain.mjs';

const SX = 4.8, SY = 2.7, H = 405, MID = 208;

function room(W, LAIR) {
  const inLair = (px, py, margin = 0) => ((px - LAIR.x) / (LAIR.rx - margin)) ** 2 + ((py - LAIR.y) / (LAIR.ry - margin)) ** 2 <= 1;
  // 서쪽 입구 발판(귀환 포탈까지)
  const inPorch = (px, py) => px >= 20 && px <= LAIR.x - LAIR.rx + 40 && Math.abs(py - MID) <= 34;
  const isBlocked = (px, py) => !inLair(px, py) && !inPorch(px, py);
  const move = (x, y, dx, dy) => {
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
  };
  return { W, H, LAIR, inLair, isBlocked, blocksProjectile: isBlocked, move, EXIT: { x: 36, y: MID }, ENTRY: { x: 124, y: MID } };
}

export const mushroom = room(580, { x: 310, y: MID, rx: 230, ry: 170 });
export const altar = room(680, { x: 360, y: MID, rx: 280, ry: 180 });
// ZONE 5 보스 '빙결 거인'의 얼음 왕좌는 얼음·모닥불이 있어 따로 둔다
export const throne = THRONE;   // ICE·FIRES 도 함께 담겨 있다
// 심해 신전의 독립 보스방 '심연의 방'. 버블 존 두 곳에서 수압을 씻어 낸다.
export const abyss_lair = { ...room(720, { x: 390, y: MID, rx: 300, ry: 178 }), BUBBLES: [[250, 318], [552, 100]] };
export const ROOM_ZONES = { mushroom, altar, throne, abyssal_sanctum: ABYSS, abyssal_lair: abyss_lair, sky_citadel: SKY };

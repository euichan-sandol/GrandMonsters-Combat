// 남쪽 축제 쉼터 겸 친선 경기장 배치(960x540 논리 px): 왼쪽 해자를 두른 원형 결투장 · 가운데 명예의 전당과 캠핑장 · 오른쪽 호숫가.
// 수치 조정값은 balance.mjs 의 CAMP·DUEL
import { COLOSSEUM } from './balance.mjs';

const CX = 250, CY = 300;
export const SHORE = {
  W: 960, H: 540,
  entry: [600, 60],                               // 마을에서 내려온 자리(북쪽 포탈 아래)
  village: { back: [240, 218] },                  // 마을 남쪽 포탈에서 올라온 자리(마을 좌표). 포탈 자리는 maps.mjs GATE_AT
  ring: { x: CX, y: CY, rx: 112, ry: 80, margin: 8, out: 18 },   // 모래 결투장. out: 결투 중 구경꾼이 물러서는 폭
  // 경기장 구조(타원 반지름): 안쪽 담 → 관중석 → 바깥 성벽
  arena: {
    inner: COLOSSEUM.wall,                        // 결투장 담의 바깥선(balance.mjs)
    seats: { rx: 208, ry: 160 },                  // 관중석 끝
    outer: { rx: 236, ry: 184 },                  // 해자(물) 바깥선
    gate: 20,                                     // 동·서 출입구 반폭
    south: 26,                                    // 남쪽 정문 반폭
  },
  starts: [[198, CY], [302, CY]],
  fire: { x: 640, y: 372 },
  board: { x: 600, y: 228, w: 192, h: 104 },      // 명예의 전당 큰 게시판(밑변 가운데)
  lake: { x: 818, y: 62 },                        // 이 선의 오른쪽 아래는 물
  deck: { x: 792, y: 396, w: 104, h: 40 },        // 물 위 나무 데크(2차 낚시터 자리)
};

// 게시판 그림에서 BOARD_NEAR px 안이면 화면 위 목표 배너를 감춘다(px·py 는 쉼터 논리 좌표)
export const BOARD_NEAR = 60;
export function nearBoard(px, py) {
  const { x, y, w, h } = SHORE.board;
  return Math.hypot(Math.max(0, Math.abs(px - x) - w / 2), Math.max(0, y - h - py, py - y)) <= BOARD_NEAR;
}

const oval = (dx, dy, e) => (dx / e.rx) ** 2 + (dy / e.ry) ** 2;
// 경기장 담에 막히는가(출입구는 열려 있다)
export function arenaWall(px, py) {
  const { ring, arena } = SHORE, dx = px - ring.x, dy = py - ring.y;
  const inner = oval(dx, dy, { rx: ring.rx + 2, ry: ring.ry + 2 }) > 1 && oval(dx, dy, arena.inner) <= 1;
  if (inner) return Math.abs(dy) > arena.gate && !(arena.inner.openSouth && dy > 0 && Math.abs(dx) <= arena.south);   // 동·서 게이트
  const outer = oval(dx, dy, arena.seats) > 1 && oval(dx, dy, arena.outer) <= 1;
  return outer && Math.abs(dy) > arena.gate && !(dy > 0 && Math.abs(dx) <= arena.south);
}
// 구경 온 마을 사람(화면 장식, 충돌 없음) 자리: 관중석 뒤쪽 두 줄. 귀빈석과 통로는 비운다.
export function crowdSeats() {
  const { ring, arena } = SHORE, seats = [];
  [[176, 130], [199, 151]].forEach(([rx, ry], row) => {
    for (let i = 0; i < 46; i++) {
      const a = (i + row * 0.5) / 46 * Math.PI * 2, dx = Math.cos(a) * rx, dy = Math.sin(a) * ry;
      if (Math.abs(dy) <= arena.gate + 10 || (dy > 0 && Math.abs(dx) <= arena.south + 12) || (dy < 0 && Math.abs(dx) <= 46)) continue;
      if ((i * 7 + row * 3) % 9 === 0) continue;   // 드문드문 빈자리
      seats.push({ x: Math.round(ring.x + dx), y: Math.round(ring.y + dy), n: i * 13 + row * 5 });
    }
  });
  return seats;
}

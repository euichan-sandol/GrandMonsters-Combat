// 몬스터 길 찾기. 좌표는 480x270 논리 픽셀, 막힘 판정은 캐릭터 이동과 같다.
import { W, H, isBlocked } from './field-terrain.mjs';

const CELL = 4, COLS = Math.ceil(W / CELL), ROWS = Math.ceil(H / CELL);
const center = i => [(i % COLS) * CELL + CELL / 2, Math.floor(i / COLS) * CELL + CELL / 2];

export function clearLine([ax, ay], [bx, by], blocked = isBlocked) {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
  for (let i = 1; i <= n; i++) if (blocked(ax + (bx - ax) * i / n, ay + (by - ay) * i / n)) return false;
  return true;
}

// 그 점의 칸, 칸 중심이 막혀 있으면 바로 옆의 열린 칸
function openCell([x, y], blocked) {
  const cx = Math.min(COLS - 1, Math.max(0, Math.floor(x / CELL))), cy = Math.min(ROWS - 1, Math.max(0, Math.floor(y / CELL)));
  let best = -1, dist = Infinity;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const i = (cy + dy) * COLS + cx + dx;
    if (cx + dx < 0 || cx + dx >= COLS || cy + dy < 0 || cy + dy >= ROWS || blocked(...center(i))) continue;
    const d = Math.hypot(center(i)[0] - x, center(i)[1] - y);
    if (d < dist) { best = i; dist = d; }
  }
  return best;
}

// 지나갈 점 목록(마지막은 목표). 길이 없으면 null.
export function findPath(from, to, blocked = isBlocked) {
  if (clearLine(from, to, blocked)) return [to];
  const start = openCell(from, blocked), goal = openCell(to, blocked);
  if (start < 0 || goal < 0) return null;
  const prev = new Int32Array(COLS * ROWS).fill(-1), queue = [start];
  prev[start] = start;
  const open = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS && !blocked(x * CELL + CELL / 2, y * CELL + CELL / 2);
  for (let head = 0; head < queue.length && prev[goal] < 0; head++) {
    const i = queue[head], x = i % COLS, y = Math.floor(i / COLS);
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
      const j = i + dy * COLS + dx;
      // 대각선은 모서리를 뚫지 않게 양옆도 열려 있어야 한다
      if (!open(x + dx, y + dy) || prev[j] >= 0 || (dx && dy && (!open(x + dx, y) || !open(x, y + dy)))) continue;
      prev[j] = i; queue.push(j);
    }
  }
  if (prev[goal] < 0) return null;
  const cells = [to];
  for (let i = goal; i !== start; i = prev[i]) cells.push(center(i));
  cells.push(center(start));
  cells.reverse();
  // 곧장 갈 수 있는 중간 점은 건너뛴다
  const path = [];
  let at = from;
  for (let i = 0; i < cells.length; i++) {
    let j = cells.length - 1;
    while (j > i && !clearLine(at, cells[j], blocked)) j--;
    path.push(cells[j]); at = cells[j]; i = j;
  }
  return path;
}

// 몬스터 길 찾기. 좌표는 480x270 논리 픽셀, 막힘 판정은 캐릭터 이동과 같다.
import { W, H, isBlocked } from './field-terrain.mjs';

const CELL = 4, MARGIN = 160, COLS = Math.ceil(W / CELL), ROWS = Math.ceil(H / CELL), SIZE = COLS * ROWS;
// 몬스터가 한 번에 펼치는 칸의 상한. 넘으면 목표에 가장 가까웠던 칸까지만 간다.
// findPath 기본값은 상한 없음(지도 검사는 "길이 있는가"를 그대로 답해야 한다).
export const MAX_NODES = 30000;
const center = i => [(i % COLS) * CELL + CELL / 2, Math.floor(i / COLS) * CELL + CELL / 2];

export function clearLine([ax, ay], [bx, by], blocked = isBlocked) {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
  for (let i = 1; i <= n; i++) if (blocked(ax + (bx - ax) * i / n, ay + (by - ay) * i / n)) return false;
  return true;
}

// 지형은 움직이지 않으므로 칸의 막힘(1)·열림(2)은 판정 함수(구역)마다 한 번만 묻고 계속 쓴다.
// 그래서 blocked 에는 답이 바뀌지 않는 함수만 넘겨야 한다.
const grids = new WeakMap();
function gridFor(blocked) {
  let g = grids.get(blocked);
  if (!g) grids.set(blocked, g = new Uint8Array(SIZE));
  return g;
}
const freeCell = (grid, i, blocked) => (grid[i] ||= blocked(...center(i)) ? 1 : 2) === 2;

// 탐색 버퍼는 한 벌을 돌려 쓴다. seen/done 은 탐색 번호를 적어 두어 매번 지우지 않는다.
const cost = new Float32Array(SIZE), prev = new Int32Array(SIZE), seen = new Uint32Array(SIZE), done = new Uint32Array(SIZE);
const heapNode = new Int32Array(SIZE * 8), heapKey = new Float64Array(SIZE * 8);
let size = 0, search = 0;
function push(node, key) {
  let i = size++;
  while (i > 0) {
    const up = (i - 1) >> 1;
    if (heapKey[up] <= key) break;
    heapNode[i] = heapNode[up]; heapKey[i] = heapKey[up]; i = up;
  }
  heapNode[i] = node; heapKey[i] = key;
}
function pop() {
  const top = heapNode[0], node = heapNode[--size], key = heapKey[size];
  let i = 0;
  for (let child = 1; child < size; child = i * 2 + 1) {
    if (child + 1 < size && heapKey[child + 1] < heapKey[child]) child++;
    if (heapKey[child] >= key) break;
    heapNode[i] = heapNode[child]; heapKey[i] = heapKey[child]; i = child;
  }
  heapNode[i] = node; heapKey[i] = key;
  return top;
}

// 그 점의 칸, 칸 중심이 막혀 있으면 바로 옆의 열린 칸
function openCell([x, y], grid, blocked) {
  const cx = Math.min(COLS - 1, Math.max(0, Math.floor(x / CELL))), cy = Math.min(ROWS - 1, Math.max(0, Math.floor(y / CELL)));
  let best = -1, dist = Infinity;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const i = (cy + dy) * COLS + cx + dx;
    if (cx + dx < 0 || cx + dx >= COLS || cy + dy < 0 || cy + dy >= ROWS || !freeCell(grid, i, blocked)) continue;
    const d = Math.hypot(center(i)[0] - x, center(i)[1] - y);
    if (d < dist) { best = i; dist = d; }
  }
  return best;
}

const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1], DIAG = Math.SQRT2 - 1;
export const stats = { nodes: 0, capped: false };   // 마지막 탐색 (계측·테스트용)

// 지나갈 점 목록(마지막은 목표). 길이 없으면 null. A* + 이진 힙.
export function findPath(from, to, blocked = isBlocked, limit = Infinity) {
  stats.nodes = 0; stats.capped = false;
  if (clearLine(from, to, blocked)) return [to];
  const grid = gridFor(blocked);
  const start = openCell(from, grid, blocked), goal = openCell(to, grid, blocked);
  if (start < 0 || goal < 0) return null;
  // 넓은 지도에서 전체를 뒤지지 않도록 출발·목표 주변만 탐색한다
  const left = (Math.min(from[0], to[0]) - MARGIN) / CELL, right = (Math.max(from[0], to[0]) + MARGIN) / CELL;
  const open = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS && x >= left && x <= right && freeCell(grid, y * COLS + x, blocked);
  const gx = goal % COLS, gy = (goal / COLS) | 0;
  // 8방향 거리를 1.25배로 쳐서 목표 쪽을 먼저 본다(펼치는 칸이 절반쯤, 다듬은 길 길이는 거의 같다).
  const guess = (x, y) => { const dx = Math.abs(x - gx), dy = Math.abs(y - gy); return (Math.max(dx, dy) + DIAG * Math.min(dx, dy)) * 1.25; };
  search++; size = 0;
  cost[start] = 0; prev[start] = start; seen[start] = search;
  push(start, guess(start % COLS, (start / COLS) | 0));
  let found = false, near = start, nearest = Infinity;
  while (size) {
    const i = pop();
    if (done[i] === search) continue;
    done[i] = search;
    if (i === goal) { found = true; break; }
    const x = i % COLS, y = (i / COLS) | 0, h = guess(x, y);
    if (h < nearest) { nearest = h; near = i; }
    if (++stats.nodes >= limit) { stats.capped = true; break; }
    for (let d = 0; d < 8; d++) {
      const dx = DX[d], dy = DY[d], j = i + dy * COLS + dx;
      // 대각선은 모서리를 뚫지 않게 양옆도 열려 있어야 한다
      if (!open(x + dx, y + dy) || done[j] === search || (dx && dy && (!open(x + dx, y) || !open(x, y + dy)))) continue;
      const next = cost[i] + (dx && dy ? Math.SQRT2 : 1);
      if (seen[j] === search && cost[j] <= next) continue;
      seen[j] = search; cost[j] = next; prev[j] = i;
      push(j, next + guess(x + dx, y + dy));
    }
  }
  if (!found && (!stats.capped || near === start)) return null;
  const end = found ? goal : near, cells = [found ? to : center(end)];
  for (let i = end; i !== start; i = prev[i]) cells.push(center(i));
  cells.push(center(start));
  cells.reverse();
  return smooth(from, cells, blocked);
}

// 곧장 갈 수 있는 중간 점은 건너뛴다. 먼 점을 1·2·4… 칸씩 늘려 보고 그 사이를 반씩 좁힌다.
// (끝에서부터 하나씩 재면 긴 길에서 직선 검사가 칸 수의 제곱만큼 돈다.)
function smooth(from, cells, blocked) {
  const path = [], last = cells.length - 1;
  let at = from;
  for (let i = 0; i <= last; i++) {
    let good = i, bad = last + 1;
    if (clearLine(at, cells[last], blocked)) good = last;
    else {
      bad = last;
      for (let step = 1; i + step < bad; step *= 2) {
        if (!clearLine(at, cells[i + step], blocked)) { bad = i + step; break; }
        good = i + step;
      }
      while (bad - good > 1) {
        const mid = (good + bad) >> 1;
        if (clearLine(at, cells[mid], blocked)) good = mid; else bad = mid;
      }
    }
    path.push(cells[good]); at = cells[good]; i = good;
  }
  return path;
}

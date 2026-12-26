// 가벼운 공간 그리드. 칸 크기보다 작은 반경이면 내 칸 + 주변 8칸만 본다. 좌표는 논리 픽셀.
export const CELL = 192;
const atPercent = o => [o.x * 4.8, o.y * 2.7];

// 목록이 적을 때는 칸을 만드는 것이 더 비싸다. near 는 원래 목록의 순서를 지킨다.
export function createGrid(items, cell = CELL, at = atPercent) {
  const cells = new Map(), key = (cx, cy) => cx * 4096 + cy;
  if (!Array.isArray(items)) items = [];   // 대상 목록이 없는 방에서 쏴도 서버가 죽지 않게 빈 그리드
  for (let i = 0; i < items.length; i++) {
    const [x, y] = at(items[i]), k = key(Math.floor(x / cell), Math.floor(y / cell));
    const bucket = cells.get(k);
    if (bucket) bucket.push(i); else cells.set(k, [i]);
  }
  return {
    // (x, y) 둘레 radius 에 걸치는 칸의 후보. 정확한 거리 판정은 부르는 쪽에서 한다.
    near(x, y, radius) {
      const found = [];
      for (let cx = Math.floor((x - radius) / cell), right = Math.floor((x + radius) / cell); cx <= right; cx++)
        for (let cy = Math.floor((y - radius) / cell), bottom = Math.floor((y + radius) / cell); cy <= bottom; cy++) {
          const bucket = cells.get(key(cx, cy));
          if (bucket) for (const i of bucket) found.push(i);
        }
      return found.sort((a, b) => a - b).map(i => items[i]);
    },
  };
}

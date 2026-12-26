// 운영자(GM) 스킨: 48px 4칸 x 10줄 아틀라스. 줄 0~7 = S, SE, E, NE, N, NW, W, SW (대기·걷기 4컷),
// 줄 8 = 망치 공격, 줄 9 = 피격·기절·KO. 8·9 줄은 오른쪽 그림이라 왼쪽을 볼 때만 뒤집는다.
export const DIRS = ['s', 'se', 'e', 'ne', 'n', 'nw', 'w', 'sw'];
export const ATTACK_ROW = 8, HURT_ROW = 9;
export const WALK_MS = 130;
export const FACE_MS = 2100;          // 정면 대기: 눈 깜빡임·표정이 바뀌는 간격
const HOLD_MS = 70, STICK_DEG = 10;   // 방향 떨림 방지
const DEG = [90, 45, 0, -45, -90, -135, 180, 135];   // 줄 번호 → 화면 각도(아래가 +)
const apart = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
export function dir8(dx, dy, prev = null) {
  const angle = Math.atan2(dy, dx) * 180 / Math.PI;
  if (prev !== null && apart(angle, DEG[prev]) <= 22.5 + STICK_DEG) return prev;
  return DEG.reduce((best, d, i) => (apart(angle, d) < apart(angle, DEG[best]) ? i : best), 0);
}
// 움직임 한 번(dx, dy 는 화면 비율)을 받아 바라보는 줄을 정한다. 서 있다가 출발하거나 크게 돌면 바로,
// 걷는 중 한 칸(45도) 바뀌는 것은 잠깐 이어질 때만 따른다(대각선 키를 뗄 때 튀지 않게).
export function turn(face, dx, dy, now) {
  const dir = dir8(dx, dy, face.dir), fresh = now - face.at > 200;
  face.at = now;
  if (dir === face.dir) face.next = null;
  else if (fresh || apart(DEG[dir], DEG[face.dir]) > 90) { face.dir = dir; face.next = null; }
  else if (face.next !== dir) { face.next = dir; face.since = now; }
  else if (now - face.since >= HOLD_MS) { face.dir = dir; face.next = null; }
  return face.dir;
}
export const newFace = () => ({ dir: 0, next: null, since: 0, at: -1e9 });
// elapsed: 그 동작이 시작된 뒤 ms(대기·걷기는 시계). impact: 타격 시점 ms. dir: 바라보는 줄
export function gmFrame(state, elapsed, impact = 180, dir = 0) {
  if (state === 'walk') return [dir, Math.floor(elapsed / WALK_MS) % 4];
  if (state === 'attack' || state === 'skill') return [ATTACK_ROW, elapsed < impact * 0.55 ? 0 : elapsed < impact ? 1 : elapsed < impact + 130 ? 2 : 3];
  if (state === 'hit') return [HURT_ROW, 0];
  if (state === 'down') return [HURT_ROW, elapsed < 450 ? 1 : elapsed < 1500 ? 2 : 3];
  return [dir, dir === 0 ? Math.floor(elapsed / FACE_MS) % 4 : 0];
}
// 걷기 상하 바운스(원본 1px)
export const bob = (state, col) => (state === 'walk' && col % 2 ? -1 : 0);
export async function loadGm() {
  const res = await fetch('/gm-v2.3/gm_body_48x48.png');
  if (!res.ok) throw new Error('load failed: gm');
  const blob = await res.blob();
  return Promise.all(Array.from({ length: HURT_ROW + 1 }, (_, row) =>
    Promise.all(Array.from({ length: 4 }, (_, col) => createImageBitmap(blob, col * 48, row * 48, 48, 48)))));
}
export function drawGm(ctx, frames, view, [row, col], flip, lift = 0) {
  ctx.clearRect(0, 0, view.w, view.h);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (flip && row >= ATTACK_ROW) { ctx.translate(view.w, 0); ctx.scale(-1, 1); }
  ctx.drawImage(frames[row][col], view.x, view.y + lift);
  ctx.restore();
}

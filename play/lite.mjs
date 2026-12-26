// 저사양 모드. 기본은 꺼짐(그래픽 그대로). 켜면 입자·오라·흔들림·바닥 해상도만 줄인다.
export const LITE_KEY = 'gm-lite';
export function readLite(storage) { try { return storage?.getItem(LITE_KEY) === '1'; } catch { return false; } }
const store = () => { try { return globalThis.localStorage; } catch { return null; } };
export const lite = { on: readLite(store()) };
export function setLite(on, storage = store()) {
  lite.on = Boolean(on);
  try { storage?.setItem(LITE_KEY, lite.on ? '1' : '0'); } catch { /* 저장이 막혀도 이번 접속에는 적용 */ }
  return lite.on;
}
// 저사양일 때 두 번 중 한 번을 건너뛴다(true = 건너뜀).
export function thinner() { let turn = 0; return () => lite.on && (turn ^= 1) === 0; }
// 마을 바닥 캔버스 배율. 저사양은 1, 기본은 2.5 이되 화면 1px 당 1.5px 을 넘지 않는다.
export const mapScale = zoom => lite.on ? 1 : Math.min(2.5, 1.5 * zoom);
// 논리 px 좌표가 화면(여유 포함) 안인가. 화면이 채우고, 연출 모듈이 화면 밖 그리기를 건너뛸 때 묻는다.
export const sight = { has: () => true };

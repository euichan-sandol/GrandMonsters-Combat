// 움직이는 표식(캐릭터·몬스터)은 left/top 대신 translate3d 로 옮긴다: 걸을 때마다 레이아웃을 다시 계산하지 않는다.
// 다른 코드가 읽고 쓰는 el.style.left/top(퍼센트 문자열)은 그대로 동작하도록 그 요소의 style 만 감싼다.
const pinned = new Set(), sizes = new WeakMap(), watched = new WeakSet();

const measure = stage => sizes.set(stage, { w: stage.clientWidth, h: stage.clientHeight });
// 'left …,top …' 로 적힌 전환을 translate 전환으로 바꾼다
export const moveTransition = value => String(value).split(',top ')[0].replace(/^left /, 'translate ');
export const offset = (x, y, size) => (parseFloat(x) || 0) * size.w / 100 + 'px ' + (parseFloat(y) || 0) * size.h / 100 + 'px 0px';

function watch(stage) {
  if (watched.has(stage)) return;
  watched.add(stage);
  if (!globalThis.ResizeObserver) return;
  new ResizeObserver(() => {
    measure(stage);
    for (const item of pinned) {
      if (!item.el.isConnected) { pinned.delete(item); continue; }
      if (item.stage === stage) item.move(true);
    }
  }).observe(stage);
}

export function pin(el, stage) {
  if (el.pinned || !stage) return;
  el.pinned = true;
  const real = el.style;
  let x = real.left, y = real.top, placed = false;
  if (!sizes.get(stage)?.w) measure(stage);
  const item = { el, stage, move(jump) {
    const size = sizes.get(stage);
    if (!size?.w) return;
    if (jump || !placed) real.transition = 'none';   // 처음 놓거나 화면 크기가 바뀌면 미끄러지지 않는다
    real.translate = offset(x, y, size);
    placed = true;
  } };
  const proxy = new Proxy(real, {
    get(target, key) {
      if (key === 'left') return x;
      if (key === 'top') return y;
      const value = target[key];
      return typeof value === 'function' ? value.bind(target) : value;
    },
    set(target, key, value) {
      if (key === 'left') { if (x !== value) { x = value; item.move(); } }
      else if (key === 'top') { if (y !== value) { y = value; item.move(); } }
      else if (key === 'transition') target.transition = moveTransition(value);
      else target[key] = value;
      return true;
    },
  });
  real.left = real.top = '0px';
  Object.defineProperty(el, 'style', { configurable: true, get: () => proxy, set: value => { real.cssText = value; } });
  pinned.add(item);
  if (pinned.size > 200) for (const other of pinned) if (!other.el.isConnected && other !== item) pinned.delete(other);
  watch(stage);
  item.move();
}

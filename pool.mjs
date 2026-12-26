// 고정 크기 객체 풀: 처음에 size 개를 만들어 두고 돌려쓴다. 가득 차면 가장 오래된 것을 다시 쓴다.
// items 는 살아 있는 것(오래된 순). 그릴 때 뒤에서부터 돌면서 release(i) 하면 순서가 유지된다.
export function createPool(size, blank) {
  const items = [], free = Array.from({ length: size }, () => ({ ...blank }));
  return {
    size, items,
    get length() { return items.length; },
    take() {
      const item = free.pop() ?? items.shift();
      items.push(item);
      return item;
    },
    release(i) {
      free.push(items[i]);
      items.copyWithin(i, i + 1);   // splice 와 달리 새 배열을 만들지 않는다
      items.length--;
    },
    clear() { while (items.length) free.push(items.pop()); },
  };
}

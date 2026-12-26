// 응답 한 벌을 만드는 동안(읽기만 하는 구간)에는 같은 DB 조회를 한 번만 한다. 구간 밖에서는 매번 새로 읽는다.
let cache = null;
export function readPass(build) {
  cache = new Map();
  try { return build(); } finally { cache = null; }
}
export function once(owner, key, read) {
  if (!cache) return read();
  let byKey = cache.get(owner);
  if (!byKey) cache.set(owner, byKey = new Map());
  let value = byKey.get(key);
  if (value === undefined) byKey.set(key, value = read());
  return value;
}

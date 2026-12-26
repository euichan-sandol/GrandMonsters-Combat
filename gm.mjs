// 운영자(GM): 권한은 서버 DB 의 gm_admins 표에만 있다(gm-grant.mjs 로 서버 PC 에서만 부여).
// hide = 다른 사람 화면에서 숨김, god = 피해·빙결을 받지 않음. 서버를 다시 켜면 둘 다 꺼진다.
export function createGm(db) {
  db.exec('CREATE TABLE IF NOT EXISTS gm_admins (character_id TEXT PRIMARY KEY)');
  const read = db.prepare('SELECT 1 AS ok FROM gm_admins WHERE character_id=?');
  const toggles = new Map();   // id → { hide, god } (메모리에만)
  // 서버는 틱·요청마다 newPass() 를 부르고 그 사이에는 한 번 물어본 답을 다시 쓴다.
  // newPass 를 부르지 않는 곳(테스트 등)은 매번 DB 에 묻는다.
  let memo = null;
  const isAdmin = id => {
    if (!memo) return Boolean(read.get(id));
    let ok = memo.get(id);
    if (ok === undefined) memo.set(id, ok = Boolean(read.get(id)));
    return ok;
  };
  const newPass = () => { if (memo) memo.clear(); else memo = new Map(); };
  const flag = (id, key) => Boolean(toggles.get(id)?.[key]) && isAdmin(id);
  function set(id, key, on) {
    if (!isAdmin(id)) return false;
    const t = toggles.get(id) ?? toggles.set(id, { hide: false, god: false }).get(id);
    t[key] = on ?? !t[key];
    return t[key];
  }
  return { isAdmin, newPass, set, hidden: id => flag(id, 'hide'), god: id => flag(id, 'god') };
}

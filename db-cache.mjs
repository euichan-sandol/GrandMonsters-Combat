// SQLite 읽기 캐시. 같은 SELECT + 같은 값은 메모리에서 돌려주고, 실제로 바뀐 쓰기가 있을 때만 버린다.
// - 캐릭터(character_id·token)로 좁혀진 읽기/쓰기는 그 캐릭터 것만 버린다. 좁힐 수 없으면 그 표 전체를 버린다.
// - INSERT OR IGNORE 처럼 바뀐 줄이 0이면 아무것도 버리지 않는다. ROLLBACK·exec 쓰기는 전부 버린다.
// - 다른 프로세스(gm-grant 등)가 쓴 것은 refresh() 가 PRAGMA data_version 으로 알아채고 전부 버린다.
// 게임 코드는 그대로 db.prepare 를 쓰면 되고, 무효화를 따로 부를 필요가 없다.
const KEYS = ['character_id', 'token'];
const VOLATILE = /\b(random|changes|last_insert_rowid|julianday|datetime|date|time|strftime|unixepoch)\s*\(|CURRENT_(TIME|DATE|TIMESTAMP)/i;
const WRITES = /\b(INSERT|UPDATE|DELETE|REPLACE|ALTER|DROP|CREATE)\b/i;
const marks = text => (text.match(/\?/g) ?? []).length;

// '열=?' 가 AND 로만 이어진 WHERE 에 있으면 { col, at(몇 번째 ?) }
function keyIn(sql) {
  const w = sql.search(/\bWHERE\b/i);
  if (w < 0 || /\bOR\b|\?\d/i.test(sql.slice(w))) return null;
  for (const col of KEYS) {
    const m = new RegExp('(?<![\\w.])' + col + '\\s*=\\s*\\?', 'i').exec(sql.slice(w));
    if (m) return { col, at: marks(sql.slice(0, w + m.index)) };
  }
  return null;
}

export function describe(text) {
  const sql = text.replace(/\s+/g, ' ').trim();
  if (/^SELECT\b/i.test(sql)) {
    const tables = [...new Set([...sql.matchAll(/\b(?:FROM|JOIN) ([A-Za-z_]\w*)/gi)].map(m => m[1].toLowerCase()))];
    if (!tables.length || VOLATILE.test(sql) || /\bFROM \w+(?: (?:AS )?\w+)? ?,/i.test(sql)) return { type: 'pass' };
    const single = tables.length === 1 && (sql.match(/\bSELECT\b/gi).length === 1) && !/\bJOIN\b/i.test(sql);
    return { type: 'read', tables, scope: single ? keyIn(sql) : null };
  }
  const head = /^(INSERT(?: OR \w+)? INTO|REPLACE INTO|UPDATE(?: OR \w+)?|DELETE FROM) ([A-Za-z_]\w*)/i.exec(sql);
  if (!head) return WRITES.test(sql) && !/^PRAGMA\b/i.test(sql) ? { type: 'write', table: null, scope: null } : { type: 'pass' };
  const table = head[2].toLowerCase(), verb = head[1].toUpperCase();
  let scope = null;
  if (!/REPLACE/.test(verb) && !/\bSELECT\b/i.test(sql)) {
    if (verb.startsWith('INSERT')) {
      const m = /\(([^()]*)\) VALUES \(/i.exec(sql);
      if (m) {
        const cols = m[1].split(',').map(c => c.trim().toLowerCase()), values = [];
        let depth = 0, from = m.index + m[0].length;
        for (let i = from; i < sql.length && depth >= 0; i++) {
          if (sql[i] === '(') depth++;
          else if (sql[i] === ')') depth--;
          if (depth < 0 || (depth === 0 && sql[i] === ',')) { values.push(sql.slice(from, i).trim()); from = i + 1; }
        }
        const conflict = /\bON CONFLICT\b ?(\(([^)]*)\))?(.*)$/i.exec(sql);
        for (const col of KEYS) {
          const i = cols.indexOf(col);
          if (i < 0 || values[i] !== '?') continue;
          // 겹침 처리가 다른 캐릭터의 줄을 고칠 수 있으면 좁히지 않는다
          if (conflict && !(new RegExp('\\b' + col + '\\b', 'i').test(conflict[2] ?? '') && !new RegExp('\\b' + col + ' ?=', 'i').test(conflict[3]))) continue;
          scope = { col, at: marks(values.slice(0, i).join(',')) };
          break;
        }
      }
    } else {
      const found = keyIn(sql), set = /\bSET\b(.*?)\bWHERE\b/i.exec(sql)?.[1] ?? '';
      if (found && !new RegExp('\\b' + found.col + ' ?=', 'i').test(set)) scope = found;
    }
  }
  return { type: 'write', table, scope };
}

// node:sqlite 의 줄은 원형이 없는 객체라 그대로 맞춘다
const copy = row => row === undefined ? undefined : { __proto__: null, ...row };

export function readCached(db, { max = 100000 } = {}) {
  const tables = new Map();   // 표 → { any: Map, by: Map(열 → Map(값 → Map)), gen }
  const joined = new Map();   // 여러 표를 읽는 조회: 키 → { gens, value }
  let size = 0, ids = 0, epoch = 0, seen;
  const table = name => { let t = tables.get(name); if (!t) tables.set(name, t = { any: new Map(), by: new Map(), gen: 0 }); return t; };
  const flush = () => { tables.clear(); joined.clear(); size = 0; epoch++; };
  function invalidate({ table: name, scope }, params) {
    if (!name) return flush();
    const t = table(name);
    t.gen++; t.any.clear();
    const value = scope && params[scope.at];
    if (scope && (typeof value === 'string' || typeof value === 'number')) {
      for (const [col, values] of t.by) if (col !== scope.col) values.clear();
      t.by.get(scope.col)?.delete(value);
    } else t.by.clear();
  }
  // 읽은 값이 들어갈 칸
  function slot(info, params) {
    const t = table(info.tables[0]), value = info.scope && params[info.scope.at];
    if (!info.scope || (typeof value !== 'string' && typeof value !== 'number')) return t.any;
    let values = t.by.get(info.scope.col);
    if (!values) t.by.set(info.scope.col, values = new Map());
    let map = values.get(value);
    if (!map) values.set(value, map = new Map());
    return map;
  }
  const prepare = db.prepare.bind(db), exec = db.exec.bind(db);
  const version = prepare('PRAGMA data_version');
  db.exec = sql => {
    try { return exec(sql); }
    finally { if (/\bROLLBACK\b/i.test(sql) || WRITES.test(sql)) flush(); }
  };
  db.prepare = sql => {
    const statement = prepare(sql), info = describe(sql), id = ids++;
    if (info.type === 'pass') return statement;
    if (info.type === 'write') {
      const write = method => (...params) => {
        let result;
        try { return result = statement[method](...params); }
        finally { if (!(method === 'run' && result && Number(result.changes) === 0)) invalidate(info, params); }
      };
      return { run: write('run'), get: write('get'), all: write('all') };
    }
    const read = (method, out) => (...params) => {
      let key;
      const one = params.length === 1 ? params[0] : null;
      try { key = id + method + (typeof one === 'string' ? '\0' + one : JSON.stringify(params)); } catch { return statement[method](...params); }
      if (info.tables.length > 1) {
        const hit = joined.get(key), gens = epoch + ':' + info.tables.map(name => table(name).gen).join();
        if (hit?.gens === gens) return out(hit.value);
        const value = statement[method](...params);
        if (++size > max) flush(); else joined.set(key, { gens, value });
        return out(value);
      }
      let map = slot(info, params);
      if (map.has(key)) return out(map.get(key));
      const value = statement[method](...params);
      if (++size > max) { flush(); map = slot(info, params); }
      map.set(key, value);
      return out(value);
    };
    return { get: read('get', copy), all: read('all', rows => rows.map(copy)), run: (...params) => statement.run(...params) };
  };
  db.refresh = () => {
    const now = version.get().data_version;
    if (now !== seen) { if (seen !== undefined) flush(); seen = now; }
  };
  db.refresh();
  return db;
}

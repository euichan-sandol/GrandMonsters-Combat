import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const page = readFileSync(new URL('./play/index.html', import.meta.url), 'utf8').replaceAll('\r', '');
// 화면 스크립트에서 함수 하나를 잘라 와 가짜 브라우저로 돌려 본다
const cut = head => { const from = page.indexOf('\n' + head); assert.ok(from >= 0, head); return page.slice(from, page.indexOf('\n}', from) + 2); };
const store = seed => { const map = new Map(Object.entries(seed)); return { map, getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) }; };

test('나가기: 소켓·룸에서 퇴장하고, 새 캐릭터는 하던 캐릭터 대신 같은 계정에 만들어진다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-exit-')), port = 18821;
  const child = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, GM_PORT: String(port), GM_DB: join(dir, 'e.db'), GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
  t.after(async () => { await new Promise(done => { child.once('exit', done); child.kill(); }); rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port + '/'); break; } catch { await new Promise(done => setTimeout(done, 100)); } }
  const post = async (url, body) => {
    const res = await fetch('http://127.0.0.1:' + port + url, { method: 'POST', body: JSON.stringify(body) });
    return { status: res.status, ...(res.ok && res.status !== 204 ? await res.json() : {}) };
  };
  const first = await post('/join', { nickname: '나가기일', species: 0 });
  const watcher = await post('/join', { nickname: '지켜보기', species: 0 });
  assert.equal((await post('/leave', { id: first.token })).status, 204);
  assert.equal((await post('/move', { id: first.token, dx: 0, dy: 0 })).status, 404, '퇴장한 토큰은 다시 /join 하기 전에는 움직일 수 없다');
  const seen = await post('/move', { id: watcher.token, dx: 0, dy: 0 });
  assert.ok(!seen.players.some(p => p.name === '나가기일'), '다른 사람 화면에서도 사라진다');
  const next = await post('/join', { nickname: '나가기이', species: 12, account: first.account });
  assert.notEqual(next.token, first.token);
  const list = await post('/characters', { account: first.account, claim: [] });
  assert.deepEqual(list.characters.map(c => c.name).sort(), ['나가기이', '나가기일']);
  assert.match(page, /profile\?\.nickname\?\{\.\.\.profile,account\}:\{\.\.\.profile,id:token\}/);
});

test('나가기: 자동 입장 상태를 지우고 계정은 남긴다', () => {
  for (const account of ['acct', null]) {
    const localStorage = store({ gm: 'tok', 'gm-account': 'acct' }), sessionStorage = store({ 'gm-new': '1' });
    let replaced = null;
    const run = new Function('localStorage', 'sessionStorage', 'history', 'location', 'account',
      `const storageKey='gm'; let token='tok', savedToken='tok'; const past=()=>[];${cut('function forgetEntry(){')}
       forgetEntry(); return [token, savedToken];`);
    const after = run(localStorage, sessionStorage, { replaceState: (a, b, url) => { replaced = url; } }, { search: '?char=abc&perf=1', pathname: '/' }, account);
    assert.deepEqual(after, [null, null]);
    assert.equal(localStorage.getItem('gm'), null);
    assert.equal(sessionStorage.getItem('gm-new'), null);
    assert.equal(localStorage.getItem('gm-account'), 'acct');
    assert.equal(replaced, '/?perf=1');
    // 계정이 없는 아주 예전 저장이면 캐릭터를 잃지 않게 '이전 캐릭터'에 남긴다
    assert.equal(Boolean(localStorage.getItem('gm-past')), account === null);
  }
  assert.match(cut('leave.onclick=async()=>{'), /forgetEntry\(\);[\s\S]*openHome\(\);/);
});

test('나가기 뒤 목록을 못 받아도 하던 캐릭터로 다시 들어가지 않는다', async () => {
  const source = cut('async function openHome(');
  assert.ok(!/\bsync\(\{\},true\)/.test(source));
  const made = [];
  const center = { querySelector: () => null, append: el => made.push(el) };
  let joins = 0;
  // import() 는 여기서 실패한다 = 목록을 못 받은 상황
  const openHome = new Function('sync', 'center', 'document', 'entry', 'roster', 'account',
    `let token='tok'; const past=()=>[];${source.replace("await import('/roster.mjs')", 'await Promise.reject(new Error(404))')} return openHome;`)(
    () => joins++, center, { createElement: () => ({}) }, {}, { hide() {} }, 'acct');
  await openHome();
  assert.equal(joins, 0);
  assert.equal(made[0].id, 'roster-retry');
});

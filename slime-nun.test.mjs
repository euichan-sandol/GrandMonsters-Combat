// 슬라임 수녀: 치유·보호 규칙(holy.mjs)과 실제 서버에서의 생성 → 장착 → 3타 · Q · E · 미끄러짐 → 재시작 후 복원
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { SPECIES, SKILL2, DASH, attackInterval } from './balance.mjs';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createHoly } from './holy.mjs';
import { IMPACT } from './combat.mjs';

test('치유진은 반경 안 같은 구역 아군을 3번 회복하고, 파동 보호는 받는 피해를 줄인다', () => {
  const db = new DatabaseSync(':memory:'), rewards = createRewards(db);
  const battle = createBattle({ rewards, speciesOf: () => 0 }), holy = createHoly({ battle });
  const at = (id, x, zone = 'field') => ({ id, x, y: 50, zone, species: 0 });
  const nun = at('n', 20), ally = at('a', 24), far = at('f', 80), elsewhere = at('e', 20, 'village');
  for (const p of [nun, ally, far, elsewhere]) battle.damagePlayer(p, 100, 0);
  const before = battle.view('a', 0).hp;
  holy.cast(nun, 'cross_wood', 1000);
  holy.step(1000 + IMPACT.skill + 5000, [nun, ally, far, elsewhere]);
  const max = battle.view('a', 0).maxHp, each = Math.round(max * SPECIES.slime_nun.skill.heal.cross_wood);
  assert.equal(battle.view('a', 0).hp, Math.min(max, before + each * 3));
  assert.equal(battle.view('f', 0).hp, before);
  assert.equal(battle.view('e', 0).hp, before);
  assert.deepEqual([...new Set(holy.heals.map(h => h.player))].sort(), ['a', 'n']);
  assert.deepEqual(holy.bless(nun, [nun, ally, far, elsewhere], 'cross_wood', 20000).map(p => p.id), ['n', 'a']);
  const hp = battle.view('a', 0).hp, hpFar = battle.view('f', 0).hp;
  battle.damagePlayer(ally, 40, 20001); battle.damagePlayer(far, 40, 20001);
  assert.ok(hp - battle.view('a', 0).hp < hpFar - battle.view('f', 0).hp);
});

const port = 18793, base = 'http://127.0.0.1:' + port, wait = ms => new Promise(r => setTimeout(r, ms));
const post = (url, body) => fetch(base + url, { method: 'POST', body: JSON.stringify(body) });
const json = async (url, body) => (await post(url, body)).json();
async function start(db, dir) {
  const child = spawn(process.execPath, ['server.mjs'], { cwd: fileURLToPath(new URL('.', import.meta.url)), env: { ...process.env, GM_PORT: String(port), GM_DB: db, GM_BACKUP_DIR: join(dir, 'backups') }, stdio: 'ignore' });
  for (let i = 0; i < 200; i++) { try { await fetch(base); break; } catch { await wait(50); } }
  return { async stop() { child.kill(); await once(child, 'exit'); } };
}

test('슬라임 수녀: 생성·장착·3타·Q 치유·E 파동·미끄러짐·보관 코드 복원', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-nun-')), file = join(dir, 'n.sqlite');
  let server = await start(file, dir);
  try {
    const made = await json('/join', { nickname: 'Sister', species: 11 }), id = made.token;
    assert.equal(made.players.find(p => p.id === made.self).species, 11);
    const db = new DatabaseSync(file); db.exec('PRAGMA busy_timeout=5000');
    const cid = db.prepare('SELECT id FROM characters WHERE token=?').get(id).id;
    assert.equal((await post('/equip', { id, slot: 'mainhand', item: 'greatsword' })).status, 400);
    for (const item of ['cross_silver', 'cross_gold']) db.prepare('INSERT OR IGNORE INTO equipment_items (character_id,item_id) VALUES (?,?)').run(cid, item);
    assert.equal((await post('/equip', { id, slot: 'mainhand', item: 'cross_gold' })).status, 200);
    db.prepare('INSERT OR REPLACE INTO equipment_plus VALUES (?,?,?)').run(cid, 'cross_gold', 3);
    const gap = attackInterval('cross_gold') + 40, steps = [];
    for (let i = 0; i < 3; i++) { const r = await json('/attack', { id }); assert.equal(r.style, 'holy'); steps.push(r.step); await wait(gap); }
    assert.deepEqual(steps, [1, 2, 3]);
    const q = await json('/skill', { id });
    assert.ok(q.cooldown > SPECIES.slime_nun.skill.cooldownMs - 500);
    const circle = (await json('/move', { id, dx: 0, dy: 0 })).holy.circles;
    assert.deepEqual(circle.map(c => [c.r, c.w]), [[SPECIES.slime_nun.skill.radius.cross_gold, 'cross_gold']]);
    await wait(gap);
    // E 는 Lv.3 해금: 그 전에는 거절
    assert.equal((await post('/skill2', { id })).status, 403);
    db.prepare('INSERT OR IGNORE INTO reward_progress (character_id) VALUES (?)').run(cid);
    db.prepare('UPDATE reward_progress SET xp=1000 WHERE character_id=?').run(cid);
    const e = await json('/skill2', { id });
    assert.ok(e.cooldown2 > SKILL2.slime_nun.cooldownMs - 500);
    const after = await json('/move', { id, dx: 0, dy: 0 });
    assert.ok(after.players.find(p => p.id === after.self).bless > 0);
    const dash = await json('/dash', { id, dx: 1, dy: 0 });
    assert.deepEqual([dash.ok, dash.kind], [true, DASH.slime_nun.kind]);
    const { code } = await json('/keep-code', { id });
    db.close();
    await server.stop();
    server = await start(file, dir);
    assert.equal((await json('/join', { code })).token, id);
    const view = await json('/move', { id, dx: 0, dy: 0 }), me = view.players.find(p => p.id === view.self);
    assert.deepEqual([me.species, me.gear.main, me.gear.mainPlus], [11, 'cross_gold', 3]);
  } finally { await server.stop(); rmSync(dir, { recursive: true, force: true }); }
});

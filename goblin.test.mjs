// 고블린 분쇄자: 실제 서버를 띄워 생성 → 무기 → 3타 · Q · E · 어깨치기 → 재시작 후 복원
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { SPECIES, SKILL2, DASH, ITEMS, attackInterval } from './balance.mjs';

const port = 18791, base = 'http://127.0.0.1:' + port, wait = ms => new Promise(r => setTimeout(r, ms));
const post = (url, body) => fetch(base + url, { method: 'POST', body: JSON.stringify(body) });
const json = async (url, body) => (await post(url, body)).json();
async function start(db, dir) {
  const child = spawn(process.execPath, ['server.mjs'], { cwd: fileURLToPath(new URL('.', import.meta.url)), env: { ...process.env, GM_PORT: String(port), GM_DB: db, GM_BACKUP_DIR: join(dir, 'backups') }, stdio: 'ignore' });
  for (let i = 0; i < 200; i++) { try { await fetch(base); break; } catch { await wait(50); } }
  return { async stop() { child.kill(); await once(child, 'exit'); } };
}

test('고블린 분쇄자: 생성·장착·3타·Q·E·어깨치기·보관 코드 복원', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-goblin-')), file = join(dir, 'g.sqlite');
  let server = await start(file, dir);
  try {
    const made = await json('/join', { nickname: 'Crusher', species: 2 }), id = made.token;
    assert.equal(made.players.find(p => p.id === made.self).species, 2);
    const db = new DatabaseSync(file); db.exec('PRAGMA busy_timeout=5000');
    const cid = db.prepare('SELECT id FROM characters WHERE token=?').get(id).id;
    // 다른 직업 무기는 거절, 산 무기는 장착
    assert.equal((await post('/equip', { id, slot: 'mainhand', item: 'greatsword' })).status, 400);
    for (const item of ['axe_iron', 'hammer_war']) db.prepare('INSERT OR IGNORE INTO equipment_items (character_id,item_id) VALUES (?,?)').run(cid, item);
    assert.equal((await post('/equip', { id, slot: 'mainhand', item: 'hammer_war' })).status, 200);
    db.prepare('INSERT OR REPLACE INTO equipment_plus VALUES (?,?,?)').run(cid, 'hammer_war', 3);
    const gap = attackInterval('hammer_war') + 40, steps = [];
    for (let i = 0; i < 3; i++) { const r = await json('/attack', { id }); assert.equal(r.style, 'club'); steps.push(r.step); await wait(gap); }
    assert.deepEqual(steps, [1, 2, 3]);
    const q = await post('/skill', { id });
    assert.equal(q.status, 200);
    assert.ok((await q.json()).cooldown > SPECIES.goblin.skill.cooldownMs - 500);
    await wait(gap);
    // E 는 Lv.3 해금: 그 전에는 거절
    assert.equal((await post('/skill2', { id })).status, 403);
    db.prepare('INSERT OR IGNORE INTO reward_progress (character_id) VALUES (?)').run(cid);
    db.prepare('UPDATE reward_progress SET xp=1000 WHERE character_id=?').run(cid);
    const e = await json('/skill2', { id });
    assert.ok(e.cooldown2 > SKILL2.goblin.cooldownMs - 500);
    const dash = await json('/dash', { id, dx: 1, dy: 0 });
    assert.deepEqual([dash.ok, dash.kind], [true, DASH.goblin.kind]);
    const { code } = await json('/keep-code', { id });
    db.close();
    await server.stop();
    server = await start(file, dir);
    const back = await json('/join', { code });
    assert.equal(back.token, id);
    const view = await json('/move', { id, dx: 0, dy: 0 }), me = view.players.find(p => p.id === view.self);
    assert.equal(me.species, 2);
    assert.equal(me.gear.main, 'hammer_war');
    assert.equal(me.gear.mainPlus, 3);
    assert.ok(ITEMS.hammer_war.attack > ITEMS.axe_iron.attack);
  } finally { await server.stop(); rmSync(dir, { recursive: true, force: true }); }
});

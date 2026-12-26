import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

async function world(t, port, list) {
  const dir = mkdtempSync(join(tmpdir(), 'gm-preview-')), file = join(dir, 'p.db');
  let child;
  const start = async () => {
    child = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, GM_PORT: String(port), GM_DB: file, GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
    for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port); return; } catch { await new Promise(done => setTimeout(done, 100)); } }
    throw new Error('server did not start');
  };
  const stop = async () => { child.kill(); await once(child, 'exit'); };
  t.after(async () => { await stop(); rmSync(dir, { recursive: true, force: true }); });
  const json = async (url, body) => (await fetch('http://127.0.0.1:' + port + url, { method: 'POST', body: JSON.stringify(body) })).json();
  await start();
  const made = [];
  for (const [name, species] of list) made.push(await json('/join', { nickname: name, species }));
  await stop();
  const db = new DatabaseSync(file);
  for (const p of made) {
    db.prepare('INSERT INTO reward_progress (character_id,xp,shards) VALUES (?,900000000,0) ON CONFLICT(character_id) DO UPDATE SET xp=900000000').run(p.self);
    db.prepare('INSERT INTO character_stats (character_id,str,dex,int,vit,luk) VALUES (?,19,19,19,19,19) ON CONFLICT(character_id) DO UPDATE SET str=19,dex=19,int=19,vit=19,luk=19').run(p.self);
  }
  return { db, made, start, json, state: p => json('/move', { id: p.token, dx: 0, dy: 0 }) };
}

test('용족(강화 무기·화룡의 심장, STR 19·VIT 19): 미리보기는 오르고, 올린 뒤 공격력과 정확히 같다', async t => {
  const w = await world(t, 18841, [['화룡이', 3]]), [dk] = w.made;
  w.db.prepare("INSERT INTO equipment_plus (character_id,item_id,level) VALUES (?, 'claw-dragonkin', 5) ON CONFLICT(character_id,item_id) DO UPDATE SET level=5").run(dk.self);
  w.db.prepare("INSERT INTO character_trait (character_id,trait) VALUES (?, 'dk-wyrmheart') ON CONFLICT(character_id) DO UPDATE SET trait=excluded.trait").run(dk.self);
  await w.start(); await w.json('/join', { id: dk.token });
  for (const key of ['str', 'vit']) {
    const before = await w.state(dk), next = before.formula.next[key];
    assert.ok(next.attack > before.progress.attack, key + ' ' + before.progress.attack + ' → ' + next.attack);
    assert.equal((await w.json('/stat', { id: dk.token, stats: { [key]: 1 } })).ok, true);
    const after = await w.state(dk);
    assert.equal(after.progress.attack, next.attack, key);
    assert.equal(after.life.maxHp, next.maxHp, key);
  }
});

test('모든 직업·모든 스탯: 미리보기 공격력·최대 체력이 실제 적용 결과와 같다', async t => {
  const w = await world(t, 18842, [['전사', 0], ['궁수', 10], ['법사', 4], ['바드', 12], ['고블린', 2], ['수녀', 11]]);
  await w.start();
  for (const p of w.made) await w.json('/join', { id: p.token });
  for (const p of w.made) for (const key of ['str', 'dex', 'int', 'vit', 'luk']) {
    const before = await w.state(p), next = before.formula.next[key];
    assert.ok(next.attack >= before.progress.attack);
    assert.equal((await w.json('/stat', { id: p.token, stats: { [key]: 1 } })).ok, true, key);
    const after = await w.state(p);
    assert.equal(after.progress.attack, next.attack, p.self + ' ' + key);
    assert.equal(after.life.maxHp, next.maxHp, p.self + ' ' + key);
  }
});

test('능력치 창은 공격력을 따로 계산하지 않고 서버 값을 그대로 쓴다', () => {
  const page = readFileSync(new URL('./play/index.html', import.meta.url), 'utf8');
  const body = page.slice(page.indexOf('function renderStats('), page.indexOf('async function spendStat('));
  assert.ok(body.includes('ctx.next?.[key]') && body.includes('next.attack'));
  assert.ok(!page.includes('finalAttack('));
});

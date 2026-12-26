import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

test('인벤토리: "장착 중"은 실제로 착용한 장비에만 붙는다(모든 직업)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-inv-')), port = 18000 + Math.floor(Math.random() * 900);
  let child;
  const start = async () => {
    child = spawn(process.execPath, ['server.mjs'], { cwd: fileURLToPath(new URL('.', import.meta.url)), env: { ...process.env, GM_PORT: String(port), GM_DB: join(dir, 't.sqlite'), GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
    for (let i = 0; i < 200; i++) { try { await fetch('http://127.0.0.1:' + port); break; } catch { await new Promise(r => setTimeout(r, 50)); } }
  };
  const stop = async () => { child.kill(); await once(child, 'exit'); };
  const json = async (path, body) => { const r = await fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) }); const text = await r.text(); return text ? JSON.parse(text) : {}; };
  try {
    await start();
    const seen = [];
    for (let species = 0; species < 30; species++) {
      const made = await json('/join', { nickname: 'S' + species, species });
      if (!made.token) continue;
      const state = await json('/move', { id: made.token, dx: 0, dy: 0 });
      if (!state.inventory) continue;
      const worn = new Set(state.equipment.slots.map(s => s.item?.id).filter(Boolean));
      const wrong = state.inventory.filter(i => i.equipped && !worn.has(i.id));
      assert.deepEqual(wrong.map(i => i.id), [], '직업 ' + species);
      seen.push(species);
    }
    assert.ok(seen.includes(0) && seen.includes(10) && seen.length >= 4, '확인한 직업 ' + seen);
    // 활 직업이 다른 활을 끼면 기본 활은 더 이상 '장착 중'이 아니다
    const archer = await json('/join', { nickname: 'Bow', species: 10 });
    await stop();
    const db = new DatabaseSync(join(dir, 't.sqlite'));
    db.prepare('INSERT OR IGNORE INTO equipment_items VALUES (?,?)').run(archer.self, 'shortbow-t2');
    db.prepare('INSERT OR REPLACE INTO equipment_slots VALUES (?,?,?)').run(archer.self, 'mainhand', 'shortbow-t2');
    db.close();
    await start();
    await json('/join', { id: archer.token });
    const bag = (await json('/move', { id: archer.token, dx: 0, dy: 0 })).inventory;
    assert.deepEqual(bag.filter(i => i.equipped).map(i => i.id), ['shortbow-t2']);
  } finally { child.kill(); rmSync(dir, { recursive: true, force: true }); }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRecovery } from './recovery.mjs';
import { backupNow } from './backup.mjs';

test('보관 코드는 캐릭터마다 하나이고 계속 쓸 수 있다', () => {
  const db = new DatabaseSync(':memory:'), r = createRecovery(db);
  const code = r.get('a');
  assert.equal(code.length, 16);
  assert.equal(createRecovery(db).get('a'), code);
  assert.notEqual(r.get('b'), code);
  assert.equal(r.find(code.toLowerCase().replace(/(.{4})/g, '$1-')), 'a');
  assert.equal(r.find(code), 'a');
  assert.equal(r.find('ABCDEFGH'), null);
});

test('백업: 빈 저장 파일은 건너뛰고, 최근 것만 남긴다', () => {
  const db = new DatabaseSync(':memory:'), dir = mkdtempSync(join(tmpdir(), 'gm-bk-'));
  db.exec('CREATE TABLE characters (token TEXT)');
  assert.equal(backupNow(db, dir), null);
  db.exec("INSERT INTO characters VALUES ('a')");
  for (let i = 0; i < 4; i++) backupNow(db, dir, { keep: 2, now: new Date(Date.UTC(2026, 0, 1, 0, 0, i)) });
  assert.deepEqual(readdirSync(dir).sort(), ['save-20260101-000002.sqlite', 'save-20260101-000003.sqlite']);
  const copy = new DatabaseSync(join(dir, 'save-20260101-000003.sqlite'));
  assert.equal(copy.prepare('SELECT token FROM characters').get().token, 'a');
});

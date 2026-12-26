// 읽기 캐시: 캐시가 낡은 값을 돌려주지 않는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase, transaction } from './db-guard.mjs';
import { readCached, describe } from './db-cache.mjs';

test('쓰기·되돌리기·바깥 프로세스 쓰기 뒤에는 새 값을 읽는다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-cache-')), file = join(dir, 't.sqlite');
  const db = readCached(openDatabase(file));
  try {
    db.exec('CREATE TABLE bag (character_id TEXT, item TEXT, n INTEGER, PRIMARY KEY (character_id, item))');
    const add = db.prepare('INSERT INTO bag (character_id,item,n) VALUES (?,?,?) ON CONFLICT(character_id,item) DO UPDATE SET n=n+excluded.n');
    const get = db.prepare('SELECT n FROM bag WHERE character_id=? AND item=?');
    const all = db.prepare('SELECT SUM(n) AS n FROM bag');
    const give = db.prepare('UPDATE bag SET character_id=? WHERE character_id=? AND item=?');
    assert.equal(get.get('a', 'x'), undefined);
    add.run('a', 'x', 1); add.run('b', 'x', 5);
    assert.deepEqual([get.get('a', 'x').n, get.get('b', 'x').n, all.get().n], [1, 5, 6]);
    get.get('a', 'x').n = 99;
    assert.equal(get.get('a', 'x').n, 1, '돌려준 줄을 고쳐도 캐시는 그대로');
    add.run('a', 'x', 2);
    assert.deepEqual([get.get('a', 'x').n, get.get('b', 'x').n, all.get().n], [3, 5, 8]);
    assert.throws(() => transaction(db, () => { add.run('a', 'x', 100); assert.equal(get.get('a', 'x').n, 103); throw new Error('취소'); }), /취소/);
    assert.equal(get.get('a', 'x').n, 3, '되돌린 뒤');
    give.run('c', 'a', 'x');   // 캐릭터를 옮기는 쓰기는 표 전체를 버린다
    assert.deepEqual([get.get('a', 'x'), get.get('c', 'x').n], [undefined, 3]);
    const other = new DatabaseSync(file);
    other.exec("UPDATE bag SET n=42 WHERE character_id='c'"); other.close();
    db.refresh();
    assert.equal(get.get('c', 'x').n, 42);
  } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('캐릭터로 좁힐 수 없는 SQL 은 좁히지 않는다', () => {
  assert.deepEqual(describe('SELECT n FROM bag WHERE item=? AND character_id=?').scope, { col: 'character_id', at: 1 });
  assert.equal(describe('SELECT n FROM bag WHERE character_id=? OR item=?').scope, null);
  assert.equal(describe('UPDATE bag SET character_id=? WHERE character_id=?').scope, null);
  assert.equal(describe('INSERT OR REPLACE INTO bag (character_id,item,n) VALUES (?,?,?)').scope, null);
  assert.equal(describe('INSERT INTO bag (character_id,item,n) VALUES (?,?,?) ON CONFLICT(item) DO UPDATE SET n=1').scope, null);
  assert.equal(describe('SELECT random() FROM bag').type, 'pass');
});

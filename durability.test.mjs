import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase, transaction } from './db-guard.mjs';
import { backupNow } from './backup.mjs';
import { createRewards } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';
import { createAffix } from './affix.mjs';

const temp = () => mkdtempSync(join(tmpdir(), 'gm-dur-'));
const clean = dir => rmSync(dir, { recursive: true, force: true });

test('저장 파일은 WAL 모드와 busy_timeout 5초로 열린다', () => {
  const dir = temp(), db = openDatabase(join(dir, 'a.sqlite'));
  try {
    assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
    assert.equal(db.prepare('PRAGMA busy_timeout').get().timeout, 5000);
  } finally { db.close(); clean(dir); }
});

test('백업은 최근 7개만 남기고 오래된 것부터 지운다. 다른 파일은 건드리지 않는다', () => {
  const dir = temp(), out = join(dir, 'bk'), db = openDatabase(join(dir, 'a.sqlite'));
  try {
    db.exec("CREATE TABLE characters (id TEXT); INSERT INTO characters VALUES ('a')");
    const names = Array.from({ length: 10 }, (_, i) => backupNow(db, out, { now: new Date(Date.UTC(2026, 0, i + 1)) }));
    writeFileSync(join(out, 'keep-me.txt'), 'x');
    backupNow(db, out, { now: new Date(Date.UTC(2026, 0, 11)) });
    const left = readdirSync(out);
    assert.equal(left.filter(f => f.startsWith('save-')).length, 7);
    assert.ok(left.includes('keep-me.txt') && left.includes(names[9]) && !left.includes(names[3]));
    const copy = openDatabase(join(out, names[9]));   // WAL 에 있던 내용까지 사본에 들어 있다
    assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM characters').get().n, 1);
    copy.close();
  } finally { db.close(); clean(dir); }
});

test('중간에 실패하면 골드·장비가 모두 원래대로, 겹친 묶음도 함께', () => {
  const dir = temp(), db = openDatabase(join(dir, 'a.sqlite'));
  try {
    const rewards = createRewards(db), equipment = createEquipment(db);
    rewards.grant({ characterId: 'a', xp: 0, gold: 500 });
    assert.throws(() => rewards.transact(() => {
      assert.ok(rewards.spendGold('a', 300));
      rewards.transact(() => equipment.grant('a', 'iron-sword'));
      throw new Error('중간 실패');
    }), /중간 실패/);
    assert.equal(rewards.progress('a').gold, 500);
    assert.equal(equipment.owns('a', 'iron-sword'), false);
    // 안쪽만 실패하면 바깥은 살아남는다
    transaction(db, () => {
      rewards.addGold('a', 1);
      assert.throws(() => transaction(db, () => { rewards.addGold('a', 100); throw new Error('x'); }));
    });
    assert.equal(rewards.progress('a').gold, 501);
  } finally { db.close(); clean(dir); }
});

test('희귀 장비 저장이 실패하면 옵션 기록도 남지 않는다', () => {
  const dir = temp(), db = openDatabase(join(dir, 'a.sqlite'));
  try {
    const equipment = createEquipment(db);
    const affix = createAffix(db, { equipment: { ...equipment, grant: () => { throw new Error('저장 실패'); } }, random: () => 0 });
    assert.throws(() => affix.roll('a', { species: 0, tier: 1, zone: 'field', chance: 1 }), /저장 실패/);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM affix_items').get().n, 0);
  } finally { db.close(); clean(dir); }
});

test('움직이는 표식: 퍼센트 좌표가 translate3d 픽셀로, 전환도 translate 로', async () => {
  const { offset, moveTransition } = await import('./play/place.mjs');
  assert.equal(offset('50%', '10%', { w: 960, h: 540 }), '480px 54px 0px');
  assert.equal(moveTransition('left var(--move,120ms) linear,top var(--move,120ms) linear'), 'translate var(--move,120ms) linear');
  assert.equal(moveTransition('left 230ms ease-out,top 230ms ease-out'), 'translate 230ms ease-out');
  assert.equal(moveTransition('none'), 'none');
});

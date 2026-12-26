import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync, backup } from 'node:sqlite';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createArrival, summoning, SUMMON_MS } from './arrival.mjs';
import { createOpeningFlow, OPENING_PAGES } from './play/opening.mjs';
import { SUMMON_TIME } from './play/summon-fx.mjs';

test('오프닝은 1장 → 2장 → 마을 입장 순서로 한 번만 끝난다', () => {
  const pages = [], done = [];
  const flow = createOpeningFlow({ onPage: n => pages.push(n), onDone: r => done.push(r) });
  assert.equal(flow.page, 0);
  flow.next();
  assert.deepEqual([flow.page, flow.done, pages], [1, false, [1]]);
  flow.next(); flow.next(); flow.skip();
  assert.deepEqual([flow.done, done], [true, [{ skipped: false }]]);
  assert.equal(OPENING_PAGES.length, 2);
  for (const page of OPENING_PAGES) assert.ok(existsSync(new URL('assets/opening/' + page.name, import.meta.url)));
  assert.equal(SUMMON_MS, SUMMON_TIME.total);
});

test('건너뛰기는 바로 끝내고, seenOpening 은 저장 파일을 옮겨도 남는다', async () => {
  const done = [];
  createOpeningFlow({ onDone: r => done.push(r) }).skip();
  assert.deepEqual(done, [{ skipped: true }]);
  const dir = mkdtempSync(join(tmpdir(), 'gm-op-'));
  const db = new DatabaseSync(join(dir, 'a.sqlite'));
  db.exec('CREATE TABLE characters (token TEXT PRIMARY KEY, id TEXT NOT NULL)');
  db.exec("INSERT INTO characters VALUES ('t0','old')");
  const arrival = createArrival(db);
  db.exec("INSERT INTO characters (token,id) VALUES ('t1','new')");
  assert.deepEqual([arrival.seen('old'), arrival.seen('new')], [true, false]);   // 기존 캐릭터에게는 안 뜬다
  assert.equal(arrival.markSeen('new'), true);
  assert.equal(arrival.markSeen('new'), false);
  await backup(db, join(dir, 'b.sqlite'));
  db.close();
  const restored = new DatabaseSync(join(dir, 'b.sqlite'));
  assert.equal(createArrival(restored).seen('new'), true);
  restored.close();
  rmSync(dir, { recursive: true, force: true });
  assert.equal(summoning({ summon: { at: 1000 } }, 1000 + SUMMON_MS - 1), true);
  assert.equal(summoning({ summon: { at: 1000 } }, 1000 + SUMMON_MS), false);
});

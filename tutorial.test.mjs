import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync, backup } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createArrival } from './arrival.mjs';
import { createTutorial, spotOf, TUTORIAL_STEPS, MOVE_GOAL } from './play/tutorial.mjs';
import { PLACES, exitFor } from './maps.mjs';

test('실제 행동이 확인되면 한 단계씩 넘어간다', () => {
  const done = [], flow = createTutorial({ onDone: r => done.push(r) });
  const me = { zone: 'village', x: 240, y: 182, boardOpen: false };
  const step = extra => { flow.update({ ...me, ...extra }); return flow.step?.id; };
  assert.equal(step({ act: { type: 'attack', seq: 3 } }), 'move');     // 이동 전 공격은 세지 않는다
  assert.equal(step({ x: 240 + MOVE_GOAL - 1 }), 'move');
  me.x = 240 + MOVE_GOAL;
  assert.equal(step({ act: { type: 'attack', seq: 3 } }), 'attack');
  assert.equal(step({ act: { type: 'attack', seq: 3 } }), 'attack');   // 같은 동작이 남아 있는 것
  assert.equal(step({ act: { type: 'attack', seq: 4 } }), 'skill');
  assert.equal(step({ act: { type: 'attack', seq: 5 } }), 'skill');
  assert.equal(step({ act: { type: 'skill', seq: 6 } }), 'dash');
  assert.equal(step({ dash: { seq: 7 } }), 'board');
  assert.equal(step({ zone: 'field' }), 'board');
  assert.equal(step({ boardOpen: true }), 'field');
  assert.equal(step({}), 'field');
  step({ zone: 'field' });
  assert.deepEqual([flow.done, done], [true, [{ skipped: false }]]);
});

test('목표 좌표는 실제 게시판·사냥터 관문과 맞고, 화면 밖이면 가장자리를 가리킨다', () => {
  const at = id => TUTORIAL_STEPS.find(s => s.id === id).world;
  assert.equal(at('board').x, PLACES.quest.x);
  assert.equal(exitFor('village', at('field').x, at('field').y, 1, 0)?.zone, 'field');
  const view = { worldRect: { left: -600, top: 0, width: 1440, height: 810 }, width: 390, height: 844, rectOf: () => null };
  const spot = spotOf(TUTORIAL_STEPS.at(-1), view);
  assert.equal(spot.off, true);
  assert.ok(spot.x + spot.w / 2 <= 390);
  assert.ok(Math.abs(spot.angle) < 0.1);   // 오른쪽을 가리킨다
});

test('건너뛰기와 seenTutorial 저장·복원', async () => {
  const done = [];
  createTutorial({ onDone: r => done.push(r) }).skip();
  assert.deepEqual(done, [{ skipped: true }]);
  const dir = mkdtempSync(join(tmpdir(), 'gm-tu-'));
  const db = new DatabaseSync(join(dir, 'a.sqlite'));
  db.exec('CREATE TABLE characters (token TEXT PRIMARY KEY, id TEXT NOT NULL)');
  db.exec("INSERT INTO characters VALUES ('t0','old')");
  const arrival = createArrival(db);
  db.exec("INSERT INTO characters (token,id) VALUES ('t1','new')");
  assert.deepEqual([arrival.seenTutorial('old'), arrival.seenTutorial('new')], [true, false]);
  arrival.markTutorial('new');
  await backup(db, join(dir, 'b.sqlite'));
  db.close();
  const restored = new DatabaseSync(join(dir, 'b.sqlite'));
  assert.equal(createArrival(restored).seenTutorial('new'), true);
  restored.close();
  rmSync(dir, { recursive: true, force: true });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync, backup } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRewards } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';
import { createBattle } from './battle.mjs';
import { createDex } from './dex.mjs';
import { DEX, TITLES, ACHIEVEMENTS } from './balance.mjs';

const setup = (db = new DatabaseSync(':memory:')) => {
  const rewards = createRewards(db), equipment = createEquipment(db);
  return { db, rewards, equipment, dex: createDex(db, rewards, { maxed: id => equipment.anyMaxed(id) }) };
};
const kill = (dex, type, n, id = 'a') => { for (let i = 0; i < n; i++) dex.record(id, type); };

test('처치 수를 세고, 목표를 채우면 영구 보너스가 붙는다', () => {
  const { dex, rewards } = setup();
  kill(dex, 'slime', 19);
  assert.deepEqual(dex.bonus('a'), { hp: 0, mp: 0, attack: 0 });
  kill(dex, 'slime', 1);
  assert.equal(dex.bonus('a').hp, 5);
  assert.match(dex.summary('a').news.text, /최대 HP \+5/);
  kill(dex, 'slime', 30); kill(dex, 'armedGoblin', 1); kill(dex, 'boss', 1); dex.record('a', 'dummy');
  assert.deepEqual(dex.bonus('a'), { hp: 15, mp: 0, attack: 1 });
  const count = kind => dex.view('a').entries.find(e => e.kind === kind).count;
  assert.deepEqual([count('slime'), count('goblin'), count('kkurtan')], [50, 1, 1]);
  const battle = createBattle({ rewards, hpBonus: id => dex.bonus(id).hp, attackBonus: id => dex.bonus(id).attack });
  assert.equal(battle.view('a', 0).maxHp - battle.view('b', 0).maxHp, 15);
  assert.equal(battle.progress({ id: 'a', species: 0 }).attack - battle.progress({ id: 'b', species: 0 }).attack, 1);
});

test('칭호는 조건을 채워야 달 수 있고, 다른 사람에게 보낼 값이 바뀐다', () => {
  const { dex, equipment } = setup();
  assert.equal(dex.equip('a', 'meadow').reason, 'locked');
  kill(dex, 'slime', 15); kill(dex, 'acorn', 15);
  assert.equal(dex.equip('a', 'meadow').ok, true);
  assert.deepEqual(dex.title('a'), { name: '초원 청소부', color: TITLES[0].color });
  assert.equal(dex.equip('a', null).ok, true);
  assert.equal(dex.title('a'), null);
  dex.record('a', 'mush'); dex.flag('a', 'partyboss');
  assert.match(dex.summary('a').news.text, /포자 정복자.*파티의 수호자/);
  assert.equal(dex.equip('a', 'guardian').ok, true);
  assert.equal(dex.equip('a', 'plus5').reason, 'locked');
  equipment.ensure('a'); equipment.setPlus('a', 'training-weapon', 5);
  dex.refresh('a');
  assert.equal(dex.equip('a', 'plus5').ok, true);
});

test('업적 보상은 한 번만 받고, 저장 파일을 옮겨도 유지된다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-dex-'));
  const { db, dex, rewards } = setup(new DatabaseSync(join(dir, 'a.sqlite')));
  assert.equal(dex.claim('a', 'first').reason, 'unfinished');
  kill(dex, 'boss', 1);
  assert.equal(dex.summary('a').claimable, 2);   // 첫 사냥, 꾸르탄 첫 처치
  assert.deepEqual(dex.claim('a', 'kkurtan1'), { ok: true, gold: 200, shards: 20 });
  assert.equal(dex.claim('a', 'kkurtan1').reason, 'claimed');
  assert.deepEqual([rewards.progress('a').gold, rewards.progress('a').shards], [200, 20]);
  assert.equal(dex.claim('a', 'nope').reason, 'unknown');
  dex.equip('a', 'kkurtan');
  await backup(db, join(dir, 'b.sqlite'));
  db.close();
  const restored = setup(new DatabaseSync(join(dir, 'b.sqlite')));
  assert.equal(restored.dex.claim('a', 'kkurtan1').reason, 'claimed');
  assert.equal(restored.dex.title('a').name, '멧돼지 학살자');
  assert.equal(restored.dex.bonus('a').hp, DEX.kkurtan.goals[0].value);
  assert.equal(new Set(ACHIEVEMENTS.map(a => a.id)).size, ACHIEVEMENTS.length);
  restored.db.close();
  rmSync(dir, { recursive: true, force: true });
});

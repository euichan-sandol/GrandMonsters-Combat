import test from 'node:test';
import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import { createRewards, levelInfo, needFor, gearLevel } from './rewards.mjs';
import { createStats } from './stats.mjs';
import { createBattle } from './battle.mjs';
import { createAscend } from './ascend.mjs';
import { AWAKEN, REBIRTH, LEVEL_CAP, SPECIES, STATS } from './balance.mjs';

const toCap = (() => { let sum = 0; for (let l = 1; l < LEVEL_CAP; l++) sum += needFor(l); return sum; })();
function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE characters (token TEXT PRIMARY KEY, id TEXT NOT NULL, name TEXT NOT NULL UNIQUE, species INTEGER NOT NULL)');
  db.prepare('INSERT INTO characters VALUES (?,?,?,?)').run('t', 'p', '용사', 0);
  const rewards = createRewards(db), stats = createStats(db, rewards), ascend = createAscend(db, { rewards, stats });
  const player = { id: 'p', species: 0, zone: 'shore' };
  const level = xp => rewards.grant({ characterId: 'p', xp, gold: 0 });
  return { db, rewards, ascend, stats, player, level };
}

test('모든 직업에 각성 2택이 있다', () => {
  const species = Object.values(SPECIES).map(s => s.species).sort((a, b) => a - b);
  assert.deepEqual(Object.keys(AWAKEN.options).map(Number).sort((a, b) => a - b), species);
  for (const list of Object.values(AWAKEN.options)) assert.equal(list.length, 2);
});

test('레벨은 99 에서 멈춘다', () => {
  assert.equal(levelInfo(toCap - 1).level, 98);
  assert.equal(levelInfo(toCap).level, 99);
  const far = levelInfo(toCap * 3);
  assert.equal(far.level, 99);
  assert.ok(far.levelXp <= far.nextXp);
});

test('Lv.99 미만은 각성·환생이 막힌다', () => {
  const { ascend, player, level } = setup();
  level(toCap - 1);
  assert.equal(ascend.choose(player, 'war-berserker').reason, 'level');
  assert.equal(ascend.rebirth(player, true).reason, 'level');
  assert.equal(ascend.type('p'), null);
  assert.equal(ascend.count('p'), 0);
});

test('첫 각성은 쉼터에서 무료, 변경은 골드를 내고', () => {
  const { ascend, rewards, player, level } = setup();
  level(toCap);
  assert.equal(ascend.choose({ ...player, zone: 'village' }, 'war-berserker').reason, 'far');
  assert.equal(ascend.choose(player, 'elf-volley').reason, 'invalid');
  assert.ok(ascend.choose(player, 'war-berserker').ok);
  assert.equal(ascend.value('p', 'finisherDmg'), 0.25);
  assert.equal(ascend.choose(player, 'war-guardian').reason, 'gold');
  assert.equal(ascend.type('p'), 'war-berserker');
  rewards.addGold('p', AWAKEN.changeCost + 7);
  const out = ascend.choose({ ...player, zone: 'village' }, 'war-guardian');   // 변경은 어디서나
  assert.ok(out.ok);
  assert.equal(rewards.progress('p').gold, 7);
  assert.equal(ascend.value('p', 'finisherDmg'), 0);
  assert.equal(ascend.value('p', 'moveShield'), 0.12);
});

test('환생: Lv.1 초기화, 횟수 증가, 스탯 초기화, 각성 유지, 장비 제한 면제, 3번까지', () => {
  const { db, ascend, rewards, stats, player, level } = setup();
  level(toCap);
  ascend.choose(player, 'war-berserker');
  assert.ok(stats.allocate('p', { str: 200 }).ok);
  assert.equal(ascend.rebirth(player, false).reason, 'confirm');
  assert.equal(ascend.rebirth({ ...player, zone: 'field' }, true).reason, 'far');
  for (let n = 1; n <= REBIRTH.max; n++) {
    assert.ok(ascend.rebirth(player, true).ok);
    const p = rewards.progress('p');
    assert.equal(p.level, 1);
    assert.equal(gearLevel(p), LEVEL_CAP);
    assert.equal(ascend.count('p'), n);
    assert.equal(ascend.type('p'), 'war-berserker');
    assert.deepEqual(stats.get('p'), { str: 0, dex: 0, int: 0, vit: 0, luk: 0, statPoints: 0 });
    assert.equal(stats.allocate('p', { str: 1 }).ok, false, 'Lv.1 에는 나눠 줄 포인트가 없다');
    // 다시 키울 때 경험치 보너스
    level(1000);
    assert.equal(rewards.progress('p').xp, Math.round(1000 * (1 + REBIRTH.xpBonus[n - 1])));
    level(toCap);
    assert.ok(stats.allocate('p', { str: 200 }).ok);
  }
  assert.equal(ascend.rebirth(player, true).reason, 'max');
  assert.equal(rewards.progress('p').level, 99);
  assert.equal(ascend.count('p'), 3);
  assert.deepEqual({ ...db.prepare('SELECT awakening_type, rebirth_count FROM characters').get() }, { awakening_type: 'war-berserker', rebirth_count: 3 });
  assert.deepEqual(ascend.look('p'), { rb: 3, aw: 'war-berserker' });
  assert.deepEqual(ascend.markOf('용사'), { rb: 3, aw: '광전사' });
});

test('환생 뒤 다시 키우면 레벨업마다 스탯 포인트를 받는다', () => {
  const { ascend, rewards, stats, player, level } = setup();
  level(toCap);
  stats.allocate('p', { str: 100, vit: 50 });
  assert.ok(ascend.rebirth(player, true).ok);
  let seen = 1;
  for (let i = 0; i < 6; i++) {
    level(needFor(rewards.progress('p').level));
    const now = rewards.progress('p').level;
    assert.ok(now > seen);
    seen = now;
    assert.equal(stats.get('p').statPoints, (now - 1) * STATS.pointsPerLevel);
  }
  assert.ok(stats.allocate('p', { dex: (seen - 1) * STATS.pointsPerLevel }).ok);
  assert.equal(stats.get('p').statPoints, 0);
  level(toCap);
  assert.equal(stats.get('p').statPoints, (LEVEL_CAP - seen) * STATS.pointsPerLevel);
});

test('환생 스탯 보너스는 콜로세움에서 빠진다', () => {
  const { ascend, rewards, player, level } = setup();
  level(toCap);
  let fighting = false;
  const battle = createBattle({ rewards, rebirth: ascend.statBonus, speciesOf: () => 0 });
  battle.useDuel({ involved: () => fighting, active: () => false });
  const read = () => ({ hp: battle.view('p', 1).maxHp, attack: battle.power('p', 1) });
  const plain = read();
  ascend.rebirth(player, true); level(toCap);
  const boosted = read();
  assert.ok(Math.abs(boosted.hp / plain.hp - 1.02) < 0.005, '최대 HP +2%');
  assert.ok(Math.abs(boosted.attack / plain.attack - 1.02) < 1e-9, '공격력 +2%');
  fighting = true;
  assert.deepEqual(read(), plain);
});

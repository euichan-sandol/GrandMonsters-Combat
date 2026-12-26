import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createParty } from './party.mjs';
import { createContrib } from './contrib.mjs';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createBoss } from './boss.mjs';
import { PARTY } from './balance.mjs';

const join = (party, to, from = 'a', now = 0) => (party.invite(from, to, now), party.accept(to, now));

test('초대·수락·거절·만료', () => {
  const party = createParty();
  assert.equal(party.invite('a', 'a', 0).reason, 'self');
  assert.equal(party.invite('a', 'b', 0).ok, true);
  assert.deepEqual(party.invitation('b', 5000), { from: 'a', left: PARTY.inviteMs - 5000 });
  assert.equal(party.invite('c', 'b', 1).reason, 'pending');
  assert.equal(party.accept('b', 1).ok, true);
  assert.deepEqual([party.members('a'), party.members('b'), party.leader('b')], [['a', 'b'], ['a', 'b'], 'a']);
  assert.equal(party.invite('b', 'c', 2).reason, 'leader');
  assert.equal(party.invite('c', 'b', 2).reason, 'busy');
  party.invite('a', 'c', 0);
  assert.equal(party.decline('c').ok, true);
  assert.equal(party.accept('c', 1).reason, 'expired');
  party.invite('a', 'c', 0);
  assert.equal(party.accept('c', PARTY.inviteMs).reason, 'expired');
});

test('최대 5명, 파티장이 나가면 자동 위임, 혼자 남으면 해산', () => {
  const party = createParty();
  for (const id of ['b', 'c', 'd', 'e']) assert.equal(join(party, id).ok, true);
  assert.equal(party.invite('a', 'f', 0).reason, 'full');
  assert.equal(party.leave('a').ok, true);
  assert.deepEqual([party.leader('c'), party.members('c'), party.members('a')], ['b', ['b', 'c', 'd', 'e'], []]);
  party.remove('b'); party.remove('c'); party.remove('d');
  assert.deepEqual([party.members('e'), party.leader('e')], [[], null]);
  party.invite('x', 'y', 0); party.remove('x');
  assert.equal(party.accept('y', 0).reason, 'expired');   // 초대한 사람이 나가면 초대도 사라진다
});

test('같은 구역 파티원이 있을 때만 경험치 보너스를 나눈다', () => {
  const party = createParty();
  assert.deepEqual(party.xpShare('a', 100, () => true), []);
  join(party, 'b'); join(party, 'c');
  assert.deepEqual(party.xpShare('a', 100, id => id === 'b'), [{ id: 'a', xp: 20 }, { id: 'b', xp: 50 }]);
  assert.deepEqual(party.xpShare('a', 100, () => false), []);
});

test('보스 기여도: 피해·치유·피격을 모으고 항목별 1위에 배지', () => {
  const contrib = createContrib();
  contrib.heal('boss', 'nun', 40, 'tank'); contrib.heal('boss', 'nun', 10, 'nun');
  contrib.taken('boss', 'tank', 90); contrib.taken('boss', 'nun', 5); contrib.taken('dark', 'other', 7);
  const battle = createBattle({ rewards: createRewards(new DatabaseSync(':memory:')) });
  const boss = createBoss({ battle, rewards: createRewards(new DatabaseSync(':memory:')) });
  boss.mob.receive({ by: 'tank', amount: 100, now: 0 });
  boss.mob.receive({ by: 'dps', amount: 999999, now: 1 });
  const rows = contrib.report('boss', boss.lastClear().damage);
  assert.deepEqual(rows.map(r => r.id), ['dps', 'tank', 'nun']);
  assert.deepEqual(rows.map(r => [r.heal, r.taken]), [[0, 0], [0, 90], [50, 5]]);
  assert.deepEqual(rows.map(r => r.badges), [['딜 1위'], ['탱 1위'], ['힐 1위']]);
  assert.deepEqual(rows.map(r => r.helped), [false, false, true]);   // 동료를 치유했으면 보상 대상
  contrib.heal('boss', 'solo', 30, 'solo');
  assert.equal(contrib.report('boss', new Map([['dps', 1]])).find(r => r.id === 'solo').helped, false);   // 자기 회복만으로는 아니다
  assert.deepEqual(contrib.report('boss', new Map()), []);   // 한 번 집계하면 비워진다
});

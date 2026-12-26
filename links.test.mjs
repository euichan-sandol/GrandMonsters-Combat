// G3: 협동 연계 5종 — 성립/불성립, 솔로·다른 구역에서는 꺼짐, 두 접속자가 같은 이벤트를 받는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createParty } from './party.mjs';
import { createContrib } from './contrib.mjs';
import { createProjectiles } from './combat.mjs';
import { createHoly } from './holy.mjs';
import { createLinks } from './links.mjs';
import { LINKS, SKILL2 } from './balance.mjs';

// w 전사, e 엘프, m 스켈레톤, g 고블린, n 수녀
const KIND = { w: 0, e: 10, m: 4, g: 2, n: 11 };
function world({ members = Object.keys(KIND), zone = 'field' } = {}) {
  const players = new Map(Object.entries(KIND).map(([id, species]) => [id, { id, species, zone, x: 50, y: 50 }]));
  const party = createParty(), contrib = createContrib();
  for (const id of members.slice(1)) { party.invite(members[0], id, 0); party.accept(id, 0); }
  const battle = createBattle({ rewards: createRewards(new DatabaseSync(':memory:')), speciesOf: id => KIND[id], random: () => 0.99 });
  const links = createLinks({ party, online: id => players.get(id), count: (z, id) => contrib.link(z, id), gainMp: (...a) => battle.gainMp(...a), maxMp: id => battle.maxMp(id) });
  battle.useLinks(links);
  const mob = battle.mobs[0];
  mob.hp = mob.maxHp = 100000;
  let seq = 0;
  // 한 대 때리고 실제로 들어간 피해를 돌려준다. 콤보 보너스가 섞이지 않게 시간을 띄운다
  const hit = (by, now, more = {}) => { const before = mob.hp; battle.damageMob(mob, { by, name: by, type: 'skill', seq: ++seq, amount: 100, dx: 1, dy: 0, now, ...more }); return before - mob.hp; };
  const kinds = now => links.view(zone, now).map(e => e.kind);
  return { players, party, contrib, battle, links, mob, hit, kinds };
}

test('붙잡아 터뜨리기: 도발당한 적 + 지팡이 폭발만 +25%, 반경 +8', () => {
  const w = world();
  assert.equal(w.hit('m', 10000, { blast: true }), 100);                 // 도발 없음
  Object.assign(w.mob, { tauntBy: 'w', tauntUntil: 100000 });
  assert.equal(w.hit('m', 30000, { blast: true }), 100 * LINKS.burst.damage);
  assert.equal(w.hit('m', 50000), 100);                                  // 폭발이 아님
  assert.equal(w.hit('e', 70000, { blast: true }), 100);                 // 마법사가 아님
  assert.deepEqual(w.kinds(30000), ['burst']);
  assert.equal(w.links.widen('m', [w.mob], 30000), LINKS.burst.radius);
  assert.equal(w.links.widen('e', [w.mob], 30000), 0);
  const x = 100 / 4.8, y = 100 / 2.7, blasts = [];
  const p = createProjectiles({ mobs: [{ x: 160 / 4.8, y, hp: 10 }], hurt: () => {}, widen: () => 8 });
  p.fire({ style: 'staff', type: 'skill', seq: 1, by: { id: 'm' }, from: { x, y }, aim: [1, 0], damage: 1, now: 0, weapon: 'oak-staff' });
  p.step(2000);
  for (const b of p.view(2000).blasts) blasts.push(b.r);
  const base = createProjectiles({ mobs: [{ x: 160 / 4.8, y, hp: 10 }], hurt: () => {} });
  base.fire({ style: 'staff', type: 'skill', seq: 1, by: { id: 'm' }, from: { x, y }, aim: [1, 0], damage: 1, now: 0, weapon: 'oak-staff' });
  base.step(2000);
  assert.deepEqual(blasts, base.view(2000).blasts.map(b => b.r + 8));
});

test('흔들린 틈: 기절·그로기 적에게 치명타 확률 +25%p(엘프 화살) / +10%p', () => {
  // 주사위 0.20: 기본 확률 0.05 로는 실패, +0.25 면 성공, +0.10 이면 실패
  const roll = (by, more, stunned) => {
    const w = world();
    const battle = createBattle({ rewards: createRewards(new DatabaseSync(':memory:')), speciesOf: id => KIND[id], random: () => more.roll });
    battle.useLinks(w.links);
    const mob = battle.mobs[0];
    mob.hp = mob.maxHp = 1000;
    if (stunned === 'stun') mob.stunUntil = 99999;
    if (stunned === 'groggy') mob.groggy = () => true;
    battle.damageMob(mob, { by, name: by, type: 'attack', seq: 1, amount: 100, dx: 1, dy: 0, now: 5000, ranged: by === 'e', crit: { chance: 0.05, multiplier: 2 } });
    return 1000 - mob.hp;
  };
  assert.equal(roll('e', { roll: 0.20 }, 'stun'), 200);
  assert.equal(roll('e', { roll: 0.20 }), 100);
  assert.equal(roll('g', { roll: 0.20 }, 'stun'), 100);
  assert.equal(roll('g', { roll: 0.12 }, 'groggy'), 200);
});

test('얼음 깨기: 둔화 적 + 전사·고블린 3타만 +50%, 둔화 해제', () => {
  const w = world(), third = { type: 'attack', finisher: true };
  w.mob.slowUntil = 99999;
  assert.equal(w.hit('g', 10000, { type: 'attack' }), 100);
  assert.equal(w.hit('e', 30000, third), 100);
  assert.equal(w.hit('g', 50000, third), 100 * (1 + LINKS.shatter.bonus));
  assert.equal(w.mob.slowUntil, 0);
  assert.equal(w.hit('w', 70000, third), 100);                            // 이미 풀림
  w.mob.slowUntil = 99999;
  assert.equal(w.hit('w', 90000, third), 150);
});

test('바람 표식: 8초 안 화살 5발 → 6초 동안 파티 전원 +10%, 다시 쌓으면 시간만 갱신', () => {
  const w = world(), arrow = { type: 'attack', ranged: true };
  for (let i = 0; i < 4; i++) w.hit('e', 1000 + i * 3000, arrow);           // 8초에 걸쳐 4발 이상은 안 모임
  assert.ok(!w.mob.markUntil);
  for (let i = 0; i < 5; i++) w.hit('e', 20000 + i * 500, arrow);
  assert.equal(w.mob.markUntil, 22000 + LINKS.mark.markMs);
  assert.deepEqual(w.kinds(22000), ['mark']);
  assert.equal(w.hit('g', 25000), Math.round(100 * LINKS.mark.damage));
  w.hit('e', 26000, arrow); w.hit('e', 26100, arrow); w.hit('e', 26200, arrow);
  w.hit('e', 26300, arrow); w.hit('e', 26400, arrow);
  assert.equal(w.mob.markUntil, 26400 + LINKS.mark.markMs);
  assert.deepEqual(w.kinds(26400), []);                                     // 표식 중 갱신은 알리지 않는다
  assert.equal(w.hit('g', 40000), 100);
});

test('은총의 회피: 신성 파동 보호 중 완벽 회피 → 보호 +3초, 수녀 MP +5% (1초에 한 번)', () => {
  const w = world(), elf = w.players.get('e');
  createHoly({ battle: w.battle }).bless(w.players.get('n'), [elf], 'cross-wood', 1000);
  w.battle.spendMp('n', 50, 1000);
  const mp = () => w.battle.view('n', 2000).mp, before = mp(), until = elf.blessUntil;
  w.battle.dodged(elf, 2000);
  assert.equal(elf.blessUntil, until + LINKS.grace.extendMs);
  assert.ok(mp() - before >= Math.floor(w.battle.maxMp('n') * LINKS.grace.mp));
  w.battle.dodged(elf, 2900);                                              // 1초 안
  assert.equal(elf.blessUntil, until + LINKS.grace.extendMs);
  assert.deepEqual(w.kinds(2900), ['grace']);
  const idle = w.players.get('g');
  w.battle.dodged(idle, 9000);                                              // 보호를 받지 않음
  assert.equal(idle.blessUntil, undefined);
  assert.ok(SKILL2.slime_nun.buffMs > 0);
});

test('솔로이거나 파티원이 다른 구역이면 연계가 없다', () => {
  for (const solo of [world({ members: ['m'] }), world()]) {
    if (solo.party.members('m').length) for (const [id, p] of solo.players) if (id !== 'm') p.zone = 'dark';
    Object.assign(solo.mob, { tauntBy: 'w', tauntUntil: 100000, stunUntil: 100000 });
    assert.equal(solo.hit('m', 10000, { blast: true }), 100);
    assert.deepEqual(solo.kinds(10000), []);
  }
});

test('보스 기여도에 연계 횟수', () => {
  const contrib = createContrib();
  contrib.link('boss', 'e'); contrib.link('boss', 'e');
  assert.equal(contrib.report('boss', new Map([['e', 10]]))[0].links, 2);
});

const port = 18813, base = 'http://127.0.0.1:' + port, wait = ms => new Promise(r => setTimeout(r, ms));
const json = async (url, body) => (await fetch(base + url, { method: 'POST', body: JSON.stringify(body) })).json();

test('서버: 두 접속자가 같은 번호의 연계 이벤트를 받고, 표식이 화면에 간다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-links-'));
  const child = spawn(process.execPath, ['server.mjs'], { cwd: fileURLToPath(new URL('.', import.meta.url)), env: { ...process.env, GM_PORT: String(port), GM_DB: join(dir, 'l.sqlite'), GM_BACKUP_DIR: join(dir, 'backups') }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 200; i++) { try { await fetch(base); break; } catch { await wait(50); } }
    const a = await json('/join', { nickname: 'Archer', species: 10 }), b = await json('/join', { nickname: 'Buddy', species: 2 });
    const move = (who, dx = 0, dy = 0) => json('/move', { id: who.token, dx, dy });
    await fetch(base + '/party', { method: 'POST', body: JSON.stringify({ id: a.token, action: 'invite', target: b.self }) });
    await fetch(base + '/party', { method: 'POST', body: JSON.stringify({ id: b.token, action: 'accept' }) });
    assert.equal((await move(a)).party.members.length, 2);
    // 마을 허수아비 쪽(왼쪽 아래)으로 걸어가 화살 5발
    let state;
    for (let i = 0; i < 150; i++) {
      state = await move(a);
      const me = state.players.find(p => p.id === a.self), dummy = state.monsters.find(m => m.dummy);
      const dx = (dummy.x - me.x) * 4.8, dy = (dummy.y - me.y) * 2.7;
      if (Math.hypot(dx, dy) < 90) break;
      await move(a, Math.sign(Math.round(dx / 20)), Math.sign(Math.round(dy / 20)));
      await move(b);
      await wait(100);
    }
    for (let i = 0; i < 12 && !state.links.length; i++) {
      await fetch(base + '/attack', { method: 'POST', body: JSON.stringify({ id: a.token }) });
      await wait(650);
      await move(b);
      state = await move(a);
    }
    const mine = state.links.find(e => e.kind === 'mark'), theirs = (await move(b)).links.find(e => e.kind === 'mark');
    assert.ok(mine && theirs);
    assert.equal(mine.seq, theirs.seq);
    assert.ok((await move(b)).monsters.some(m => m.mark));
  } finally { child.kill(); await once(child, 'exit'); rmSync(dir, { recursive: true, force: true }); }
});

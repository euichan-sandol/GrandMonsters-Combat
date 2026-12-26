import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRewards, needFor } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';
import { createBattle } from './battle.mjs';
import { createShop } from './shop.mjs';
import { createSkills, createCasts, castR } from './skills.mjs';
import { backupNow } from './backup.mjs';
import { RSKILL, SHOPS, SKILL_UNLOCK_LEVEL } from './balance.mjs';

const world = (db = new DatabaseSync(':memory:'), species = 0) => {
  const rewards = createRewards(db), skills = createSkills(db, rewards), equipment = createEquipment(db);
  const battle = createBattle({ rewards, speciesOf: () => species });
  const shop = createShop(db, { rewards, equipment, battle, skills });
  return { db, rewards, skills, equipment, battle, shop };
};
const toLevel = level => Array.from({ length: level - 1 }, (_, i) => needFor(i + 1)).reduce((a, b) => a + b, 0);
const merchant = { id: 'a', species: 0, zone: 'village', x: SHOPS.potion.x, y: SHOPS.potion.y };

test('R 스킬은 Lv.5 에 열리고 그 전에는 잠겨 있다', () => {
  const w = world();
  assert.equal(SKILL_UNLOCK_LEVEL, 5);
  w.rewards.grant({ characterId: 'a', xp: toLevel(5) - 1, gold: 0 });
  assert.equal(w.skills.view('a').unlocked, false);
  w.rewards.grant({ characterId: 'a', xp: 1, gold: 0 });
  const view = w.skills.view('a');
  assert.deepEqual([view.unlocked, !!view.news, w.skills.unlocked('a')], [true, true, ['r']]);
});

test('스킬북: 상점에서 사서 읽으면 레벨과 상관없이 열리고, 다시 살 수 없다', () => {
  const w = world();
  w.rewards.grant({ characterId: 'a', xp: 0, gold: 2000 });
  assert.equal(w.shop.buy({ player: merchant, shop: 'potion', item: 'skillbook-r' }).ok, true);
  assert.equal(w.shop.buy({ player: merchant, shop: 'potion', item: 'skillbook-r' }).reason, 'owned');
  assert.deepEqual(w.shop.potions('a').map(p => [p.id, p.kind, p.quantity]), [['skillbook-r', 'book', 1]]);
  assert.deepEqual(w.shop.use({ player: merchant, item: 'skillbook-r', now: 0 }), { ok: true, learned: 'r' });
  assert.deepEqual([w.skills.has('a'), w.shop.potions('a').length], [true, 0]);
  assert.equal(w.shop.buy({ player: merchant, shop: 'potion', item: 'skillbook-r' }).reason, 'owned');
});

test('배운 스킬은 자동 백업에 함께 저장되고 복원된다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-r-'));
  const w = world(new DatabaseSync(join(dir, 'a.sqlite')));
  w.db.exec('CREATE TABLE characters (token TEXT)'); w.db.exec("INSERT INTO characters VALUES ('t')");
  w.skills.learn('a');
  const name = backupNow(w.db, join(dir, 'backups'));
  assert.ok(readdirSync(join(dir, 'backups')).includes(name));
  w.db.close();
  const restored = new DatabaseSync(join(dir, 'backups', name));
  assert.deepEqual(createSkills(restored, createRewards(restored)).unlocked('a'), ['r']);
  restored.close(); rmSync(dir, { recursive: true, force: true });
});

test('R 스킬 MP 소모가 크고 모자라면 쓸 수 없다', () => {
  for (const [species, spec] of Object.entries(RSKILL)) {
    // 천사의 축복은 서포터 핵심기라 MP 10·긴 재사용 대기
    if (spec.id !== 'angel') assert.ok(spec.mp >= 35 && spec.cooldownMs >= 15000 && spec.cooldownMs <= 20000, spec.name);
    const w = world(undefined, Number(species));
    const cost = w.battle.skillCost('a', 'skill3');
    assert.equal(cost, spec.mp);
    const before = w.battle.view('a', 0).mp;
    assert.equal(w.battle.spendMp('a', cost, 0), true);
    assert.equal(w.battle.view('a', 0).mp, before - cost);
    if (before - cost < cost) assert.equal(w.battle.spendMp('a', cost, 0), false);
  }
});

test('직업별 R 스킬 판정: 광역·연속 낙하·지연 폭발·스턴·파티 회복', () => {
  const run = (species, extra = {}) => {
    const casts = createCasts(), hits = [], healed = [];
    const me = { id: 'a', species, zone: 'field', x: 50, y: 50 };
    const mob = { x: 50 + 60 / 4.8, y: 50, hp: 100, radius: 13 };
    castR(me, 10, 1000, {
      casts, facing: [1, 0], foes: () => [mob], nearest: () => mob,
      strike: (targets, amount, opts = {}) => { if (targets.length) hits.push({ amount, stun: opts.stun ?? 0 }); },
      allies: () => [me, extra.ally].filter(Boolean), heal: (ally, ratio) => healed.push([ally.id, ratio]),
    });
    const early = hits.length;
    for (let t = 1000; t <= 3000; t += 50) casts.step(t);
    return { me, hits, early, healed };
  };
  const iron = run(0);
  assert.equal(iron.hits.length, 1);                       // 주위 한 번
  assert.equal(iron.me.guardUntil, 1000 + RSKILL[0].guardMs);
  assert.equal(run(10).hits.length, RSKILL[10].waves);
  const meteor = run(4);
  assert.deepEqual([meteor.early, meteor.hits.length], [0, 1]);
  const quake = run(2);
  assert.deepEqual(quake.hits, [{ amount: 10, stun: RSKILL[2].stunMs }]);   // 충격파 셋이 겹쳐도 한 번
  const angel = run(11, { ally: { id: 'b' } });
  assert.deepEqual(angel.healed, [['a', 0.55], ['b', 0.55]]);
  assert.ok(angel.me.blessUntil > 1000);
});

test('서버: 해금 전 R 스킬은 막히고, 배운 뒤에는 MP 를 쓰고 재사용 대기가 걸린다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-rs-')), file = join(dir, 'game.sqlite');
  const port = 18797, child = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, GM_PORT: String(port), GM_DB: file, GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
  const post = async (url, body) => { const r = await fetch(`http://127.0.0.1:${port}${url}`, { method: 'POST', body: JSON.stringify(body) }); return { status: r.status, data: await r.json().catch(() => null) }; };
  try {
    for (let i = 0; i < 100; i++) { try { await fetch(`http://127.0.0.1:${port}/`); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    const { data } = await post('/join', { nickname: '알스킬', species: 0 });
    const id = data.token;
    assert.ok(id, JSON.stringify(data));
    assert.deepEqual([data.skillR.unlocked, data.skillR.name], [false, '철벽 회전격']);
    assert.equal((await post('/skill3', { id })).status, 403);
    const db = new DatabaseSync(file); db.exec('PRAGMA busy_timeout=5000');
    db.prepare('INSERT INTO character_skills VALUES (?,?)').run(data.self, 'r'); db.close();
    const cast = await post('/skill3', { id });
    assert.equal(cast.status, 200);
    const after = (await post('/move', { id, dx: 0, dy: 0 })).data;
    assert.ok(after.life.mp < after.life.maxMp && after.skillR.cooldown > 10000 && after.casts.some(c => c.kind === 'iron'));
    await new Promise(r => setTimeout(r, 900));
    assert.equal((await post('/skill3', { id })).status, 429);
  } finally {
    child.kill(); await once(child, 'exit'); rmSync(dir, { recursive: true, force: true });
  }
});

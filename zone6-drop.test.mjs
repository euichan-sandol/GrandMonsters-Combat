import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRewards } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';
import { createBattle } from './battle.mjs';
import { createGolem } from './golem.mjs';
import { createLoot } from './loot.mjs';
import { BOSS_LOOT, GOLEM, VOLCANO_MOBS } from './balance.mjs';

test('ZONE 6 일반 몬스터를 잡으면 바닥 드롭이 화면에 내려오고 주울 수 있다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-drop-')), port = 18900 + Math.floor(Math.random() * 500), base = `http://127.0.0.1:${port}`;
  const file = join(dir, 'db.sqlite');
  const server = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, GM_DB: file, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'bk') }, stdio: 'ignore' });
  let db;
  try {
    for (let i = 0; i < 80; i++) { try { await fetch(base); break; } catch { await new Promise(r => setTimeout(r, 50)); } }
    const post = async (url, body) => (await fetch(base + url, { method: 'POST', body: JSON.stringify(body) })).json();
    const { token, self } = await post('/join', { nickname: '드롭검사', species: 0 });
    await fetch(base + '/leave', { method: 'POST', body: JSON.stringify({ id: token }) });
    db = new DatabaseSync(file);
    db.exec('PRAGMA busy_timeout=5000');
    const rewards = createRewards(db), battle = createBattle({ rewards });
    for (const [n, type] of Object.keys(VOLCANO_MOBS).entries()) {
      const mob = battle.volcanoMobs.filter(m => m.type === type)[0], own = VOLCANO_MOBS[type];
      assert.equal(battle.damageMob(mob, { by: self, name: '드롭검사', type: 'attack', seq: n + 1, amount: 99999, now: Date.now() }), true);
      db.prepare("UPDATE characters SET zone='volcano', x=?, y=? WHERE token=?").run(mob.x, mob.y, token);
      const before = rewards.progress(self).shards;
      await post('/join', { id: token });
      const state = await post('/move', { id: token, dx: 0, dy: 0 });
      const mine = state.drops.filter(d => d.ownerId === self);
      assert.equal(mine.length, own.shards, type + ' 마정석 조각이 화면 목록에 있다');
      assert.equal((await post('/pickup', { id: token, drop: mine[0].id })).ok, true);
      assert.equal(rewards.progress(self).shards, before + 1);
      db.prepare('DELETE FROM reward_drops').run();
      await fetch(base + '/leave', { method: 'POST', body: JSON.stringify({ id: token }) });
    }
    const paid = Object.values(VOLCANO_MOBS);
    assert.equal(rewards.progress(self).gold, paid.reduce((s, m) => s + m.gold, 0));
    assert.equal(rewards.progress(self).xp, paid.reduce((s, m) => s + m.xp, 0));
  } finally {
    db?.close();
    const closed = new Promise(r => server.once('close', r));
    server.kill();
    await closed;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('심연의 골렘 로드를 잡으면 골드·경험치·마정석과 전용 장비가 나온다', () => {
  const db = new DatabaseSync(':memory:'), rewards = createRewards(db), equipment = createEquipment(db);
  const loot = createLoot({ rewards, equipment, random: () => 0 }), battle = createBattle({ rewards }), targets = [], won = [];
  const golem = createGolem({ battle, rewards, mobs: targets, onClear: id => won.push(...loot.roll(id, 'golem')) });
  battle.damageMob(golem.mob, { by: 'a', name: 'a', type: 'attack', seq: 1, amount: GOLEM.hp * 2, now: 1000 });
  const got = rewards.progress('a');
  assert.deepEqual([got.gold, got.xp, got.shards], [GOLEM.reward.gold, GOLEM.reward.xp, GOLEM.reward.shards]);
  assert.deepEqual(won.map(d => d.item), ['golem-rock-armor', 'abyss-core-necklace']);
  for (const id of won.map(d => d.item)) {
    assert.equal(equipment.owns('a', id), true);
    assert.equal(equipment.equip('a', BOSS_LOOT[id].slot, id).ok, true);
  }
  assert.match(readFileSync(new URL('./server.mjs', import.meta.url), 'utf8'), /altar:\{type:'golem_lord',loot:'golem'/);
});

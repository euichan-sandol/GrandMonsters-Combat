// G2: 바람 걸음, 충전 폭발, 분노·광분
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
import { createProjectiles } from './combat.mjs';
import { knock } from './boss.mjs';
import { advanceShot } from './play/shot-impact.mjs';
import { RAGE, CHARGE, WINDSTEP, SPECIES, attackInterval } from './balance.mjs';

const KIND = { g: 2, s: 4 };
const world = () => createBattle({ rewards: createRewards(new DatabaseSync(':memory:')), speciesOf: id => KIND[id] });
const hit = (battle, mob, by, seq, now) => battle.damageMob(mob, { by, name: by, type: 'attack', seq, amount: 1, dx: 1, dy: 0, now });

test('분노: 맞힌 적마다 +4, 한 번에 +12 까지, 받은 피해 30%, 100 이면 6초 광분 뒤 0', () => {
  const battle = world(), mobs = battle.mobs.slice(0, 5);
  for (const m of mobs) m.hp = m.maxHp = 100000;
  for (const m of mobs) hit(battle, m, 'g', 1, 1000);
  assert.equal(battle.rage('g', 1000), RAGE.perHitCap);
  hit(battle, mobs[0], 'g', 2, 1001);
  assert.equal(battle.rage('g', 1001), RAGE.perHitCap + RAGE.perHit);
  const before = battle.view('g', 1002);
  battle.damagePlayer({ id: 'g', zone: 'field' }, 30, 1002);
  assert.equal(battle.rage('g', 1002), Math.floor(RAGE.perHitCap + RAGE.perHit + (before.hp - battle.view('g', 1002).hp) * RAGE.takenRate));
  for (let seq = 3; seq < 30; seq++) hit(battle, mobs[0], 'g', seq, 2000);
  assert.deepEqual([battle.rage('g', 2000), battle.frenzy('g', 2000)], [100, RAGE.frenzyMs]);
  assert.equal(battle.frenzy('g', 2000 + RAGE.frenzyMs - 1), 1);
  assert.deepEqual([battle.frenzy('g', 2000 + RAGE.frenzyMs), battle.rage('g', 2000 + RAGE.frenzyMs)], [0, 0]);
  hit(battle, mobs[0], 's', 1, 9000);
  assert.equal(battle.rage('s', 9000), 0);                    // 고블린만
  const p = { x: 50, y: 50, zone: 'village', unshaken: true };
  knock(p, 1, 0, 30);
  assert.equal(p.x, 50);                                      // 광분 중 넉백 무시
});

test('관통 1: 두 번째 대상에서 멈춘다(서버·화면 같은 규칙)', () => {
  const mobs = [1, 2, 3].map(i => ({ id: i, x: (100 + i * 40) / 4.8, y: 100 / 2.7, hp: 10 })), struck = [];
  const p = createProjectiles({ mobs: mobs.slice().reverse(), hurt: m => struck.push(m.id) });
  p.fire({ style: 'bow', type: 'attack', seq: 1, by: { id: 'a' }, from: { x: 100 / 4.8, y: 100 / 2.7 }, aim: [1, 0], damage: 1, now: 0, weapon: 'elf-bow', gale: true, pierceMax: WINDSTEP.pierce, extraRange: WINDSTEP.range });
  p.step(1000);
  assert.deepEqual(struck, [1, 2]);
  const s = { x: 100, y: 100, ux: 1, uy: 0, pierce: true, max: 2 };
  const seen = advanceShot(s, 0, 300, mobs.map(m => ({ id: m.id, x: m.x * 4.8, y: m.y * 2.7 })));
  assert.deepEqual([seen.passed.map(h => h.target.id), seen.stop.target.id], [[1], 2]);
});

test('충전 중 맞으면 1단부터 다시', () => {
  const battle = world(), me = { id: 's', zone: 'field', charge: { at: 0 } };
  battle.damagePlayer(me, 5, 1200);
  assert.equal(me.charge.at, 1200);
});

const port = 18812, base = 'http://127.0.0.1:' + port, wait = ms => new Promise(r => setTimeout(r, ms));
const post = (url, body) => fetch(base + url, { method: 'POST', body: JSON.stringify(body) });
const json = async (url, body) => (await post(url, body)).json();

test('서버: 바람 걸음 3발·1.5초, 충전 단계·자동 발사·MP, 두 접속자 화면', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-roles-')), file = join(dir, 'r.sqlite');
  const child = spawn(process.execPath, ['server.mjs'], { cwd: fileURLToPath(new URL('.', import.meta.url)), env: { ...process.env, GM_PORT: String(port), GM_DB: file, GM_BACKUP_DIR: join(dir, 'backups') }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 200; i++) { try { await fetch(base); break; } catch { await wait(50); } }
    const e = await json('/join', { nickname: 'Archer', species: 10 }), s = await json('/join', { nickname: 'Bones', species: 4 });
    const move = id => json('/move', { id, dx: 0, dy: 0 });
    const gap = () => wait(attackInterval('elf-bow') + 30);
    const gales = async () => new Set((await move(e.token)).shots.filter(x => x.gale).map(x => x.id)).size;

    assert.equal((await json('/dash', { id: e.token, dx: 1, dy: 0 })).kind, 'roll');
    const seen = new Set();
    for (let i = 0; i < 4; i++) {
      assert.equal((await post('/attack', { id: e.token })).status, 200);
      for (const x of (await move(e.token)).shots) if (x.gale) seen.add(x.id);
      await gap();
    }
    assert.equal(seen.size, WINDSTEP.shots);
    await wait(4100);                                           // 이동기 쿨타임
    await json('/dash', { id: e.token, dx: -1, dy: 0 });
    await wait(420 + WINDSTEP.windowMs + 100);
    await post('/attack', { id: e.token });
    assert.equal(await gales(), 0);                             // 1.5초가 지나면 보통 화살

    // 충전: 1단 → 2단 → 3단, 다른 사람 화면에도 보인다
    const mp = async () => (await move(s.token)).life.mp;
    const start = await mp();
    assert.equal((await json('/charge', { id: s.token, on: true })).charging, true);
    const chargeSeen = async () => (await move(e.token)).players.find(p => p.id === s.self).charge?.tier;
    assert.equal(await chargeSeen(), 1);
    await wait(500); assert.equal(await chargeSeen(), 2);
    await wait(500); assert.equal(await chargeSeen(), 3);
    assert.equal((await post('/attack', { id: s.token })).status, 429);   // 충전 중에는 평타 불가
    const shot = await json('/charge', { id: s.token, on: false });
    assert.equal(shot.tier, 3);
    const after = await move(s.token);
    assert.ok(after.shots.some(x => x.type === 'skill' && x.blast === SPECIES.skeleton.skill.blastRadius + CHARGE.tiers[2].radius));
    assert.ok(start - after.life.mp >= Math.round(after.mpCost.skill * CHARGE.tiers[2].mp) - 2);
    await wait(3100);
    await json('/charge', { id: s.token, on: true });
    await wait(CHARGE.autoMs + 150);
    const auto = await move(s.token);
    assert.equal(auto.players.find(p => p.id === s.self).charge, undefined);   // 1.6초 자동 발사
    assert.ok(auto.cooldown > 0);
    assert.equal((await json('/charge', { id: s.token, on: false })).seq, undefined);
  } finally { child.kill(); await once(child, 'exit'); rmSync(dir, { recursive: true, force: true }); }
});

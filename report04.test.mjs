// GM 보고서 04: 혈염 공명 제외 조건·연결선, 근접 이속, /gm dps, 비전·연계 각성석
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GEMS, DRAGON, MELEE_MOVE, COOP, MP } from './balance.mjs';
import { createRewards } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';
import { createForge } from './forge.mjs';
import { createBattle } from './battle.mjs';
import { createDragon } from './dragon.mjs';
import { createCoop } from './coop.mjs';
import { createLinks } from './links.mjs';
import { createDpsMeter } from './dps.mjs';
import { createGmCommands } from './gm-commands.mjs';

function world(species = 0) {
  const db = new DatabaseSync(':memory:');
  const rewards = createRewards(db), equipment = createEquipment(db);
  const mod = (id, key) => equipment.gemValue(id, key);
  const battle = createBattle({ rewards, mod, speciesOf: () => species, random: () => 0.99 });
  return { rewards, equipment, mod, battle };
}

test('혈염 공명: 4% 흡수, HP 30% 이하 파티원은 건너뛴다', () => {
  const w = world(), d = createDragon(), me = { id: 'b', x: 50, y: 50 };
  const max = w.battle.view('b', 0).maxHp;
  w.battle.damagePlayer({ id: 'c', x: 0, y: 0 }, 1e6, 0); w.battle.view('c', 0);
  let low = 'e';
  while (w.battle.view(low, 0).hp > max * 0.3) w.battle.damagePlayer({ id: low }, 5, 0);
  const lowHp = w.battle.view(low, 0).hp;
  assert.ok(lowHp > 0);
  d.transform('a', 0);
  const taken = d.resonate('a', [low, me.id], 0, (id, r, s) => w.battle.drain(id, r, s));
  assert.equal(DRAGON.resonance.ratio, 0.04);
  assert.deepEqual(taken, [{ id: 'b', hp: Math.round(max * 0.04) }]);
  assert.equal(w.battle.view(low, 0).hp, lowHp);
  assert.equal(d.boost('a', 1), 1);
});

test('근접 3직업 이속 +5% 는 전사·고블린·용족에게만', () => {
  assert.deepEqual([...MELEE_MOVE.species].sort(), [0, 2, 3]);
  assert.equal(MELEE_MOVE.bonus, 0.05);
});

test('/gm dps: 권한이 없으면 거절, 직업별 피해·피격·생존율을 보고한다', () => {
  const meter = createDpsMeter({ speciesOf: id => id === 'z' ? 10 : 0 });
  const boss = createGmCommands({ gm: { isAdmin: id => id === 'gm' }, meter, players: () => [], record() {} });
  assert.deepEqual(boss.run({ id: 'z', name: 'z' }, 'dps', 'start', 0), { ok: false });
  assert.equal(meter.live(0), false);
  const run = (arg, at) => boss.run({ id: 'gm', name: 'gm' }, 'dps', arg, at).text;
  assert.match(run('start', 0), /시작/);
  meter.dealt('a', 100, {}, 1000, false); meter.dealt('a', 100, {}, 3000, false);
  meter.dealt('z', 50, {}, 1000, false);
  meter.taken('a', 30, false, 'field', 1500); meter.taken('z', 90, true, 'field', 1500);
  const text = run('stop', 4000);
  assert.match(text, /인간 전사 1명 · DPS 100 · 총 피해 200 · 피격 1회\(30\) · 생존율 100%/);
  assert.match(text, /엘프 궁수 1명 · DPS 50 · 총 피해 50 · 피격 1회\(90\) · 생존율 0%/);
  meter.dealt('a', 999, {}, 5000, false);   // 끝난 뒤는 세지 않는다
  assert.match(run('report', 6000), /총 피해 200/);
  run('start boss', 10000);
  meter.dealt('a', 10, {}, 10100, false);
  meter.dealt('a', 70, { boss: true }, 10200, true);
  meter.dealt('a', 70, { boss: true }, 10300, false);
  assert.match(run('report', 11000), /총 피해 70 /);
  assert.match(run('start 2', 20000), /2초/);
  meter.dealt('a', 5, {}, 23000, false);
  assert.match(run('report', 24000), /\(2초\)/);
});

test('계측은 실제 판정(battle)에서 쌓인다', () => {
  const w = world(), meter = createDpsMeter({ speciesOf: () => 0 });
  w.battle.useMeter(meter);
  meter.start('', 0);
  const mob = w.battle.mobs[0], hp = mob.hp;
  w.battle.damageMob(mob, { by: 'a', name: 'a', type: 'attack', seq: 1, amount: 7, dx: 0, dy: 0, now: 100 });
  w.battle.damagePlayer({ id: 'a' }, 20, 200);
  assert.match(meter.report(1000), new RegExp('총 피해 ' + Math.min(7, hp) + ' · 피격 1회'));
});

test('비전의 각성석: 스킬 재사용 -8%, MP 회복 +15%', () => {
  const g = GEMS['gem-arcane'];
  assert.deepEqual([g.skillCd, g.mpBoost], [0.08, 0.15]);
  const gain = socket => {
    const w = world(4);
    w.equipment.ensure('a'); w.equipment.grant('a', 'leather-cap'); w.equipment.equip('a', 'head', 'leather-cap');
    if (socket) w.equipment.setGem('a', 'leather-cap', 'gem-arcane');
    w.battle.spendMp('a', 40, 0); const before = w.battle.view('a', 0).mp;
    for (let t = 0; t <= 2000; t += 1000) w.battle.regen('a', 'village', t);
    return { got: w.battle.view('a', 2000).mp - before, cd: w.mod('a', 'skillCd'), status: w.equipment.gemStatus('a', 'leather-cap') };
  };
  const off = gain(false), on = gain(true);
  assert.ok(Math.abs(on.got - off.got * 1.15) <= 1.5 && on.got > off.got, off.got + ' → ' + on.got + ' (' + MP.village + ')');
  assert.deepEqual([on.cd, on.status, off.status], [0.08, 'on', 'off']);
});

test('연계의 각성석: 협동 쿨 -20%, 연계가 붙은 타격 +10%, 중복은 적용 안 됨', () => {
  const g = GEMS['gem-link'];
  assert.deepEqual([g.coopCd, g.linkDmg], [0.2, 0.1]);
  const w = world();
  w.equipment.ensure('a');
  for (const [slot, id] of [['head', 'leather-cap'], ['body', 'leather-armor']]) { w.equipment.grant('a', id); w.equipment.equip('a', slot, id); w.equipment.setGem('a', id, 'gem-link'); }
  assert.equal(w.mod('a', 'coopCd'), 0.2);
  assert.deepEqual(['leather-cap', 'leather-armor'].map(id => w.equipment.gemStatus('a', id)).sort(), ['dup', 'on']);
  const people = { a: { id: 'a', species: 0, zone: 'field', x: 10, y: 10 }, b: { id: 'b', species: 3, zone: 'field', x: 11, y: 10 } };
  const party = { members: () => ['a', 'b'] };
  const coop = createCoop({ party, find: id => people[id], isDown: () => false, destination: () => ({ x: 0, y: 0 }), facing: () => [1, 0],
    everyone: () => Object.values(people), cooldownOf: id => Math.round(COOP.cooldownMs * (1 - w.mod(id, 'coopCd'))), rescue() {}, heal() {}, strike() {} });
  assert.equal(coop.use(people.a, 1000).ok, true);
  assert.equal(coop.view(people.a, 1000).cooldownMax, COOP.cooldownMs * 0.8);
  const links = createLinks({ party, online: id => people[id], boost: id => w.mod(id, 'linkDmg') });
  const hit = mob => links.strike(mob, { by: 'a', type: 'attack', ranged: false, finisher: true, blast: false, amount: 100, now: 1000 }).amount;
  assert.equal(hit({ x: 0, y: 0 }), 100);                       // 연계 없는 타격은 그대로
  assert.ok(hit({ x: 0, y: 0, slowUntil: 5000 }) > 110);        // 둔화 분쇄 연계 ×1.1
});

test('서버: 근접 3직업은 걷기 5% 빠르고, /gm dps 는 운영자만 쓴다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-r04-')), file = join(dir, 'r.sqlite'), port = 8900 + Math.floor(Math.random() * 90);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let server;
  const start = async () => {
    server = spawn(process.execPath, ['server.mjs'], { cwd: import.meta.dirname, stdio: 'ignore', env: { ...process.env, GM_DB: file, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') } });
    for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port); break; } catch { await sleep(100); } }
  };
  const stop = async () => { if (server.exitCode === null) { const gone = new Promise(r => server.once('exit', r)); server.kill(); await gone; } };
  t.after(async () => { await stop(); rmSync(dir, { recursive: true, force: true }); });
  const post = (path, body) => fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) });
  const json = async (path, body) => (await post(path, body)).json();
  await start();
  const walkers = [];
  for (const species of [0, 2, 3, 10]) walkers.push({ species, ...await json('/join', { nickname: '걷기' + species, species }) });
  const moved = [];
  for (const w of walkers) {
    const move = dx => json('/move', { id: w.token, dx, dy: 0 });
    const from = (await move(0)).players.find(p => p.id === w.self);
    await sleep(350);   // 한 번에 인정하는 최대 200ms 를 넘겨 기다리면 걸음 폭이 일정하다
    moved.push((await move(-1)).players.find(p => p.id === w.self).x - from.x);
  }
  const elf = moved[3];
  assert.ok(elf < 0, JSON.stringify(moved));
  for (const melee of moved.slice(0, 3)) assert.ok(Math.abs(melee / elf - 1.05) < 0.005, JSON.stringify(moved));
  assert.equal((await post('/gm', { id: walkers[0].token, cmd: 'dps', arg: 'start' })).status, 403);
  await stop();
  const db = new DatabaseSync(file); db.prepare('INSERT INTO gm_admins (character_id) VALUES (?)').run(walkers[0].self); db.close();
  await start();
  await json('/join', { id: walkers[0].token });
  const gm = arg => json('/gm', { id: walkers[0].token, cmd: 'dps', arg });
  assert.match((await gm('start boss')).text, /보스전/);
  assert.match((await gm('report')).text, /DPS 계측 중/);
  assert.match((await gm('stop')).text, /DPS 계측 결과/);
});

// GM 전용 스킬 3종과 사막·심해 안내 표지판
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { ANUBIS, ABYSSAL, GM_SKILLS } from './balance.mjs';
import { createAnubis } from './anubis.mjs';
import { createAbyssal } from './abyssal.mjs';
import { createGmSkills } from './gm-skills.mjs';

const at = (x, y) => ({ x: x / 4.8, y: y / 2.7 });
const battle = { isDown: () => false, damagePlayer: () => {}, dodged: () => {}, view: () => ({ maxHp: 1000 }), threatOf: () => 1, shield: () => 0 };
const rewards = { transact: f => f(), grant: () => {} };

test('GM 스킬 수치: 고정 피해 999999, 시간 정지 10초', () => {
  assert.equal(GM_SKILLS.judgment.damage, 999999);
  assert.equal(GM_SKILLS.timestop.durationMs, 10000);
  assert.deepEqual(Object.values(GM_SKILLS).map(s => s.key), ['Q', 'E', 'R']);
});

test('고정 피해(pierce)는 아누비스의 무적 구간을 뚫고, 일반 피해는 그대로 문턱에서 멈춘다', () => {
  const boss = createAnubis({ battle, rewards, random: () => 0 });
  boss.mob.receive({ by: 'a', amount: 999999, now: 1000 });
  assert.ok(boss.mob.hp > 0, '일반 피해는 한 번에 못 죽인다');
  assert.equal(boss.mob.receive({ by: 'a', amount: 1000, now: 1100 }).damage, 0, '무적');
  assert.equal(boss.mob.receive({ by: 'g', amount: GM_SKILLS.judgment.damage, now: 1200, pierce: true }).killed, true);
});

test('시간 정지: 아누비스는 10초 동안 움직이지 않고 예고하던 패턴도 사라진다', () => {
  const boss = createAnubis({ battle, rewards, random: () => 0 });
  const p = { id: 'a', zone: 'anubis', x: boss.mob.x - 20, y: boss.mob.y };
  let now = 1000;
  for (; now < 1000 + ANUBIS.firstDelayMs + 400; now += 100) boss.step(now, [p]);
  boss.mob.stasis(now + 10000, now);
  const frozen = { x: boss.mob.x, y: boss.mob.y };
  for (const end = now + 9900; now < end; now += 100) {
    boss.step(now, [p]);
    assert.equal(boss.view(now).state, 'recover');
  }
  assert.deepEqual({ x: boss.mob.x, y: boss.mob.y }, frozen);
  const seen = new Set();
  for (const end = now + 6000; now < end; now += 100) { boss.step(now, [p]); seen.add(boss.view(now).state); }
  assert.ok(seen.size > 1, '정지가 끝나면 다시 움직인다 ' + [...seen]);
});

test('심해: 감시자는 보호막까지 뚫리고, 일반 몬스터는 잔상 회피를 하지 않는다. 정화는 수압을 지운다', () => {
  const field = createAbyssal({ battle, rewards, zone: 'abyssal_sanctum#1', onClear: () => {}, random: () => 0.9 });
  const mob = field.mobs.find(m => !m.core && !m.boss);
  assert.ok(mob.receive({ by: 'g', amount: 999999, now: 1000, pierce: true }).killed);
  const raid = createAbyssal({ battle, rewards, part: 'lair', zone: 'abyssal_lair#1', onClear: () => {}, random: () => 0.9 });
  assert.equal(raid.forceSpawn(1000), true);
  raid.mob.receive({ by: 'a', amount: 999999, now: 2000 });   // 2페이즈 문턱에서 멈추고 보호막
  assert.equal(raid.view(2000).invincible, true);
  assert.equal(raid.mob.receive({ by: 'a', amount: 5000, now: 2100 }).damage, 0);
  assert.equal(raid.mob.receive({ by: 'g', amount: 999999, now: 2200, pierce: true }).killed, true);
  const p = { id: 'a', zone: 'abyssal_lair#1', ...at(390, 208) };
  raid.reset(3000); raid.step(3000, [p]);
  for (let now = 3100; now <= 5000; now += 100) raid.step(now, [p]);
  assert.ok(raid.scene(5000, 'a').pressure > 0);
  raid.cure('a');
  assert.equal(raid.scene(5000, 'a').pressure, 0);
});

test('운영자의 권능: 같은 구역 파티원만 되살리고 회복·해제하며 적을 그로기에 빠뜨린다. 일반 유저는 403', () => {
  const calls = [], staggered = [];
  const players = [{ id: 'g', zone: 'boss', x: 50, y: 50 }, { id: 'm', zone: 'boss', x: 52, y: 50 }, { id: 'far', zone: 'village', x: 50, y: 50 }, { id: 'x', zone: 'boss', x: 50, y: 52 }];
  const fake = { raise: (o, now, free) => { calls.push(['raise', o.id, free]); return o.id === 'm'; }, heal: id => calls.push(['heal', id]), gainMp: id => calls.push(['mp', id]), damageMob: () => {} };
  const mobs = [{ hp: 10, x: 51, y: 50, stagger: ms => staggered.push(ms) }, { hp: 10, x: 51, y: 51 }];
  const skills = createGmSkills({ gm: { isAdmin: id => id === 'g', hidden: () => false }, players: () => players, battle: fake, mobsIn: () => mobs,
    party: { members: () => ['g', 'm', 'far'] }, release: o => calls.push(['release', o.id]) });
  for (const kind of Object.keys(GM_SKILLS)) assert.equal(skills.use(players[1], kind, 1000).status, 403);
  assert.equal(calls.length, 0);
  const done = skills.use(players[0], 'authority', 1000);
  assert.deepEqual([done.ok, done.healed, done.revived, done.hit], [true, 2, 1, 2]);
  assert.deepEqual(calls.filter(c => c[0] === 'release').map(c => c[1]), ['g', 'm']);
  assert.ok(calls.some(c => c[0] === 'raise' && c[1] === 'm' && c[2] === true), '사망 패널티 없이 부활');
  assert.deepEqual(staggered, [GM_SKILLS.authority.stunMs]);
  assert.equal(mobs[1].stunUntil, 1000 + GM_SKILLS.authority.stunMs);
  assert.equal(skills.use(players[0], 'authority', 1100).reason, 'cooldown');
  assert.equal(skills.view('boss', 1200)[0].kind, 'authority');
  assert.equal(skills.view('village', 1200).length, 0);
});

test('서버: 일반 유저 403, GM 의 정지·천벌, 다른 화면 동기화, 표지판 진행도 ✓/✗', { timeout: 60000 }, async t => {
  const here = fileURLToPath(new URL('.', import.meta.url)), url = name => pathToFileURL(join(here, name)).href;
  const dir = mkdtempSync(join(tmpdir(), 'gm-skill-')), file = join(dir, 'r.sqlite'), port = 8900 + Math.floor(Math.random() * 90);
  const preload = join(dir, 'preload.mjs');
  writeFileSync(preload, `import { BOSS } from '${url('balance.mjs')}';
import { GUIDE_PLACES, pct } from '${url('maps.mjs')}';
Object.assign(BOSS, { firstDelayMs: 600000 });
Object.assign(GUIDE_PLACES.guideDesert, pct(640, 222));
Object.assign(GUIDE_PLACES.guideAbyss, pct(${138}, ${300}));`);
  let server;
  const start = async () => {
    server = spawn(process.execPath, ['--import', pathToFileURL(preload).href, 'server.mjs'], { cwd: here, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, GM_DB: file, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') } });
    for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port); return; } catch { await new Promise(r => setTimeout(r, 100)); } }
  };
  const stop = async () => { if (server.exitCode === null) { const gone = once(server, 'exit'); server.kill(); await gone; } };
  t.after(async () => { await stop(); rmSync(dir, { recursive: true, force: true }); });
  const send = (path, body) => fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) });
  const post = async (path, body) => { const res = await send(path, body), text = await res.text(); assert.ok(text, path + ' ' + res.status + ' ' + JSON.stringify(body)); return JSON.parse(text); };
  await start();
  const admin = await post('/join', { nickname: '운영자', species: 0 }), user = await post('/join', { nickname: '손님', species: 0 });
  await stop();
  const db = new DatabaseSync(file); db.prepare('INSERT INTO gm_admins (character_id) VALUES (?)').run(admin.self); db.close();
  await start();
  await post('/join', { id: admin.token }); await post('/join', { id: user.token });
  for (const kind of Object.keys(GM_SKILLS)) assert.equal((await send('/gm-skill', { id: user.token, kind })).status, 403);
  assert.equal((await post('/gm', { id: admin.token, cmd: 'warp', arg: 'boss1' })).ok, true);
  const view = token => post('/move', { id: token, dx: 0, dy: 0 });
  const full = (await view(admin.token)).boss.hp;
  assert.ok(full > 0);
  const stop1 = await post('/gm-skill', { id: admin.token, kind: 'timestop' });
  assert.equal(stop1.ok, true, JSON.stringify(stop1));
  assert.ok(stop1.hit >= 1);
  assert.equal((await view(admin.token)).gmfx.at(-1).kind, 'timestop');
  const smite = await post('/gm-skill', { id: admin.token, kind: 'judgment' });
  assert.equal(smite.ok, true);
  const after = await view(admin.token);
  assert.equal(after.boss.hp, 0, '고정 피해');
  assert.deepEqual(after.gmfx.map(f => f.kind), ['timestop', 'judgment']);
  assert.equal((await post('/gm-skill', { id: admin.token, kind: 'judgment' })).reason, 'cooldown');
  assert.equal((await post('/gm-skill', { id: admin.token, kind: 'authority' })).healed, 1);

  // 마을에 있는 손님은 연출을 받지 않고, 표지판은 가까이에서만 읽힌다
  assert.deepEqual((await view(user.token)).gmfx, []);
  assert.equal((await post('/guide', { id: user.token, data: { id: 'desert' } })).reason, 'far');
  await post('/gm', { id: admin.token, cmd: 'warp', arg: 'desert' });
  const desert = await post('/guide', { id: admin.token, data: { id: 'desert' } });
  assert.equal(desert.ok, true, JSON.stringify(desert));
  const marks = info => info.blocks.flatMap(b => b.lines).filter(l => l.done !== null);
  assert.deepEqual(marks(desert).map(l => l.done), [false, false, false, false]);
  await stop();
  const set = new DatabaseSync(file);
  set.prepare('INSERT OR REPLACE INTO desert_state (character_id,tear,relic,quiz,kills,curse) VALUES (?,1,0,1,6,0)').run(admin.self);
  set.close();
  await start();
  await post('/join', { id: admin.token });
  await post('/gm', { id: admin.token, cmd: 'warp', arg: 'desert' });
  assert.deepEqual(marks(await post('/guide', { id: admin.token, data: { id: 'desert' } })).map(l => l.done), [true, false, true, false]);
  await post('/gm', { id: admin.token, cmd: 'warp', arg: 'boss6' });
  assert.equal((await view(admin.token)).zone, 'abyssal_lair');
  await post('/gm', { id: admin.token, cmd: 'warp', arg: 'abyss' });
  const abyss = await post('/guide', { id: admin.token, data: { id: 'abyss' } });
  assert.equal(abyss.ok, true, JSON.stringify(abyss));
  assert.ok(abyss.title.includes(ABYSSAL.modes.normal.name));
  assert.deepEqual(marks(abyss).map(l => l.done), [false, false, false, false, false, false]);
});

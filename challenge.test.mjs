import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BOSS, MUSH, GOLEM, FROST_GIANT, CHALLENGE, TITLES } from './balance.mjs';
import { liveConfig, applyDifficulty } from './challenge.mjs';
import { createRecords } from './records.mjs';
import { createRaid } from './raid.mjs';

test('챌린지 수치: 체력 5.5배·공격 2.6배·예고 15%·대기 28% 단축·광폭화, 일반은 원래대로', () => {
  assert.deepEqual([CHALLENGE.hp, CHALLENGE.partyHp, CHALLENGE.damage, CHALLENGE.windup, CHALLENGE.cooldown], [5.5, 6.5, 2.6, 0.85, 0.72]);
  for (const [zone, base] of Object.entries({ boss: BOSS, mushroom: MUSH, altar: GOLEM, throne: FROST_GIANT })) {
    const live = liveConfig(base), rage = live.enrage, hit = c => c.slam?.damage ?? c.flop.damage, warn = c => c.slam?.windupMs ?? c.flop.windupMs;
    applyDifficulty(live, base, true, CHALLENGE, zone);
    assert.equal(live.hp, Math.round(base.hp * 5.5));
    assert.equal(live.hpPerExtraPlayer, Math.round(base.hpPerExtraPlayer * 6.5));
    assert.equal(live.patternDelayMs, Math.round(base.patternDelayMs * 0.72));
    assert.equal(live.recoverMs, Math.round(base.recoverMs * 0.72));
    assert.equal(hit(live), Math.round(hit(base) * 2.6));
    assert.equal(warn(live), Math.round(warn(base) * 0.85));
    for (const k of ['xp', 'gold', 'shards']) assert.equal(live.reward[k], Math.round(base.reward[k] * CHALLENGE.reward[k]));
    assert.equal(live.respawnMs, base.respawnMs);
    assert.equal(live.enrage, rage, '보스 코드가 붙들고 있는 객체는 그대로');
    assert.ok(CHALLENGE.extra[zone].every(([path]) => JSON.stringify(path.split('.').reduce((o, k) => o[k], live)) !== JSON.stringify(path.split('.').reduce((o, k) => o[k], base))), '추가 기믹·광역 강화');
    // 광폭화는 공격만 더 세진다
    applyDifficulty(live, base, true, CHALLENGE, zone, CHALLENGE.berserk.damage);
    assert.equal(hit(live), Math.round(hit(base) * 2.6 * CHALLENGE.berserk.damage));
    assert.equal(live.hp, Math.round(base.hp * 5.5));
    assert.ok(CHALLENGE.berserk.afterMs[zone] > 0);
    applyDifficulty(live, base, false, CHALLENGE, zone);
    assert.deepEqual(live, base);
  }
  assert.equal(BOSS.hp, 1200, '원본 수치는 바뀌지 않는다');
  for (const { flag } of Object.values(CHALLENGE.bosses)) assert.ok(TITLES.some(t => t.need.flag === flag), flag);
});

test('챌린지 방: 일반을 안 잡은 파티원은 걸어 들어와도 내보낸다', () => {
  const party = { members: id => ['a', 'b'].includes(id) ? ['a', 'b'] : [] };
  const raid = createRaid({ db: new DatabaseSync(':memory:'), party, create: () => ({ boss: { respawnAt: () => 0 } }), setup: inst => { inst.challenge = true; }, barred: (zone, p, challenge) => challenge && p.id === 'b' ? '잠김' : null });
  const a = { id: 'a', zone: 'boss', x: 50, y: 50 }, b = { id: 'b', zone: 'boss', x: 50, y: 50 };
  assert.equal(raid.enter(a, 900, { challenge: true }).ok, true);
  const { ejected } = raid.update(1000, [a, b]);
  assert.deepEqual(ejected.map(e => [e.player.id, e.text]), [['b', '잠김']]);
  assert.equal(b.zone, 'village');
  assert.equal(a.zone, 'boss#1');
});

test('명예의 전당: 빠른 순 TOP 5, 난이도별로 따로, 1위 경신만 신기록, 파일을 다시 열어도 남는다', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'fame-')), 'db.sqlite');
  let db = new DatabaseSync(path), records = createRecords(db);
  const add = (ms, challenge = false) => records.add({ boss: 'boss', challenge, ms, names: ['가', '나'], noDeath: ms < 50, dodges: 3, at: ms });
  assert.deepEqual([90, 70, 80, 60, 100, 40, 40].map(ms => add(ms).first), [true, true, false, true, false, true, false]);
  assert.equal(add(500, true).first, true, '챌린지는 따로 1위를 센다');
  assert.deepEqual(records.top('boss', false).map(r => r.ms), [40, 40, 60, 70, 80]);
  db.close();
  db = new DatabaseSync(path); records = createRecords(db);
  assert.deepEqual(records.top('boss', false)[0], { ms: 40, names: ['가', '나'], noDeath: true, dodges: 3, at: 40 });
  assert.deepEqual(records.top('boss', true).map(r => r.ms), [500]);
  assert.deepEqual(records.top('altar', false), []);
  db.close();
});

test('서버: 일반 처치 전에는 챌린지 차단, 처치 후 해금 → 증표·보상 배율·칭호·기록, 재시작 후에도 유지', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'hard-')), dbPath = join(dir, 'db.sqlite'), port = 20000 + Math.floor(Math.random() * 20000);
  // 시험용으로만: 꾸르탄을 약하게, 원정 포탈을 시작 자리에 두고 일반 이동을 열어 둔다
  const preload = join(dir, 'preload.mjs'), url = name => pathToFileURL(join(import.meta.dirname, name)).href;
  writeFileSync(preload, `import { BOSS, BOSS_PERSONAL_COOLDOWN, CHALLENGE, RECALL } from '${url('balance.mjs')}';
import { PLACES, SPAWN, TRAVEL } from '${url('maps.mjs')}';
Object.assign(BOSS, { hp: 60, radius: 2000, firstDelayMs: 600000 });
BOSS_PERSONAL_COOLDOWN.boss = 1500;
CHALLENGE.damage = 0.01;   // 1레벨 캐릭터가 쓰러지지 않게
CHALLENGE.extra.boss = []; BOSS.enrage.at = 0;   // 2페이즈 도약에 밀려 방 밖으로 나가지 않게
Object.assign(RECALL, { castMs: 50, cooldownMs: 0 });
Object.assign(PLACES.travel, { x: SPAWN.x, y: SPAWN.y });
TRAVEL.find(t => t.id === 'kkurtan').need = [];`);
  const sleep = ms => new Promise(ok => setTimeout(ok, ms));
  let server;
  const start = async () => {
    server = spawn(process.execPath, ['--import', pathToFileURL(preload).href, 'server.mjs'], { env: { ...process.env, GM_DB: dbPath, GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
    for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port + '/'); return; } catch { await sleep(100); } }
  };
  t.after(() => server.kill());
  await start();
  const post = async (path, body) => (await fetch('http://127.0.0.1:' + port + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
  const a = await post('/join', { nickname: '도전자', species: 0 });
  const view = () => post('/move', { id: a.token, dx: 0, dy: 0 });
  const travel = (who, difficulty) => post('/travel', { id: who.token, action: 'go', dest: 'kkurtan', difficulty });
  const list = async () => (await post('/travel', { id: a.token, action: 'list' })).list.find(r => r.id === 'kkurtan');
  const tokens = state => state.forge.recipes.find(r => r.boss === 'kkurtan').tokens;
  const slay = async () => {
    for (let i = 0; i < 160; i++) {
      await post('/attack', { id: a.token }).catch(() => {});
      await sleep(250);
      const state = await view();
      if (state.boss.state === 'dead') return state;
    }
    assert.fail('보스를 잡지 못했다');
  };
  const goHome = async () => {
    await post('/recall', { id: a.token });
    for (let i = 0; i < 40; i++) { await sleep(100); if ((await view()).zone === 'village') return; }
    assert.fail('귀환하지 못했다');
  };

  assert.equal((await list()).challenge.unlocked, false);
  assert.equal((await travel(a, 'challenge')).reason, 'challenge-locked');
  assert.equal((await travel(a)).zone, 'boss');
  let state = await view();
  assert.equal(state.boss.challenge, false);
  assert.equal(state.boss.maxHp, 60);
  state = await slay();
  assert.equal(tokens(state), 1);
  await goHome();
  await sleep(1800);
  assert.equal((await list()).challenge.unlocked, true);

  assert.equal((await travel(a, 'challenge')).zone, 'boss');
  state = await view();
  assert.equal(state.boss.challenge, true);
  assert.equal(state.boss.maxHp, 330);
  state = await slay();
  assert.equal(tokens(state), 1 + CHALLENGE.tokens, '챌린지 증표');
  assert.deepEqual([state.bossClear.xp, state.bossClear.gold, state.bossClear.shards], [450, 720, 30]);
  const titles = (await post('/dex', { id: a.token })).dex.titles;
  assert.equal(titles.find(x => x.id === 'hard-kkurtan').unlocked, true);
  assert.equal(titles.find(x => x.id === 'hard-mush').unlocked, false);

  // 다시 나타나면 일반으로 돌아온다
  await sleep(1900);
  state = await view();
  assert.equal(state.boss.challenge, false);
  assert.equal(state.boss.maxHp, 60);
  assert.ok(state.messages.some(m => m.content.includes('신기록! [챌린지] 꾸르탄')));

  const fame = async () => (await post('/fame', { id: a.token })).fame.find(b => b.boss === 'boss');
  const before = await fame();
  assert.equal(before.normal.length, 1);
  assert.equal(before.challenge.length, 1);
  assert.deepEqual(before.challenge[0].names, ['도전자']);
  assert.equal(before.challenge[0].noDeath, true);
  server.kill(); await new Promise(ok => server.once('exit', ok));
  await start();
  await post('/join', { id: a.token });
  const after = (await post('/fame', { id: a.token })).fame?.find(b => b.boss === 'boss');
  assert.deepEqual(after, before);
});

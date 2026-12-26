// 엘프 바드: 복합 스탯·음파 장판·협동 판정(단위)과 실제 서버에서의 생성 → Q · E · R · 백스텝 슬라이드 · 앙코르 · 특성
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { SPECIES, BARD, SKILL2, DASH, RSKILL, COOP, TRAITS, SMITH_ITEMS, ITEMS, SUN_ITEMS, SUN_SET, ATTACK_SLOW, AIM, statsFor } from './balance.mjs';
import { bardStat } from './formulas.mjs';
import { createSongs } from './bard.mjs';
import { createCoop } from './coop.mjs';
import { createDragon } from './dragon.mjs';
import { DUMMIES } from './maps.mjs';
import { SKINS, holdOf, skinInFront, iconUrl, rigUrl } from './weapon-skins.mjs';
import { levelOf } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';

test('바드 기본 수치: 수녀와 같은 체력·방어, 160px 음표, 공격 감속, 전방 ±60도', () => {
  const b = statsFor(BARD.species), nun = SPECIES.slime_nun;
  assert.deepEqual([b.hp, b.hpPerLevel, b.defense, b.style], [nun.hp, nun.hpPerLevel, nun.defense, 'bard']);
  assert.deepEqual([b.range, b.projectileSpeed, b.finisher], [160, 0.38, 1.35]);
  assert.deepEqual(ATTACK_SLOW[BARD.species], { speed: 0.65, ms: 500 });
  assert.equal(AIM.half, 60);
});

test('복합 주스탯: INT*0.8 + DEX*0.4 + min(INT,DEX)*0.8 — 골고루 찍을 때가 더 세다', () => {
  assert.equal(bardStat({ int: 10, dex: 10 }), 20);
  assert.equal(bardStat({ int: 20, dex: 0 }), 16);
  assert.equal(bardStat({ int: 0, dex: 20 }), 8);
  assert.ok(Math.abs(bardStat({ int: 12, dex: 6 }) - (9.6 + 2.4 + 4.8)) < 1e-9);
});

test('하프 장판: 안의 적은 지속 피해 + 35% 둔화, 밟은 아군은 이동 속도 +20%', () => {
  const foe = { hp: 100, x: 50, y: 50 }, far = { hp: 100, x: 90, y: 50 }, ally = { x: 51, y: 50 }, away = { x: 10, y: 50 }, ticks = [];
  const songs = createSongs({ mobs: () => [foe, far], allies: () => [ally, away], hit: (f, m, now) => ticks.push([m, now]) });
  songs.add({ kind: 'melody', zone: 'field', by: 'b', x: 50, y: 50, r: 52, at: 0, durationMs: 4000, tickMs: 500, slow: 0.65, buff: 'tempo', bonus: { speed: 1.2 }, lingerMs: 1000 });
  for (let now = 0; now <= 4200; now += 100) songs.step(now);
  assert.equal(ticks.length, 8);
  assert.ok(ticks.every(([m]) => m === foe));
  assert.equal(foe.slow, 0.65);
  assert.equal(far.slow, undefined);
  assert.equal(ally.tempo.speed, 1.2);
  assert.equal(away.tempo, undefined);
  assert.equal(songs.view('field', 5000).length, 0);
});

test('앙코르: 같은 구역 파티원·180px 아군 모두가 대상, 바드만 3초 연주 상태(이동 잠금 아님)', () => {
  const at = (id, x, zone = 'field') => ({ id, x, y: 50, zone, species: id === 'b' ? BARD.species : 0 });
  const bard = at('b', 20), near = at('n', 40), mate = at('m', 95), stranger = at('s', 95), other = at('o', 21, 'village');
  const everyone = [bard, near, mate, stranger, other], started = [];
  const coop = createCoop({ party: { members: () => ['b', 'm'] }, find: id => everyone.find(p => p.id === id), isDown: () => false, destination: () => ({}),
    facing: () => [1, 0], everyone: () => everyone, onStart: (c, a, s) => started.push(s) });
  assert.equal(coop.use(bard, 1000).ok, true);
  assert.deepEqual(started[0].allies.sort(), ['m', 'n']);
  assert.equal(coop.performing('b', 3999), true);
  assert.equal(coop.performing('b', 4001), false);
  assert.equal(coop.performing('n', 2000), false);
  assert.equal(coop.locked('b', 2000), false);
  assert.equal(coop.use(bard, 5000).reason, 'cooldown');
  assert.equal(COOP[BARD.species].buffMs, 5000);
  const dragon = createDragon();
  dragon.transform('d', 0, 20000);
  const later = 60000 > dragon.duration('d') ? dragon.duration('d') + 1000 : 0, left = dragon.cooldownLeft('d', later);
  dragon.cut('d', Math.round(left * COOP[BARD.species].ultCut), later);
  assert.equal(dragon.cooldownLeft('d', later), left - Math.round(left * 0.3));
});

test('스킬·특성·악기 구성과 그림 파일', () => {
  assert.deepEqual([SKILL2.elf_bard.radius, SKILL2.elf_bard.multiplier, SKILL2.elf_bard.mpShare, SKILL2.elf_bard.cooldownMs], [64, 1.55, 0.1, 8000]);
  const r = RSKILL[BARD.species];
  assert.deepEqual([r.radius, r.durationMs, r.tickMs, r.multiplier, r.cooldownMs], [96, 6000, 1000, 0.71, 20000]);
  assert.deepEqual(r.buff, { speed: 1.15, cooldownCut: 0.2, crit: 0.1 });
  assert.deepEqual([DASH.elf_bard.distance, DASH.elf_bard.invulnMs, DASH.cooldownMs], [52, 300, 4000]);
  assert.deepEqual(TRAITS[BARD.species].map(t => t.name), ['솔로이스트', '지휘자']);
  for (const kind of ['lute', 'harp']) for (const tier of ['t1', 't2', 't3', 'frost', 'sun']) {
    const id = kind + '-' + tier;
    assert.ok(SKINS[id], id);
    for (const url of [iconUrl(id), rigUrl(id)]) assert.ok(existsSync(new URL('./assets/elf-bard-v2.3' + url.split('?')[0].replace('/bard', ''), import.meta.url)), url);
  }
  assert.deepEqual([ITEMS['lute-t2'].price, ITEMS['lute-t2'].shards, ITEMS['harp-t3'].price, ITEMS['harp-t3'].shards], [600, 30, 2500, 80]);
  assert.ok(SMITH_ITEMS['lute-sun'].attack > SMITH_ITEMS['lute-frost'].attack);
});

test('악기 레이어: 메고 있을 땐 정면에서 몸 뒤(얼굴 안 가림), 연주할 땐 정면에서 몸 앞', () => {
  const hold = holdOf('lute-t1');
  for (const dir of ['down', 'down-right']) { assert.equal(skinInFront(dir, hold, false), false); assert.equal(skinInFront(dir, hold, true), true); }
  assert.equal(skinInFront('up', hold, false), true);
  assert.equal(skinInFront('up', hold, true), false);
});

test('태양 세트: 태양의 기타·하프도 세트 조각으로 센다', () => {
  const equipment = createEquipment(new DatabaseSync(':memory:'));
  const gear = Object.keys(SUN_ITEMS).filter(id => !['mainhand', 'offhand'].includes(SUN_ITEMS[id].slot)).slice(0, 2);
  equipment.ensure('a');
  for (const id of ['lute-sun', ...gear]) equipment.grant('a', id);
  const before = equipment.hpBonus('a');
  for (const id of ['lute-sun', ...gear]) assert.equal(equipment.equip('a', SUN_ITEMS[id].slot, id).ok, true, id);
  const own = ['lute-sun', ...gear].reduce((sum, id) => sum + (SUN_ITEMS[id].hp ?? 0), 0);
  assert.equal(equipment.hpBonus('a') - before, own + SUN_SET[3].hp);
});

const port = 18797, base = 'http://127.0.0.1:' + port, wait = ms => new Promise(r => setTimeout(r, ms));
const post = (url, body) => fetch(base + url, { method: 'POST', body: JSON.stringify(body) });
const json = async (url, body) => (await post(url, body)).json();
async function start(db, dir) {
  const child = spawn(process.execPath, ['server.mjs'], { cwd: fileURLToPath(new URL('.', import.meta.url)), env: { ...process.env, GM_PORT: String(port), GM_DB: db, GM_BACKUP_DIR: join(dir, 'backups') }, stdio: 'ignore' });
  for (let i = 0; i < 200; i++) { try { await fetch(base); break; } catch { await wait(50); } }
  return { async stop() { child.kill(); await once(child, 'exit'); } };
}

test('실제 서버: 생성 → 평타 → 기타 Q 5연발 → 하프 Q → E → R → 백스텝 → 앙코르', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-bard-')), file = join(dir, 'b.sqlite');
  let server = await start(file, dir);
  try {
    const made = await json('/join', { nickname: 'Bardy', species: BARD.species }), id = made.token;
    assert.equal(made.players.find(p => p.id === made.self).species, BARD.species);
    const pal = (await json('/join', { nickname: 'Buddy', species: 0 })).token;
    for (const url of ['/elf-bard-v23/elf_bard_rig_v2.3.json', '/elf-bard-v23/elf_bard_body_48x48.png', '/bard/rig/harp-sun.png', '/bard/icons/lute-t1.png', '/bard/vfx/note_sun.png', '/charselect/elf_bard.png'])
      assert.equal((await fetch(base + url)).status, 200, url);
    const db = new DatabaseSync(file); db.exec('PRAGMA busy_timeout=5000');
    const rowOf = token => db.prepare('SELECT id FROM characters WHERE token=?').get(token).id;
    const cid = rowOf(id), pid = rowOf(pal);
    await server.stop();
    // Lv.5 이상 + 허수아비 왼쪽에서 오른쪽을 본다
    let xp = 100; while (levelOf(xp) < 8) xp += 100;
    for (const who of [cid, pid]) db.prepare('INSERT INTO reward_progress (character_id,xp) VALUES (?,?) ON CONFLICT(character_id) DO UPDATE SET xp=excluded.xp').run(who, xp);
    const dummy = DUMMIES[0];
    db.prepare('UPDATE characters SET x=?,y=?,facing=1 WHERE id=?').run(dummy.x - 12, dummy.y, cid);
    db.prepare('UPDATE characters SET x=?,y=? WHERE id=?').run(dummy.x - 16, dummy.y, pid);
    db.prepare('INSERT OR IGNORE INTO equipment_items (character_id,item_id) VALUES (?,?)').run(cid, 'harp-t2');
    server = await start(file, dir);
    for (const token of [id, pal]) await json('/join', { id: token });
    const move = (token, dx = 0, dy = 0) => json('/move', { id: token, dx, dy });
    const me = async () => { const s = await move(id); return { ...s, me: s.players.find(p => p.id === s.self) }; };
    await move(id, 1, 0); await move(id);
    // 평타 3타
    const steps = [];
    for (let i = 0; i < 3; i++) { const r = await json('/attack', { id }); assert.equal(r.style, 'bard'); steps.push(r.step); await wait(520); }
    assert.deepEqual(steps, [1, 2, 3]);
    // 기타 Q: 음표 5발
    assert.equal((await post('/skill', { id })).status, 200);
    let seen = new Set();
    for (let i = 0; i < 8; i++) { const s = await me(); for (const shot of s.shots ?? []) if (shot.type === 'skill') { assert.equal(shot.kind, 'note'); seen.add(shot.id); } await wait(90); }
    assert.equal(seen.size, 5);
    // 하프 Q: 장판 + 밟은 아군 이속
    assert.equal((await post('/equip', { id, slot: 'mainhand', item: 'harp-t2' })).status, 200);
    await wait(5600);
    assert.equal((await post('/skill', { id })).status, 200);
    let s = await me();
    assert.equal(s.songs[0].kind, 'melody');
    // E: 아군 MP 회복
    await wait(900);
    assert.equal((await post('/skill2', { id: pal })).status, 200);   // 아군이 MP 를 먼저 쓴다
    const mpOf = async () => (await move(pal)).life, before0 = await mpOf();
    assert.ok(before0.mp < before0.maxMp);
    assert.equal((await post('/skill2', { id })).status, 200);
    const after0 = await mpOf();
    assert.ok(after0.mp - before0.mp >= Math.min(before0.maxMp - before0.mp, Math.floor(before0.maxMp * 0.1) - 1), 'mp ' + before0.mp + ' → ' + after0.mp);
    // R: 무대 장판
    await wait(900);
    assert.equal((await post('/skill3', { id })).status, 200);
    s = await me();
    assert.ok(s.songs.some(f => f.kind === 'finale' && f.r === 96));
    // 백스텝 슬라이드: 바라보는 반대로 + 견제 음표
    await wait(600);
    const x = (await me()).me.x;
    const dash = await json('/dash', { id, dx: 0, dy: 0 });
    assert.equal(dash.ok, true); assert.equal(dash.kind, 'slide');
    s = await me();
    assert.ok(x - s.me.x > 8, 'x ' + x + ' → ' + s.me.x);
    assert.ok((s.shots ?? []).length >= 1);
    // 앙코르: 3초 동안 공격·스킬 거절, 이동은 된다. 아군 공격력 +20%, R 남은 시간 30% 단축
    await wait(600);
    assert.equal((await post('/skill3', { id: pal })).status, 200);
    const cool = async () => (await move(pal)).skillR.cooldown, before = await cool();
    const buffed = await json('/coop', { id });
    assert.equal(buffed.ok, true, JSON.stringify(buffed));
    const after = await cool();
    assert.ok(Math.abs(after - before * 0.7) < 600, before + ' → ' + after);
    for (const url of ['/attack', '/skill', '/skill2', '/skill3']) {
      const res = await post(url, { id });
      assert.equal(res.status, 409, url); assert.equal((await res.json()).reason, 'encore');
    }
    assert.ok((await move(pal)).anthem > 4000);
    assert.equal((await me()).performing, true);
    await wait(3100);
    assert.equal((await post('/attack', { id })).status, 200);
    // 특성 2종
    const list = await json('/trait', { id, action: 'list' });
    assert.deepEqual(list.options.map(o => o.id), ['bard-soloist', 'bard-conductor']);
    db.close();
  } finally {
    await server.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('자기 버프는 본인에게만 BARD.selfEffect 비율로, 파티원은 그대로', async () => {
  const { createSongs } = await import('./bard.mjs');
  const me = { id: 'b', x: 10, y: 10 }, mate = { id: 'm', x: 10, y: 10 };
  const songs = createSongs({ mobs: () => [], allies: () => [me, mate], hit() {} });
  songs.add({ kind: 'finale', zone: 'z', by: 'b', x: 10, y: 10, r: 50, at: 0, durationMs: 1000, tickMs: 500, buff: 'stage', bonus: { speed: 1.15, cooldownCut: 0.2, crit: 0.1 }, lingerMs: 100 });
  songs.step(10);
  assert.ok(Math.abs(me.stage.speed - (1 + 0.15 * BARD.selfEffect)) < 1e-9);
  assert.ok(Math.abs(me.stage.crit - 0.1 * BARD.selfEffect) < 1e-9);
  assert.deepEqual([mate.stage.speed, mate.stage.cooldownCut, mate.stage.crit], [1.15, 0.2, 0.1]);
});

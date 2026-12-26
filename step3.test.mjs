import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createRewards } from './rewards.mjs';
import { createEquipment, CATALOG, statsOfItem } from './equipment.mjs';
import { createEnhance } from './enhance.mjs';
import { createSalvage } from './salvage.mjs';
import { createStorage } from './storage.mjs';
import { createForge, tokenKey } from './forge.mjs';
import { createTrade } from './trade.mjs';
import { createAffix } from './affix.mjs';
import { createParty } from './party.mjs';
import { createCoop } from './coop.mjs';
import { sendEmote, emoteView, PINGS } from './social.mjs';
import { ENHANCE, SHOPS, CRAFT, COOP } from './balance.mjs';

function world() {
  const db = new DatabaseSync(':memory:');
  const rewards = createRewards(db), equipment = createEquipment(db), storage = createStorage(db, { rewards, equipment });
  const at = id => ({ id, name: id, species: 0, zone: 'village', x: SHOPS.blacksmith.x, y: SHOPS.blacksmith.y });
  const rich = (id, gold = 5000, shards = 500) => { rewards.grant({ characterId: id, xp: 0, gold, shards }); return at(id); };
  return { db, rewards, equipment, storage, rich,
    trade: createTrade(db, { rewards, equipment, storage }), forge: createForge({ rewards, equipment }),
    enhance: createEnhance({ rewards, equipment, random: () => 0 }), salvage: createSalvage({ rewards, equipment }) };
}

test('강화 +3 부터 금속 파편이 들고, 없으면 아무것도 차감하지 않는다', () => {
  const w = world(), a = w.rich('a');
  w.equipment.ensure('a'); w.equipment.equip('a', 'mainhand', 'training-weapon');
  const go = () => w.enhance.attempt({ player: a, shop: 'blacksmith', slot: 'mainhand', level: w.equipment.plus('a', 'training-weapon') });
  assert.equal(go().ok, true); assert.equal(go().ok, true);
  const before = w.rewards.progress('a');
  assert.equal(go().reason, 'metal');
  assert.deepEqual(w.rewards.progress('a'), before);
  w.rewards.addMaterial('a', 'metal', 2);
  assert.equal(go().level, 3);
  assert.equal(w.rewards.material('a', 'metal'), 0);
});

test('희귀 옵션 방어구도 강화되고 +X 와 능력치가 반영된다', () => {
  const w = world(), a = w.rich('a');
  w.equipment.ensure('a');
  const found = createAffix(w.db, { equipment: w.equipment, random: (() => { const r = [0, 0.99, 0.5, 0.9]; return () => r.shift() ?? 0.9; })() }).roll('a', { species: 0, tier: 1, zone: 'field', chance: 1 });
  const slot = CATALOG[found.item].slot;
  assert.equal(w.equipment.equip('a', slot, found.item).ok, true);
  const hp = w.equipment.hpBonus('a');
  const done = w.enhance.attempt({ player: a, shop: 'blacksmith', slot, level: 0 });
  assert.equal(done.success, true);
  assert.ok(w.equipment.hpBonus('a') > hp);
  assert.equal(w.equipment.hpBonus('a'), statsOfItem(CATALOG[found.item], 1).hp);
  assert.match(w.equipment.state('a').slots.find(s => s.slot === slot).item.name, /\+1$/);
});

test('분해하면 금속 파편·얼음 결정이 나온다', () => {
  const w = world(), a = w.rich('a');
  w.equipment.grant('a', 'chain-armor'); w.equipment.grant('a', 'frost-giant-armor');
  const done = w.salvage.run({ player: a, mode: 'dismantle', ids: ['chain-armor', 'frost-giant-armor'], confirm: true });
  assert.equal(done.ok, true);
  assert.ok(w.rewards.material('a', 'metal') > 0 && w.rewards.material('a', 'ice') > 0);
  assert.equal(done.metal, w.rewards.material('a', 'metal'));
});

test('확정 제작: 증표가 모자라면 거절, 모이면 반드시 만들고 두 번 못 만든다', () => {
  const w = world(), a = w.rich('a');
  for (let i = 0; i < CRAFT.rare.token - 1; i++) w.forge.bossClear('a', 'kkurtan');
  w.rewards.addMaterial('a', 'metal', 100);
  const before = w.rewards.progress('a');
  assert.equal(w.forge.craft({ player: a, id: 'kkur-hide-armor' }).reason, 'token');
  assert.deepEqual(w.rewards.progress('a'), before);
  w.forge.bossClear('a', 'kkurtan');
  assert.equal(w.forge.craft({ player: a, id: 'kkur-hide-armor' }).ok, true);
  assert.equal(w.equipment.owns('a', 'kkur-hide-armor'), true);
  assert.equal(w.rewards.material('a', tokenKey('kkurtan')), 0);
  assert.equal(w.forge.craft({ player: a, id: 'kkur-hide-armor' }).reason, 'owned');
});

function deal(w) {
  const a = w.rich('a', 100, 10), b = w.rich('b', 100, 10);
  w.equipment.grant('a', 'kkur-hide-armor'); w.equipment.setPlus('a', 'kkur-hide-armor', 2);
  assert.equal(w.trade.request(a, b, 0).ok, true);
  assert.equal(w.trade.accept(b, a, 1).ok, true);
  return { a, b };
}
const lock = (w, a, b) => {
  const v = w.trade.view('a', 2).session.version;
  assert.equal(w.trade.ready(a, v).ok, true); assert.equal(w.trade.ready(b, v).ok, true);
  assert.equal(w.trade.confirm(a, b, v, 3).waiting, true);
  return w.trade.confirm(b, a, v, 4);
};

test('양방향 거래: 둘 다 확정해야 바뀌고 강화 단계가 따라간다. 다시 확정해도 복사되지 않는다', () => {
  const w = world(), { a, b } = deal(w);
  w.trade.offer(a, { gold: 0, items: [{ kind: 'gear', id: 'kkur-hide-armor' }] });
  w.trade.offer(b, { gold: 70, items: [{ kind: 'shard', id: 'shard', qty: 4 }] });
  assert.equal(lock(w, a, b).done, true);
  assert.deepEqual([w.equipment.owns('a', 'kkur-hide-armor'), w.equipment.owns('b', 'kkur-hide-armor'), w.equipment.plus('b', 'kkur-hide-armor')], [false, true, 2]);
  assert.deepEqual([w.rewards.progress('a').gold, w.rewards.progress('a').shards, w.rewards.progress('b').gold, w.rewards.progress('b').shards], [170, 14, 30, 6]);
  assert.equal(w.trade.confirm(a, b, 3, 5).reason, 'none');
});

test('거래 롤백: 확정 직전에 골드가 없어지면 아무것도 옮기지 않는다', () => {
  const w = world(), { a, b } = deal(w);
  w.trade.offer(a, { gold: 0, items: [{ kind: 'gear', id: 'kkur-hide-armor' }] });
  w.trade.offer(b, { gold: 70, items: [] });
  w.rewards.spendGold('b', 100);
  const done = lock(w, a, b);
  assert.deepEqual([done.ok, done.reason], [false, 'gold']);
  assert.deepEqual([w.equipment.owns('a', 'kkur-hide-armor'), w.equipment.plus('a', 'kkur-hide-armor'), w.equipment.owns('b', 'kkur-hide-armor'), w.rewards.progress('a').gold], [true, 2, false, 100]);
});

test('내용이 바뀌면 준비가 풀리고, 가진 것보다 많이는 못 올린다', () => {
  const w = world(), { a, b } = deal(w);
  const v = w.trade.view('a', 2).session.version;
  w.trade.ready(a, v);
  w.trade.offer(b, { gold: 1, items: [] });
  assert.equal(w.trade.view('a', 2).session.mine.ready, false);
  assert.equal(w.trade.ready(a, v).reason, 'changed');
  assert.equal(w.trade.offer(a, { gold: 101, items: [] }).reason, 'invalid');
  assert.equal(w.trade.offer(a, { gold: 0, items: [{ kind: 'gear', id: 'knight-shield' }] }).reason, 'invalid');
});

test('이동하거나 맞으면 거래가 취소된다', () => {
  for (const spoil of [(a, hurts) => { a.x += 5; }, (a, hurts) => hurts.push({ player: 'a', at: 10 })]) {
    const w = world(), { a, b } = deal(w), hurts = [];
    spoil(a, hurts);
    w.trade.step(20, id => (id === 'a' ? a : b), () => false, hurts);
    assert.equal(w.trade.busy('a') || w.trade.busy('b'), false);
    assert.match(w.trade.view('b', 21).note.text, /취소/);
  }
});

test('선물: 바로 넘어가고, 못 쓰는 직업의 무기는 거절', () => {
  const w = world(), a = w.rich('a'), b = { ...w.rich('b'), species: 10 };
  w.equipment.grant('a', 'iron-sword'); w.equipment.grant('a', 'leather-cap');
  assert.equal(w.trade.gift(a, b, { kind: 'gear', id: 'iron-sword' }, 0).reason, 'species');
  assert.equal(w.trade.gift(a, b, { kind: 'gear', id: 'leather-cap' }, 0).ok, true);
  assert.deepEqual([w.equipment.owns('a', 'leather-cap'), w.equipment.owns('b', 'leather-cap')], [false, true]);
});

test('핑 다섯 개: 2초 동안 보이고 재사용 대기가 있다', () => {
  assert.equal(Object.keys(PINGS).length, 5);
  const p = {};
  assert.equal(sendEmote(p, 'ping-help', 1, 0), 'ok');
  assert.equal(emoteView(p, 1999).kind, 'ping-help');
  assert.equal(emoteView(p, 2000), null);
  assert.equal(sendEmote(p, 'ping-fire', 2, 100), 'cooldown');
});

function squad(species, { frozen = false, recalling = false } = {}) {
  const party = createParty(), players = {
    me: { id: 'me', name: '나', species, zone: 'field', x: 50, y: 50, dir: 'right', flip: false },
    mate: { id: 'mate', name: '동료', species: 0, zone: 'field', x: 62, y: 50, ...(frozen && { frozenUntil: 1e9 }) },
  };
  party.invite('me', 'mate', 0); party.accept('mate', 0);
  const log = [];
  const coop = createCoop({ party, find: id => players[id], isDown: () => false, facing: () => [1, 0],
    destination: (z, x, y, ux, uy, { distance }) => ({ x: x + ux * distance / 4.8, y: y + uy * distance / 2.7 }),
    canUse: (p, now, { ally } = {}) => !(recalling && ally), rescue: a => { a.frozenUntil = 0; log.push('rescue'); },
    heal: () => log.push('heal'), strike: () => log.push('strike') });
  return { party, players, coop, log, run(until) { for (let t = 0; t <= until; t += 30) coop.step(t); coop.step(until); } };
}

for (const [species, label] of [[0, '동료 투척'], [2, '탑승 돌진'], [10, '밧줄 낚시'], [11, '젤리 방울'], [4, '공명선']]) test('협동 ' + label + ': 발동·무적·조작 잠금·재사용 대기', () => {
  const s = squad(species), spec = COOP[species], { me, mate } = s.players;
  assert.equal(s.coop.view(me, 0).ready, true);
  assert.equal(s.coop.use(me, 0).ok, true);
  const forced = spec.kind !== 'tether';
  assert.equal(s.coop.locked('mate', 10), forced);
  assert.equal(s.coop.locked('me', 10), spec.kind === 'ride');
  if (forced) assert.equal(mate.invulnUntil, spec.ms + COOP.residualMs);
  else assert.equal(mate.invulnUntil, undefined);
  const x = mate.x;
  s.run(spec.ms + 1000);
  assert.equal(s.coop.locked('mate', spec.ms + 1000), false);
  assert.equal(s.coop.look('field', spec.ms + 1000).length, 0);
  if (spec.kind === 'throw' || spec.kind === 'ride') assert.ok(mate.x > x + 10);
  if (spec.kind === 'rope') assert.ok(Math.abs(mate.x - me.x) * 4.8 <= spec.beside + 1);
  if (spec.kind === 'bubble') assert.equal(s.log.filter(l => l === 'heal').length, spec.ms / spec.tickMs);
  assert.ok(s.log.includes('strike'));
  assert.equal(s.coop.use(me, spec.ms + 1000).reason, 'cooldown');
});

test('협동 예외: 귀환 중 제외, 얼음 감옥은 수녀·궁수만, 멀면 안 됨, 방울 조기 해제', () => {
  assert.equal(squad(0, { recalling: true }).coop.use({ ...squad(0).players.me }, 0).ok, false);
  assert.equal(squad(0, { frozen: true }).coop.view(squad(0).players.me, 0).ready, false);
  for (const species of [0, 2, 4]) { const s = squad(species, { frozen: true }); assert.equal(s.coop.use(s.players.me, 0).reason, 'target'); }
  for (const species of [10, 11]) { const s = squad(species, { frozen: true }); assert.equal(s.coop.use(s.players.me, 0).ok, true); assert.equal(s.players.mate.frozenUntil, 0); }
  const rope = squad(10); rope.players.mate.x = 86; assert.equal(rope.coop.use(rope.players.me, 0).ok, true);   // 밧줄은 200px 까지
  const far = squad(0); far.players.mate.x = 75; assert.equal(far.coop.use(far.players.me, 0).reason, 'target');
  const b = squad(11); b.coop.use(b.players.me, 0);
  assert.equal(b.coop.release('mate', 300).ok, true);
  assert.equal(b.coop.locked('mate', 301), false);
  assert.equal(b.players.mate.invulnUntil, 300 + COOP.residualMs);
});

test('공명선은 300px 를 넘으면 끊기고, 아군은 조작이 자유롭다', () => {
  const s = squad(4), { me, mate } = s.players;
  s.coop.use(me, 0); s.coop.step(100);
  assert.equal(s.coop.locked('mate', 100), false);
  mate.x = me.x + 70; s.coop.step(200);
  assert.equal(s.coop.look('field', 200).length, 0);
});

test('착지·돌진 좌표는 벽과 지형 앞에서 멈춘다', async () => {
  const { destination } = await import('./mobility.mjs'), { canStand, ZONES } = await import('./maps.mjs');
  let checked = 0;
  for (const zone of Object.keys(ZONES)) for (let x = 5; x < 180; x += 11) for (let y = 15; y < 90; y += 13) {
    if (!canStand(zone, x, y)) continue;
    for (const [ux, uy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const to = destination(zone, x, y, ux, uy, COOP[2]);
      assert.ok(canStand(zone, to.x, to.y), zone + ' ' + x + ',' + y);
      if (Math.hypot((to.x - x) * 4.8, (to.y - y) * 2.7) < COOP[2].distance - 1) checked++;
    }
  }
  assert.ok(checked > 0, '막혀서 줄어든 경우가 있어야 한다');
});

// 실제 서버: 협동 발동 → 아군 조작 잠금, 귀환 중 제외, 방울 자력 탈출, 거래 API
test('서버: 협동 잠금·귀환 제외·방울 탈출·/trade 채팅', async () => {
  const { spawn } = await import('node:child_process');
  const port = 18931 + Math.floor(Math.random() * 400), base = 'http://127.0.0.1:' + port;
  const server = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, GM_DB: ':memory:', GM_PORT: String(port) }, stdio: 'ignore' });
  const post = async (path, body) => { const r = await fetch(base + path, { method: 'POST', body: JSON.stringify(body) }); const text = await r.text(); return { status: r.status, body: text ? JSON.parse(text) : null }; };
  try {
    for (let i = 0; i < 100; i++) { try { await fetch(base); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    const join = async (nickname, species) => (await post('/join', { nickname, species })).body;
    const nun = await join('수녀님', 11), mate = await join('동료님', 0), a = nun.token, b = mate.token;
    for (const id of [a, b]) await post('/opening', { id });
    await new Promise(r => setTimeout(r, 2600));
    const move = async id => (await post('/move', { id, dx: 0, dy: 0 })).body;
    assert.equal((await post('/party', { id: a, action: 'invite', target: mate.self })).status, 200);
    assert.equal((await post('/party', { id: b, action: 'accept' })).status, 200);
    await move(a);
    let view = await move(a);
    assert.equal(view.coop.ready, true);
    assert.equal((await post('/coop', { id: a, action: 'use' })).status, 200);
    view = await move(b);
    assert.equal(view.coopState[0].kind, 'bubble');
    const x = view.players.find(p => p.id === mate.self).x;
    view = (await post('/move', { id: b, dx: 1, dy: 0 })).body;
    assert.equal(view.players.find(p => p.id === mate.self).x, x);      // 이동 잠금
    await post('/dash', { id: b, dx: 1, dy: 0 });                       // 회피로 자력 탈출
    view = await move(b);
    assert.equal(view.coopState.length, 0);
    await post('/chat', { id: a, message: '/trade 동료님' });
    view = await move(b);
    assert.equal(view.trade.request.name, '수녀님');
    assert.ok(!view.messages.some(m => m.content.startsWith('/trade')));
    assert.equal((await post('/trade', { id: b, action: 'accept' })).status, 200);
    assert.equal((await move(a)).trade.session.theirs.name, '동료님');
    await post('/move', { id: a, dx: 1, dy: 0 }); await new Promise(r => setTimeout(r, 150)); await post('/move', { id: a, dx: 1, dy: 0 });
    view = await move(b);
    assert.equal(view.trade.session, undefined);
    assert.match(view.trade.note.text, /이동/);
  } finally { server.kill(); }
});

test('서버: 귀환 중인 아군은 제외되고, 잡혀가도 이미 쏜 투사체는 남는다', async () => {
  const { spawn } = await import('node:child_process'), { DatabaseSync } = await import('node:sqlite');
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-coop-')), file = path.join(dir, 'w.sqlite');
  const port = 19431 + Math.floor(Math.random() * 400), base = 'http://127.0.0.1:' + port;
  const start = async () => {
    const child = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, GM_DB: file, GM_PORT: String(port), GM_BACKUP_DIR: path.join(dir, 'b') }, stdio: 'ignore' });
    for (let i = 0; i < 100; i++) { try { await fetch(base); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    return child;
  };
  const stop = child => new Promise(r => { child.once('exit', r); child.kill(); });
  const post = async (url, body) => { const r = await fetch(base + url, { method: 'POST', body: JSON.stringify(body) }); const text = await r.text(); return { status: r.status, body: text ? JSON.parse(text) : null }; };
  const move = async id => (await post('/move', { id, dx: 0, dy: 0 })).body;
  let server = await start();
  try {
    const join = async (nickname, species) => (await post('/join', { nickname, species })).body;
    const warrior = await join('던지는이', 0), mage = await join('날아갈이', 4), a = warrior.token, b = mage.token;
    for (const id of [a, b]) await post('/opening', { id });
    await stop(server);
    const db = new DatabaseSync(file);
    db.prepare("UPDATE characters SET zone='field',x=60,y=50").run(); db.close();
    server = await start();
    for (const id of [a, b]) assert.equal((await post('/join', { id })).status, 200);
    await new Promise(r => setTimeout(r, 2600));
    await post('/party', { id: a, action: 'invite', target: mage.self }); await post('/party', { id: b, action: 'accept' });
    await move(b);
    assert.equal((await move(a)).coop.ready, true);
    assert.equal((await post('/recall', { id: b })).status, 200);
    assert.equal((await move(a)).coop.ready, false);
    assert.equal((await post('/coop', { id: a, action: 'use' })).status, 409);
    await post('/move', { id: b, dx: 1, dy: 0 });                        // 움직여 귀환 취소
    await move(b); await move(a);
    await post('/attack', { id: b });
    let before = await move(a);
    for (let i = 0; i < 20 && !before.shots?.length; i++) { await new Promise(r => setTimeout(r, 30)); before = await move(a); }
    assert.ok(before.shots.length, '마법탄이 날아가는 중');
    assert.equal((await post('/coop', { id: a, action: 'use' })).status, 200);
    const after = await move(a);
    assert.equal(after.coopState[0].kind, 'throw');
    assert.ok(after.shots.some(p => p.seq === before.shots[0].seq), '이미 쏜 것은 남는다');
    assert.equal((await post('/attack', { id: b })).status, 409);       // 날아가는 동안 새 공격 불가
  } finally { await stop(server); fs.rmSync(dir, { recursive: true, force: true }); }
});

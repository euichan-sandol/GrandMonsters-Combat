import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRewards } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';
import { createBattle } from './battle.mjs';
import { createShop } from './shop.mjs';
import { createForge } from './forge.mjs';
import { createSalvage } from './salvage.mjs';
import { createStorage } from './storage.mjs';
import { createTrade } from './trade.mjs';
import { createTraits } from './traits.mjs';
import { createRevive } from './revive.mjs';
import { kit, handsOf } from './combat.mjs';
import { CRAFT_ITEMS, GEMS, GEM, TRAITS, SHOPS, PLAYER, ITEMS, attackInterval, CHARGE } from './balance.mjs';

const smith = (id = 'a', over = {}) => ({ id, name: id, species: 0, zone: 'village', x: SHOPS.blacksmith.x, y: SHOPS.blacksmith.y, ...over });
function setup(db = new DatabaseSync(':memory:'), random = () => 0) {
  const rewards = createRewards(db), equipment = createEquipment(db), traits = createTraits(db);
  const mod = (id, key) => traits.value(id, key) + equipment.gemValue(id, key);
  const storage = createStorage(db, { rewards, equipment });
  const forge = createForge({ rewards, equipment, random });
  const battle = createBattle({ rewards, mod, hpBonus: id => equipment.hpBonus(id), speciesOf: () => 0, random: () => 0.99 });
  return { db, rewards, equipment, traits, storage, forge, battle, mod, shop: createShop(db, { rewards, equipment, battle }),
    salvage: createSalvage({ rewards, equipment, rollGem: (i, c) => forge.rollGem(i, c) }), trade: createTrade(db, { rewards, equipment, storage }) };
}
const own = (s, id, item, slot) => { s.equipment.ensure(id); s.equipment.grant(id, item); if (slot) assert.equal(s.equipment.equip(id, slot, item).ok, true); };

test('각성석: 장착(골드 100, 실패 없음)·효과·추출, 착용 중일 때만 효과가 있고 같은 돌은 한 번만 더한다', () => {
  const s = setup(); own(s, 'a', 'leather-cap', 'head'); own(s, 'a', 'leather-armor', 'body');
  const act = (mode, item, gemId, player = smith()) => s.forge.gem({ player, mode, item, gemId });
  assert.equal(act('insert', 'leather-cap', 'gem-ward').reason, 'nogem');
  s.equipment.giveGem('a', 'gem-ward'); s.equipment.giveGem('a', 'gem-ward');
  assert.equal(act('insert', 'leather-cap', 'gem-ward').reason, 'gold');
  assert.equal(s.equipment.gemCount('a', 'gem-ward'), 2);
  s.rewards.addGold('a', 300);
  assert.equal(act('insert', 'leather-cap', 'gem-ward', smith('a', { zone: 'field' })).reason, 'far');
  const hp = s.battle.maxMp && s.battle.view('a', 0).maxHp;
  assert.equal(act('insert', 'leather-cap', 'gem-ward').ok, true);
  assert.deepEqual([s.rewards.progress('a').gold, s.equipment.gemCount('a', 'gem-ward'), s.equipment.gem('a', 'leather-cap')], [200, 1, 'gem-ward']);
  assert.equal(act('insert', 'leather-cap', 'gem-ward').reason, 'filled');
  assert.ok(Math.abs(s.battle.view('a', 0).maxHp - hp * 1.1) <= 1, '최대 HP +10%');
  assert.equal(act('insert', 'leather-armor', 'gem-ward').ok, true);
  assert.equal(s.mod('a', 'hpPct'), 0.10, '같은 각성석은 한 번만');
  s.equipment.unequip('a', 'head'); s.equipment.unequip('a', 'body');
  assert.equal(s.mod('a', 'hpPct'), 0);
  assert.equal(act('extract', 'leather-cap').ok, true);
  assert.deepEqual([s.equipment.gem('a', 'leather-cap'), s.equipment.gemCount('a', 'gem-ward'), s.rewards.progress('a').gold], [null, 1, 0]);
  assert.equal(act('extract', 'leather-cap').reason, 'empty');
});

test('각성석: 기본 무기를 갖는 종족(궁수·마법사·분쇄자·수녀)은 기본 무기에도 끼운다', () => {
  for (const species of [10, 4, 2, 11]) {
    const s = setup(), id = 'x' + species, { base } = handsOf(species);
    s.equipment.useHands(() => handsOf(species)); s.equipment.ensure(id); s.equipment.giveGem(id, 'gem-ruin'); s.rewards.addGold(id, 200);
    const player = smith(id, { species });
    assert.ok(s.forge.gemView(id).items.some(i => i.id === base.id && i.equipped), base.id);
    assert.ok(!s.forge.gemView(id).items.some(i => i.id === 'training-weapon' || i.id === 'greatsword'));
    assert.equal(s.forge.gem({ player, mode: 'insert', item: base.id, gemId: 'gem-ruin' }).ok, true);
    assert.equal(s.mod(id, 'crit'), 0.05);
    assert.equal(kit(species, s.equipment, id).state().slots.find(x => x.slot === 'mainhand').item.gem.short, '파괴');
    assert.equal(s.forge.gem({ player, mode: 'extract', item: base.id }).ok, true);
    assert.equal(s.equipment.gemCount(id, 'gem-ruin'), 1);
  }
});

test('각성석: 분해·판매하면 자동 회수, 분해는 확률로 새 각성석', () => {
  let roll = 0.99;
  const s = setup(new DatabaseSync(':memory:'), () => roll);
  for (const item of ['leather-cap', 'leather-armor']) { own(s, 'a', item); s.equipment.setGem('a', item, 'gem-ruin'); }
  const done = s.salvage.run({ player: smith(), mode: 'dismantle', ids: ['leather-cap'] });
  assert.deepEqual([done.ok, done.recovered, done.found], [true, [GEMS['gem-ruin'].name], undefined]);
  assert.equal(s.equipment.gemCount('a', 'gem-ruin'), 1);
  assert.equal(s.equipment.gem('a', 'leather-cap'), null);
  assert.equal(s.shop.sell({ player: { ...smith(), x: SHOPS.blacksmith.x, y: SHOPS.blacksmith.y }, shop: 'blacksmith', item: 'leather-armor' }).ok, true);
  assert.equal(s.equipment.gemCount('a', 'gem-ruin'), 2);
  roll = 0; own(s, 'a', 'leather-cap');
  assert.equal(s.salvage.run({ player: smith(), mode: 'dismantle', ids: ['leather-cap'] }).found.length, 1);
});

test('각성석: 서버를 다시 켜도 남고, 창고에 맡기거나 거래·선물해도 장비를 따라간다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-gem-')), file = join(dir, 'g.sqlite');
  try {
    let s = setup(new DatabaseSync(file));
    own(s, 'a', 'leather-cap'); s.equipment.setGem('a', 'leather-cap', 'gem-swift'); s.equipment.giveGem('a', 'gem-vamp');
    s.db.close(); s = setup(new DatabaseSync(file));
    assert.equal(s.equipment.gem('a', 'leather-cap'), 'gem-swift');
    const a = smith('a'), b = smith('b');
    assert.equal(s.storage.deposit(a, 'gear', 'leather-cap').ok, true);
    assert.equal(s.storage.deposit(a, 'potion', 'gem-vamp').ok, true);
    assert.equal(s.storage.withdraw(a, 'gear', 'leather-cap').ok, true);
    assert.equal(s.storage.withdraw(a, 'potion', 'gem-vamp').ok, true);
    assert.equal(s.equipment.gem('a', 'leather-cap'), 'gem-swift');
    s.equipment.ensure('b');
    assert.equal(s.trade.exchange(a, { gold: 0, items: [{ kind: 'gear', id: 'leather-cap', qty: 1 }, { kind: 'potion', id: 'gem-vamp', qty: 1 }] }, b, { gold: 0, items: [] }).ok, true);
    assert.deepEqual([s.equipment.gem('b', 'leather-cap'), s.equipment.gemCount('b', 'gem-vamp')], ['gem-swift', 1]);
    assert.deepEqual([s.equipment.gem('a', 'leather-cap'), s.equipment.gemCount('a', 'gem-swift')], [null, 0], '보낸 쪽에 복사본이 남지 않는다');
    assert.ok(s.shop.potions('b').some(p => p.id === 'gem-vamp' && p.kind === 'gem' && !p.usable));
    s.db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('특성: 마을·여관에서만 바꾸고 SQLite 에 남는다. 다른 직업 특성은 못 고른다', () => {
  const db = new DatabaseSync(':memory:'), traits = createTraits(db);
  for (const [species, list] of Object.entries(TRAITS)) {
    const p = { id: 'p' + species, species: Number(species), zone: 'village' };
    assert.equal(list.length, 2);
    for (const t of list) { assert.equal(traits.choose(p, t.id).ok, true); assert.equal(traits.active(p.id), t.id); }
    for (const zone of ['field', 'boss', 'throne', 'dark']) assert.equal(traits.choose({ ...p, zone }, list[0].id).reason, 'far');
    assert.equal(traits.choose({ ...p, zone: 'inn' }, list[0].id).ok, true);
    assert.equal(createTraits(db).active(p.id), list[0].id);
    assert.equal(traits.choose(p, Object.values(TRAITS).flat().find(t => !list.includes(t)).id).reason, 'invalid');
  }
});

// 전투 모듈 안의 효과. mod 를 직접 준다.
function fight(values, species = 0) {
  const rewards = createRewards(new DatabaseSync(':memory:'));
  return createBattle({ rewards, speciesOf: () => species, random: () => 0.99, mod: (id, key) => values[key] ?? 0 });
}
const target = (over = {}) => ({ id: 1, zone: 'field', x: 0, y: 0, hp: 100000, maxHp: 100000, ...over });
const strike = (battle, mob, type = 'attack', now = 1000, amount = 100) => { const before = mob.hp; battle.damageMob(mob, { by: 'a', name: 'a', type, seq: now, amount, dx: 1, dy: 0, now }); return before - mob.hp; };
const hurt = (battle, amount = 100, now = 1000) => { const before = battle.view('a', now).hp; battle.damagePlayer({ id: 'a', zone: 'field' }, amount, now); return before - battle.view('a', now).hp; };

test('효과: 피해 감소, 반격 광전사, 흡혈(대기 0.5초), 광분 지속·흡혈, 기절·심판 추가 피해, 마력 순환', () => {
  assert.ok(hurt(fight({ guard: 0.10 })) < hurt(fight({})));

  const rage = fight({ furyAt: 50, furyAtk: 0.15 });
  assert.equal(rage.power('a', 0), 1);
  for (let t = 0; rage.fury('a') < 50 && t < 40; t++) { rage.heal('a', 9999); hurt(rage, 30, t * 10); }
  assert.ok(rage.fury('a') >= 50);
  assert.ok(Math.abs(rage.power('a', 0) - 1.15) < 1e-9);

  const vamp = fight({ vamp: 0.015 });
  hurt(vamp, 60); const low = vamp.view('a', 1000).hp, one = Math.max(1, Math.round(vamp.view('a', 0).maxHp * 0.015));
  strike(vamp, target(), 'attack', 2000); strike(vamp, target(), 'attack', 2300);
  assert.equal(vamp.view('a', 2300).hp, low + one, '0.5초 안에는 한 번');
  strike(vamp, target(), 'attack', 2600);
  assert.equal(vamp.view('a', 2600).hp, low + one * 2);

  const span = values => { const b = fight(values, 2); for (let t = 1; !b.frenzy('a', t * 10) && t < 200; t++) strike(b, target({ id: t }), 'attack', t * 10, 1); for (let t = 0; ; t += 100) if (!b.frenzy('a', 2000 + t)) return { b, t }; };
  assert.equal(span({ frenzyMs: 2000 }).t - span({}).t, 2000);
  const drain = fight({ frenzyLeech: 0.02 }, 2);
  for (let t = 1; !drain.frenzy('a', t * 10) && t < 200; t++) strike(drain, target({ id: t }), 'attack', t * 10, 1);
  hurt(drain, 80, 2000); const hp = drain.view('a', 2000).hp;
  strike(drain, target(), 'attack', 2100, 500);
  assert.equal(drain.view('a', 2100).hp, hp + 10);

  assert.equal(strike(fight({ stunnedDmg: 0.2 }), target({ stunUntil: 5000 })), 120);
  assert.equal(strike(fight({ stunnedDmg: 0.2 }), target()), 100);
  const judge = fight({ strikeDmg: 0.35 }, 11);
  assert.deepEqual(['attack', 'skill2', 'skill'].map(type => strike(judge, target(), type)), [135, 135, 100]);

  const cycle = fight({ mpCut: 0.2 }, 4), plain = fight({}, 4);
  for (const slot of ['skill', 'skill2', 'skill3']) assert.equal(cycle.skillCost('a', slot), Math.round(plain.skillCost('a', slot) * 0.8));
});

test('효과: 기도로 일으킨 수녀를 기억한다(자애의 성녀 무적에 씀)', () => {
  const battle = { isDown: id => id === 't', raise: () => true }, party = { members: () => ['n', 't'] };
  const revive = createRevive({ battle, party }), nun = { id: 'n', species: 11, zone: 'field', x: 1, y: 1 }, down = { id: 't', species: 0, zone: 'field', x: 1, y: 1 };
  revive.start(nun, [nun, down], 0);
  assert.equal(revive.step(9000, [nun, down], [])[0].risenBy, 'n');
});

test('서버: 마을에서만 특성 변경, 각성석·특성의 서버 효과(이동·회피·서리 대기·MP·충전·저격·심판 회복)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-trait-')), file = join(dir, 't.sqlite'), port = 19000 + Math.floor(Math.random() * 900);
  const here = fileURLToPath(new URL('.', import.meta.url)), preload = join(dir, 'preload.mjs'), url = name => pathToFileURL(join(here, name)).href;
  // 치명타를 끄고 허수아비를 기준으로 잰다
  writeFileSync(preload, `import { CRIT } from '${url('balance.mjs')}';\nCRIT.base = 0; CRIT.perLuk = 0; CRIT.max = 0;`);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let child;
  const start = async () => {
    child = spawn(process.execPath, ['--import', pathToFileURL(preload).href, 'server.mjs'], { cwd: here, env: { ...process.env, GM_PORT: String(port), GM_DB: file, GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
    for (let i = 0; i < 200; i++) { try { await fetch('http://127.0.0.1:' + port); return; } catch { await wait(50); } }
  };
  const stop = async () => { child.kill(); await once(child, 'exit'); };
  const post = (path, body) => fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) });
  const json = async (path, body) => (await post(path, body)).json();
  await start();
  try {
    const join_ = (nickname, species) => json('/join', { nickname, species });
    const elf = await join_('Archer', 10), mage = await join_('Bones', 4), nun = await join_('Sister', 11), all = [elf, mage, nun];
    const db = new DatabaseSync(file); db.exec('PRAGMA busy_timeout=5000');
    for (const p of all) db.prepare('INSERT INTO reward_progress (character_id,xp,shards) VALUES (?,100000,0) ON CONFLICT(character_id) DO UPDATE SET xp=100000').run(p.self);
    // 허수아비 앞 배치: DB 를 고치고 다시 켠다
    const { DUMMIES } = await import('./maps.mjs'), dummy = DUMMIES[0];
    const place = async (positions, face = 1) => {
      await stop();
      for (const [p, zone, x, y] of positions) db.prepare('UPDATE characters SET zone=?,x=?,y=? WHERE id=?').run(zone, x, y, p.self);
      await start();
      for (const p of all) await json('/join', { id: p.token });
      await wait(100);
      for (const p of all) await json('/move', { id: p.token, dx: face, dy: 0 }); // 허수아비 쪽을 바라본다
    };
    const move = (p, dx = 0) => json('/move', { id: p.token, dx, dy: 0 });
    const trait = (p, id) => json('/trait', { id: p.token, action: 'choose', trait: id });

    await place([[elf, 'field', 20, 50]]);
    assert.equal((await trait(elf, 'elf-sniper')).reason, 'far');
    await place(all.map(p => [p, 'village', dummy.x - 4, dummy.y]));

    // 마력 순환: MP 소모 -20%, 서리 장판 대기 -1.5초
    const cost = (await move(mage)).mpCost;
    assert.equal((await trait(mage, 'skeleton-cycle')).ok, true);
    const cut = (await move(mage)).mpCost;
    assert.equal(cut.skill, Math.round(cost.skill * 0.8));
    const frost = await json('/skill2', { id: mage.token });
    assert.ok(frost.cooldown2 <= 7500 && frost.cooldown2 > 7000, String(frost.cooldown2));

    // 비전 과부하: 충전이 빨라지고(2단 400ms → 348ms) 2·3단 피해 +15%
    await wait(3200);
    const skillHit = async () => {
      await json('/charge', { id: mage.token, on: true }); await wait(1000);
      const tier = (await json('/charge', { id: mage.token, on: false })).tier;
      for (let i = 0; i < 20; i++) { await wait(60); const hit = (await move(mage)).hits?.filter(h => h.by === mage.self && h.type === 'skill').at(-1); if (hit) return { tier, damage: hit.damage, id: hit.id }; }
      assert.fail('충전 폭발이 맞지 않았다');
    };
    const plain = await skillHit();
    await trait(mage, 'skeleton-overload'); await wait(3200);
    const loaded = await skillHit();
    assert.equal(loaded.tier, 3);
    assert.ok(Math.abs(loaded.damage - plain.damage * 1.15) <= 2, plain.damage + ' → ' + loaded.damage);

    // 정밀 저격: 100px 이상에서 맞으면 +18%, 가까우면 그대로
    const arrow = async () => {
      await wait(attackInterval('elf-bow') + 100);
      const seq = (await json('/attack', { id: elf.token })).seq;
      for (let i = 0; i < 30; i++) { await wait(60); const hit = (await move(elf)).hits?.find(h => h.by === elf.self && h.seq === seq); if (hit) return hit.damage; }
      assert.fail('화살이 맞지 않았다');
    };
    await place([[elf, 'village', DUMMIES[1].x + 152 / 4.8, dummy.y]], -1);
    const farPlain = await arrow(); await trait(elf, 'elf-sniper'); const farSniper = await arrow();
    assert.ok(Math.abs(farSniper - farPlain * 1.18) <= 1, farPlain + ' → ' + farSniper);
    await place([[elf, 'village', dummy.x - 4, dummy.y]]);
    assert.equal(await arrow(), farPlain);

    // 신속의 각성석: 이동 +6%, 회피 대기 -12% / 질풍 연사: 이동 +5%
    const roll = async () => (await json('/dash', { id: elf.token, dx: -1, dy: 0 })).cooldown;
    const speed = async () => { await move(elf); await wait(120); const a = (await move(elf)).players.find(p => p.id === elf.self).x; const t = Date.now(); for (let i = 0; i < 12; i++) { await wait(80); await move(elf, -1); } const b = (await move(elf)).players.find(p => p.id === elf.self).x; return (a - b) * 4.8 / (Date.now() - t); };
    const cool = await roll();
    db.prepare("INSERT OR IGNORE INTO equipment_items VALUES (?,'leather-cap')").run(elf.self);
    db.prepare("INSERT OR REPLACE INTO equipment_slots VALUES (?,'head','leather-cap')").run(elf.self);
    db.prepare("INSERT OR REPLACE INTO equipment_gem VALUES (?,'leather-cap','gem-swift')").run(elf.self);
    await place([[elf, 'village', 60, 60]]);
    assert.equal(await roll(), Math.round(cool * 0.88));
    await trait(elf, 'elf-gale');
    await place([[elf, 'village', 60, 60]]);
    const fast = await speed();
    db.prepare('DELETE FROM equipment_gem').run(); db.prepare('DELETE FROM character_trait WHERE character_id=?').run(elf.self);
    await place([[elf, 'village', 60, 60]]);
    const slow = await speed();
    assert.ok(fast / slow > 1.04, slow + ' → ' + fast);

    // 심판의 수녀: E 가 맞으면 주변 아군 회복
    await place([[nun, 'village', dummy.x - 4, dummy.y], [mage, 'village', dummy.x - 6, dummy.y]]);
    await trait(nun, 'nun-judge');
    await stop(); await start(); for (const p of all) await json('/join', { id: p.token });
    await wait(5200);
    await move(mage);
    // 접속한 뒤에 수호의 각성석을 끼우면 최대 HP 만 올라 다친 상태가 된다
    db.prepare("INSERT OR IGNORE INTO equipment_items VALUES (?,'leather-cap')").run(mage.self);
    db.prepare("INSERT OR REPLACE INTO equipment_slots VALUES (?,'head','leather-cap')").run(mage.self);
    db.prepare("INSERT OR REPLACE INTO equipment_gem VALUES (?,'leather-cap','gem-ward')").run(mage.self);
    const before = (await move(mage)).life;
    assert.ok(before.hp < before.maxHp);
    assert.equal((await post('/skill2', { id: nun.token })).status, 200);
    const after = await move(mage);
    assert.ok(after.life.hp >= before.hp + Math.round(before.maxHp * 0.05) - 1, before.hp + ' → ' + after.life.hp);
    db.close();
  } finally { await stop(); rmSync(dir, { recursive: true, force: true }); }
});

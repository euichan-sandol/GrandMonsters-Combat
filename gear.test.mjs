import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';
import { createStats } from './stats.mjs';
import { createEquipment, CATALOG, artOf } from './equipment.mjs';
import { createShop } from './shop.mjs';
import { createEnhance } from './enhance.mjs';
import { kit } from './combat.mjs';
import { backupNow } from './backup.mjs';
import { finalAttack, damageTaken, skillDamage } from './formulas.mjs';
import { weaponSkill, kindOf, WEAPON_SKILL } from './weapon-skills.mjs';
import { ITEMS, SHOPS, ENHANCE, CRIT, critChance } from './balance.mjs';

const world = (db = new DatabaseSync(':memory:'), species = 0) => {
  const rewards = createRewards(db), stats = createStats(db, rewards), equipment = createEquipment(db);
  const battle = createBattle({ rewards, statsOf: id => stats.get(id), speciesOf: () => species, defenseBonus: id => equipment.defenseBonus(id), hpBonus: id => equipment.hpBonus(id) });
  const shop = createShop(db, { rewards, equipment, battle });
  const player = { id: 'a', species, zone: 'village', x: SHOPS.blacksmith.x, y: SHOPS.blacksmith.y };
  return { db, rewards, stats, equipment, battle, shop, player };
};

test('곱연산 공격력·점감 방어·치명타 상한', () => {
  assert.equal(finalAttack({ base: 10, weapon: 6, flat: 4, stat: 10 }), 28);
  assert.equal(finalAttack({ base: 10 }), 10);
  assert.equal(skillDamage(100, 2.5), 250);
  assert.deepEqual([damageTaken(100, 0), damageTaken(100, 100), damageTaken(100, 300), damageTaken(1, 9999)], [100, 50, 25, 1]);
  assert.deepEqual([CRIT.base, CRIT.max, CRIT.multiplier, CRIT.greatswordMultiplier, critChance(999)], [0.05, 0.5, 1.5, 1.5, 0.5]);
});

test('서버 공격력과 받는 피해가 같은 수식을 쓴다', () => {
  const w = world();
  w.rewards.grant({ characterId: 'a', xp: 3000, gold: 0, shards: 0 });
  w.equipment.defaultLoadout('a');
  w.stats.allocate('a', { str: 5 });
  const parts = kit(0, w.equipment, 'a').attackParts(), level = w.rewards.progress('a').level;
  assert.equal(w.battle.progress(w.player, parts).attack, finalAttack({ base: 10 + level - 1, ...parts, stat: 5 }));
  w.equipment.setPlus('a', 'training-weapon', 5);
  assert.equal(kit(0, w.equipment, 'a').attackParts().weapon, CATALOG['training-weapon'].attack * ENHANCE.rate[5]);
  const before = w.battle.view('a', 0).hp, def = w.battle.defense('a');
  assert.ok(def > 0);
  w.battle.damagePlayer(w.player, 100, 0);
  assert.equal(before - w.battle.view('a', 0).hp, damageTaken(100, def));
});

test('무기 종류를 바꾸면 Q 스킬이 바뀐다', () => {
  const pairs = [['training-weapon', 'greatsword'], ['elf-bow', 'elf-longbow'], ['bone-staff', 'ice-t2'], ['hammer_wood', 'axe_iron'], ['cross_wood', 'wand-t2']];
  for (const [a, b] of pairs) assert.notEqual(weaponSkill(a).id, weaponSkill(b).id, a + ' ' + b);
  assert.equal(new Set(Object.values(WEAPON_SKILL).map(s => s.id)).size, 12);
  const w = world();
  w.equipment.defaultLoadout('a');
  assert.equal(weaponSkill(w.equipment.gear('a').main).id, 'triple');
  w.equipment.equip('a', 'mainhand', 'greatsword');
  assert.equal(weaponSkill(w.equipment.gear('a').main).id, 'crush');
});

test('상위 장비: 12종류 × T2·T3 + 입문 하프, 레벨·마정석 조건, 구매·장착·강화', () => {
  const weapons = SHOPS.blacksmith.items.filter(id => ITEMS[id].tier && ITEMS[id].slot === 'mainhand');
  assert.equal(weapons.length, 25);
  for (const id of weapons) { assert.ok(CATALOG[id], id); assert.ok(CATALOG[artOf(id)] || ['elf-bow', 'bone-staff', 'hammer_wood'].includes(artOf(id)), artOf(id)); assert.equal(kindOf(id), ITEMS[id].kind); }
  const w = world();
  w.equipment.ensure('a');
  const buy = item => w.shop.buy({ player: w.player, shop: 'blacksmith', item });
  w.rewards.grant({ characterId: 'a', xp: 0, gold: 100000, shards: 0 });
  assert.equal(buy('chain-armor').reason, 'level');
  w.rewards.grant({ characterId: 'a', xp: 40000, gold: 0, shards: 0 });
  assert.equal(buy('chain-armor').reason, 'shards');
  const gold = w.rewards.progress('a').gold;
  w.rewards.grant({ characterId: 'a', xp: 0, gold: 0, shards: 500 });
  assert.equal(buy('chain-armor').ok, true);
  assert.equal(buy('dragon-armor').ok, true);
  assert.equal(buy('greatsword-t3').ok, true);
  assert.ok(w.rewards.progress('a').gold < gold && w.rewards.progress('a').shards < 500);
  assert.equal(w.equipment.equip('a', 'body', 'chain-armor').ok, true);
  const t2 = w.equipment.defenseBonus('a');
  w.equipment.equip('a', 'body', 'dragon-armor');
  assert.ok(w.equipment.defenseBonus('a') > t2);
  w.equipment.equip('a', 'mainhand', 'greatsword-t3');
  assert.equal(w.equipment.attackParts('a').weapon, ITEMS['greatsword-t3'].attack);
  const enhance = createEnhance({ rewards: w.rewards, equipment: w.equipment, random: () => 0 });
  w.rewards.grant({ characterId: 'a', xp: 0, gold: 1000, shards: 100 });
  for (const slot of ['mainhand', 'body']) assert.equal(enhance.attempt({ player: w.player, shop: 'blacksmith', slot, level: 0 }).success, true, slot);
  assert.equal(w.equipment.attackParts('a').weapon, Math.round(ITEMS['greatsword-t3'].attack * ENHANCE.rate[1] * 10) / 10);
  assert.equal(enhance.gear(w.player).main, 'greatsword');   // 그림은 대검을 빌린다
  assert.equal(enhance.gear(w.player).mainPlus, 1);
});

test('상위 장비와 장착·강화·Q 상태는 백업에 저장되고 복원된다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-g-'));
  const w = world(new DatabaseSync(join(dir, 'a.sqlite')), 4);
  w.db.exec('CREATE TABLE characters (token TEXT)'); w.db.exec("INSERT INTO characters VALUES ('t')");
  w.equipment.ensure('a');
  w.equipment.grant('a', 'ice-t3'); w.equipment.equip('a', 'mainhand', 'ice-t3'); w.equipment.setPlus('a', 'ice-t3', 3);
  const name = backupNow(w.db, join(dir, 'backups'));
  w.db.close();
  const restored = new DatabaseSync(join(dir, 'backups', name)), equipment = createEquipment(restored);
  assert.deepEqual([equipment.gear('a').main, equipment.plus('a', 'ice-t3'), weaponSkill(equipment.gear('a').main).id], ['ice-t3', 3, 'frost']);
  restored.close(); rmSync(dir, { recursive: true, force: true });
});

test('서버: 무기를 바꾸면 상태의 Q 스킬과 쿨타임이 바뀐다', async () => {
  const port = 18793, base = 'http://127.0.0.1:' + port, dir = mkdtempSync(join(tmpdir(), 'gm-q-'));
  const child = spawn(process.execPath, ['server.mjs'], { cwd: fileURLToPath(new URL('.', import.meta.url)), env: { ...process.env, GM_PORT: String(port), GM_DB: join(dir, 'q.sqlite'), GM_BACKUP_DIR: join(dir, 'backups') }, stdio: 'ignore' });
  const post = async (url, body) => (await fetch(base + url, { method: 'POST', body: JSON.stringify(body) })).json();
  try {
    for (let i = 0; i < 200; i++) { try { await fetch(base); break; } catch { await new Promise(r => setTimeout(r, 50)); } }
    const made = await post('/join', { nickname: 'Switcher', species: 0 }), id = made.token;
    assert.deepEqual([made.qSkill.id, made.qSkill.kind], ['triple', 'sword']);
    await post('/equip', { id, slot: 'mainhand', item: 'greatsword' });
    const view = await post('/move', { id, dx: 0, dy: 0 });
    assert.deepEqual([view.qSkill.id, view.qSkill.kind], ['crush', 'greatsword']);
    assert.equal((await post('/skill', { id })).cooldown, WEAPON_SKILL.greatsword.cooldownMs);
  } finally { child.kill(); await once(child, 'exit'); rmSync(dir, { recursive: true, force: true }); }
});

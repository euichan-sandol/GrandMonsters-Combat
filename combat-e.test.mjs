// 근접 사거리·자동 조준, ZONE 5 보상, 희귀 랜덤 옵션 장비
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { AFFIX, SNOW_MOBS, FROST_GIANT, MELEE, meleeReach, meleeHalfAngle, baseOf } from './balance.mjs';
import { meleeTargets, kit } from './combat.mjs';
import { createEquipment, CATALOG } from './equipment.mjs';
import { createRewards } from './rewards.mjs';
import { createStorage } from './storage.mjs';
import { createAffix, basesFor, viewArt } from './affix.mjs';
import { kindOf } from './weapon-skills.mjs';
import { DUMMIES } from './maps.mjs';

const mob = (px, py) => ({ x: px / 4.8, y: py / 2.7, hp: 10 });
const from = { x: 100 / 4.8, y: 100 / 2.7 };

test('근접 판정이 넓어졌다: 늘어난 거리와 각도에서 맞는다', () => {
  const hit = (m, weapon) => meleeTargets([m], from, 'right', false, meleeReach('attack', weapon), meleeHalfAngle(weapon)).length;
  assert.equal(MELEE.halfAngle, 77);
  assert.equal(hit(mob(148, 100), 'training-weapon'), 1);   // 예전 한계 37px
  assert.equal(hit(mob(151, 100), 'training-weapon'), 0);
  assert.equal(hit(mob(100 + 45 * Math.cos(70 * Math.PI / 180), 100 + 45 * Math.sin(70 * Math.PI / 180)), 'training-weapon'), 1);
  assert.equal(hit(mob(100 - 30, 100), 'training-weapon'), 0);   // 뒤는 안 맞는다
  assert.ok(meleeReach('attack', 'greatsword') > meleeReach('attack', 'iron-sword'));
});

test('ZONE 5 와 빙결 거인 보상', () => {
  assert.deepEqual([SNOW_MOBS.frost_slime.xp, SNOW_MOBS.frost_slime.gold], [305, 170]);
  assert.deepEqual([SNOW_MOBS.snow_charger.xp, SNOW_MOBS.snow_charger.gold], [390, 210]);
  assert.deepEqual([FROST_GIANT.reward.xp, FROST_GIANT.reward.gold], [5400, 3400]);
  assert.ok(FROST_GIANT.supplies.some(s => s.item === 'hp-potion-percent' && s.chance === 1));
});

test('희귀 옵션 장비: 확률·옵션 범위·저장·재접속·장착 반영', () => {
  assert.ok(AFFIX.mob > 0 && AFFIX.mob < 0.005 && AFFIX.boss > 0 && AFFIX.boss < 0.005);
  const db = new DatabaseSync(':memory:');
  const rewards = createRewards(db), equipment = createEquipment(db), storage = createStorage(db, { rewards, equipment });
  let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const affix = createAffix(db, { equipment, random });
  // 확률을 넘기면 나오지 않는다
  assert.equal(createAffix(db, { equipment, random: () => AFFIX.mob }).roll('a', { species: 0, tier: 1, zone: 'field', chance: AFFIX.mob }), null);
  for (const species of [0, 10, 4, 2, 11]) for (const tier of [1, 2, 3]) assert.ok(basesFor(species, tier).some(b => b.slot === 'mainhand'), species + ':' + tier);
  const made = [];
  for (let i = 0; i < 300; i++) made.push(affix.roll('a' + i, { species: i % 2 ? 0 : 10, tier: 1 + i % 3, zone: 'snow', chance: 1 }));
  for (const drop of made) {
    const item = CATALOG[drop.item], base = CATALOG[baseOf(drop.item)], { attack, hp, crit } = item.affix;
    assert.ok(drop.name.startsWith('[설원의] '), drop.name);
    if (base.slot === 'mainhand') { assert.ok(attack >= 1 && attack <= 5 && hp === 0 && crit <= 0.03); assert.equal(kindOf(drop.item), kindOf(base.id)); }
    else assert.ok(hp >= 5 && hp <= 30 && attack === 0 && crit <= 0.02);
    assert.equal(drop.rarity, crit > 0 ? 'legend' : 'rare');
  }
  const i = made.findIndex((d, n) => n % 2 === 1 && CATALOG[d.item].slot === 'mainhand'), id = 'a' + i, item = CATALOG[made[i].item];
  const before = equipment.attackBonus(id);
  assert.equal(equipment.equip(id, 'mainhand', item.id).ok, true);
  assert.equal(equipment.attackBonus(id) - before, item.attack);
  assert.equal(kit(0, equipment, id).art().main, CATALOG[baseOf(item.id)].art ?? baseOf(item.id));
  assert.equal(storage.bag({ id, species: 0 }).entries.find(e => e.id === item.id).art, viewArt(item.id));
  // 서버를 다시 켠 것처럼 목록에서 지우고 저장 파일에서 복구
  const kept = { attack: item.attack, name: item.name };
  delete CATALOG[item.id];
  createAffix(db, { equipment });
  assert.deepEqual({ attack: CATALOG[item.id].attack, name: CATALOG[item.id].name }, kept);
  assert.equal(equipment.attackBonus(id) - before, kept.attack);
});

test('서버: 등지고 있어도 평타를 누르면 가까운 적 쪽으로 돌아 때리고, 자리는 그대로다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-aim-')), file = join(dir, 'gm.sqlite'), port = 18793;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const post = (url, body) => fetch(`http://127.0.0.1:${port}${url}`, { method: 'POST', body: JSON.stringify(body) });
  const session = async run => {
    const child = spawn(process.execPath, ['server.mjs'], { cwd: new URL('.', import.meta.url), env: { ...process.env, GM_PORT: String(port), GM_DB: file, GM_BACKUP_DIR: join(dir, 'bk') }, stdio: 'ignore' });
    try {
      for (let i = 0; i < 60; i++) { try { await fetch(`http://127.0.0.1:${port}/`); break; } catch { await sleep(50); } }
      return await run();
    } finally { child.kill(); await once(child, 'exit'); }
  };
  try {
    const token = await session(async () => (await (await post('/join', { nickname: 'Aim', species: 0 })).json()).token);
    await session(async () => { for (const u of ['/opening', '/tutorial']) await post(u, { id: token }); });
    const dummy = [...DUMMIES].sort((a, b) => b.x - a.x)[0], db = new DatabaseSync(file);
    db.prepare('UPDATE characters SET zone=?,x=?,y=?,facing=1').run('village', dummy.x + 40 / 4.8, dummy.y);   // 허수아비 오른쪽 40px 에서 오른쪽을 보고 선다
    db.close();
    await session(async () => {
      const start = await (await post('/join', { id: token })).json();
      const me = s => s.players.find(p => p.id === s.self);
      assert.ok(Math.abs((me(start).x - dummy.x) * 4.8 - 40) < 2, '시작 위치 ' + me(start).x * 4.8 + ',' + me(start).y * 2.7);
      const res = await (await post('/attack', { id: token })).json();
      assert.deepEqual([res.dir, res.flip], ['right', true], JSON.stringify(res));
      assert.equal(res.hit, true);
      const after = await (await post('/move', { id: token, dx: 0, dy: 0 })).json();
      assert.deepEqual([me(after).x, me(after).y], [me(start).x, me(start).y]);
    });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

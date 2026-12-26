// 멍충한 SD 몬스터: 프레임 파일·선택, 공격 방향, 처치 골드
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, existsSync } from 'node:fs';
import { DERPY, FRAMES, WINDUP_MS, STRIKE_MS, HIT_MS, mobFrame, bonk, squish, attackMotion } from './play/derpy.mjs';
import { MOB_LOOK, FIELD_SPAWNS } from './field-terrain.mjs';
import { MONSTER } from './balance.mjs';
import { createRewards } from './rewards.mjs';
import { createBattle } from './battle.mjs';

const art = new URL('assets/monsters-derpy-v2.3-gemini/', import.meta.url);
const { monsters } = JSON.parse(readFileSync(new URL('monsters_v2.3.json', art), 'utf8'));
const size = file => { const b = readFileSync(new URL(file, art)); return [b.readUInt32BE(16), b.readUInt32BE(20), b[25]]; };

test('1~4티어 8종은 투명 배경 5프레임이 같은 크기다', () => {
  assert.deepEqual([...DERPY].sort(), Object.entries(MONSTER.types).map(([k]) => k).sort());
  for (const type of DERPY) {
    for (const frame of FRAMES) {
      assert.ok(existsSync(new URL(`${type}_${frame}.png`, art)), `${type} ${frame}`);
      assert.deepEqual(size(`${type}_${frame}.png`), [...monsters[type].canvas, 6], `${type} ${frame}`);   // 6 = RGBA
    }
    assert.equal(MOB_LOOK[type][1], monsters[type].logicalWidth, type);
    assert.ok(FIELD_SPAWNS.some(([t]) => t === type), type);
  }
  // 몸 키도 티어를 따라 커진다
  const heights = [1, 2, 3, 4].map(t => Object.entries(MONSTER.types).filter(([, v]) => v.tier === t).map(([k]) => monsters[k].bodyHeight));
  for (let i = 1; i < 4; i++) assert.ok(Math.min(...heights[i]) > Math.max(...heights[i - 1]), `tier ${i + 1}`);
});

test('프레임: 대기 2컷 → 공격 치켜들기·고꾸라지기 → 피격·사망', () => {
  assert.deepEqual(new Set([0, 520, 1040, 1560].map(now => mobFrame({ now }))), new Set(['idle_0', 'idle_1']));
  assert.equal(mobFrame({ now: 1000, attackAt: 1000 }), 'attack_0');
  assert.equal(mobFrame({ now: 1000 + WINDUP_MS, attackAt: 1000 }), 'attack_1');
  assert.match(mobFrame({ now: 1000 + WINDUP_MS + STRIKE_MS, attackAt: 1000 }), /^idle_/);
  assert.equal(mobFrame({ now: 1100, attackAt: 1000, hitAt: 1099 }), 'hit');
  assert.match(mobFrame({ now: 1099 + HIT_MS, hitAt: 1099 }), /^idle_/);
  assert.equal(mobFrame({ now: 99999, down: true }), 'hit');
});

test('몸짓은 보는 방향으로 고꾸라지고 제자리로 돌아온다', () => {
  assert.ok(parseFloat(bonk(1)[3].rotate) > 0 && parseFloat(bonk(-1)[3].rotate) < 0);
  assert.equal(bonk(1).at(-1).rotate, '0deg');
  assert.equal(squish().at(-1).scale, '1 1');
  for (const type of DERPY) {
    assert.deepEqual([attackMotion(type, 1).at(-1).rotate ?? '0deg', attackMotion(type, 1).at(-1).scale], ['0deg', '1 1'], type);
    assert.notDeepEqual(attackMotion(type, 1), attackMotion(type, -1), type);
  }
});

test('공격하면 대상 쪽을 보고 공격 번호가 오른다. 처치하면 골드를 한 번 준다', () => {
  const rewards = createRewards(new DatabaseSync(':memory:'));
  const battle = createBattle({ rewards });
  for (const type of DERPY) {
    const m = battle.mobs.find(v => v.type === type);
    const me = { id: 'a', species: 0, zone: 'field', x: m.x - 8 / 4.8, y: m.y };
    const before = battle.view('a', 0).hp;
    battle.step(10000 * (m.id + 1), [me]);                  // 예고
    battle.step(10000 * (m.id + 1) + m.windupMs, [me]);     // 판정
    assert.deepEqual([m.attackSeq, m.facing], [1, -1], type);
    assert.ok(battle.view('a', 0).hp < before || battle.isDown('a'), type);
    battle.heal('a', Infinity);
    const gold = rewards.progress('a').gold;
    for (let i = 0; i < 2; i++) battle.damageMob(m, { by: 'a', name: 'A', type: 'attack', seq: 1, amount: 9999, dx: 1, dy: 0, now: 10000 * (m.id + 1) + m.windupMs + 10 });
    assert.equal(rewards.progress('a').gold, gold + MONSTER.types[type].gold);
    assert.equal(m.hp, 0);
  }
});

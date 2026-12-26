import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ATTACK_SLOW, SPECIES, WALK } from './balance.mjs';
import { markAttackSlow, attackSlowFactor } from './attack-slow.mjs';

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, msg ?? a + ' != ' + b);
const archer = SPECIES.elf.species, mage = SPECIES.skeleton.species, healer = SPECIES.slime_nun.species;

test('공격 감속: 궁수·힐러 -35% 0.5초, 마법사 -45% 0.55초, 시간이 지나면 원래 속도', () => {
  assert.deepEqual(ATTACK_SLOW, { [archer]: { speed: 0.65, ms: 500 }, [mage]: { speed: 0.55, ms: 550 }, [healer]: { speed: 0.65, ms: 500 }, [SPECIES.elf_bard.species]: { speed: 0.65, ms: 500 } });
  for (const [species, speed, ms] of [[archer, 0.65, 500], [mage, 0.55, 550], [healer, 0.65, 500]]) {
    const p = { species };
    markAttackSlow(p, 1000);
    near(attackSlowFactor(p, 1100, 100), speed);                    // 창 안: 그대로 감속
    near(attackSlowFactor(p, 1000 + ms + 100, 100), 1);             // 끝난 뒤
    near(attackSlowFactor(p, 1000, 100), 1);                        // 쏘기 전에 걸은 거리는 그대로
    // 100ms 마다 걸어도 줄어드는 거리는 정확히 (1-speed) x ms
    let lost = 0;
    for (let now = 1100; now <= 1600; now += 100) lost += (1 - attackSlowFactor(p, now, 100)) * 100;
    near(lost, (1 - speed) * ms);
  }
});

test('공격 감속: 연타는 곱해지지 않고 시간만 새로 잰다. 다른 직업은 영향 없음', () => {
  const p = { species: mage };
  for (const at of [1000, 1050, 1100, 1150]) markAttackSlow(p, at);
  assert.deepEqual(p.slowSelf, { from: 1000, until: 1700 });
  near(attackSlowFactor(p, 1300, 100), 0.55);
  markAttackSlow(p, 2000);   // 끝난 뒤의 새 공격은 새 구간
  assert.deepEqual(p.slowSelf, { from: 2000, until: 2550 });
  for (const key of ['human', 'goblin']) {
    const other = { species: SPECIES[key].species };
    markAttackSlow(other, 1000);
    assert.equal(other.slowSelf, undefined, key);
    assert.equal(attackSlowFactor(other, 1100, 100), 1, key);
  }
});

test('서버: 평타를 쏜 직후의 이동 거리만 줄고 잠시 뒤 원래대로', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'slow-')), port = 20000 + Math.floor(Math.random() * 20000);
  const server = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, GM_DB: join(dir, 'g.sqlite'), GM_PORT: String(port), GM_BACKUP_DIR: join(dir, 'b') }, stdio: 'ignore' });
  t.after(() => server.kill());
  for (let i = 0; i < 100; i++) { try { await fetch('http://127.0.0.1:' + port + '/'); break; } catch { await new Promise(ok => setTimeout(ok, 100)); } }
  const post = async (path, body) => {
    const res = await fetch('http://127.0.0.1:' + port + path, { method: 'POST', body: JSON.stringify(body) });
    return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? await res.json() : null };
  };
  const wait = ms => new Promise(ok => setTimeout(ok, ms));
  for (const [name, species, want] of [['궁수', archer, 0.65], ['마법사', mage, 0.55], ['힐러', healer, 0.65], ['전사', 0, 1]]) {
    const me = (await post('/join', { nickname: name, species })).body;
    const x = async dx => {
      const state = (await post('/move', { id: me.token, dx, dy: 0 })).body;
      return state.players.find(p => p.id === state.self).x;
    };
    // 150ms 걸은 속도(요청 왕복 시간 오차 때문에 비율은 넉넉히 본다)
    const walk = async attack => {
      const from = await x(0), at = performance.now();
      if (attack) assert.equal((await post('/attack', { id: me.token })).status, 200, name);
      await wait(150);
      const to = await x(1);
      return (to - from) / ((performance.now() - at) * WALK.perMs);
    };
    const plain = await walk(false);
    await wait(700);
    const slowed = await walk(true);
    await wait(700);
    const after = await walk(false);
    assert.ok(Math.abs(slowed / plain - want) < 0.09, name + ' 감속 ' + (slowed / plain).toFixed(3));
    assert.ok(Math.abs(after / plain - 1) < 0.09, name + ' 원복 ' + (after / plain).toFixed(3));
    await post('/leave', { id: me.token });
  }
});

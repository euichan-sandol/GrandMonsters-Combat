import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SKY, SKY_ITEMS, MOUNTS, COSMETICS } from './balance.mjs';
import { createSkyEntry, kstDay } from './sky-entry.mjs';
import { createSkyGuardian, sheltered, DIRS } from './sky-guardian.mjs';
import * as AREA from './sky-terrain.mjs';
import { CATALOG } from './equipment.mjs';
import { readFileSync } from 'node:fs';
import { COSMETIC_SKINS } from './balance.mjs';
import { COMIC_GRIPS, COMIC_VFX, createComicSkins } from './weapon-skins.mjs';
import { createRewards } from './rewards.mjs';
import { guardianFrame, expandSky } from './sky-frames.mjs';

const member = (id, over = {}) => ({ id, name: id, level: 99, rebirth: 0, awakening: 'x', cleared: true, ready: true, near: true, ...over });
const four = over => ['a', 'b', 'c', 'd'].map((id, i) => member(id, i === 3 ? over : {}));
const KST = 9 * 3600e3;

test('입장: 4인 파티·Lv.99(환생 포함)·2차 각성', () => {
  const entry = createSkyEntry(new DatabaseSync(':memory:')), now = Date.UTC(2026, 11, 26, 3);
  assert.equal(entry.check(four(), now), null);
  assert.equal(entry.check(four().slice(0, 3), now).reason, 'party');
  assert.equal(entry.check([...four(), member('e')], now).reason, 'party');
  assert.equal(entry.check(four({ level: 98 }), now).reason, 'level');
  assert.equal(entry.check(four({ level: 1, rebirth: 1 }), now), null);
  assert.equal(entry.check(four({ awakening: null }), now).reason, 'awakening');
  assert.equal(entry.check(four({ cleared: false }), now).reason, 'clear');
  assert.equal(entry.check(four({ near: false }), now).reason, 'away');
});

test('하루 3회: 3→2→1→0 에서 막히고 00:00 KST 에 다시 3회', () => {
  const entry = createSkyEntry(new DatabaseSync(':memory:'));
  const night = Date.UTC(2026, 11, 26, 23, 59) - KST, midnight = night + 60_000;   // KST 23:59 → 00:00
  assert.equal(kstDay(night), '2026-12-26');
  assert.equal(kstDay(midnight), '2026-12-27');
  assert.deepEqual([0, 1, 2].map(() => { const left = entry.left('a', night); entry.charge(['a'], night); return left; }), [3, 2, 1]);
  assert.equal(entry.left('a', night), 0);
  assert.equal(entry.check([member('a'), member('b'), member('c'), member('d')], night).reason, 'daily');
  assert.equal(entry.left('a', midnight), 3);
  assert.equal(entry.left('b', night), 3, '사람마다 따로');
});

function arena({ scroll = false } = {}) {
  const zone = 'sky_citadel#1', downed = new Set(), hurt = [], evicted = [];
  const battle = {
    view: () => ({ maxHp: 1000 }), dodged() {}, isDown: id => downed.has(id),
    damagePlayer(p, amount) { if (p.invulnUntil > 0) return false; hurt.push([p.id, amount]); if (amount >= 1000) downed.add(p.id); },
    raise(p) { return downed.delete(p.id); },
  };
  let cleared = 0;
  const boss = createSkyGuardian({ battle, zone, random: () => 0, onClear: () => cleared++, onEvict: p => evicted.push(p.id), holdsScroll: () => scroll });
  const at = (id, x, y) => ({ id, zone, x: x / 4.8, y: y / 2.7 });
  return { boss, battle, downed, hurt, evicted, at, cleared: () => cleared };
}
// 패턴 하나를 골라 예고가 뜰 때까지 돌린다
function pattern(a, name, players) {
  const order = SKY.boss.order;
  let now = 0;
  for (let n = 0; n <= order.indexOf(name); n++) {
    while (a.boss.view(now).state !== order[n]) { now += 100; a.boss.step(now, players); assert.ok(now < 600_000); }
    if (order[n] === name) return now;
    while (a.boss.view(now).state !== 'idle') { now += 100; a.boss.step(now, players.map(p => ({ ...p }))); }
    a.downed.clear();
  }
}
const finish = (a, now, players) => { while (a.boss.view(now).marks.length) { now += 100; a.boss.step(now, players); } return now; };

test('강풍: 기둥 뒤와 백스텝은 버티고, 난간 밖으로 밀리면 낙사', () => {
  const pillar = AREA.PILLARS[1];
  assert.ok(sheltered(pillar.x + 40, pillar.y, DIRS.east));
  assert.ok(!sheltered(pillar.x - 40, pillar.y, DIRS.east));
  const a = arena(), safe = a.at('safe', pillar.x + 40, pillar.y), edge = a.at('edge', 620, 208), dash = a.at('dash', 600, 180);
  const players = [safe, edge, dash];
  const now = pattern(a, 'gust', players);
  assert.equal(a.boss.view(now).marks[0].dir, 'east');
  const before = { x: safe.x, dx: dash.x };
  a.hurt.length = 0; dash.invulnUntil = now + 100_000;
  Object.assign(edge, a.at('edge', 620, 208)); safe.x = before.x;
  finish(a, now, players);
  assert.equal(safe.x, before.x);
  assert.equal(dash.x, before.dx);
  assert.ok(a.downed.has('edge'), '난간 밖은 즉사');
  assert.ok(!a.downed.has('safe') && !a.downed.has('dash'));
});

test('폭풍: 붉은 표식 2명 흩어지기, 푸른 표식 1명은 모여서 나눠 맞기', () => {
  const run = place => {
    const a = arena(), players = [a.at('p0', 150, 208), a.at('p1', 570, 208), a.at('p2', 360, 100), a.at('p3', 360, 320)];
    const now = pattern(a, 'storm', players), marks = a.boss.view(now).marks;
    assert.deepEqual(marks.map(m => m.kind), ['spread', 'spread', 'stack']);
    const by = Object.fromEntries(players.map(p => [p.id, p]));
    const reds = marks.filter(m => m.kind === 'spread').map(m => by[m.target]), blue = by[marks[2].target];
    const free = players.find(p => !reds.includes(p) && p !== blue);
    place(a, reds, blue, free);
    a.hurt.length = 0; finish(a, now, players);
    return { a, reds, blue, free };
  };
  const good = run((a, reds, blue, free) => Object.assign(free, { x: blue.x, y: blue.y }));
  assert.equal(good.a.downed.size, 0);
  assert.deepEqual(good.a.hurt.filter(h => h[0] === good.blue.id).map(h => h[1]), [800]);
  const alone = run(() => {});
  assert.ok(alone.a.downed.has(alone.blue.id), '혼자 맞으면 쓰러진다');
  const close = run((a, [r1, r2], blue, free) => { Object.assign(r2, { x: r1.x, y: r1.y }); Object.assign(free, { x: blue.x, y: blue.y }); });
  assert.ok(close.reds.every(p => close.a.hurt.filter(h => h[0] === p.id).reduce((s, h) => s + h[1], 0) >= 800), '붉은 표식끼리 붙으면 폭발');
});

test('낙뢰: 보스에게서 가장 먼 사람이 대상', () => {
  const a = arena(), players = [a.at('near', 390, 208), a.at('far', 90, 208)];
  const now = pattern(a, 'rod', players);
  assert.equal(a.boss.view(now).marks[0].target, 'far');
});

test('30% 보호막: 15초 안에 깨면 그로기, 못 깨면 전멸', () => {
  const hit = (a, amount, now) => a.boss.mob.receive({ by: 'p', amount, now });
  const win = arena();
  hit(win, SKY.boss.hp, 1000);
  assert.equal(win.boss.mob.hp, Math.ceil(SKY.boss.hp * SKY.boss.shieldAt), '전멸기를 건너뛰지 못한다');
  assert.equal(win.boss.view(1000).shield, SKY.boss.shieldHp);
  hit(win, SKY.boss.shieldHp, 5000);
  assert.equal(win.boss.view(5000).state, 'groggy');
  hit(win, SKY.boss.hp, 6000);
  assert.equal(win.cleared(), 1);
  assert.ok(win.boss.respawnAt() > 1e11, '한 판에 한 번');

  const lose = arena(), players = [lose.at('p', 200, 208), lose.at('q', 500, 208)];
  lose.boss.step(0, players);
  hit(lose, SKY.boss.hp, 1000);
  players[0].invulnUntil = 1e9;   // 구르기 무적으로도 못 피한다
  lose.boss.step(1000 + SKY.boss.shieldMs - 100, players);
  assert.equal(lose.downed.size, 0);
  lose.boss.step(1000 + SKY.boss.shieldMs, players);
  assert.equal(lose.downed.size, 2);
  lose.boss.step(1000 + SKY.boss.shieldMs + 100, players);
  assert.deepEqual(lose.evicted, ['p', 'q']);
});

test('부활: 파티 데스 카운트 2회 + 공용 스크롤 1회', () => {
  const a = arena({ scroll: true }), p = { id: 'p', zone: 'sky_citadel#1', x: 40, y: 70, name: 'p' };
  const die = () => a.downed.add('p');
  for (let i = 0; i < SKY.deaths; i++) { die(); assert.ok(a.boss.rise(p, i)); }
  die();
  assert.equal(a.boss.rise(p, 9), false);
  assert.equal(a.boss.useScroll(p, 10, () => false), false, '스크롤이 없으면 안 된다');
  assert.ok(a.boss.useScroll(p, 11, () => true));
  die();
  assert.equal(a.boss.useScroll(p, 12, () => true), false, '한 판에 한 번');
  assert.deepEqual(a.boss.status(), { deaths: 0, scrolls: 0 });
});

test('보상 품목: 드랍·교환 전용이고 모두 정의돼 있다', () => {
  for (const id of Object.keys(SKY.drops)) assert.ok(MOUNTS[id]?.drop || COSMETICS.items[id]?.drop || COSMETIC_SKINS.items[id]?.drop || SKY_ITEMS[id] && CATALOG[id], id);
  assert.equal(SKY.feather.per, 1);
  assert.equal(SKY.feather.exchange, 15);
});

test('천공 무기 7종: 직업마다 하나, 구매 불가·보상 지급만, 자기 직업만 장착, 그림·손잡이·이펙트가 있다', () => {
  const sky = Object.entries(COSMETIC_SKINS.items).filter(([id]) => id.startsWith('skin_wpn_sky_'));
  assert.deepEqual(sky.map(([, c]) => c.species).sort((a, b) => a - b), [0, 2, 3, 4, 10, 11, 12]);
  const read = path => readFileSync(new URL(path, import.meta.url));
  for (const [id, c] of sky) {
    assert.ok(c.drop && SKY.drops[id] > 0, id);
    const rig = read('./assets/skins-v1/' + id + '_rig.png'), [gx, gy] = COMIC_GRIPS[id];
    assert.ok(gx < rig.readUInt32BE(16) && gy < rig.readUInt32BE(20), id);
    read('./assets/skins-v1/sky_vfx_' + COMIC_VFX[id] + '.png');
  }
  const db = new DatabaseSync(':memory:'), comics = createComicSkins(db, { rewards: createRewards(db) });
  assert.equal(comics.buy('a', 'skin_wpn_sky_bow', 'gold').reason, 'invalid');
  assert.equal(comics.shop('a').some(c => c.id.startsWith('skin_wpn_sky_')), false);
  assert.equal(comics.grant('a', 'skin_wpn_sky_bow'), true);
  assert.equal(comics.grant('a', 'skin_wpn_sky_bow'), false);
  assert.equal(comics.set('a', 'skin_wpn_sky_bow', true, 0).reason, 'class');
  assert.equal(comics.set('a', 'skin_wpn_sky_bow', true, 10).ok, true);
  assert.deepEqual(comics.active('a'), { weaponSkin: 'skin_wpn_sky_bow' });
  assert.ok(COSMETICS.items.step_flame.drop && SKY.drops.step_flame > 0);
});

test('보스 동작 프레임: 대기 300ms, 선딜 70 → 타격 50 → 후딜 90ms, 보호막·쓰러짐', () => {
  const idle = now => guardianFrame({ state: 'idle' }, { now });
  assert.deepEqual([idle(0), idle(300), idle(1199)], ['idle0', 'idle1', 'idle3']);
  const hit = t => guardianFrame({ state: 'idle' }, { now: 1000 + t, attackAt: 1000 });
  assert.deepEqual([hit(0), hit(69), hit(70), hit(119), hit(120), hit(209)], ['strike0', 'strike0', 'strike1', 'strike1', 'strike2', 'strike2']);
  assert.equal(guardianFrame({ state: 'shield' }, { now: 5000, shieldAt: 4900 }), 'shield0');
  assert.equal(guardianFrame({ state: 'dead' }, { now: 9000, deadAt: 1000 }), 'down3');
});

test('전송 분리: 되살린 값이 view 와 같고, 예고·보호막 중에는 cue 가 틱마다 달라지지 않는다', () => {
  const a = arena(), players = [a.at('a', 300, 240), a.at('b', 420, 240), a.at('c', 360, 300), a.at('d', 360, 180)];
  const scene = { deaths: 2, scrolls: 1, myScrolls: 0, down: 0 };
  const rebuild = now => { const { live, cue } = a.boss.wire(now); return expandSky(JSON.parse(JSON.stringify({ boss: live, skyCue: { ...cue, scene, notice: null } }))); };
  const same = now => {
    const want = JSON.parse(JSON.stringify(a.boss.view(now))), got = rebuild(now).boss;
    for (const key of Object.keys(want)) assert.deepEqual(got[key], want[key], key + ' @' + now);
  };
  const now = pattern(a, 'storm', players);
  same(now); same(now + 400);
  assert.deepEqual(a.boss.wire(now).cue, a.boss.wire(now + 400).cue);
  assert.deepEqual(rebuild(now).sky, { ...scene, notice: null });
  a.boss.mob.receive({ by: 'a', amount: SKY.boss.hp, now: now + 500 });   // 체력 30% 에서 보호막
  same(now + 500); same(now + 5500);
  assert.deepEqual(a.boss.wire(now + 500).cue, a.boss.wire(now + 5500).cue, '15초 카운트다운은 마감 시각 한 번만');
  assert.equal(rebuild(now + 5500).boss.shieldLeft, SKY.boss.shieldMs - 5000);
});

// 황금 보물 고블린: 가끔 일반 사냥터에 나타나 도망 다니는 보너스 몬스터. 판정은 서버에서만 한다.
// 몬스터 목록(lists[zone])에 잠깐 끼워 넣어 평타·스킬·투사체가 그대로 맞게 하고, 끝나면 뺀다.
import { randomUUID } from 'node:crypto';
import { GOBLIN, MATERIALS } from './balance.mjs';
import { moveInField, isBlocked as fieldBlocked, MOB_BOUNDS as FIELD_BOUNDS } from './field-terrain.mjs';
import * as DARK from './dark-terrain.mjs';
import * as VOLCANO from './volcano-terrain.mjs';
import * as SNOW from './snow-terrain.mjs';

export const GOBLIN_ID = 120;   // 구역마다 120 + 순번
export const GROUNDS = {
  field:   { move: moveInField, blocked: fieldBlocked, bounds: [FIELD_BOUNDS[0][0], FIELD_BOUNDS.at(-1)[1]] },
  dark:    { move: DARK.move, blocked: DARK.isBlocked, bounds: DARK.MOB_BOUNDS },
  volcano: { move: VOLCANO.move, blocked: VOLCANO.isBlocked, bounds: VOLCANO.MOB_BOUNDS },
  snow:    { move: SNOW.move, blocked: SNOW.isBlocked, bounds: SNOW.MOB_BOUNDS },
};
const TURNS = [0, 35, -35, 70, -70, 105, -105, 140, -140, 180];

// 처치한 고블린의 기여자 한 명 몫(골드·마정석·재료). 받은 내용을 글 목록으로 돌려준다.
export function payGolden(rewards, characterId, zone, config = GOBLIN) {
  const r = config.zone[zone], got = ['+' + r.gold + 'G', '마정석 ' + r.shards];
  rewards.transact(() => {
    rewards.grant({ characterId, xp: 0, gold: r.gold, shards: r.shards, hunt: true });
    got.push(...payMaterials(rewards, characterId, r));
  });
  return got;
}
// { metal, ice } 중 적힌 재료를 지급한다
export function payMaterials(rewards, characterId, bag = {}) {
  return Object.entries(MATERIALS).filter(([item]) => bag[item]).map(([item, name]) => { rewards.addMaterial(characterId, item, bag[item]); return name + ' ×' + bag[item]; });
}

// lists: 구역 → 몬스터 배열. onAppear(zone), onEscape(zone), onSlain(zone, fighters, at)
export function createGoldenGoblin({ lists, config = GOBLIN, random = Math.random, newId = randomUUID, onAppear = () => {}, onEscape = () => {}, onSlain = () => {} }) {
  let mob = null, last = null;
  const nextWait = () => { const [a, b] = config.intervalMs; return a + random() * (b - a); };
  let wait = nextWait();
  const dist = (px, py, p) => Math.hypot(p.x * 4.8 - px, p.y * 2.7 - py);
  const near = (px, py, people) => people.reduce((best, p) => Math.min(best, dist(px, py, p)), Infinity);

  // 그 구역 일반 몬스터의 자리(걸을 수 있는 곳) 중, 사람과 조금 떨어지되 가장 가까운 곳
  function spot(zone, people) {
    const spots = lists[zone].filter(m => !m.golden && !m.boss && !m.add).map(m => [m.spawnX ?? m.x, m.spawnY ?? m.y]);
    const here = people.filter(p => p.zone === zone);
    if (!here.length) return spots[Math.floor(random() * spots.length)];
    const scored = spots.map(at => ({ at, d: near(at[0] * 4.8, at[1] * 2.7, here) }));
    const far = scored.filter(s => s.d >= config.appearGap).sort((a, b) => a.d - b.d);
    return (far[0] ?? scored.sort((a, b) => b.d - a.d)[0]).at;
  }
  function remove() {
    const list = lists[mob.zone], i = list.indexOf(mob);
    if (i >= 0) list.splice(i, 1);
    mob = null;
    wait = nextWait();
  }
  // zone 을 정하지 않으면 사람이 있는 사냥터 중 하나, 아무도 없으면 네 곳 중 하나. 이미 나타나 있으면 null
  function summon(now, zone, people = []) {
    if (mob) return null;
    if (!config.zones.includes(zone)) {
      const busy = config.zones.filter(z => people.some(p => p.zone === z)), pool = busy.length ? busy : config.zones;
      zone = pool[Math.floor(random() * pool.length)];
    }
    const own = config.zone[zone], [x, y] = spot(zone, people);
    mob = { id: GOBLIN_ID + config.zones.indexOf(zone), golden: true, type: 'goblin', zone, x, y, hp: own.hp, maxHp: own.hp, gold: own.gold, radius: config.radius,
      facing: 1, state: 'idle', downAt: 0, spawnId: newId(), damage: 0, speed: config.speed, fighters: new Map(), left: config.lifeMs, movedAt: now, heading: null, planAt: 0 };
    lists[zone].push(mob);
    onAppear(zone);
    return zone;
  }
  // damageMob 이 쓰러뜨린 순간 부른다
  function slain(target, now) {
    if (target !== mob) return;
    mob.goneAt = now + config.leaveMs;
    onSlain(mob.zone, [...mob.fighters].map(([id, name]) => ({ id, name })), { x: mob.x, y: mob.y });
  }
  function flee(people, now, dt) {
    const ground = GROUNDS[mob.zone], px = mob.x * 4.8, py = mob.y * 2.7, [left, right] = ground.bounds;
    const chaser = people.reduce((best, p) => !best || dist(px, py, p) < dist(px, py, best) ? p : best, null);
    const scared = dist(px, py, chaser) <= config.fearRange;
    const speed = scared ? config.speed : config.wanderSpeed;
    const inside = (x, y) => x >= left && x <= right && !ground.blocked(x, y);
    if (now >= mob.planAt || mob.heading === null) {
      mob.planAt = now + (scared ? 250 : 900);
      const base = scared ? Math.atan2(py - chaser.y * 2.7, px - chaser.x * 4.8) : random() * Math.PI * 2;
      let best = null, score = -Infinity;
      for (const turn of TURNS) {
        const a = base + turn * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a);
        if (![12, 28, 48].every(r => inside(px + ux * r, py + uy * r))) continue;
        const s = near(px + ux * 48, py + uy * 48, people) - Math.abs(turn) * 0.25;
        if (s > score) { score = s; best = a; }
        if (!scared) break;
      }
      mob.heading = best ?? base + Math.PI / 2;
    }
    const step = speed * dt, next = ground.move(mob.x, mob.y, Math.cos(mob.heading) * step / 4.8, Math.sin(mob.heading) * step / 2.7);
    if (next.x * 4.8 < left || next.x * 4.8 > right || Math.hypot((next.x - mob.x) * 4.8, (next.y - mob.y) * 2.7) < step * 0.4) mob.planAt = 0;   // 막혔으면 곧바로 다시 고른다
    if (next.x * 4.8 < left || next.x * 4.8 > right) return;
    if (Math.abs(next.x - mob.x) > 1e-4) mob.facing = next.x > mob.x ? 1 : -1;
    mob.x = next.x; mob.y = next.y;
  }
  // people: 접속 중인 사람(숨은 GM 제외). isDown: 쓰러짐. connected: 접속자 수(숨은 GM 포함)
  function step(now, people, { isDown = () => false, connected = people.length } = {}) {
    const dt = last === null ? 0 : Math.min(1000, Math.max(0, now - last));
    last = now;
    if (mob && mob.goneAt !== undefined) { if (now >= mob.goneAt) remove(); return; }
    if (!connected) return;   // 아무도 없으면 타이머와 AI 모두 멈춘다
    if (!mob) {
      wait -= dt;
      if (wait <= 0) summon(now, undefined, people);
      return;
    }
    mob.left -= dt;
    if (mob.left <= 0) {
      Object.assign(mob, { left: 0, escaping: true, goneAt: now + config.leaveMs });
      onEscape(mob.zone);
      return;
    }
    const move = Math.min(100, Math.max(0, now - mob.movedAt));
    mob.movedAt = now;
    const here = people.filter(p => p.zone === mob.zone && !isDown(p.id));
    if (!here.length || now < (mob.stunUntil ?? 0)) return;
    flee(here, now, now < (mob.slowUntil ?? 0) ? move * mob.slow : move);
  }
  return { summon, slain, step, current: () => mob, nextIn: () => wait };
}

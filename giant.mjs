// ZONE 5 보스 '빙결 거인'. 상태·위치·판정은 서버가 정하고 화면은 따라 그린다. 거리 px, 시간 ms.
// 상태: idle · walk · charge_windup · charge · charge_impact · groggy · slam_windup · slam_impact
//       · prison_windup · prison_impact · blizzard_windup · blizzard · recover · dead
// mobs 는 얼음 왕좌의 공격 대상 배열. 보스와 얼음 감옥을 여기에 넣고 뺀다.
import { freeze } from './cold.mjs';
import { FROST_GIANT, DODGE } from './balance.mjs';
import { forcedTarget } from './monster-ai.mjs';
import * as THRONE from './throne-terrain.mjs';

const { LAIR } = THRONE;
export const GIANT_ID = 500;
export const GIANT_NAME = '빙결 거인';
const PRISON_ID = 510;
const HOME = [LAIR.x + 80, LAIR.y - 4];   // 입구(서쪽)에서 들어오자마자 싸움이 걸리지 않는 거리
const px = o => [o.x * 4.8, o.y * 2.7];
export const inLair = THRONE.inLair;
const stuck = (x, y) => !inLair(x, y, 20) || [[0, 0], [18, 0], [-18, 0], [0, 6], [0, -10]].some(([dx, dy]) => THRONE.isBlocked(x + dx, y + dy));

export function createGiant({ battle, rewards, cold, mobs = [], config = FROST_GIANT, onClear = () => {}, eligible = () => true, random = Math.random, zone = 'throne' }) {
  const mob = { id: GIANT_ID, boss: true, zone, gold: 0, radius: config.radius, type: 'frost_giant' };
  mobs.push(mob);
  const threat = new Map(), damagers = new Map();
  const prisons = [], ice = [];
  let state = 'idle', since = 0, seq = 0, targetId = null, flip = false, plan = null, clear = null;
  let patternAt = 0, turn = 0, engaged = false, scaled = 1, emptySince = null, last = null, nextPrison = 0, nextIce = 1;
  const place = (x, y) => Object.assign(mob, { x: x / 4.8, y: y / 2.7 });
  const enter = (next, now) => { state = next; since = now; seq++; };
  let haltUntil = 0;   // GM 시간 정지가 끝나는 시각

  // 감옥에서 꺼낸다. 다른 빙결로 늘어난 시간은 건드리지 않는다.
  function release(cell) {
    const i = prisons.indexOf(cell), m = mobs.indexOf(cell);
    if (i >= 0) prisons.splice(i, 1);
    if (m >= 0) mobs.splice(m, 1);
    if (cell.player.frozenUntil === cell.until) cell.player.frozenUntil = 0;
  }
  const freeAll = () => { while (prisons.length) release(prisons[0]); };
  function reset(now) {
    place(...HOME); mob.hp = mob.maxHp = config.hp;
    Object.assign(mob, { downAt: 0, slowUntil: 0, tauntUntil: 0, groggyUntil: 0 });
    threat.clear(); damagers.clear(); freeAll(); ice.length = 0;
    engaged = false; turn = 0; scaled = 1; targetId = null; plan = null; emptySince = null; haltUntil = 0;
    enter('idle', now);
  }
  reset(0);
  // battle.damageMob 가 부른다.
  // GM 스킬: 시간 정지(패턴 취소 후 until 까지 아무것도 하지 않음)·강제 그로기
  function halt(until, now, next) {
    if (mob.hp <= 0) return;
    plan = null; mob.groggyUntil = 0; enter(next, now); haltUntil = Math.max(haltUntil, until); patternAt = haltUntil + config.patternDelayMs;
  }
  mob.stasis = (until, now) => halt(until, now, 'recover');
  mob.stagger = (ms, now) => { if (mob.hp <= 0) return; plan = null; mob.groggyUntil = now + ms; patternAt = now + ms + config.patternDelayMs; enter('groggy', now); };
  mob.receive = ({ by, amount, now }) => {
    if (mob.hp <= 0) return { damage: 0, killed: false };
    const damage = Math.min(mob.hp, Math.max(0, amount));
    if (!damage) return { damage: 0, killed: false };
    mob.hp -= damage;
    threat.set(by, (threat.get(by) ?? 0) + damage * (battle.threatOf?.(by) ?? 1));
    damagers.set(by, (damagers.get(by) ?? 0) + damage);
    emptySince = null;   // 맞고 있는 동안에는 초기화하지 않는다(GM 투명 상태 포함)
    if (!engaged) { engaged = true; patternAt = now + config.firstDelayMs; }
    if (mob.hp === 0) {
      mob.downAt = now; mob.groggyUntil = 0; plan = null; targetId = null; freeAll(); ice.length = 0;
      enter('dead', now);
      for (const id of damagers.keys()) if (!eligible(id)) damagers.delete(id);
      for (const id of damagers.keys()) rewards.transact(() => { rewards.grant({ characterId: id, ...config.reward, hunt: true }); onClear(id); });
      clear = { at: now, damage: new Map(damagers), total: [...damagers.values()].reduce((a, b) => a + b, 0) };
    }
    return { damage, killed: mob.hp === 0 };
  };
  const clearFor = (id, now) => clear && now - clear.at < 6000 && clear.damage.has(id)
    ? { seq: clear.at, name: GIANT_NAME, count: clear.damage.size, share: Math.max(1, Math.round(100 * clear.damage.get(id) / clear.total)), ...config.reward } : null;

  // 얼음 감옥: 갇힌 본인의 공격은 안 먹고, 남이 때리면 한 번에 1씩 깨진다
  function imprison(p, now) {
    if (prisons.some(c => c.player.id === p.id)) return;
    const spec = config.prison, until = now + spec.holdMs;
    const cell = { id: PRISON_ID + (nextPrison++ % 40), boss: true, prison: true, zone, gold: 0, radius: 18,
      x: p.x, y: p.y, hp: spec.hits, maxHp: spec.hits, downAt: 0, player: p, until, tickAt: now + spec.tickMs };
    cell.receive = ({ by }) => {
      if (by === p.id || cell.hp <= 0) return { damage: 0, killed: false };
      cell.hp -= 1;
      if (cell.hp <= 0) release(cell);
      return { damage: 1, killed: cell.hp <= 0 };
    };
    p.frozenUntil = until; p.charge = null; p.slide = null; p.moving = false;
    prisons.push(cell); mobs.push(cell);
  }
  function tickPrisons(now, here) {
    for (const cell of [...prisons]) {
      const p = cell.player;
      // 해독 차·휴식은 frozenUntil 을 0 으로 만든다. 쓰러지거나 자리를 떠도 풀린다
      if (!p.frozenUntil || now >= cell.until || battle.isDown(p.id) || !here.includes(p)) { release(cell); continue; }
      if (p.frozenUntil < cell.until) p.frozenUntil = cell.until;   // 짧은 다른 빙결이 감옥을 줄이지 않는다
      if (now >= cell.tickAt) {
        cell.tickAt += config.prison.tickMs;
        battle.damagePlayer(p, Math.ceil(battle.view(p.id, now).maxHp * config.prison.tickRatio), now);
      }
    }
  }
  function tickIce(now, alive) {
    for (let i = ice.length - 1; i >= 0; i--) {
      const f = ice[i];
      if (now >= f.until) { ice.splice(i, 1); continue; }
      for (const p of alive) {
        const [x, y] = px(p);
        if (f.hit.has(p.id) || Math.hypot(x - f.x, y - f.y) > f.r || now < (p.invulnUntil ?? 0)) continue;
        f.hit.add(p.id);
        freeze(p, config.slam.freezeMs, now);
        cold?.add(p.id, config.slam.chill, now);
      }
    }
  }

  const gapTo = (p, [x, y]) => Math.hypot(px(p)[0] - x, px(p)[1] - y);
  function chooseTarget(alive) {
    const forced = forcedTarget(mob, alive, last);
    if (forced) { targetId = forced.id; return forced; }
    if (mob.tauntUntil && !alive.some(p => p.id === mob.tauntBy)) mob.tauntUntil = 0;
    let best = null, score = -1;
    for (const p of alive) {
      const s = threat.get(p.id) ?? 0;
      if (s > score || (s === score && gapTo(p, px(mob)) < gapTo(best, px(mob)))) { best = p; score = s; }
    }
    targetId = best?.id ?? null;
    return best;
  }
  function scale(count) {
    if (count <= scaled) return;
    const extra = (count - scaled) * config.hpPerExtraPlayer;
    scaled = count; mob.maxHp += extra; mob.hp += extra;
  }
  function startPattern(name, target, alive, now) {
    const [bx, by] = px(mob), [tx, ty] = px(target), len = Math.hypot(tx - bx, ty - by) || 1;
    if (tx !== bx) flip = tx < bx;
    if (name === 'charge') {
      const ux = (tx - bx) / len, uy = (ty - by) / len, spec = config.charge;
      plan = { name, fromX: bx, fromY: by, toX: bx + ux * spec.distance, toY: by + uy * spec.distance, radius: spec.hitRadius, ux, uy, gone: 0, hit: new Set() };
    } else if (name === 'slam') {
      const spec = config.slam, go = Math.min(len, spec.reach);
      plan = { name, fromX: bx, fromY: by, toX: bx + (tx - bx) / len * go, toY: by + (ty - by) / len * go, radius: spec.radius };
    } else if (name === 'prison') {
      // 3명 이상이면 두 명까지. 두 명뿐이면 구할 사람이 남게 한 명만
      const pool = [...alive], count = alive.length >= 3 && random() < 0.5 ? 2 : 1;
      const marks = [];
      for (let i = 0; i < count; i++) { const p = pool.splice(Math.floor(random() * pool.length), 1)[0]; marks.push({ id: p.id, x: px(p)[0], y: px(p)[1] }); }
      plan = { name, fromX: bx, fromY: by, toX: bx, toY: by, radius: config.prison.radius, marks };
    } else plan = { name, fromX: bx, fromY: by, toX: bx, toY: by, radius: 0 };
    enter(name + '_windup', now);
  }
  function finish(now) { plan = null; patternAt = now + config.patternDelayMs; enter('recover', now); }
  const escaped = (p, now, wasInside) => p.dash?.from && p.dash.at >= since && now - p.dash.at <= DODGE.windowMs && wasInside(...px(p.dash.from));

  function slam(alive, now) {
    const spec = config.slam, inside = (x, y) => Math.hypot(x - plan.toX, y - plan.toY) <= spec.radius;
    for (const p of alive) {
      if (!inside(...px(p))) { if (escaped(p, now, inside)) battle.dodged(p, now); continue; }
      if (now < (p.invulnUntil ?? 0)) { battle.dodged(p, now); continue; }
      battle.damagePlayer(p, spec.damage, now, mob.id);
    }
    ice.push({ id: nextIce++, x: plan.toX, y: plan.toY, r: spec.radius, until: now + spec.iceMs, hit: new Set() });
  }
  function rush(alive, now, dt, moved) {
    const spec = config.charge;
    let left = Math.min(spec.distance - plan.gone, spec.speed * dt);
    while (left > 1e-6) {
      const step = Math.min(4, left), [x0, y0] = px(mob), x = x0 + plan.ux * step, y = y0 + plan.uy * step;
      // 몸통 앞쪽까지 살핀다
      if (THRONE.stopsCharge(x, y) || THRONE.stopsCharge(x + plan.ux * 16, y + plan.uy * 10)) {
        mob.groggyUntil = now + spec.groggyMs; plan = null; enter('groggy', now); return;
      }
      if (!inLair(x, y, -40)) break;   // 구역 밖까지는 나가지 않는다
      place(x, y); left -= step; plan.gone += step;
      for (const p of alive) {
        if (battle.isDown(p.id) || plan.hit.has(p.id) || gapTo(p, [x, y]) > spec.hitRadius) continue;
        plan.hit.add(p.id);
        if (now < (p.invulnUntil ?? 0)) { battle.dodged(p, now); continue; }
        battle.damagePlayer(p, spec.damage, now, mob.id);
        if (battle.isDown(p.id)) continue;
        Object.assign(p, THRONE.move(p.x, p.y, plan.ux * spec.knockback / 4.8, plan.uy * spec.knockback / 2.7));
        cold?.add(p.id, spec.chill, now);
        moved.add(p);
      }
    }
    if (left > 1e-6 || plan.gone >= spec.distance - 1e-3) enter('charge_impact', now);
  }

  // 시간 진행. 위치가 바뀐 플레이어를 돌려준다(저장용).
  function step(now, players = []) {
    const moved = new Set();
    const dt = last === null ? 0 : Math.min(100, Math.max(0, now - last));
    last = Math.max(last ?? now, now);
    const here = players.filter(p => p.zone === zone && (p.seen === undefined || now - p.seen <= config.targetTimeoutMs));
    const present = here.filter(p => inLair(...px(p), -60));
    const alive = present.filter(p => !battle.isDown(p.id));
    for (const id of threat.keys()) if (!alive.some(p => p.id === id)) threat.delete(id);

    if (state === 'dead') {
      if (now - since >= config.respawnMs) reset(now);
      return [...moved];
    }
    if (now < haltUntil) return [...moved];   // GM 시간 정지
    tickPrisons(now, here);
    tickIce(now, here.filter(p => !battle.isDown(p.id)));
    if (!alive.length) {
      emptySince ??= now;
      if ((engaged || mob.hp < mob.maxHp) && now - emptySince >= config.resetMs) reset(now);
      if (!engaged) return [...moved];
    } else emptySince = null;
    scale(present.filter(p => damagers.has(p.id) || inLair(...px(p))).length);
    if (!engaged) {
      if (!alive.some(p => gapTo(p, px(mob)) <= config.aggroRange && inLair(...px(p)))) return [...moved];
      engaged = true; patternAt = now + config.firstDelayMs;
    }

    const t = now - since;
    if (state === 'idle' || state === 'walk') {
      const target = chooseTarget(alive);
      if (!target) { if (state !== 'idle') enter('idle', now); return [...moved]; }
      if (now >= patternAt) { startPattern(config.order[turn++ % config.order.length], target, alive, now); return [...moved]; }
      const [bx, by] = px(mob), [tx, ty] = px(target), dist = Math.hypot(tx - bx, ty - by);
      if (tx !== bx) flip = tx < bx;
      if (dist <= config.stopRange) { if (state !== 'idle') enter('idle', now); return [...moved]; }
      const go = Math.min(config.speed * dt * (now < (mob.slowUntil ?? 0) ? mob.slow : 1), dist - config.stopRange);
      const sx = (tx - bx) / dist * go, sy = (ty - by) / dist * go;
      const next = [[bx + sx, by + sy], [bx + sx, by], [bx, by + sy]].find(([x, y]) => (x !== bx || y !== by) && !stuck(x, y));
      if (next) { place(...next); if (state !== 'walk') enter('walk', now); }
      else if (state !== 'idle') enter('idle', now);
    } else if (state === 'charge_windup') {
      if (t >= config.charge.windupMs) enter('charge', now);
    } else if (state === 'charge') {
      rush(alive, now, dt, moved);
    } else if (state === 'charge_impact') {
      if (t >= config.charge.impactMs) finish(now);
    } else if (state === 'groggy') {
      if (now >= mob.groggyUntil) { mob.groggyUntil = 0; finish(now); }
    } else if (state === 'slam_windup') {
      if (t >= config.slam.windupMs) { slam(alive, now); enter('slam_impact', now); tickIce(now, alive); }
    } else if (state === 'slam_impact') {
      if (t >= config.slam.impactMs) finish(now);
    } else if (state === 'prison_windup') {
      const spec = config.prison;
      if (t < spec.followMs) for (const mark of plan.marks) { const p = alive.find(a => a.id === mark.id); if (p) [mark.x, mark.y] = px(p); }
      if (t >= spec.windupMs) {
        for (const mark of plan.marks) {
          const p = alive.find(a => a.id === mark.id);
          if (p && gapTo(p, [mark.x, mark.y]) <= spec.radius && now >= (p.invulnUntil ?? 0)) imprison(p, now);
          else if (p) battle.dodged(p, now);
        }
        enter('prison_impact', now);
      }
    } else if (state === 'prison_impact') {
      if (t >= config.prison.impactMs) finish(now);
    } else if (state === 'blizzard_windup') {
      if (t >= config.blizzard.windupMs) enter('blizzard', now);
    } else if (state === 'blizzard') {
      for (const p of alive) if (!THRONE.nearFire(...px(p))) cold?.gust(p.id, dt / config.blizzard.gainMs, now);
      if (t >= config.blizzard.stormMs) finish(now);
    } else if (state === 'recover') {
      if (t >= config.recoverMs) enter('idle', now);
    }
    return [...moved];
  }

  function view(now) {
    const duration = { charge_windup: config.charge.windupMs, charge_impact: config.charge.impactMs, groggy: config.charge.groggyMs, slam_windup: config.slam.windupMs,
      slam_impact: config.slam.impactMs, prison_windup: config.prison.windupMs, prison_impact: config.prison.impactMs, blizzard_windup: config.blizzard.windupMs,
      blizzard: config.blizzard.stormMs, recover: config.recoverMs, dead: config.respawnMs }[state] ?? 0;
    return {
      kind: 'giant', id: GIANT_ID, name: GIANT_NAME, x: mob.x, y: mob.y, hp: mob.hp, maxHp: mob.maxHp, state, seq, t: now - since, duration, flip, engaged, target: targetId,
      plan: plan && { fromX: plan.fromX, fromY: plan.fromY, toX: plan.toX, toY: plan.toY, radius: plan.radius, ...(plan.marks && { marks: plan.marks }) },
      ice: ice.map(f => ({ id: f.id, x: f.x, y: f.y, r: f.r, left: f.until - now })),
      prisons: prisons.map(c => ({ id: c.id, owner: c.player.id, x: c.x, y: c.y, hp: c.hp, maxHp: c.maxHp })),
      fire: THRONE.BOSS_FIRE,
    };
  }
  const respawnAt = () => state === 'dead' ? since + config.respawnMs : 0;
  function sleep(until) { mob.hp = 0; mob.downAt = until - config.respawnMs; engaged = false; plan = null; enter('dead', until - config.respawnMs); }
  return { mob, mobs, step, view, reset, respawnAt, sleep, clearFor, lastClear: () => clear, prisons, ice };
}

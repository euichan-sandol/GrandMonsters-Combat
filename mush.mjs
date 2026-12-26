// ZONE 4 보스 '포자왕 버섯킹'. 상태·위치·판정은 서버가 정하고 화면은 따라 그린다. 거리 px, 시간 ms.
// 상태: idle · walk · breath_windup · breath_impact · slam_windup · slam_impact · recover · roar · dead
// mobs 는 어두운 숲의 공격 대상 배열(일반 몬스터 + 보스 + 소환 슬라임). 투사체가 같은 배열을 들고 있으므로 그 안에서 넣고 뺀다.
import { MUSH, DODGE } from './balance.mjs';
import { forcedTarget } from './monster-ai.mjs';
import { mushroom } from './rooms.mjs';
import { knock } from './boss.mjs';

const { LAIR, inLair, isBlocked } = mushroom;
export const MUSH_ID = 300;
export const MUSH_NAME = '포자왕 버섯킹';
const HOME = [LAIR.x + 40, LAIR.y];
const px = o => [o.x * 4.8, o.y * 2.7];
// 보스 발밑이 공터 밖이거나 장애물에 걸리는가
const stuck = (x, y) => !inLair(x, y, 34) || [[0, 0], [18, 0], [-18, 0], [0, 6], [0, -10]].some(([dx, dy]) => isBlocked(x + dx, y + dy));

// 브레스 부채꼴 안인가. (fromX,fromY)에서 (ux,uy) 방향
export function inBreath(x, y, { fromX, fromY, ux, uy }, spec = MUSH.breath) {
  const dx = x - fromX, dy = y - fromY, d = Math.hypot(dx, dy);
  if (d <= 30) return true;   // 몸이 겹치면 방향과 상관없이 맞는다
  return d <= spec.range && dx * ux + dy * uy >= d * Math.cos(spec.halfAngle * Math.PI / 180);
}

export function createMush({ battle, rewards, mobs = [], config = MUSH, random = Math.random, onClear = () => {}, eligible = () => true, resist = () => 1, immune = () => false, zone = 'mushroom' }) {
  const mob = { id: MUSH_ID, boss: true, zone, gold: 0, radius: config.radius };
  mobs.push(mob);
  const rage = config.enrage, adds = rage.adds;
  const threat = new Map(), damagers = new Map(), poisons = new Map();   // 중독: 캐릭터 id → { left, next }
  const pools = [], history = [];
  let state = 'idle', since = 0, seq = 0, targetId = null, flip = true, plan = null, clear = null;
  let patternAt = 0, engaged = false, enraged = false, waves = 0, scaled = 1, emptySince = null, last = null;
  let nextAdd = MUSH_ID + 1, nextPool = 1;
  const tempo = () => enraged ? rage.tempo : 1;
  const quick = ms => Math.round(ms / tempo());
  const place = (x, y) => Object.assign(mob, { x: x / 4.8, y: y / 2.7 });
  const enter = (next, now) => { state = next; since = now; seq++; };
  let haltUntil = 0;   // GM 시간 정지가 끝나는 시각
  const myAdds = () => mobs.filter(m => m.add);
  function dropAdds() { for (let i = mobs.length - 1; i >= 0; i--) if (mobs[i].add) mobs.splice(i, 1); }
  function reset(now) {
    place(...HOME); mob.hp = mob.maxHp = config.hp;
    Object.assign(mob, { downAt: 0, slowUntil: 0, tauntUntil: 0, airborne: false });
    threat.clear(); damagers.clear(); poisons.clear(); pools.length = 0; history.length = 0; dropAdds();
    engaged = false; enraged = false; waves = 0; scaled = 1; targetId = null; plan = null; emptySince = null; haltUntil = 0;
    enter('idle', now);
  }
  reset(0);

  // battle.damageMob 가 부른다.
  // GM 스킬: 시간 정지(패턴 취소 후 until 까지 아무것도 하지 않음)·강제 그로기
  function halt(until, now, next) {
    if (mob.hp <= 0) return;
    plan = null; mob.airborne = false; enter(next, now); haltUntil = Math.max(haltUntil, until); patternAt = haltUntil + quick(config.patternDelayMs);
  }
  mob.stasis = (until, now) => halt(until, now, 'recover');
  mob.stagger = (ms, now) => halt(now + ms, now, 'recover');
  mob.receive = ({ by, amount, now, pierce }) => {
    if (mob.hp <= 0 || (mob.airborne && !pierce)) return { damage: 0, killed: false };
    const damage = Math.min(mob.hp, amount);
    if (!(damage > 0)) return { damage: 0, killed: false };
    mob.hp -= damage;
    threat.set(by, (threat.get(by) ?? 0) + damage * (battle.threatOf?.(by) ?? 1));   // 위협도만 직업 배율
    damagers.set(by, (damagers.get(by) ?? 0) + damage);
    emptySince = null;   // 맞고 있는 동안에는 초기화하지 않는다(GM 투명 상태 포함)
    if (!engaged) { engaged = true; patternAt = now + config.firstDelayMs; }
    if (!enraged && mob.hp > 0 && mob.hp <= mob.maxHp * rage.at) {
      enraged = true; plan = null; patternAt = now + rage.roarMs + 500;
      enter('roar', now);
    }
    if (mob.hp === 0) {
      mob.downAt = now; plan = null; targetId = null; pools.length = 0; poisons.clear();
      enter('dead', now);
      dropAdds();
      for (const id of damagers.keys()) if (!eligible(id)) damagers.delete(id);
      for (const id of damagers.keys()) rewards.transact(() => { rewards.grant({ characterId: id, ...config.reward, hunt: true }); onClear(id); });
      clear = { at: now, damage: new Map(damagers), total: [...damagers.values()].reduce((a, b) => a + b, 0) };
    }
    return { damage, killed: mob.hp === 0 };
  };
  const clearFor = (id, now) => clear && now - clear.at < 6000 && clear.damage.has(id)
    ? { seq: clear.at, name: MUSH_NAME, count: clear.damage.size, share: Math.max(1, Math.round(100 * clear.damage.get(id) / clear.total)), ...config.reward } : null;

  const gapTo = (p, [x, y]) => Math.hypot(px(p)[0] - x, px(p)[1] - y);
  function chooseTarget(alive) {
    // 도발 함성에 걸리면 그 전사부터. 쓰러지거나 자리를 뜨면 풀린다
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
  // 첫 패턴은 브레스, 두 번째는 내려찍기. 같은 패턴이 세 번 연속 나오지 않는다.
  function nextPattern() {
    const [a, b] = history.slice(-2);
    // 2페이즈에는 포자 고리가 섞인다. 같은 패턴 세 번 연속 금지는 그대로
    const phase2 = enraged && history.length >= 2 ? ['breath', 'slam', 'ring'].filter(n => !(a === b && n === a)) : null;
    const pick = phase2 ? phase2[Math.floor(random() * phase2.length)] : history.length < 2 ? ['breath', 'slam'][history.length] : a === b ? (a === 'breath' ? 'slam' : 'breath') : random() < 0.5 ? 'breath' : 'slam';
    history.push(pick);
    return pick;
  }
  function startPattern(name, target, now) {
    const [bx, by] = px(mob), [tx, ty] = px(target);
    if (name === 'breath') {
      const len = Math.hypot(tx - bx, ty - by);
      const [ux, uy] = len < 1 ? [flip ? -1 : 1, 0] : [(tx - bx) / len, (ty - by) / len];
      flip = ux < 0;
      plan = { name, fromX: bx, fromY: by, ux, uy, toX: bx + ux * config.breath.range, toY: by + uy * config.breath.range };
    } else if (name === 'ring') {
      // 안전지대를 덮은 독 장판은 빨아들인다(내려찍은 자리에 서 있으므로 그대로 두면 안전한 곳이 없다)
      for (let i = pools.length - 1; i >= 0; i--) if (Math.hypot(pools[i].x - bx, pools[i].y - by) < pools[i].r + config.ring.inner) pools.splice(i, 1);
      plan = { name, fromX: bx, fromY: by, toX: bx, toY: by };
    } else {
      // 착지점: 대상이 있던 자리. 공터 밖이면 보스 쪽으로 당긴다.
      let x = tx, y = ty;
      const len = Math.hypot(tx - bx, ty - by);
      for (let d = 0; d < len && stuck(x, y); d += 2) { x = tx + (bx - tx) * d / len; y = ty + (by - ty) * d / len; }
      if (stuck(x, y)) { x = bx; y = by; }
      if (x !== bx) flip = x < bx;
      plan = { name, fromX: bx, fromY: by, toX: x, toY: y };
    }
    enter(name + '_windup', now);
  }
  function hurt(p, damage, ux, uy, distance, now, moved) {
    if (now < (p.invulnUntil ?? 0)) { battle.dodged(p, now); return false; }
    battle.damagePlayer(p, damage, now);
    knock(p, ux, uy, distance);
    moved.add(p);
    return true;
  }
  // 예고 뒤에 이동기로 직전에 빠져나갔는가
  const escaped = (p, now, wasInside) => p.dash?.from && p.dash.at >= since && now - p.dash.at <= DODGE.windowMs && wasInside(...px(p.dash.from));
  function breathe(alive, now, moved) {
    for (const p of alive) {
      if (!inBreath(...px(p), plan, config.breath)) {
        if (escaped(p, now, (x, y) => inBreath(x, y, plan, config.breath))) battle.dodged(p, now);
        continue;
      }
      if (hurt(p, config.breath.damage, plan.ux, plan.uy, config.breath.knockback, now, moved) && !battle.isDown(p.id))
        if (!immune(p.id)) poisons.set(p.id, { left: config.poison.ticks, next: now + config.poison.tickMs });
    }
  }
  function slam(alive, now, moved) {
    const spec = config.slam;
    mob.airborne = false;
    place(plan.toX, plan.toY);
    const inside = (x, y) => Math.hypot(x - plan.toX, y - plan.toY) <= spec.radius;
    for (const p of alive) {
      const [x, y] = px(p), d = Math.hypot(x - plan.toX, y - plan.toY);
      if (!inside(x, y)) { if (escaped(p, now, inside)) battle.dodged(p, now); continue; }
      hurt(p, spec.damage, d < 1 ? 0 : (x - plan.toX) / d, d < 1 ? 1 : (y - plan.toY) / d, spec.knockback, now, moved);
    }
    pools.push({ id: nextPool++, x: plan.toX, y: plan.toY, r: config.pool.radius, at: now, next: now + config.pool.tickMs });
  }
  // 포자 고리: 몸 가까이(inner)는 안전하고 그 바깥 도넛이 터진다
  function burst(alive, now, moved) {
    const spec = config.ring;
    const inside = (x, y) => { const d = Math.hypot(x - plan.fromX, y - plan.fromY); return d > spec.inner && d <= spec.outer; };
    for (const p of alive) {
      const [x, y] = px(p);
      if (!inside(x, y)) { if (escaped(p, now, inside)) battle.dodged(p, now); continue; }
      if (hurt(p, spec.damage, 0, 0, 0, now, moved) && !battle.isDown(p.id))
        if (!immune(p.id)) poisons.set(p.id, { left: config.poison.ticks, next: now + config.poison.tickMs });
    }
  }
  // 독 장판과 중독: 전투 상태와 상관없이 시간대로 흐른다
  function tickPoison(now, alive) {
    for (let i = pools.length - 1; i >= 0; i--) {
      const pool = pools[i];
      if (now - pool.at >= config.pool.ms) { pools.splice(i, 1); continue; }
      if (now < pool.next) continue;
      pool.next += config.pool.tickMs;
      for (const p of alive) if (!battle.isDown(p.id) && gapTo(p, [pool.x, pool.y]) <= pool.r) battle.damagePlayer(p, Math.round(config.pool.damage * resist(p.id)), now);
    }
    for (const [id, poison] of poisons) {
      const p = alive.find(a => a.id === id);
      if (!p || battle.isDown(id)) { poisons.delete(id); continue; }
      if (now < poison.next) continue;
      battle.damagePlayer(p, Math.round(config.poison.damage * resist(p.id)), now);
      poison.next += config.poison.tickMs;
      if (--poison.left <= 0) poisons.delete(id);
    }
  }
  function summon() {
    if (myAdds().filter(m => m.hp > 0).length >= adds.cap) return false;
    for (let i = 0; i < adds.count; i++) {
      const side = i % 2 ? 1 : -1;
      mobs.push({ id: nextAdd++, add: true, zone, type: adds.type, x: (LAIR.x + 10) / 4.8, y: (LAIR.y + side * LAIR.ry * 0.55) / 2.7,
        hp: adds.hp, maxHp: adds.hp, xp: adds.xp, gold: adds.gold, downAt: 0, facing: -1, state: 'chase', attackedAt: last ?? 0, windup: null });
    }
    return true;
  }
  function moveAdds(now, dt, alive) {
    for (let i = mobs.length - 1; i >= 0; i--) {
      const m = mobs[i];
      if (!m.add) continue;
      if (m.hp <= 0) { if (now - m.downAt >= 900) mobs.splice(i, 1); continue; }
      const [x, y] = px(m);
      if (m.windup) {
        if (now - m.windup.at < m.windup.duration) continue;
        for (const p of alive) if (gapTo(p, [x, y]) <= m.windup.radius) {
          if (now < (p.invulnUntil ?? 0)) battle.dodged(p, now); else battle.damagePlayer(p, adds.damage, now, m.id);
        }
        Object.assign(m, { windup: null, attackSeq: (m.attackSeq ?? 0) + 1, struckAt: now });
        continue;
      }
      const target = forcedTarget(m, alive, now) ?? alive.reduce((best, p) => !best || gapTo(p, [x, y]) < gapTo(best, [x, y]) ? p : best, null);
      if (!target) continue;
      const [tx, ty] = px(target), dist = gapTo(target, [x, y]);
      if (dist > adds.reach - 6) {
        const go = Math.min(adds.speed * dt * (now < (m.slowUntil ?? 0) ? m.slow : 1), dist - (adds.reach - 6));
        const sx = (tx - x) / dist * go, sy = (ty - y) / dist * go;
        const next = [[x + sx, y + sy], [x + sx, y], [x, y + sy]].find(([a, b]) => (a !== x || b !== y) && !isBlocked(a, b));
        if (next) Object.assign(m, { x: next[0] / 4.8, y: next[1] / 2.7, facing: sx < 0 ? -1 : 1 });
      } else if (now - m.attackedAt >= adds.everyMs) {
        m.attackedAt = now;
        m.windup = { at: now, duration: adds.windupMs, shape: 'circle', radius: adds.reach, ux: m.facing, uy: 0 };
      }
    }
  }
  function finish(now) { plan = null; patternAt = now + quick(config.patternDelayMs); enter('recover', now); }

  // 시간 진행. 넉백으로 위치가 바뀐 플레이어를 돌려준다(저장용).
  function step(now, players = []) {
    const moved = new Set();
    const dt = last === null ? 0 : Math.min(100, Math.max(0, now - last));
    last = Math.max(last ?? now, now);
    // 공터와 그 앞(원거리 사격 거리)까지를 참전 범위로 본다
    const here = players.filter(p => p.zone === zone && (p.seen === undefined || now - p.seen <= config.targetTimeoutMs));
    const present = here.filter(p => inLair(...px(p), -120));
    const alive = present.filter(p => !battle.isDown(p.id));
    for (const id of threat.keys()) if (!alive.some(p => p.id === id)) threat.delete(id);

    if (state === 'dead') {
      if (now - since >= config.respawnMs) reset(now);
      return [...moved];
    }
    if (now < haltUntil) return [...moved];   // GM 시간 정지
    tickPoison(now, here.filter(p => !battle.isDown(p.id)));
    if (!alive.length) {
      emptySince ??= now;
      if ((engaged || mob.hp < mob.maxHp) && now - emptySince >= config.resetMs) reset(now);
      if (!engaged) return [...moved];
    } else emptySince = null;
    scale(present.filter(p => damagers.has(p.id) || inLair(...px(p))).length);
    moveAdds(now, dt, alive);
    if (enraged && state !== 'roar' && waves < adds.waves.length && (waves === 0 || mob.hp <= mob.maxHp * adds.waves[waves])) { waves++; summon(); }
    if (!engaged) {
      if (!alive.some(p => gapTo(p, px(mob)) <= config.aggroRange)) return [...moved];
      engaged = true; patternAt = now + config.firstDelayMs;
    }

    const t = now - since;
    if (state === 'idle' || state === 'walk') {
      const target = chooseTarget(alive);
      if (!target) { if (state !== 'idle') enter('idle', now); return [...moved]; }
      if (now >= patternAt) { startPattern(nextPattern(), target, now); return [...moved]; }
      const [bx, by] = px(mob), [tx, ty] = px(target), dist = Math.hypot(tx - bx, ty - by);
      if (tx !== bx) flip = tx < bx;
      if (dist <= config.stopRange) { if (state !== 'idle') enter('idle', now); return [...moved]; }
      const go = Math.min(config.speed * tempo() * dt * (now < (mob.slowUntil ?? 0) ? mob.slow : 1), dist - config.stopRange);
      const sx = (tx - bx) / dist * go, sy = (ty - by) / dist * go;
      const next = [[bx + sx, by + sy], [bx + sx, by], [bx, by + sy]].find(([x, y]) => (x !== bx || y !== by) && !stuck(x, y));
      if (next) { place(...next); if (state !== 'walk') enter('walk', now); }
    } else if (state === 'breath_windup') {
      if (t >= quick(config.breath.windupMs)) { breathe(alive, now, moved); enter('breath_impact', now); }
    } else if (state === 'breath_impact') {
      if (t >= config.breath.impactMs) finish(now);
    } else if (state === 'slam_windup') {
      mob.airborne = t >= quick(config.slam.crouchMs);
      if (t >= quick(config.slam.windupMs)) { slam(alive, now, moved); enter('slam_impact', now); }
    } else if (state === 'ring_windup') {
      if (t >= quick(config.ring.windupMs)) { burst(alive, now, moved); enter('ring_impact', now); }
    } else if (state === 'ring_impact') {
      if (t >= config.ring.impactMs) finish(now);
    } else if (state === 'slam_impact') {
      if (t >= config.slam.impactMs) finish(now);
    } else if (state === 'roar') {
      if (t >= rage.roarMs) enter('idle', now);
    } else if (state === 'recover') {
      if (t >= quick(config.recoverMs)) enter('idle', now);
    }
    return [...moved];
  }

  function view(now) {
    const duration = { breath_windup: quick(config.breath.windupMs), breath_impact: config.breath.impactMs, slam_windup: quick(config.slam.windupMs), slam_impact: config.slam.impactMs, ring_windup: quick(config.ring.windupMs), ring_impact: config.ring.impactMs, recover: quick(config.recoverMs), roar: rage.roarMs, dead: config.respawnMs }[state] ?? 0;
    return {
      kind: 'mush', id: MUSH_ID, name: MUSH_NAME, x: mob.x, y: mob.y, hp: mob.hp, maxHp: mob.maxHp, state, seq, t: now - since, duration, flip, engaged, enraged, target: targetId,
      plan: plan && { fromX: plan.fromX, fromY: plan.fromY, toX: plan.toX, toY: plan.toY, ux: plan.ux, uy: plan.uy, radius: plan.name === 'slam' ? config.slam.radius : plan.name === 'ring' ? config.ring.outer : config.breath.range, inner: plan.name === 'ring' ? config.ring.inner : undefined, halfAngle: config.breath.halfAngle, crouchMs: quick(config.slam.crouchMs) },
      pools: pools.map(({ id, x, y, r, at }) => ({ id, x, y, r, age: now - at, ms: config.pool.ms })),
      poisoned: [...poisons.keys()],
    };
  }
  // 다시 나올 시각(살아 있으면 0)과, 저장된 시각까지 쓰러진 상태로 두기
  const respawnAt = () => state === 'dead' ? since + config.respawnMs : 0;
  function sleep(until) { mob.hp = 0; mob.downAt = until - config.respawnMs; engaged = false; plan = null; enter('dead', until - config.respawnMs); }
  const cure = id => { poisons.delete(id); };
  const ailing = id => poisons.has(id);
  // 화면의 남은 시간 표시용
  const ailMs = (id, now) => { const a = poisons.get(id); return a ? Math.max(0, a.next - now) + (a.left - 1) * config.poison.tickMs : 0; };
  return { cure, ailing, ailMs, respawnAt, sleep, clearFor, lastClear: () => clear, mob, mobs, summon, step, view, reset };
}

// ZONE 3 보스 '꾸르탄'. 상태·위치·판정은 모두 서버가 정하고 화면은 따라 그린다.
// 거리 px(480x270), 시간 ms. 상태: idle · walk · charge_windup · charge · groggy · flop_windup · flop_impact · recover · dead
import { BOSS, DODGE } from './balance.mjs';
import { BOSS_SPAWN, inRing, isBlocked, canStand } from './maps.mjs';

export const BOSS_ID = 200;
export const BOSS_NAME = '꾸르탄';
const PATTERNS = ['charge', 'flop'];
const HOME = [BOSS_SPAWN.x * 4.8, BOSS_SPAWN.y * 2.7];
const px = o => [o.x * 4.8, o.y * 2.7];

// 보스 발밑(타원)이 벽·기둥·장애물에 걸리는가. 'wall' | 'obstacle' | null
export function crashAt(x, y, config = BOSS) {
  if (!inRing(x, y, config.wallMargin)) return 'wall';
  const { rx, ry } = config.foot;
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    if (isBlocked('boss', x + Math.cos(a) * rx, y - ry / 2 + Math.sin(a) * ry)) return 'obstacle';
  }
  return null;
}
// (x,y)에서 (ux,uy)로 max 까지 갈 때의 도착점. crash 는 부딪힌 것.
export function castCharge(x, y, ux, uy, max, config = BOSS) {
  let d = 0;
  while (d < max) {
    const next = Math.min(max, d + 2);
    const crash = crashAt(x + ux * next, y + uy * next, config);
    if (crash) return { distance: d, x: x + ux * d, y: y + uy * d, crash };
    d = next;
  }
  return { distance: d, x: x + ux * d, y: y + uy * d, crash: null };
}
// 플레이어를 (ux,uy) 방향으로 밀어낸다. 설 수 없는 곳 앞에서 멈춘다.
export function knock(player, ux, uy, distance) {
  for (let d = 0; d < distance; d++) {
    const x = player.x + ux / 4.8, y = player.y + uy / 2.7;
    if (!canStand(player.zone, x, y)) break;
    Object.assign(player, { x, y });
  }
}

export function createBoss({ battle, rewards, config = BOSS, random = Math.random, onClear = () => {} }) {
  const mob = { id: BOSS_ID, boss: true, zone: 'boss', gold: 0, radius: config.radius };
  const threat = new Map();          // 캐릭터 id → 누적 피해(어그로·보상 대상)
  const damagers = new Map();        // 캐릭터 id → 이번 판에 준 피해(쓰러져도 유지)
  let state = 'idle', since = 0, seq = 0, targetId = null, flip = false;
  let plan = null;                   // 진행 중인 패턴의 방향·목적지
  let patternAt = 0, engaged = false, scaled = 1, emptySince = null, last = null;
  const history = [];
  let clear = null;                  // 마지막 처치 결과(참여자 안내용). 판이 초기화돼도 잠시 남는다.

  const place = (x, y) => Object.assign(mob, { x: x / 4.8, y: y / 2.7 });
  const enter = (next, now) => { state = next; since = now; seq++; };
  const setHp = () => { mob.hp = mob.maxHp = config.hp; };
  function reset(now) {
    place(...HOME); setHp(); threat.clear(); damagers.clear(); history.length = 0;
    Object.assign(mob, { airborne: false, downAt: 0, slowUntil: 0 });
    engaged = false; scaled = 1; targetId = null; plan = null; emptySince = null;
    enter('idle', now);
  }
  reset(0);

  // battle.damageMob 가 부른다. 돌려주는 값은 처치 여부.
  mob.receive = ({ by, amount, now }) => {
    if (mob.hp <= 0 || mob.airborne) return { damage: 0, killed: false };
    const raw = state === 'groggy' ? Math.round(amount * config.groggyMultiplier) : amount;
    const damage = Math.min(mob.hp, raw);
    if (!(damage > 0)) return { damage: 0, killed: false };   // 유효 피해가 있어야 참여
    mob.hp -= damage;
    threat.set(by, (threat.get(by) ?? 0) + damage);
    damagers.set(by, (damagers.get(by) ?? 0) + damage);
    if (!engaged) { engaged = true; patternAt = now + config.firstDelayMs; }
    if (mob.hp === 0) {
      mob.downAt = now; plan = null; targetId = null;
      enter('dead', now);
      for (const id of damagers.keys()) { rewards.rewardBoss({ characterId: id, ...config.reward }); onClear(id); }
      clear = { at: now, damage: new Map(damagers), total: [...damagers.values()].reduce((a, b) => a + b, 0) };
    }
    return { damage, killed: mob.hp === 0 };
  };

  // 참여자에게만: 처치 뒤 6초 동안 인원·내 기여도·받은 보상
  const clearFor = (id, now) => clear && now - clear.at < 6000 && clear.damage.has(id)
    ? { seq: clear.at, count: clear.damage.size, share: Math.max(1, Math.round(100 * clear.damage.get(id) / clear.total)), ...config.reward } : null;
  function chooseTarget(alive) {
    let best = null, score = -1;
    for (const p of alive) {
      const s = threat.get(p.id) ?? 0;
      if (s > score || (s === score && Math.hypot(px(p)[0] - px(mob)[0], px(p)[1] - px(mob)[1]) < Math.hypot(px(best)[0] - px(mob)[0], px(best)[1] - px(mob)[1]))) { best = p; score = s; }
    }
    targetId = best?.id ?? null;
    return best;
  }
  // 인원수에 맞춰 체력을 늘린다. 한 판 안에서는 줄이지 않는다.
  function scale(count) {
    if (count <= scaled) return;
    const extra = (count - scaled) * config.hpPerExtraPlayer;
    scaled = count; mob.maxHp += extra; mob.hp += extra;
  }
  // 같은 패턴이 세 번 연속 나오지 않는다.
  function nextPattern() {
    const [a, b] = history.slice(-2);
    const pick = a && a === b ? PATTERNS.find(p => p !== a) : PATTERNS[history.length ? Math.floor(random() * PATTERNS.length) : 0];
    history.push(pick);
    return pick;
  }
  function startPattern(name, target, now) {
    const [bx, by] = px(mob), [tx, ty] = px(target);
    if (name === 'charge') {
      let dx = tx - bx, dy = ty - by;
      const len = Math.hypot(dx, dy);
      [dx, dy] = len < 1 ? [flip ? -1 : 1, 0] : [dx / len, dy / len];
      flip = dx < 0;
      const end = castCharge(bx, by, dx, dy, config.charge.distance, config);
      plan = { name, ux: dx, uy: dy, fromX: bx, fromY: by, toX: end.x, toY: end.y, length: end.distance, crash: end.crash, travelled: 0, hit: new Set() };
      enter('charge_windup', now);
    } else {
      // 착지점: 대상이 있던 자리. 보스가 설 수 없으면 원래 위치 쪽으로 당긴다.
      let x = tx, y = ty;
      const len = Math.hypot(tx - bx, ty - by);
      for (let d = 0; d < len && crashAt(x, y, config); d += 2) { x = tx + (bx - tx) * d / len; y = ty + (by - ty) * d / len; }
      if (crashAt(x, y, config)) { x = bx; y = by; }
      if (x !== bx) flip = x < bx;
      plan = { name, fromX: bx, fromY: by, toX: x, toY: y };
      enter('flop_windup', now);
    }
  }
  function strike(p, damage, ux, uy, distance, now, moved) {
    if (now < (p.invulnUntil ?? 0)) { battle.dodged(p, now); return false; }   // 구르기 무적: 피해도 넉백도 없다
    battle.damagePlayer(p, damage, now);
    knock(p, ux, uy, distance);
    moved.add(p);
    return true;
  }
  // 이동기로 직전에 빠져나갔는가: 예고 뒤에 썼고, 판정 windowMs 안이며, 쓰기 전 자리는 맞는 자리였다
  const escaped = (p, after, hitAt, wasInside) => p.dash?.from && p.dash.at >= after && p.dash.at <= hitAt && hitAt - p.dash.at <= DODGE.windowMs && wasInside(px(p.dash.from));
  function chargeEscapes(alive, now) {
    for (const p of alive) {
      if (plan.hit.has(p.id) || !p.dash?.from) continue;
      const [x, y] = px(p.dash.from), along = (x - plan.fromX) * plan.ux + (y - plan.fromY) * plan.uy;
      const passAt = since + Math.max(0, along) / config.charge.speed;     // 보스가 그 자리를 지난 시각
      if (escaped(p, since - config.charge.windupMs, passAt, () => along >= 0 && along <= plan.length && Math.abs((x - plan.fromX) * -plan.uy + (y - plan.fromY) * plan.ux) <= config.charge.hitRadius)) battle.dodged(p, now);
    }
  }
  function finish(now) {
    plan = null;
    patternAt = now + config.patternDelayMs;
    enter('recover', now);
  }

  // 시간 진행. 넉백으로 위치가 바뀐 플레이어를 돌려준다(저장용).
  function step(now, players = []) {
    const moved = new Set();
    const dt = last === null ? 0 : Math.min(100, Math.max(0, now - last));
    last = Math.max(last ?? now, now);
    const present = players.filter(p => p.zone === 'boss' && (p.seen === undefined || now - p.seen <= config.targetTimeoutMs));
    const alive = present.filter(p => !battle.isDown(p.id));
    for (const id of threat.keys()) if (!alive.some(p => p.id === id)) threat.delete(id);

    if (state === 'dead') {
      if (now - since >= config.respawnMs) reset(now);
      return [...moved];
    }
    // 아레나에 살아 있는 사람이 없으면 처음부터
    if (!alive.length) {
      emptySince ??= now;
      if ((engaged || mob.hp < mob.maxHp) && now - emptySince >= config.resetMs) reset(now);
      if (!engaged) return [...moved];
    } else emptySince = null;
    scale(present.length);
    if (!engaged) {
      const [bx, by] = px(mob);
      if (!alive.some(p => Math.hypot(px(p)[0] - bx, px(p)[1] - by) <= config.aggroRange)) return [...moved];
      engaged = true; patternAt = now + config.firstDelayMs;
    }

    const t = now - since;
    if (state === 'idle' || state === 'walk') {
      const target = chooseTarget(alive);
      if (!target) { if (state !== 'idle') enter('idle', now); return [...moved]; }
      if (now >= patternAt) { startPattern(nextPattern(), target, now); return [...moved]; }
      const [bx, by] = px(mob), [tx, ty] = px(target), dist = Math.hypot(tx - bx, ty - by);
      if (dist <= config.stopRange) { if (state !== 'idle') enter('idle', now); return [...moved]; }
      const go = Math.min(config.speed * dt * (now < (mob.slowUntil ?? 0) ? mob.slow : 1), dist - config.stopRange);
      const sx = (tx - bx) / dist * go, sy = (ty - by) / dist * go;
      const next = [[bx + sx, by + sy], [bx + sx, by], [bx, by + sy]].find(([x, y]) => (x !== bx || y !== by) && !crashAt(x, y, config));
      if (next) { place(...next); if (Math.abs(sx) > 0.01) flip = sx < 0; if (state !== 'walk') enter('walk', now); }
    } else if (state === 'charge_windup') {
      if (t >= config.charge.windupMs) enter('charge', now);
    } else if (state === 'charge') {
      const goal = Math.min(plan.length, t * config.charge.speed);
      // 사이를 건너뛰지 않게 4px 씩 확인한다
      do {
        plan.travelled = Math.min(goal, plan.travelled + 4);
        const x = plan.fromX + plan.ux * plan.travelled, y = plan.fromY + plan.uy * plan.travelled;
        place(x, y);
        for (const p of alive) {
          const [qx, qy] = px(p);
          if (plan.hit.has(p.id) || Math.hypot(qx - x, qy - y) > config.charge.hitRadius) continue;
          // 진행 방향 옆으로 튕겨 낸다
          const side = (qx - x) * -plan.uy + (qy - y) * plan.ux >= 0 ? 1 : -1;
          const kx = plan.ux - plan.uy * side, ky = plan.uy + plan.ux * side, k = Math.hypot(kx, ky);
          if (strike(p, config.charge.damage, kx / k, ky / k, config.charge.knockback, now, moved)) plan.hit.add(p.id);
        }
      } while (plan.travelled < goal);
      if (plan.travelled >= plan.length) {
        chargeEscapes(alive, now);
        if (plan.crash) { plan = { name: 'charge', crash: plan.crash }; patternAt = now + config.groggyMs + config.patternDelayMs; enter('groggy', now); }
        else finish(now);
      }
    } else if (state === 'groggy') {
      if (t >= config.groggyMs) finish(now);
    } else if (state === 'flop_windup') {
      mob.airborne = t >= config.flop.crouchMs;
      if (t >= config.flop.windupMs) {
        mob.airborne = false;
        place(plan.toX, plan.toY);
        for (const p of alive) {
          const [qx, qy] = px(p), d = Math.hypot(qx - plan.toX, qy - plan.toY);
          if (d > config.flop.radius) {
            if (escaped(p, since, now, ([x, y]) => Math.hypot(x - plan.toX, y - plan.toY) <= config.flop.radius)) battle.dodged(p, now);
            continue;
          }
          strike(p, config.flop.damage, d < 1 ? 0 : (qx - plan.toX) / d, d < 1 ? 1 : (qy - plan.toY) / d, config.flop.knockback, now, moved);
        }
        enter('flop_impact', now);
      }
    } else if (state === 'flop_impact') {
      if (t >= config.flop.impactMs) finish(now);
    } else if (state === 'recover') {
      if (t >= config.recoverMs) enter('idle', now);
    }
    return [...moved];
  }

  // 화면용. 체력 바와 예고선은 이 값만으로 그린다.
  function view(now) {
    const duration = { charge_windup: config.charge.windupMs, groggy: config.groggyMs, flop_windup: config.flop.windupMs, flop_impact: config.flop.impactMs, recover: config.recoverMs, dead: config.respawnMs }[state] ?? 0;
    return {
      id: BOSS_ID, name: BOSS_NAME, x: mob.x, y: mob.y, hp: mob.hp, maxHp: mob.maxHp, state, seq, t: now - since, duration, flip, engaged, target: targetId,
      plan: plan && plan.toX !== undefined ? { fromX: plan.fromX, fromY: plan.fromY, toX: plan.toX, toY: plan.toY, radius: plan.name === 'flop' ? config.flop.radius : config.charge.hitRadius, crouchMs: config.flop.crouchMs } : null,
      crash: plan?.crash ?? null,
    };
  }
  return { clearFor, mob, step, view, reset };
}

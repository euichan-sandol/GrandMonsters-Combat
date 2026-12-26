// ZONE 3 보스 '꾸르탄'. 상태·위치·판정은 모두 서버가 정하고 화면은 따라 그린다.
// 거리 px(480x270), 시간 ms. 상태: idle · walk · charge_windup · charge · groggy · flop_windup · flop_impact · recover · dead
// 2페이즈: roar(광폭화 진입) · leap_windup · leap_impact(연속 내려찍기) · spikes_windup · spikes_impact(가시 3갈래)
// mobs 는 [보스, 소환한 잡몹…]. 투사체가 같은 배열을 들고 있으므로 바꿔 끼우지 않고 그 안에서 넣고 뺀다.
import { BOSS, DODGE } from './balance.mjs';
import { forcedTarget } from './monster-ai.mjs';
import { ARENA, BOSS_SPAWN, inRing, isBlocked, canStand } from './maps.mjs';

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
  if (player.unshaken) return;   // 광분한 고블린은 밀리지 않는다
  for (let d = 0; d < distance; d++) {
    const x = player.x + ux / 4.8, y = player.y + uy / 2.7;
    if (!canStand(player.zone, x, y)) break;
    Object.assign(player, { x, y });
  }
}

export function createBoss({ battle, rewards, config = BOSS, random = Math.random, onClear = () => {}, eligible = () => true, zone = 'boss' }) {
  const mob = { id: BOSS_ID, boss: true, zone, gold: 0, radius: config.radius };
  const threat = new Map();          // 캐릭터 id → 누적 피해(어그로·보상 대상)
  const damagers = new Map();        // 캐릭터 id → 이번 판에 준 피해(쓰러져도 유지)
  let state = 'idle', since = 0, seq = 0, targetId = null, flip = false;
  let plan = null;                   // 진행 중인 패턴의 방향·목적지
  let patternAt = 0, engaged = false, scaled = 1, emptySince = null, last = null;
  const history = [];
  let clear = null;                  // 마지막 처치 결과(참여자 안내용). 판이 초기화돼도 잠시 남는다.
  let enraged = false, waves = 0, nextAdd = BOSS_ID + 1;
  const mobs = [mob];
  const rage = config.enrage;
  const tempo = () => enraged ? rage.tempo : 1;
  const quick = ms => Math.round(ms / tempo());                 // 광폭화하면 짧아지는 시간
  const chargeSpeed = () => config.charge.speed * tempo();

  const place = (x, y) => Object.assign(mob, { x: x / 4.8, y: y / 2.7 });
  const enter = (next, now) => { state = next; since = now; seq++; };
  let haltUntil = 0;   // GM 시간 정지가 끝나는 시각
  const setHp = () => { mob.hp = mob.maxHp = config.hp; };
  function reset(now) {
    place(...HOME); setHp(); threat.clear(); damagers.clear(); history.length = 0;
    Object.assign(mob, { airborne: false, downAt: 0, slowUntil: 0, tauntUntil: 0 });
    engaged = false; enraged = false; waves = 0; mobs.length = 1; scaled = 1; targetId = null; plan = null; emptySince = null; haltUntil = 0;
    enter('idle', now);
  }
  reset(0);

  // battle.damageMob 가 부른다. 돌려주는 값은 처치 여부.
  mob.groggy = () => state === 'groggy';   // 협동 연계 '흔들린 틈'
  // GM 스킬: 시간 정지(패턴 취소 후 until 까지 아무것도 하지 않음)·강제 그로기
  function halt(until, now, next) {
    if (mob.hp <= 0) return;
    plan = null; mob.airborne = false; enter(next, now); haltUntil = Math.max(haltUntil, until); patternAt = haltUntil + quick(config.patternDelayMs);
  }
  mob.stasis = (until, now) => halt(until, now, 'recover');
  mob.stagger = (ms, now) => { if (mob.hp <= 0) return; plan = null; mob.airborne = false; patternAt = now + config.groggyMs + quick(config.patternDelayMs); enter('groggy', now); };
  mob.receive = ({ by, amount, now, pierce }) => {
    if (mob.hp <= 0 || (mob.airborne && !pierce)) return { damage: 0, killed: false };
    const raw = state === 'groggy' ? Math.round(amount * config.groggyMultiplier) : amount;
    const damage = Math.min(mob.hp, raw);
    if (!(damage > 0)) return { damage: 0, killed: false };   // 유효 피해가 있어야 참여
    mob.hp -= damage;
    threat.set(by, (threat.get(by) ?? 0) + damage * (battle.threatOf?.(by) ?? 1));   // 위협도만 직업 배율
    damagers.set(by, (damagers.get(by) ?? 0) + damage);
    emptySince = null;   // 맞고 있는 동안에는 초기화하지 않는다(GM 투명 상태 포함)
    if (!engaged) { engaged = true; patternAt = now + config.firstDelayMs; }
    if (!enraged && mob.hp > 0 && mob.hp <= mob.maxHp * rage.at) {
      // 하던 패턴을 끊고 포효한다. 다음 패턴은 늘 연속 내려찍기.
      enraged = true; plan = null; mob.airborne = false; patternAt = now + rage.roarMs + 500;
      enter('roar', now);
    }
    if (mob.hp === 0) {
      mob.downAt = now; plan = null; targetId = null;
      enter('dead', now);
      mobs.length = 1;                                   // 소환한 잡몹도 함께 사라진다
      for (const id of damagers.keys()) if (!eligible(id)) damagers.delete(id);
      for (const id of damagers.keys()) rewards.transact(() => { rewards.grant({ characterId: id, ...config.reward, hunt: true }); onClear(id); });
      clear = { at: now, damage: new Map(damagers), total: [...damagers.values()].reduce((a, b) => a + b, 0) };
    }
    return { damage, killed: mob.hp === 0 };
  };

  // 참여자에게만: 처치 뒤 6초 동안 인원·내 기여도·받은 보상
  const clearFor = (id, now) => clear && now - clear.at < 6000 && clear.damage.has(id)
    ? { seq: clear.at, name: BOSS_NAME, count: clear.damage.size, share: Math.max(1, Math.round(100 * clear.damage.get(id) / clear.total)), ...config.reward } : null;
  function chooseTarget(alive) {
    // 도발 함성에 걸리면 그 전사부터. 쓰러지거나 자리를 뜨면 풀린다
    const forced = forcedTarget(mob, alive, last);
    if (forced) { targetId = forced.id; return forced; }
    if (mob.tauntUntil && !alive.some(p => p.id === mob.tauntBy)) mob.tauntUntil = 0;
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
    const pool = (enraged ? [...PATTERNS, 'leap', 'spikes'] : PATTERNS).filter(p => !(a && a === b && p === a));
    const first = enraged && ['leap', 'spikes'].find(p => !history.includes(p));   // 새 패턴은 한 번씩 먼저
    const pick = first || pool[history.length ? Math.floor(random() * pool.length) : 0];
    history.push(pick);
    return pick;
  }
  function startPattern(name, target, now, n = 1) {
    const [bx, by] = px(mob), [tx, ty] = px(target);
    if (name === 'charge') {
      let dx = tx - bx, dy = ty - by;
      const len = Math.hypot(dx, dy);
      [dx, dy] = len < 1 ? [flip ? -1 : 1, 0] : [dx / len, dy / len];
      flip = dx < 0;
      const end = castCharge(bx, by, dx, dy, config.charge.distance, config);
      plan = { name, ux: dx, uy: dy, fromX: bx, fromY: by, toX: end.x, toY: end.y, length: end.distance, crash: end.crash, travelled: 0, hit: new Set() };
      enter('charge_windup', now);
    } else if (name === 'spikes') {
      const spec = rage.spikes, aim = Math.atan2(ty - by, tx - bx);
      const lines = [-1, 0, 1].map(k => {
        const a = aim + k * spec.spreadDeg * Math.PI / 180;
        return { toX: bx + Math.cos(a) * spec.length, toY: by + Math.sin(a) * spec.length };
      });
      if (tx !== bx) flip = tx < bx;
      plan = { name, fromX: bx, fromY: by, ...lines[1], lines };
      enter('spikes_windup', now);
    } else {
      // 착지점: 대상이 있던 자리. 보스가 설 수 없으면 원래 위치 쪽으로 당긴다.
      let x = tx, y = ty;
      const len = Math.hypot(tx - bx, ty - by);
      for (let d = 0; d < len && crashAt(x, y, config); d += 2) { x = tx + (bx - tx) * d / len; y = ty + (by - ty) * d / len; }
      if (crashAt(x, y, config)) { x = bx; y = by; }
      if (x !== bx) flip = x < bx;
      plan = { name, fromX: bx, fromY: by, toX: x, toY: y, n };
      enter(name + '_windup', now);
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
      const passAt = since + Math.max(0, along) / chargeSpeed();     // 보스가 그 자리를 지난 시각
      if (escaped(p, since - quick(config.charge.windupMs), passAt, () => along >= 0 && along <= plan.length && Math.abs((x - plan.fromX) * -plan.uy + (y - plan.fromY) * plan.ux) <= config.charge.hitRadius)) battle.dodged(p, now);
    }
  }
  // 착지: 원 안의 모두에게 피해와 바깥 방향 넉백
  function slam(spec, alive, now, moved) {
    mob.airborne = false;
    place(plan.toX, plan.toY);
    for (const p of alive) {
      const [qx, qy] = px(p), d = Math.hypot(qx - plan.toX, qy - plan.toY);
      if (d > spec.radius) {
        if (escaped(p, since, now, ([x, y]) => Math.hypot(x - plan.toX, y - plan.toY) <= spec.radius)) battle.dodged(p, now);
        continue;
      }
      strike(p, spec.damage, d < 1 ? 0 : (qx - plan.toX) / d, d < 1 ? 1 : (qy - plan.toY) / d, spec.knockback, now, moved);
    }
  }
  // (x,y) 를 덮는 가시 선. 없으면 undefined
  const spikeAt = (x, y) => plan.lines.find(l => {
    const len = Math.hypot(l.toX - plan.fromX, l.toY - plan.fromY), ux = (l.toX - plan.fromX) / len, uy = (l.toY - plan.fromY) / len;
    const along = (x - plan.fromX) * ux + (y - plan.fromY) * uy;
    return along >= 0 && along <= len && Math.abs((x - plan.fromX) * uy - (y - plan.fromY) * ux) <= rage.spikes.halfWidth;
  });
  function burst(alive, now, moved) {
    const spec = rage.spikes;
    for (const p of alive) {
      const [x, y] = px(p), line = spikeAt(x, y);
      if (!line) {
        if (escaped(p, since, now, ([fx, fy]) => Boolean(spikeAt(fx, fy)))) battle.dodged(p, now);
        continue;
      }
      // 선에서 옆으로 밀어낸다
      const dx = line.toX - plan.fromX, dy = line.toY - plan.fromY, len = Math.hypot(dx, dy);
      const side = (x - plan.fromX) * -dy + (y - plan.fromY) * dx >= 0 ? 1 : -1;
      strike(p, spec.damage, -dy / len * side, dx / len * side, spec.knockback, now, moved);
    }
  }
  // 아레나 왼쪽·오른쪽 가장자리에 잡몹을 부른다
  function summon(now) {
    const spec = rage.adds;
    if (mobs.slice(1).filter(m => m.hp > 0).length >= spec.cap) return false;
    for (let i = 0; i < spec.count; i++) {
      const side = i % 2 ? 1 : -1;
      let x = HOME[0] + side * ARENA.rx * 0.65;
      const y = HOME[1] + (Math.floor(i / 2) * 24);
      while (!canStand('boss', x / 4.8, y / 2.7) && Math.abs(x - HOME[0]) > 4) x -= side * 4;
      mobs.push({ id: nextAdd++, add: true, zone, type: spec.types[i % spec.types.length], x: x / 4.8, y: y / 2.7,
        hp: spec.hp, maxHp: spec.hp, xp: spec.xp, gold: spec.gold, downAt: 0, facing: -side, state: 'chase', attackedAt: now, windup: null });
    }
    return true;
  }
  // 잡몹: 가장 가까운 사람을 쫓아가 작은 예고 뒤에 때린다
  function moveAdds(now, dt, alive) {
    const spec = rage.adds;
    for (let i = mobs.length - 1; i > 0; i--) {
      const m = mobs[i];
      if (m.hp <= 0) { if (now - m.downAt >= 900) mobs.splice(i, 1); continue; }
      const [x, y] = px(m), gapTo = p => Math.hypot(px(p)[0] - x, px(p)[1] - y);
      if (m.windup) {
        if (now - m.windup.at < m.windup.duration) continue;
        for (const p of alive) if (gapTo(p) <= m.windup.radius) {
          if (now < (p.invulnUntil ?? 0)) battle.dodged(p, now); else battle.damagePlayer(p, spec.damage, now, m.id);
        }
        Object.assign(m, { windup: null, attackSeq: (m.attackSeq ?? 0) + 1, struckAt: now });
        continue;
      }
      const target = forcedTarget(m, alive, now) ?? alive.reduce((best, p) => !best || gapTo(p) < gapTo(best) ? p : best, null);
      if (!target) continue;
      const [tx, ty] = px(target), dist = gapTo(target);
      if (dist > spec.reach - 6) {
        const go = Math.min(spec.speed * dt * (now < (m.slowUntil ?? 0) ? m.slow : 1), dist - (spec.reach - 6));
        const sx = (tx - x) / dist * go, sy = (ty - y) / dist * go;
        const next = [[x + sx, y + sy], [x + sx, y], [x, y + sy]].find(([a, b]) => (a !== x || b !== y) && canStand('boss', a / 4.8, b / 2.7));
        if (next) Object.assign(m, { x: next[0] / 4.8, y: next[1] / 2.7, facing: sx < 0 ? -1 : 1 });
      } else if (now - m.attackedAt >= spec.everyMs) {
        m.attackedAt = now;
        m.windup = { at: now, duration: spec.windupMs, shape: 'circle', radius: spec.reach, ux: m.facing, uy: 0 };
      }
    }
  }
  function finish(now) {
    plan = null;
    patternAt = now + quick(config.patternDelayMs);
    enter('recover', now);
  }

  // 시간 진행. 넉백으로 위치가 바뀐 플레이어를 돌려준다(저장용).
  function step(now, players = []) {
    const moved = new Set();
    const dt = last === null ? 0 : Math.min(100, Math.max(0, now - last));
    last = Math.max(last ?? now, now);
    const present = players.filter(p => p.zone === zone && (p.seen === undefined || now - p.seen <= config.targetTimeoutMs));
    const alive = present.filter(p => !battle.isDown(p.id));
    for (const id of threat.keys()) if (!alive.some(p => p.id === id)) threat.delete(id);

    if (state === 'dead') {
      if (now - since >= config.respawnMs) reset(now);
      return [...moved];
    }
    if (now < haltUntil) return [...moved];   // GM 시간 정지
    // 아레나에 살아 있는 사람이 없으면 처음부터
    if (!alive.length) {
      emptySince ??= now;
      if ((engaged || mob.hp < mob.maxHp) && now - emptySince >= config.resetMs) reset(now);
      if (!engaged) return [...moved];
    } else emptySince = null;
    scale(present.length);
    moveAdds(now, dt, alive);
    // 소환: 첫 번째는 광폭화 직후, 다음은 체력 기준
    if (enraged && state !== 'roar' && waves < rage.adds.waves.length && (waves === 0 || mob.hp <= mob.maxHp * rage.adds.waves[waves])) { waves++; summon(now); }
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
      const go = Math.min(config.speed * tempo() * dt * (now < (mob.slowUntil ?? 0) ? mob.slow : 1), dist - config.stopRange);
      const sx = (tx - bx) / dist * go, sy = (ty - by) / dist * go;
      const next = [[bx + sx, by + sy], [bx + sx, by], [bx, by + sy]].find(([x, y]) => (x !== bx || y !== by) && !crashAt(x, y, config));
      if (next) { place(...next); if (Math.abs(sx) > 0.01) flip = sx < 0; if (state !== 'walk') enter('walk', now); }
    } else if (state === 'charge_windup') {
      if (t >= quick(config.charge.windupMs)) enter('charge', now);
    } else if (state === 'charge') {
      const goal = Math.min(plan.length, t * chargeSpeed());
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
        if (plan.crash) { plan = { name: 'charge', crash: plan.crash }; patternAt = now + config.groggyMs + quick(config.patternDelayMs); enter('groggy', now); }
        else finish(now);
      }
    } else if (state === 'groggy') {
      if (t >= config.groggyMs) finish(now);
    } else if (state === 'flop_windup') {
      mob.airborne = t >= quick(config.flop.crouchMs);
      if (t >= quick(config.flop.windupMs)) { slam(config.flop, alive, now, moved); enter('flop_impact', now); }
    } else if (state === 'flop_impact') {
      if (t >= config.flop.impactMs) finish(now);
    } else if (state === 'roar') {
      if (t >= rage.roarMs) enter('idle', now);
    } else if (state === 'leap_windup') {
      mob.airborne = t >= rage.leap.crouchMs;
      if (t >= rage.leap.windupMs) { slam(rage.leap, alive, now, moved); enter('leap_impact', now); }
    } else if (state === 'leap_impact') {
      if (t >= rage.leap.impactMs) {
        const next = plan.n < rage.leap.count && chooseTarget(alive.filter(p => !battle.isDown(p.id)));
        if (next) startPattern('leap', next, now, plan.n + 1);   // 그 순간의 자리로 다시 뛴다
        else finish(now);
      }
    } else if (state === 'spikes_windup') {
      if (t >= rage.spikes.windupMs) { burst(alive, now, moved); enter('spikes_impact', now); }
    } else if (state === 'spikes_impact') {
      if (t >= rage.spikes.impactMs) finish(now);
    } else if (state === 'recover') {
      if (t >= quick(config.recoverMs)) enter('idle', now);
    }
    return [...moved];
  }

  // 화면용. 체력 바와 예고선은 이 값만으로 그린다.
  function view(now) {
    const duration = { charge_windup: quick(config.charge.windupMs), groggy: config.groggyMs, flop_windup: quick(config.flop.windupMs), flop_impact: config.flop.impactMs, recover: quick(config.recoverMs), dead: config.respawnMs, roar: rage.roarMs, leap_windup: rage.leap.windupMs, leap_impact: rage.leap.impactMs, spikes_windup: rage.spikes.windupMs, spikes_impact: rage.spikes.impactMs }[state] ?? 0;
    return {
      id: BOSS_ID, name: BOSS_NAME, x: mob.x, y: mob.y, hp: mob.hp, maxHp: mob.maxHp, state, seq, t: now - since, duration, flip, engaged, enraged, target: targetId,
      plan: plan && plan.toX !== undefined ? { fromX: plan.fromX, fromY: plan.fromY, toX: plan.toX, toY: plan.toY, radius: { flop: config.flop.radius, leap: rage.leap.radius }[plan.name] ?? (plan.name === 'spikes' ? rage.spikes.halfWidth : config.charge.hitRadius), lines: plan.lines, crouchMs: plan.name === 'leap' ? rage.leap.crouchMs : quick(config.flop.crouchMs) } : null,
      crash: plan?.crash ?? null,
    };
  }
  // 다시 나올 시각(살아 있으면 0)과, 저장된 시각까지 쓰러진 상태로 두기
  const respawnAt = () => state === 'dead' ? since + config.respawnMs : 0;
  function sleep(until) { mob.hp = 0; mob.downAt = until - config.respawnMs; engaged = false; plan = null; enter('dead', until - config.respawnMs); }
  return { respawnAt, sleep, clearFor, lastClear: () => clear, mob, mobs, summon, step, view, reset };
}

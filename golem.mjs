// ZONE 6 보스 '심연의 골렘 로드'. 상태·위치·판정은 서버가 정하고 화면은 따라 그린다. 거리 px, 시간 ms.
// 상태: idle · walk · slam_windup · slam_impact · summon_windup · summon_impact · recover · roar(2페이즈 진입) · dead
// mobs 는 화산 유적의 공격 대상 배열(일반 몬스터 + 보스 + 소환수). 투사체가 같은 배열을 들고 있으므로 그 안에서 넣고 뺀다.
import { GOLEM, DODGE } from './balance.mjs';
import { forcedTarget } from './monster-ai.mjs';
import { altar } from './rooms.mjs';
import { knock } from './boss.mjs';

const { LAIR, inLair, isBlocked } = altar;
export const GOLEM_ID = 400;
export const GOLEM_NAME = '심연의 골렘 로드';
const HOME = [LAIR.x + 60, LAIR.y];
const px = o => [o.x * 4.8, o.y * 2.7];
const stuck = (x, y) => !inLair(x, y, 40) || [[0, 0], [20, 0], [-20, 0], [0, 6], [0, -12]].some(([dx, dy]) => isBlocked(x + dx, y + dy));

export function createGolem({ battle, rewards, mobs = [], config = GOLEM, onClear = () => {}, eligible = () => true, resist = () => 1, zone = 'altar' }) {
  const mob = { id: GOLEM_ID, boss: true, zone, gold: 0, radius: config.radius };
  mobs.push(mob);
  const rage = config.enrage, call = config.summon;
  const threat = new Map(), damagers = new Map(), burns = new Map();   // 화상: 캐릭터 id → { left, next }
  const orbs = [];
  let state = 'idle', since = 0, seq = 0, targetId = null, flip = true, plan = null, clear = null;
  let patternAt = 0, engaged = false, enraged = false, scaled = 1, emptySince = null, last = null;
  let nextAdd = GOLEM_ID + 1, turns = 0, nextOrb = 1, slams = 0;
  const core = config.core;
  const tempo = () => enraged ? rage.tempo : 1;
  const quick = ms => Math.round(ms / tempo());
  const place = (x, y) => Object.assign(mob, { x: x / 4.8, y: y / 2.7 });
  const enter = (next, now) => { state = next; since = now; seq++; };
  let haltUntil = 0;   // GM 시간 정지가 끝나는 시각
  const liveAdds = () => mobs.filter(m => m.add && m.hp > 0);
  function dropAdds() { for (let i = mobs.length - 1; i >= 0; i--) if (mobs[i].add) mobs.splice(i, 1); }
  function reset(now) {
    place(...HOME); mob.hp = mob.maxHp = config.hp;
    Object.assign(mob, { downAt: 0, slowUntil: 0, tauntUntil: 0 });
    threat.clear(); damagers.clear(); burns.clear(); orbs.length = 0; dropAdds();
    engaged = false; enraged = false; turns = 0; slams = 0; scaled = 1; targetId = null; plan = null; emptySince = null; haltUntil = 0;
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
  mob.receive = ({ by, amount, now }) => {
    if (mob.hp <= 0) return { damage: 0, killed: false };
    const damage = Math.min(mob.hp, state === 'core' ? Math.round(amount * core.multiplier) : amount);
    if (!(damage > 0)) return { damage: 0, killed: false };
    mob.hp -= damage;
    threat.set(by, (threat.get(by) ?? 0) + damage * (battle.threatOf?.(by) ?? 1));   // 위협도만 직업 배율
    damagers.set(by, (damagers.get(by) ?? 0) + damage);
    emptySince = null;   // 맞고 있는 동안에는 초기화하지 않는다(GM 투명 상태 포함)
    if (!engaged) { engaged = true; patternAt = now + config.firstDelayMs; }
    if (!enraged && mob.hp > 0 && mob.hp <= mob.maxHp * rage.at) {
      enraged = true; plan = null; slams = 0; patternAt = now + rage.roarMs + 500;
      enter('roar', now);
    }
    if (mob.hp === 0) {
      mob.downAt = now; plan = null; targetId = null; orbs.length = 0; burns.clear();
      enter('dead', now);
      dropAdds();
      for (const id of damagers.keys()) if (!eligible(id)) damagers.delete(id);
      for (const id of damagers.keys()) rewards.transact(() => { rewards.grant({ characterId: id, ...config.reward, hunt: true }); onClear(id); });
      clear = { at: now, damage: new Map(damagers), total: [...damagers.values()].reduce((a, b) => a + b, 0) };
    }
    return { damage, killed: mob.hp === 0 };
  };
  const clearFor = (id, now) => clear && now - clear.at < 6000 && clear.damage.has(id)
    ? { seq: clear.at, name: GOLEM_NAME, count: clear.damage.size, share: Math.max(1, Math.round(100 * clear.damage.get(id) / clear.total)), ...config.reward } : null;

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
  // 슬램으로 시작하고, every 번째마다 군단을 부른다. 소환수가 상한에 가까우면 슬램만 한다.
  function nextPattern() {
    // 2페이즈: 슬램 every 번 뒤에는 핵 노출
    if (enraged && slams >= core.every) { slams = 0; return 'rune'; }
    const turn = turns++;
    return turn % call.every === 1 && liveAdds().length < call.cap ? 'summon' : 'slam';
  }
  function startPattern(name, target, now) {
    const [bx, by] = px(mob), [tx, ty] = px(target);
    if (tx !== bx) flip = tx < bx;
    if (name === 'rune') { plan = { name, fromX: bx, fromY: by, toX: bx, toY: by, radius: 0, target: target.id }; enter('rune_windup', now); return; }
    if (name === 'slam') {
      if (enraged) slams++;
      const len = Math.hypot(tx - bx, ty - by), go = Math.min(len, config.slam.reach);
      const toX = len < 1 ? bx : bx + (tx - bx) / len * go, toY = len < 1 ? by : by + (ty - by) / len * go;
      plan = { name, fromX: bx, fromY: by, toX, toY, radius: config.slam.radius };
    } else plan = { name, fromX: bx, fromY: by, toX: bx, toY: by, radius: 70 };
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
  function slam(alive, now, moved) {
    const spec = config.slam;
    const inside = (x, y) => Math.hypot(x - plan.toX, y - plan.toY) <= spec.radius;
    for (const p of alive) {
      const [x, y] = px(p), d = Math.hypot(x - plan.toX, y - plan.toY);
      if (!inside(x, y)) { if (escaped(p, now, inside)) battle.dodged(p, now); continue; }
      if (hurt(p, spec.damage, d < 1 ? 0 : (x - plan.toX) / d, d < 1 ? 1 : (y - plan.toY) / d, spec.knockback, now, moved) && !battle.isDown(p.id))
        burns.set(p.id, { left: config.burn.ticks, next: now + config.burn.tickMs });
    }
  }
  // 보스에서 곧게 뻗는 용암 균열 3줄. 가운데 줄은 예고를 시작할 때의 대상 쪽
  function aimCracks(target) {
    const [bx, by] = px(mob), [tx, ty] = target ? px(target) : [bx - 1, by];
    const aim = Math.atan2(ty - by, tx - bx);
    flip = Math.cos(aim) < 0;
    plan = { name: 'crack', fromX: bx, fromY: by, toX: bx, toY: by, radius: core.width / 2,
      lines: [-core.spreadDeg, 0, core.spreadDeg].map(deg => { const a = aim + deg * Math.PI / 180; return { ux: Math.cos(a), uy: Math.sin(a), toX: bx + Math.cos(a) * core.length, toY: by + Math.sin(a) * core.length }; }) };
  }
  function onCrack(x, y) {
    for (const l of plan.lines) {
      const along = (x - plan.fromX) * l.ux + (y - plan.fromY) * l.uy;
      if (along >= 0 && along <= core.length && Math.abs((x - plan.fromX) * l.uy - (y - plan.fromY) * l.ux) <= core.width / 2) return true;
    }
    return false;
  }
  function crack(alive, now, moved) {
    for (const p of alive) {
      const [x, y] = px(p);
      if (!onCrack(x, y)) { if (escaped(p, now, onCrack)) battle.dodged(p, now); continue; }
      if (hurt(p, core.damage, 0, 0, 0, now, moved) && !battle.isDown(p.id))
        burns.set(p.id, { left: config.burn.ticks, next: now + config.burn.tickMs });
    }
  }
  function tickBurn(now, alive) {
    for (const [id, burn] of burns) {
      const p = alive.find(a => a.id === id);
      if (!p || battle.isDown(id)) { burns.delete(id); continue; }
      if (now < burn.next) continue;
      battle.damagePlayer(p, Math.round(config.burn.damage * resist(id)), now);
      burn.next += config.burn.tickMs;
      if (--burn.left <= 0) burns.delete(id);
    }
  }
  // 살아 있는 소환수가 cap 을 넘지 않게 모자란 만큼만 부른다. 부른 수를 돌려준다.
  function summon(now = last ?? 0) {
    const room = Math.max(0, Math.min(call.count, call.cap - liveAdds().length));
    const [bx, by] = px(mob);
    for (let i = 0; i < room; i++) {
      const id = nextAdd++, type = call.types[id % call.types.length], side = i % 2 ? 1 : -1;
      const spot = [[bx - 30, by + side * 80], [bx + 30, by + side * 80], [bx - 70, by + side * 40], [bx, by + side * 50]].find(([x, y]) => !stuck(x, y)) ?? [LAIR.x, LAIR.y];
      const own = call.stats[type];
      mobs.push({ id, add: true, zone, type, x: spot[0] / 4.8, y: spot[1] / 2.7, hp: own.hp, maxHp: own.hp, xp: own.xp, gold: own.gold,
        damage: own.damage, speed: own.speed, downAt: 0, facing: -1, state: 'chase', attackedAt: now, windup: null });
    }
    return room;
  }
  // 2페이즈 소환수를 잡은 사람에게 회복 구슬과 마정석
  function orb(m, now) {
    m.orbed = true;
    if (!enraged || mob.hp <= 0 || m.killedBy === undefined) return;
    const heal = battle.heal(m.killedBy, Math.round(battle.view(m.killedBy, now).maxHp * rage.orb.heal));
    rewards.transact(() => rewards.grant({ characterId: m.killedBy, xp: 0, gold: 0, shards: rage.orb.shards }));
    orbs.push({ seq: now * 100 + (nextOrb++ % 100), at: now, by: m.killedBy, x: m.x, y: m.y, heal, shards: rage.orb.shards });
  }
  function moveAdds(now, dt, alive) {
    for (let i = orbs.length - 1; i >= 0; i--) if (now - orbs[i].at > 1500) orbs.splice(i, 1);
    for (let i = mobs.length - 1; i >= 0; i--) {
      const m = mobs[i];
      if (!m.add) continue;
      if (m.hp <= 0) { if (!m.orbed) orb(m, now); if (now - m.downAt >= 900) mobs.splice(i, 1); continue; }
      const [x, y] = px(m);
      if (now < (m.stunUntil ?? 0)) continue;
      if (m.windup) {
        if (now - m.windup.at < m.windup.duration) continue;
        for (const p of alive) if (gapTo(p, [x, y]) <= m.windup.radius) {
          if (now < (p.invulnUntil ?? 0)) battle.dodged(p, now); else battle.damagePlayer(p, m.damage, now, m.id);
        }
        Object.assign(m, { windup: null, attackSeq: (m.attackSeq ?? 0) + 1, struckAt: now });
        continue;
      }
      const target = forcedTarget(m, alive, now) ?? alive.reduce((best, p) => !best || gapTo(p, [x, y]) < gapTo(best, [x, y]) ? p : best, null);
      if (!target) continue;
      const [tx, ty] = px(target), dist = gapTo(target, [x, y]);
      if (dist > call.reach - 6) {
        const go = Math.min(m.speed * dt * (now < (m.slowUntil ?? 0) ? m.slow : 1), dist - (call.reach - 6));
        const sx = (tx - x) / dist * go, sy = (ty - y) / dist * go;
        const next = [[x + sx, y + sy], [x + sx, y], [x, y + sy]].find(([a, b]) => (a !== x || b !== y) && !isBlocked(a, b));
        if (next) Object.assign(m, { x: next[0] / 4.8, y: next[1] / 2.7, facing: sx < 0 ? -1 : 1 });
      } else if (now - m.attackedAt >= call.everyMs) {
        m.attackedAt = now;
        m.windup = { at: now, duration: call.windupMsAdd, shape: 'circle', radius: call.reach, ux: m.facing, uy: 0 };
      }
    }
  }
  function finish(now) { plan = null; patternAt = now + quick(config.patternDelayMs); enter('recover', now); }

  // 시간 진행. 넉백으로 위치가 바뀐 플레이어를 돌려준다(저장용).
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
    tickBurn(now, here.filter(p => !battle.isDown(p.id)));
    if (!alive.length) {
      emptySince ??= now;
      if ((engaged || mob.hp < mob.maxHp) && now - emptySince >= config.resetMs) reset(now);
      if (!engaged) return [...moved];
    } else emptySince = null;
    scale(present.filter(p => damagers.has(p.id) || inLair(...px(p))).length);
    moveAdds(now, dt, alive);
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
    } else if (state === 'slam_windup') {
      if (t >= quick(config.slam.windupMs)) { slam(alive, now, moved); enter('slam_impact', now); }
    } else if (state === 'summon_windup') {
      if (t >= quick(call.windupMs)) { summon(now); enter('summon_impact', now); }
    } else if (state === 'rune_windup') {
      if (t >= core.runeMs) { aimCracks(alive.find(p => p.id === plan.target) ?? chooseTarget(alive)); enter('crack_windup', now); }
    } else if (state === 'crack_windup') {
      if (t >= core.crackMs) { crack(alive, now, moved); enter('crack_impact', now); }
    } else if (state === 'crack_impact') {
      if (t >= core.impactMs) { plan = null; enter('core', now); }
    } else if (state === 'core') {
      // 핵이 열린 동안: 패턴 없이 천천히 걸어온다
      const target = chooseTarget(alive);
      if (target) {
        const [bx, by] = px(mob), [tx, ty] = px(target), dist = Math.hypot(tx - bx, ty - by);
        if (tx !== bx) flip = tx < bx;
        if (dist > config.stopRange) {
          const go = Math.min(config.speed * core.walk * dt * (now < (mob.slowUntil ?? 0) ? mob.slow : 1), dist - config.stopRange);
          const sx = (tx - bx) / dist * go, sy = (ty - by) / dist * go;
          const next = [[bx + sx, by + sy], [bx + sx, by], [bx, by + sy]].find(([x, y]) => (x !== bx || y !== by) && !stuck(x, y));
          if (next) place(...next);
        }
      }
      if (t >= core.openMs) finish(now);
    } else if (state === 'slam_impact') {
      if (t >= config.slam.impactMs) finish(now);
    } else if (state === 'summon_impact') {
      if (t >= call.impactMs) finish(now);
    } else if (state === 'roar') {
      if (t >= rage.roarMs) enter('idle', now);
    } else if (state === 'recover') {
      if (t >= quick(config.recoverMs)) enter('idle', now);
    }
    return [...moved];
  }

  function view(now) {
    const duration = { slam_windup: quick(config.slam.windupMs), slam_impact: config.slam.impactMs, summon_windup: quick(call.windupMs), summon_impact: call.impactMs, rune_windup: core.runeMs, crack_windup: core.crackMs, crack_impact: core.impactMs, core: core.openMs, recover: quick(config.recoverMs), roar: rage.roarMs, dead: config.respawnMs }[state] ?? 0;
    return {
      kind: 'golem', id: GOLEM_ID, name: GOLEM_NAME, x: mob.x, y: mob.y, hp: mob.hp, maxHp: mob.maxHp, state, seq, t: now - since, duration, flip, engaged, enraged, target: targetId,
      plan: plan && { fromX: plan.fromX, fromY: plan.fromY, toX: plan.toX, toY: plan.toY, radius: plan.radius, ...(plan.lines && { lines: plan.lines }) },
      burning: [...burns.keys()], adds: liveAdds().length, orbs: orbs.map(({ at, ...o }) => o),
    };
  }
  // 다시 나올 시각(살아 있으면 0)과, 저장된 시각까지 쓰러진 상태로 두기
  const respawnAt = () => state === 'dead' ? since + config.respawnMs : 0;
  function sleep(until) { mob.hp = 0; mob.downAt = until - config.respawnMs; engaged = false; plan = null; enter('dead', until - config.respawnMs); }
  const cure = id => { burns.delete(id); };
  const ailing = id => burns.has(id);
  // 화면의 남은 시간 표시용
  const ailMs = (id, now) => { const a = burns.get(id); return a ? Math.max(0, a.next - now) + (a.left - 1) * config.burn.tickMs : 0; };
  return { cure, ailing, ailMs, respawnAt, sleep, clearFor, lastClear: () => clear, mob, mobs, summon, step, view, reset };
}

// 보스 '태양신 아누비스'. 상태·위치·판정은 서버가 정하고 화면은 따라 그린다. 거리 px, 시간 ms.
// 모든 공격은 marks(예고 도형)로 만들고 때가 되면 한 곳에서 판정한다.
import { ANUBIS } from './balance.mjs';
import { forcedTarget } from './monster-ai.mjs';
import { anubis as TEMPLE } from './desert-terrain.mjs';

const { LAIR, PLATES, PLATE_R } = TEMPLE;
export const ANUBIS_ID = 600;
export const ANUBIS_NAME = '태양신 아누비스';
const HOME = [LAIR.x + 80, LAIR.y];
const px = o => [o.x * 4.8, o.y * 2.7];
const inLair = (x, y, margin = 0) => ((x - LAIR.x) / (LAIR.rx - margin)) ** 2 + ((y - LAIR.y) / (LAIR.ry - margin)) ** 2 <= 1;

export function createAnubis({ battle, rewards, mobs = [], config = ANUBIS, onClear = () => {}, eligible = () => true, random = Math.random, zone = 'anubis' }) {
  const mob = { id: ANUBIS_ID, boss: true, zone, gold: 0, radius: config.radius, type: 'anubis' };
  mobs.push(mob);
  const threat = new Map(), damagers = new Map();
  let marks = [], state = 'idle', since = 0, seq = 0, targetId = null, flip = false, pattern = null, clear = null, nextMark = 1;
  let patternAt = 0, turn = 0, engaged = false, scaled = config.partyBase, emptySince = null, last = null;
  let barrier = false, phase = 0, holdSince = null, stormTick = 0, combo = 0;
  const place = (x, y) => Object.assign(mob, { x: x / 4.8, y: y / 2.7 });
  const enter = (next, now) => { state = next; since = now; seq++; };
  let haltUntil = 0;   // GM 시간 정지가 끝나는 시각
  // 핵심 패턴(태양 광선·모래폭풍) 시전 중에도 무적
  const casting = () => state === 'beam' || state === 'storm';
  const invincible = () => barrier || casting();

  function reset(now) {
    place(...HOME); mob.hp = mob.maxHp = config.hp;
    Object.assign(mob, { downAt: 0, slowUntil: 0, tauntUntil: 0, groggyUntil: 0 });
    threat.clear(); damagers.clear(); marks = [];
    engaged = false; turn = 0; scaled = config.partyBase; targetId = null; pattern = null; emptySince = null; barrier = false; phase = 0; holdSince = null; haltUntil = 0;
    enter('idle', now);
  }
  reset(0);
  // GM 스킬: 시간 정지(패턴 취소 후 until 까지 아무것도 하지 않음)·강제 그로기
  function halt(until, now, next) {
    if (mob.hp <= 0) return;
    marks = []; pattern = null; enter(next, now); haltUntil = Math.max(haltUntil, until); patternAt = haltUntil + config.patternDelayMs;
  }
  mob.stasis = (until, now) => halt(until, now, barrier ? 'barrier' : 'recover');
  mob.stagger = (ms, now) => { if (mob.hp <= 0) return; if (barrier) return halt(now + ms, now, 'barrier'); marks = []; pattern = null; enter('stun', now); };
  mob.receive = ({ by, amount, now, pierce }) => {
    if (mob.hp <= 0 || (invincible() && !pierce)) return { damage: 0, killed: false };
    let damage = Math.max(0, amount);
    if (state === 'stun') damage = Math.round(damage * config.stunTaken);
    // 무적 구간을 건너뛰지 못하게 문턱에서 멈춘다
    const floor = phase < config.barrierAt.length ? Math.ceil(mob.maxHp * config.barrierAt[phase]) : 0;
    damage = Math.min(damage, pierce ? mob.hp : mob.hp - floor);   // GM 고정 피해는 문턱·보호막을 무시
    if (!(damage > 0)) return { damage: 0, killed: false };
    mob.hp -= damage;
    threat.set(by, (threat.get(by) ?? 0) + damage * (battle.threatOf?.(by) ?? 1));
    damagers.set(by, (damagers.get(by) ?? 0) + damage);
    emptySince = null;   // 맞고 있는 동안에는 초기화하지 않는다(GM 투명 상태 포함)
    if (!engaged) { engaged = true; patternAt = now + config.firstDelayMs; }
    if (floor && mob.hp <= floor && mob.hp > 0) {
      phase++; barrier = true; marks = []; pattern = null; holdSince = null; patternAt = now + config.patternDelayMs; enter('barrier', now);
    }
    if (mob.hp === 0) {
      mob.downAt = now; marks = []; pattern = null; targetId = null; barrier = false;
      enter('dead', now);
      for (const id of damagers.keys()) if (!eligible(id)) damagers.delete(id);
      for (const id of damagers.keys()) rewards.transact(() => { rewards.grant({ characterId: id, ...config.reward, hunt: true }); onClear(id); });
      clear = { at: now, damage: new Map(damagers), total: [...damagers.values()].reduce((a, b) => a + b, 0) };
    }
    return { damage, killed: mob.hp === 0 };
  };
  const clearFor = (id, now) => clear && now - clear.at < 6000 && clear.damage.has(id)
    ? { seq: clear.at, name: ANUBIS_NAME, count: clear.damage.size, share: Math.max(1, Math.round(100 * clear.damage.get(id) / clear.total)), ...config.reward } : null;

  const mark = (now, spec, shape) => marks.push({ id: nextMark++, at: now, hitAt: now + spec.windupMs, damage: spec.damage ?? 0, knockback: spec.knockback ?? 0, radius: spec.radius, ...shape });
  const toward = (from, to) => { const dx = to[0] - from[0], dy = to[1] - from[1], len = Math.hypot(dx, dy) || 1; return { ux: dx / len, uy: dy / len }; };
  function startPattern(name, target, alive, now) {
    const at = px(mob), aimAt = px(target);
    if (aimAt[0] !== at[0]) flip = aimAt[0] < at[0];
    pattern = name;
    const from = { x: at[0], y: at[1] };
    if (name === 'melee') { combo = 0; mark(now, config.melee[0], { shape: 'cone', ...from, ...toward(at, aimAt), halfAngle: config.melee[0].halfAngle }); }
    else if (name === 'wave') mark(now, config.wave, { shape: 'cone', ...from, ...toward(at, aimAt), halfAngle: config.wave.halfAngle, look: 'sand' });
    else if (name === 'thrust') mark(now, config.thrust, { shape: 'line', ...from, ...toward(at, aimAt), halfWidth: config.thrust.halfWidth });
    else if (name === 'summon') {
      for (const p of alive) { const [x, y] = px(p); mark(now, config.summon, { shape: 'circle', x, y }); }
      for (let i = 0; i < config.summon.extra; i++) {
        const a = random() * Math.PI * 2, d = Math.sqrt(random()) * 0.75;
        mark(now, config.summon, { shape: 'circle', x: LAIR.x + Math.cos(a) * LAIR.rx * d, y: LAIR.y + Math.sin(a) * LAIR.ry * d });
      }
    } else if (name === 'beam') {
      for (const p of alive) { const [x, y] = px(p); mark(now, config.beam, { shape: 'circle', x, y, follow: p.id, lockAt: now + config.beam.followMs, look: 'beam' }); }
    } else if (name === 'roar') mark(now, config.roar, { shape: 'circle', ...from });
    else if (name === 'brand') {
      const p = alive[Math.floor(random() * alive.length)], [x, y] = px(p);
      mark(now, config.brand, { shape: 'circle', x, y, follow: p.id, lockAt: Infinity, brand: p.id, look: 'brand' });
    }
    enter(name, now);
  }
  function finish(now) { pattern = null; patternAt = now + config.patternDelayMs; enter(barrier ? 'barrier' : 'recover', now); }

  const inside = (m, p) => {
    const [x, y] = px(p), dx = x - m.x, dy = y - m.y, d = Math.hypot(dx, dy);
    if (m.shape === 'circle') return d <= m.radius;
    const along = dx * m.ux + dy * m.uy;
    if (m.shape === 'line') return along >= 0 && along <= m.radius && Math.abs(dx * m.uy - dy * m.ux) <= m.halfWidth;
    return d <= m.radius && (d <= 12 || along >= d * Math.cos(m.halfAngle * Math.PI / 180));
  };
  const safe = (p, now) => now < (p.invulnUntil ?? 0) || now < (p.coopUntil ?? 0);
  function push(p, x, y, distance, moved) {
    const u = toward([x, y], px(p));
    Object.assign(p, TEMPLE.move(p.x, p.y, u.ux * distance / 4.8, u.uy * distance / 2.7));
    moved.add(p);
  }
  // 낙인: 협동 기술의 무적·보호막이 있거나, 곁의 파티원이 함께 맞으면 산다
  function detonate(m, alive, now) {
    const p = alive.find(a => a.id === m.brand);
    if (!p) return;
    if (safe(p, now) || battle.shield?.(p.id, now)) { battle.dodged(p, now); return; }
    const helpers = alive.filter(a => a !== p && inside(m, a));
    const ratio = helpers.length ? config.brand.shareRatio : config.brand.ratio;
    for (const t of [p, ...helpers]) battle.damagePlayer(t, Math.ceil(battle.view(t.id, now).maxHp * ratio), now, mob.id);
  }
  function resolve(alive, now, moved) {
    for (let i = marks.length - 1; i >= 0; i--) {
      const m = marks[i];
      if (m.follow && now < m.lockAt) { const p = alive.find(a => a.id === m.follow); if (p) [m.x, m.y] = px(p); }
      if (now < m.hitAt) continue;
      marks.splice(i, 1);
      if (m.brand) { detonate(m, alive, now); continue; }
      for (const p of alive) {
        if (!inside(m, p)) continue;
        if (safe(p, now)) { battle.dodged(p, now); continue; }
        battle.damagePlayer(p, m.damage, now, mob.id);
        if (m.knockback && !battle.isDown(p.id)) push(p, m.x, m.y, m.knockback, moved);
      }
    }
  }
  // 발판: 서로 다른 발판에 서로 다른 사람이 함께 올라가 있는 수
  function platesHeld(alive) {
    const used = new Set();
    let held = 0;
    for (const [, x, y] of PLATES) {
      const p = alive.find(a => !used.has(a.id) && Math.hypot(px(a)[0] - x, (px(a)[1] - y) * 1.6) <= PLATE_R);
      if (p) { used.add(p.id); held++; }
    }
    return held;
  }
  function chooseTarget(alive) {
    const forced = forcedTarget(mob, alive, last);
    if (forced) { targetId = forced.id; return forced; }
    let best = null, score = -1;
    for (const p of alive) { const s = threat.get(p.id) ?? 0; if (s > score) { best = p; score = s; } }
    targetId = best?.id ?? null;
    return best;
  }
  function scale(count) {
    if (count <= scaled) return;
    const extra = (count - scaled) * config.hpPerExtraPlayer;
    scaled = count; mob.maxHp += extra; mob.hp += extra;
  }

  function step(now, players = []) {
    const moved = new Set();
    const dt = last === null ? 0 : Math.min(100, Math.max(0, now - last));
    last = Math.max(last ?? now, now);
    const here = players.filter(p => p.zone === zone && (p.seen === undefined || now - p.seen <= config.targetTimeoutMs));
    const present = here.filter(p => inLair(...px(p), -60));
    const alive = present.filter(p => !battle.isDown(p.id));
    if (state === 'dead') { if (now - since >= config.respawnMs) reset(now); return [...moved]; }
    if (now < haltUntil) return [...moved];   // GM 시간 정지
    if (!alive.length) {
      marks = []; emptySince ??= now;
      if ((engaged || mob.hp < mob.maxHp) && now - emptySince >= config.resetMs) reset(now);
      return [...moved];
    }
    emptySince = null;
    scale(present.length);
    if (!engaged) {
      const [bx, by] = px(mob);
      if (!alive.some(p => Math.hypot(px(p)[0] - bx, px(p)[1] - by) <= config.aggroRange)) return [...moved];
      engaged = true; patternAt = now + config.firstDelayMs;
    }
    resolve(alive, now, moved);
    if (barrier) {
      if (platesHeld(alive) >= config.plateNeed) {
        holdSince ??= now;
        if (now - holdSince >= config.plateHoldMs) { barrier = false; holdSince = null; marks = []; pattern = null; enter('stun', now); return [...moved]; }
      } else holdSince = null;
    }

    const t = now - since;
    if (state === 'idle' || state === 'walk' || state === 'barrier') {
      const target = chooseTarget(alive);
      if (!target) return [...moved];
      if (now >= patternAt) {
        const list = barrier ? config.barrierOrder : config.order;
        startPattern(list[turn++ % list.length], target, alive, now);
        return [...moved];
      }
      if (barrier) return [...moved];
      const [bx, by] = px(mob), [tx, ty] = px(target), dist = Math.hypot(tx - bx, ty - by);
      if (tx !== bx) flip = tx < bx;
      if (dist <= config.stopRange) { if (state !== 'idle') enter('idle', now); return [...moved]; }
      const go = Math.min(config.speed * dt, dist - config.stopRange), x = bx + (tx - bx) / dist * go, y = by + (ty - by) / dist * go;
      if (inLair(x, y, 24) && !TEMPLE.isBlocked(x, y)) { place(x, y); if (state !== 'walk') enter('walk', now); }
      else if (state !== 'idle') enter('idle', now);
    } else if (state === 'melee') {
      if (!marks.length) {
        if (++combo >= config.melee.length) finish(now);
        else {
          const spec = config.melee[combo], target = chooseTarget(alive), at = px(mob);
          if (px(target)[0] !== at[0]) flip = px(target)[0] < at[0];
          mark(now, spec, { shape: 'cone', x: at[0], y: at[1], ...toward(at, px(target)), halfAngle: spec.halfAngle });
          seq++;
        }
      }
    } else if (state === 'teleport') {
      if (t >= config.teleport.windupMs) {
        const [bx, by] = px(mob);
        const far = [...alive].sort((a, b) => Math.hypot(px(b)[0] - bx, px(b)[1] - by) - Math.hypot(px(a)[0] - bx, px(a)[1] - by))[0];
        const [tx, ty] = px(far), side = tx > LAIR.x ? -60 : 60;
        const spot = [[tx + side, ty], [tx - side, ty], [LAIR.x, LAIR.y]].find(([x, y]) => inLair(x, y, 30) && !TEMPLE.isBlocked(x, y));
        place(...spot); finish(now);
      }
    } else if (state === 'storm') {
      if (t >= config.storm.windupMs && now - stormTick >= config.storm.tickMs) {
        stormTick = now;
        // 기둥 뒤에 숨으면 피한다
        for (const p of alive) {
          const [x, y] = px(p);
          if (TEMPLE.objects.some(o => o.sprite === 'pillar' && Math.hypot(x - o.x, y - o.y) <= 44) || safe(p, now)) continue;
          battle.damagePlayer(p, Math.ceil(battle.view(p.id, now).maxHp * config.storm.ratio), now, mob.id);
        }
      }
      if (t >= config.storm.windupMs + config.storm.stormMs) finish(now);
    } else if (state === 'stun') {
      if (t >= config.stunMs) { patternAt = now + config.patternDelayMs; enter('idle', now); }
    } else if (state === 'recover') {
      if (t >= config.recoverMs) enter('idle', now);
    } else if (!marks.length) finish(now);   // wave · thrust · summon · beam · roar · brand
    return [...moved];
  }
  function view(now) {
    return {
      kind: 'anubis', id: ANUBIS_ID, name: ANUBIS_NAME, x: mob.x, y: mob.y, hp: mob.hp, maxHp: mob.maxHp, state, seq, t: now - since, flip, engaged, target: targetId,
      invincible: state !== 'dead' && invincible(), barrier, combo,
      plates: barrier ? PLATES.map(([name, x, y]) => ({ name, x, y })) : [],
      marks: marks.map(m => ({ id: m.id, shape: m.shape, x: m.x, y: m.y, r: m.radius, ux: m.ux, uy: m.uy, halfAngle: m.halfAngle, halfWidth: m.halfWidth, look: m.look, p: Math.min(1, (now - m.at) / (m.hitAt - m.at)), left: Math.max(0, m.hitAt - now), ...(m.brand && { owner: m.brand }) })),
    };
  }
  const respawnAt = () => state === 'dead' ? since + config.respawnMs : 0;
  function sleep(until) { mob.hp = 0; mob.downAt = until - config.respawnMs; engaged = false; marks = []; enter('dead', until - config.respawnMs); }
  return { mob, mobs, step, view, reset, respawnAt, sleep, clearFor, lastClear: () => clear, platesHeld };
}
export { ANUBIS };

// 설원의 한기: 캐릭터별 0~3 게이지(정수 부분이 단계). 모닥불·음식 효과는 서버가 정한다.
import { COLD, TOUGH } from './balance.mjs';
import { nearFire as snowFire } from './snow-terrain.mjs';
import { nearFire as throneFire } from './throne-terrain.mjs';
import { baseZone } from './maps.mjs';

// 한기가 쌓이는 구역(설원과 빙결 거인의 얼음 왕좌)과 그곳의 모닥불
const FIRE_AT = { snow: snowFire, throne: throneFire };
const freezing = p => Object.hasOwn(FIRE_AT, baseZone(p.zone));
const warmed = p => freezing(p) && FIRE_AT[baseZone(p.zone)](p.x * 4.8, p.y * 2.7);

// 몬스터의 빙결(얼음 감옥 제외). 여러 마리에게 연달아 맞아도 전사는 계속 묶이지 않는다.
export function freeze(p, ms, now) {
  const tough = p.species === TOUGH.species;
  if (tough) {
    if (now < (p.freezeGuardUntil ?? 0)) return false;
    ms *= TOUGH.freeze;
    p.freezeGuardUntil = now + ms + TOUGH.immuneMs;
  }
  p.frozenUntil = Math.max(p.frozenUntil ?? 0, now + ms); p.charge = null; p.slide = null;
  return true;
}

// resist(id): 장비로 한기가 덜 쌓이는 비율(1 = 그대로)
export function createCold(db, { resist = () => 1 } = {}) {
  db?.exec('CREATE TABLE IF NOT EXISTS cold_guard (character_id TEXT PRIMARY KEY, immune_until INTEGER NOT NULL DEFAULT 0, half_until INTEGER NOT NULL DEFAULT 0)');
  const read = db?.prepare('SELECT immune_until AS immune, half_until AS half FROM cold_guard WHERE character_id=?');
  const write = db?.prepare('INSERT INTO cold_guard (character_id,immune_until,half_until) VALUES (?,?,?) ON CONFLICT(character_id) DO UPDATE SET immune_until=excluded.immune_until, half_until=excluded.half_until');
  const states = new Map(), guards = new Map();
  const state = id => states.get(id) ?? states.set(id, { chill: 0, at: null, dotAt: null }).get(id);
  const guard = id => guards.get(id) ?? guards.set(id, read?.get(id) ?? { immune: 0, half: 0 }).get(id);
  const stage = id => Math.min(COLD.max, Math.floor((states.get(id)?.chill ?? 0) + 1e-9));
  const clear = id => Object.assign(state(id), { chill: 0, dotAt: null });

  // 음식: ginger = 면역(지금 쌓인 한기도 녹는다), stew = 축적 절반
  function drink(id, kind, now) {
    const g = guard(id);
    if (kind === 'ginger') { g.immune = now + COLD.gingerMs; clear(id); }
    else g.half = now + COLD.stewMs;
    write?.run(id, g.immune, g.half);
  }
  // 몬스터에게 맞아 단계가 오른다
  function add(id, stacks, now) {
    if (now < guard(id).immune) return false;
    const s = state(id);
    s.chill = Math.min(COLD.max, s.chill + stacks * resist(id));
    return true;
  }
  // 눈보라처럼 시간에 따라 쌓이는 한기(스튜의 절반 효과를 받는다)
  function gust(id, stacks, now) { return add(id, stacks * (now < guard(id).half ? COLD.stewMult : 1), now); }
  // players: 접속 중인 사람. hurt(player, ratio): 3단계 도트 피해
  function step(now, players, { isDown = () => false, hurt = () => {} } = {}) {
    for (const p of players) {
      if (!freezing(p) && !states.has(p.id)) continue;
      const s = state(p.id), dt = s.at === null ? 0 : Math.max(0, Math.min(COLD.maxStepMs, now - s.at));
      s.at = Math.max(s.at ?? now, now);
      if (isDown(p.id)) { clear(p.id); continue; }
      const g = guard(p.id), warm = warmed(p);
      if (warm) s.chill = Math.max(0, s.chill - dt / COLD.fireThawMs);
      else if (!freezing(p)) s.chill = Math.max(0, s.chill - dt / COLD.outThawMs);
      else if (now >= g.immune) s.chill = Math.min(COLD.max, s.chill + dt / COLD.gainMs * (now < g.half ? COLD.stewMult : 1) * resist(p.id));
      if (freezing(p) && !warm && stage(p.id) >= COLD.max) {
        s.dotAt ??= now + COLD.dot.everyMs;
        if (now >= s.dotAt) { s.dotAt = now + COLD.dot.everyMs; hurt(p, COLD.dot.hpRatio); }
      } else s.dotAt = null;
    }
  }
  return {
    step, stage, add, gust, clear, drink,
    chill: id => states.get(id)?.chill ?? 0,
    speed: id => COLD.speed[stage(id)],
    cooldownMult: id => COLD.cooldown[stage(id)],
    dashMult: id => COLD.dash[stage(id)],
    view(p, now) {
      const g = guard(p.id), value = states.get(p.id)?.chill ?? 0;
      const immune = Math.max(0, g.immune - now), half = Math.max(0, g.half - now);
      if (!freezing(p) && !value && !immune && !half) return null;
      return { stage: stage(p.id), chill: Math.round(value * 100) / 100, warm: warmed(p), immune, half };
    },
  };
}

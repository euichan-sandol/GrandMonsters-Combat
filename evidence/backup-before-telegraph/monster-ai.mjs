// 몬스터 추적·복귀. state: idle(스폰에서 대기) → chase(추적) → return(복귀)
import { moveInField, isSolid } from './field-terrain.mjs';
import { findPath, clearLine } from './path.mjs';

export const toPx = o => [o.x * 4.8, o.y * 2.7];
export const gap = (a, b) => Math.hypot((a.x - b.x) * 4.8, (a.y - b.y) * 2.7);
const REPATH_MS = 400;

// 바위·나무 너머로는 때리지 못한다.
export const canReach = (mob, target, range) => gap(mob, target) <= range && clearLine(toPx(mob), toPx(target), isSolid);

export function resetMob(mob) {
  Object.assign(mob, { x: mob.homeX, y: mob.homeY, state: 'idle', targetId: null, path: null, pathAt: -Infinity, leashed: false, attackedAt: -Infinity, provokedUntil: -Infinity });
}

// goal 쪽으로 최대 budget px 이동. 길이 없으면 false.
function travel(mob, goal, budget, now) {
  if (clearLine(toPx(mob), goal)) mob.path = [goal];
  else if (now - mob.pathAt >= REPATH_MS || mob.path?.length === 0) { mob.path = findPath(toPx(mob), goal); mob.pathAt = now; }
  if (!mob.path) return false;
  while (budget > 1e-6 && mob.path.length) {
    const [x, y] = toPx(mob), [tx, ty] = mob.path[0], d = Math.hypot(tx - x, ty - y);
    if (d < 0.5) { mob.path.shift(); continue; }
    const step = Math.min(budget, d);
    const next = moveInField(mob.x, mob.y, (tx - x) / d * step / 4.8, (ty - y) / d * step / 2.7);
    // 자기 티어 밖으로는 나가지 않는다
    if (mob.minX !== undefined && (next.x * 4.8 < mob.minX || next.x * 4.8 > mob.maxX)) { mob.path = null; mob.leashed = true; return false; }
    if (Math.abs(next.x - mob.x) > 1e-4) mob.facing = next.x > mob.x ? 1 : -1;
    if (next.x === mob.x && next.y === mob.y) { mob.path = null; mob.pathAt = -Infinity; break; }
    mob.x = next.x; mob.y = next.y;
    budget -= step;
    if (step === d) mob.path.shift();
  }
  return true;
}

// targets: 지금 노릴 수 있는 플레이어(초원에 있고, 살아 있고, 접속 중)
export function moveMob(mob, targets, config, dt, now) {
  const home = { x: mob.homeX, y: mob.homeY };
  if (mob.minX !== undefined) targets = targets.filter(p => p.x * 4.8 >= mob.minX - 30 && p.x * 4.8 <= mob.maxX + 30);
  const speed = mob.speed ?? config.speed;
  let target = mob.leashed ? null : targets.find(p => p.id === mob.targetId);
  if (target && gap(mob, target) > config.deaggroRange && now >= mob.provokedUntil) target = null;
  if (gap(mob, home) > config.leashRange) { mob.leashed = true; target = null; }
  if (!target && !mob.leashed) {
    let best = config.aggroRange;
    for (const p of targets) { const d = gap(mob, p); if (d <= best) { target = p; best = d; } }
  }
  if (target) {
    if (mob.state !== 'chase' || mob.targetId !== target.id) Object.assign(mob, { path: null, pathAt: -Infinity });
    Object.assign(mob, { state: 'chase', targetId: target.id });
    if (canReach(mob, target, config.stopRange)) return;
    if (travel(mob, toPx(target), speed * dt, now)) return;
  }
  // 대상이 없거나 갈 길이 없으면 스폰으로
  if (mob.state === 'chase') Object.assign(mob, { state: 'return', targetId: null, path: null, pathAt: -Infinity });
  if (mob.state !== 'return') return;
  travel(mob, toPx(home), speed * dt, now);
  if (gap(mob, home) < 0.5) resetMob(mob);
}

// 몬스터 추적·복귀. state: idle(스폰에서 대기) → chase(추적) → return(복귀)
import { moveInField, isSolid } from './field-terrain.mjs';
import { findPath, clearLine, MAX_NODES } from './path.mjs';

// 구역 지형. 기본은 사냥터.
const FIELD = { move: moveInField, solid: isSolid, blocked: undefined };

export const toPx = o => [o.x * 4.8, o.y * 2.7];
export const gap = (a, b) => Math.hypot((a.x - b.x) * 4.8, (a.y - b.y) * 2.7);
const REPATH_MS = 400, PATH_STALE_MS = 2000, PATH_DRIFT = 16;
// 만들어 둔 길을 더 써도 되는가: 목표가 거의 그대로이고, 오래되지 않았고, 다음 점까지 안 막혔다
const keepPath = (mob, goal, now, ground) => mob.path?.length > 0 && !!mob.pathGoal && now - mob.pathMade < PATH_STALE_MS
  && Math.hypot(goal[0] - mob.pathGoal[0], goal[1] - mob.pathGoal[1]) < PATH_DRIFT && clearLine(toPx(mob), mob.path[0], ground.blocked);

// 도발(강제)이나 붙잡힘(전사가 때림)으로 정해진 표적. 그 사람이 목록에 없으면 null
export function forcedTarget(mob, targets, now) {
  const id = now < (mob.tauntUntil ?? 0) ? mob.tauntBy : now < (mob.holdUntil ?? 0) ? mob.holdBy : null;
  return id == null ? null : targets.find(p => p.id === id) ?? null;
}
// 바위·나무 너머로는 때리지 못한다.
export const canReach = (mob, target, range, ground = FIELD) => gap(mob, target) <= range && clearLine(toPx(mob), toPx(target), ground.solid);

export function resetMob(mob) {
  Object.assign(mob, { x: mob.homeX, y: mob.homeY, state: 'idle', targetId: null, path: null, pathAt: -Infinity, leashed: false, attackedAt: -Infinity, provokedUntil: -Infinity, windup: null });
}

// 예고 장판 안에 있는가. (ux,uy) 는 예고를 시작할 때 노린 방향.
export function inStrike(mob, target, { shape, ux, uy, radius, halfAngle, halfWidth }) {
  const dx = (target.x - mob.x) * 4.8, dy = (target.y - mob.y) * 2.7, d = Math.hypot(dx, dy);
  if (shape === 'circle' || d <= 10) return d <= radius;      // 몸이 겹치면 방향과 상관없이 맞는다
  const along = dx * ux + dy * uy;
  if (shape === 'line') return along >= 0 && along <= radius && Math.abs(dx * uy - dy * ux) <= halfWidth;
  return d <= radius && along >= d * Math.cos(halfAngle * Math.PI / 180);
}

// goal 쪽으로 최대 budget px 이동. 길이 없으면 false.
function travel(mob, goal, budget, now, ground) {
  if (clearLine(toPx(mob), goal, ground.blocked)) { mob.path = [goal]; mob.pathGoal = null; }
  else if (now - mob.pathAt >= REPATH_MS || mob.path?.length === 0) {
    if (!keepPath(mob, goal, now, ground)) { mob.path = findPath(toPx(mob), goal, ground.blocked, MAX_NODES); mob.pathGoal = goal; mob.pathMade = now; }
    mob.pathAt = now;
  }
  if (!mob.path) return false;
  while (budget > 1e-6 && mob.path.length) {
    const [x, y] = toPx(mob), [tx, ty] = mob.path[0], d = Math.hypot(tx - x, ty - y);
    if (d < 0.5) { mob.path.shift(); continue; }
    const step = Math.min(budget, d);
    const next = ground.move(mob.x, mob.y, (tx - x) / d * step / 4.8, (ty - y) / d * step / 2.7);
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
// around: 새로 덤빌 상대를 찾을 후보(근처만). 이번에 찾을 차례가 아니면 빈 목록.
export function moveMob(mob, targets, config, dt, now, ground = FIELD, around = () => targets) {
  const home = { x: mob.homeX, y: mob.homeY };
  if (mob.minX !== undefined) targets = targets.filter(p => p.x * 4.8 >= mob.minX - 30 && p.x * 4.8 <= mob.maxX + 30);
  const speed = (mob.state === 'chase' && config.chaseSpeed) || (mob.speed ?? config.speed);
  const forced = mob.leashed ? null : forcedTarget(mob, targets, now);
  let target = mob.leashed ? null : forced ?? targets.find(p => p.id === mob.targetId);
  if (!forced && target && gap(mob, target) > config.deaggroRange && now >= mob.provokedUntil) target = null;
  if (gap(mob, home) > config.leashRange) { mob.leashed = true; target = null; }
  if (!target && !mob.leashed) {
    let best = config.aggroRange;
    for (const p of around(config.aggroRange)) { if (mob.minX !== undefined && !targets.includes(p)) continue; const d = gap(mob, p); if (d <= best) { target = p; best = d; } }
  }
  if (target) {
    if (mob.state !== 'chase' || mob.targetId !== target.id) Object.assign(mob, { path: null, pathAt: -Infinity });
    // 새로 덤비는 순간을 알린다(화면의 '!')
    if (config.alert && mob.state !== 'chase') mob.alertAt = now;
    Object.assign(mob, { state: 'chase', targetId: target.id });
    if (canReach(mob, target, config.stopRange, ground)) return;
    if (travel(mob, toPx(target), speed * dt, now, ground)) return;
  }
  // 대상이 없거나 갈 길이 없으면 스폰으로
  if (mob.state === 'chase') Object.assign(mob, { state: 'return', targetId: null, path: null, pathAt: -Infinity });
  if (mob.state !== 'return') return;
  travel(mob, toPx(home), speed * dt, now, ground);
  if (gap(mob, home) < 0.5) resetMob(mob);
}

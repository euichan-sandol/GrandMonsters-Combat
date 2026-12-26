// 종족별 이동기. 쿨타임·도착 좌표·무적 시간은 서버가 정한다. 거리는 480x270 논리 px.
import { DASH, dashFor } from './balance.mjs';
import { canStand, exitFor } from './maps.mjs';
import { facingVector } from './combat.mjs';

// 돌진·구르기는 처음 막히는 곳 앞에서 멈추고, 텔레포트는 거리 안에서 설 수 있는 가장 먼 곳으로 간다.
export function destination(zone, x, y, ux, uy, { kind, distance }) {
  const at = d => [x + ux * d / 4.8, y + uy * d / 2.7];
  if (kind === 'blink') {
    for (let d = distance; d > 0; d--) if (canStand(zone, ...at(d))) return { x: at(d)[0], y: at(d)[1] };
    return { x, y };
  }
  let reached = 0;
  while (reached < distance && canStand(zone, ...at(reached + 1))) reached++;
  return { x: at(reached)[0], y: at(reached)[1] };
}

export function createMobility({ battle }) {
  // 캐릭터 id 별. 나갔다 들어와도 쿨타임이 남는다.
  const readyAt = new Map();
  let nextSeq = 1;
  const left = (id, now) => Math.max(0, (readyAt.get(id) ?? 0) - now);
  // player 를 직접 옮긴다. dx,dy 는 누르고 있는 방향(-1..1), 없으면 바라보는 방향.
  function use(player, { dx = 0, dy = 0, now }) {
    if (![dx, dy].every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1)) return { ok: false, reason: 'invalid' };
    if (battle.isDown(player.id)) return { ok: false, reason: 'down' };
    if (left(player.id, now) > 0) return { ok: false, reason: 'cooldown', cooldown: left(player.id, now) };
    const spec = dashFor(player.species);
    // 방향 입력은 화면 px 기준 단위 벡터로 바꾼다.
    let [ux, uy] = dx || dy ? [dx, dy] : facingVector(player.dir, player.flip);
    const length = Math.hypot(ux, uy);
    [ux, uy] = [ux / length, uy / length].map(v => Math.abs(v) < 1e-6 ? 0 : v);
    const from = { x: player.x, y: player.y };
    Object.assign(player, destination(player.zone, player.x, player.y, ux, uy, spec));
    const moved = Math.hypot((player.x - from.x) * 4.8, (player.y - from.y) * 2.7);
    const gate = exitFor(player.zone, player.x, player.y, ux, uy);
    if (gate) Object.assign(player, gate);
    if (ux) { player.facing = Math.sign(ux); player.flip = ux < 0; }
    readyAt.set(player.id, now + DASH.cooldownMs);
    if (spec.invulnMs) player.invulnUntil = now + spec.invulnMs;
    player.dash = { kind: spec.kind, seq: nextSeq++, at: now };
    return { ok: true, kind: spec.kind, moved, cooldown: DASH.cooldownMs };
  }
  return { use, left };
}

// 종족별 이동기. 쿨타임·도착 좌표·무적 시간은 서버가 정한다. 거리는 480x270 논리 px.
import { DASH, dashFor } from './balance.mjs';
import { canStand, passGate } from './maps.mjs';
import { facingVector } from './combat.mjs';

// 세 이동기 모두 처음 막히는 곳 앞에서 멈춘다(텔레포트도 벽·장애물을 넘지 않는다).
export function destination(zone, x, y, ux, uy, { distance }) {
  const at = d => [x + ux * d / 4.8, y + uy * d / 2.7];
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
  function use(player, { dx = 0, dy = 0, now, cooldownMult = 1, cooldownCut = 0 }) {
    if (![dx, dy].every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1)) return { ok: false, reason: 'invalid' };
    if (battle.isDown(player.id)) return { ok: false, reason: 'down' };
    if (left(player.id, now) > 0) return { ok: false, reason: 'cooldown', cooldown: left(player.id, now) };
    const spec = dashFor(player.species);
    // 방향 입력은 화면 px 기준 단위 벡터로 바꾼다.
    // 백스텝은 누르는 방향과 상관없이 바라보는 쪽의 반대로 뛰고, 몸은 앞을 본 채다
    const back = spec.kind === 'backstep' || spec.kind === 'slide';
    let [ux, uy] = back ? facingVector(player.dir, player.flip).map(v => -v) : dx || dy ? [dx, dy] : facingVector(player.dir, player.flip);
    const length = Math.hypot(ux, uy);
    [ux, uy] = [ux / length, uy / length].map(v => Math.abs(v) < 1e-6 ? 0 : v);
    const from = { x: player.x, y: player.y };
    Object.assign(player, destination(player.zone, player.x, player.y, ux, uy, spec));
    const moved = Math.hypot((player.x - from.x) * 4.8, (player.y - from.y) * 2.7);
    const gate = passGate(player, ux, uy);
    if (ux && !back) { player.facing = Math.sign(ux); player.flip = ux < 0; }
    const cooldown = Math.max(0, Math.round((DASH.cooldownMs - cooldownCut) * cooldownMult));
    readyAt.set(player.id, now + cooldown);
    if (spec.invulnMs) player.invulnUntil = now + spec.invulnMs;
    player.dash = { kind: spec.kind, seq: nextSeq++, at: now, from };
    return { ok: true, kind: spec.kind, moved, cooldown, ...(gate?.blocked && { blocked: gate.blocked }), ...(gate?.travel && { travel: true }), ...(gate?.abyss && { abyss: true }) };
  }
  // 2단계 돌진: 쿨타임·무적 없이 (ux,uy) 로 distance px. 벽과 구역 문 규칙은 이동기와 같다.
  function lunge(player, { ux, uy, distance, now }) {
    const from = { x: player.x, y: player.y };
    Object.assign(player, destination(player.zone, player.x, player.y, ux, uy, { distance }));
    const gate = passGate(player, ux, uy);
    if (ux) { player.facing = Math.sign(ux); player.flip = ux < 0; }
    player.dash = { kind: 'lunge', seq: nextSeq++, at: now, from };
    return gate;
  }
  return { use, lunge, left };
}

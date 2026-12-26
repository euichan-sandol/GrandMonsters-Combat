// 5직업 파티 협동 기술. 상태는 서버가 갖고 게임 진행(step)마다 움직인다. 화면은 look() 만 보고 그린다.
// 강제 이동(투척·돌진·밧줄·방울) 중인 사람은 조작을 받지 않는다(locked).
import { COOP } from './balance.mjs';

const px = (a, b) => Math.hypot((a.x - b.x) * 4.8, (a.y - b.y) * 2.7);
const FORCED = ['throw', 'ride', 'rope', 'bubble'];

export function createCoop({ party, find, isDown, destination, facing, canUse = () => true, everyone = () => [], hostile = () => false, onStart = () => {}, cooldownOf = () => COOP.cooldownMs, rescue, heal, strike }) {
  const active = new Map();    // 시전자 id → 상태
  const readyAt = new Map();
  let seq = 0;
  const of = id => [...active.values()].find(s => s.caster === id || s.ally === id) ?? null;
  const left = (id, now) => Math.max(0, (readyAt.get(id) ?? 0) - now);

  // 협동을 걸 수 있는 동료. 귀환 중·쓰러짐·다른 협동 중은 빼고, 얼음 감옥은 구출형(수녀·궁수)만
  function targetFor(caster, now) {
    const spec = COOP[caster.species];
    if (!spec || isDown(caster.id) || of(caster.id) || !canUse(caster, now)) return null;
    if (spec.kind === 'encore') return cheered(caster).length ? caster : null;
    const mates = party.members(caster.id).filter(id => id !== caster.id).map(find).filter(p => p && p.zone === caster.zone && !isDown(p.id) && !of(p.id) &&
      px(caster, p) <= (spec.range ?? COOP.range) && canUse(p, now, { ally: true }) && (spec.rescue || !(now < (p.frozenUntil ?? 0))));
    if (!mates.length) return null;
    return mates.sort((a, b) => px(caster, a) - px(caster, b))[0];   // 원터치: 가장 가까운 유효 아군
  }

  // 앙코르를 들을 아군: 같은 구역의 파티원, 또는 range 안의 누구나(자신 제외)
  function cheered(caster) {
    const spec = COOP[caster.species], mates = party.members(caster.id);
    return everyone().filter(p => p.id !== caster.id && p.zone === caster.zone && !isDown(p.id) && !hostile(caster.id, p.id) &&
      (mates.includes(p.id) || px(caster, p) <= spec.range));
  }

  function use(caster, now) {
    const spec = COOP[caster.species];
    if (!spec) return { ok: false, reason: 'class' };
    if (left(caster.id, now)) return { ok: false, reason: 'cooldown' };
    const ally = targetFor(caster, now);
    if (!ally) return { ok: false, reason: 'target' };
    const s = { seq: seq = Math.max(seq + 1, now), kind: spec.kind, spec, caster: caster.id, ally: ally.id, zone: caster.zone, at: now, until: now + spec.ms, ticks: 0,
      from: { x: ally.x, y: ally.y }, to: { x: ally.x, y: ally.y }, ...(spec.kind === 'encore' && { allies: cheered(caster).map(p => p.id) }) };
    const [ux, uy] = facing(caster);
    if (spec.kind === 'throw') s.to = destination(caster.zone, ally.x, ally.y, ux, uy, spec);
    if (spec.kind === 'ride') {
      s.casterFrom = { x: caster.x, y: caster.y };
      s.casterTo = destination(caster.zone, caster.x, caster.y, ux, uy, spec);
      s.from = { ...s.casterFrom }; s.to = { ...s.casterTo };
      s.struck = new Set();
    }
    if (spec.kind === 'rope') {
      // 궁수 옆의 빈 자리(오른쪽이 막히면 왼쪽)
      const side = ally.x >= caster.x ? 1 : -1, one = destination(caster.zone, caster.x, caster.y, side, 0, { distance: spec.beside });
      s.to = px(one, caster) >= spec.beside / 2 ? one : destination(caster.zone, caster.x, caster.y, -side, 0, { distance: spec.beside });
      s.origin = { ...s.from };
    }
    readyAt.set(caster.id, now + cooldownOf(caster.id));
    active.set(caster.id, s);
    if (spec.rescue) rescue(ally, spec.kind);
    if (FORCED.includes(spec.kind)) ally.invulnUntil = Math.max(ally.invulnUntil ?? 0, s.until + COOP.residualMs);
    onStart(caster, ally, s);
    return { ok: true, kind: spec.kind, ally: ally.id, ...(s.allies && { allies: s.allies.length }) };
  }

  // 방울이 끝나거나 터질 때 주변을 밀어낸다
  const pop = (s, ally) => strike(find(s.caster) ?? ally, s, { at: { x: ally.x, y: ally.y } });
  // 방울은 시전자나 안에 든 사람이 일찍 터뜨릴 수 있다. 남은 무적은 잔여 시간만.
  function release(id, now) {
    const s = of(id);
    if (!s || s.kind !== 'bubble') return { ok: false, reason: 'none' };
    const ally = find(s.ally);
    if (ally) { ally.invulnUntil = ally.coopUntil = now + COOP.residualMs; pop(s, ally); }
    active.delete(s.caster);
    return { ok: true };
  }

  function step(now) {
    for (const s of active.values()) {
      const caster = find(s.caster), ally = find(s.ally);
      if (!caster || !ally || ally.zone !== s.zone || caster.zone !== s.zone || isDown(s.ally) || (s.kind === 'tether' && (isDown(s.caster) || px(caster, ally) > s.spec.breakRange))) { active.delete(s.caster); continue; }
      const t = Math.min(1, (now - s.at) / s.spec.ms), along = (a, b) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      if (s.kind === 'throw' || s.kind === 'rope') Object.assign(ally, along(s.from, s.to));
      if (s.kind === 'ride') {
        const at = along(s.from, s.to);
        Object.assign(caster, at); Object.assign(ally, at);
        strike(caster, s, { from: s.from, to: at });
      }
      if (s.kind === 'bubble') while (s.ticks < Math.floor(Math.min(now - s.at, s.spec.ms) / s.spec.tickMs)) { s.ticks++; rescue(ally, s.kind); heal(ally, s.spec.heal, now, caster); }
      if (s.kind === 'tether') while (s.ticks < Math.floor(Math.min(now - s.at, s.spec.ms) / s.spec.tickMs)) { s.ticks++; strike(caster, s, { from: caster, to: ally }); }
      if (s.kind === 'rope') while (s.ticks < s.spec.ticks && now - s.at >= s.ticks * s.spec.everyMs) { s.ticks++; strike(caster, s, { at: s.origin }); }
      if (now < s.until) continue;
      if (s.kind === 'throw') strike(caster, s, { at: s.to });
      if (s.kind === 'bubble') pop(s, ally);
      if (s.kind === 'rope') { if (s.ticks < s.spec.ticks) continue; }   // 화살비가 끝날 때까지 남는다
      active.delete(s.caster);
    }
  }

  return {
    use, release, step,
    cooldown: left,
    // 방울에 갇힌 본인: 공격·회피 버튼으로 빠져나올 수 있다
    // 앙코르를 연주하는 바드: 끝날 때까지 공격·스킬 불가(이동·회피는 가능)
    performing(id, now) { const s = active.get(id); return Boolean(s && s.kind === 'encore' && now < s.until); },
    bubbled: id => { const s = of(id); return s?.kind === 'bubble' && s.ally === id; },
    locked(id, now) {
      const s = of(id);
      return Boolean(s && FORCED.includes(s.kind) && now < s.until && (s.ally === id || s.kind === 'ride'));
    },
    view(player, now) {
      const spec = COOP[player.species], s = of(player.id);
      const solo = spec?.kind === 'encore';   // 앙코르는 파티가 없어도 가까운 아군이 있으면 쓸 수 있다
      if (!spec || (party.members(player.id).length < 2 && !(solo && cheered(player).length))) return s?.kind === 'bubble' ? { release: true } : null;
      const target = left(player.id, now) ? null : targetFor(player, now);
      return { name: spec.name, kind: spec.kind, cooldown: left(player.id, now), cooldownMax: cooldownOf(player.id), ready: Boolean(target),
        ...(target && { target: solo ? '아군 ' + cheered(player).length + '명' : target.name }), ...(s?.kind === 'bubble' && { release: true }) };
    },
    // 그 구역에서 진행 중인 것(연출용)
    look(zone, now) {
      return [...active.values()].filter(s => s.zone === zone).map(s => ({ seq: s.seq, kind: s.kind, caster: s.caster, ally: s.ally, age: now - s.at, ms: s.spec.ms,
        ...(s.origin && { origin: s.origin }), ...(s.kind === 'throw' && { to: s.to }) }));
    },
    remove(id) { const s = of(id); if (s) active.delete(s.caster); },
  };
}

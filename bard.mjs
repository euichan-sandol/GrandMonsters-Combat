// 엘프 바드의 음파 장판(하프 Q · 그랜드 피날레). 좌표는 퍼센트, 반지름은 480x270 논리 px.
// 피해·둔화·파티 버프는 모두 서버에서 한다. 화면은 view() 만 보고 그린다.
import { BARD } from './balance.mjs';
const dist = (a, b) => Math.hypot((a.x - b.x) * 4.8, (a.y - b.y) * 2.7);

// 본인에게 걸리는 버프는 BARD.selfEffect 만큼만. speed 는 배율이라 늘어난 몫만 줄인다
const ownShare = bonus => Object.fromEntries(Object.entries(bonus).map(([key, v]) => [key, key === 'speed' ? 1 + (v - 1) * BARD.selfEffect : v * BARD.selfEffect]));
export function createSongs({ mobs, allies, hit }) {
  const fields = [];
  let nextId = 1;
  return {
    // field: { kind, zone, by, x, y, r, at, durationMs, tickMs, slow?, buff: 'tempo'|'stage', bonus, lingerMs, ...hit 에 넘길 값 }
    add(field) {
      // 같은 사람의 같은 장판은 하나만 남긴다
      const same = fields.findIndex(f => f.by === field.by && f.kind === field.kind);
      if (same >= 0) fields.splice(same, 1);
      fields.push({ id: nextId++, ticks: 0, ...field });
    },
    step(now) {
      for (let i = fields.length - 1; i >= 0; i--) {
        const f = fields[i], t = now - f.at;
        if (t < 0) continue;
        const inside = () => mobs(f).filter(m => m.hp > 0 && dist(m, f) <= f.r + (m.radius ?? 13));
        if (t < f.durationMs) {
          if (f.slow) for (const m of inside()) { m.slowUntil = now + 300; m.slow = f.slow; }
          for (const ally of allies(f)) if (dist(ally, f) <= f.r) ally[f.buff] = { ...(ally.id === f.by ? ownShare(f.bonus) : f.bonus), until: now + f.lingerMs };
        }
        while (f.ticks * f.tickMs < f.durationMs && f.ticks * f.tickMs <= t) { f.ticks++; for (const m of inside()) hit(f, m, now); }
        if (t >= f.durationMs) fields.splice(i, 1);
      }
    },
    view: (zone, now) => fields.filter(f => f.zone === zone && now >= f.at).map(f => ({ id: f.id, kind: f.kind, x: f.x, y: f.y, r: f.r, age: now - f.at, ms: f.durationMs, w: f.w })),
  };
}

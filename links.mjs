// 협동 연계 5종. 같은 구역에 파티원이 둘 이상일 때만 켜지고, 판정은 전부 서버가 한다.
import { LINKS, WINDSTEP, CHARGE, RAGE } from './balance.mjs';

const WARRIOR = 0, KEEP_MS = 1500;

export function createLinks({ party, online, count = () => {}, gainMp = () => {}, maxMp = () => 0, boost = () => 0, config = LINKS }) {
  const events = [], said = new Map(), graced = new Map();
  let nextSeq = 1;
  const species = id => online(id)?.species;
  const together = id => { const zone = online(id)?.zone; return zone !== undefined && party.members(id).filter(m => online(m)?.zone === zone).length >= 2; };
  const mate = (a, b) => a === b || party.members(a).includes(b);
  // 같은 사람의 같은 연계는 sameMs 안에 한 번만 알리고 센다
  function emit(kind, by, at, now) {
    const key = by + '|' + kind, zone = online(by)?.zone;
    if (now - (said.get(key) ?? -Infinity) < config.sameMs) return;
    said.set(key, now);
    events.push({ seq: nextSeq++, kind, zone, x: at.x, y: at.y, at: now });
    count(zone, by);
  }
  const taunted = (mob, by, now) => now < (mob.tauntUntil ?? 0) && mate(by, mob.tauntBy);

  return {
    together,
    // 맞히기 직전: 바뀐 피해·치명타 보정과, 실제로 맞았을 때 할 일(done)
    strike(mob, { by, type, ranged, finisher, blast, amount, now }) {
      if (!together(by)) return { amount, crit: 0, done() {} };
      const kind = species(by), after = [], plain = amount;
      let crit = 0;
      if (now < (mob.markUntil ?? 0) && mate(by, mob.markBy)) amount = Math.round(amount * config.mark.damage);
      if (blast && kind === CHARGE.species && taunted(mob, by, now)) {
        amount = Math.round(amount * config.burst.damage);
        after.push(() => emit('burst', by, mob, now));
      }
      if (now < (mob.stunUntil ?? 0) || mob.groggy?.()) {
        const elfArrow = kind === WINDSTEP.species && ranged;
        crit = elfArrow ? config.opening.elfCrit : config.opening.crit;
        after.push(critical => { if (critical) emit('opening', by, mob, now); });
      }
      if (type === 'attack' && finisher && !ranged && (kind === RAGE.species || kind === WARRIOR) && now < (mob.slowUntil ?? 0)) {
        amount = Math.round(amount * (1 + config.shatter.bonus));
        after.push(() => { mob.slowUntil = 0; emit('shatter', by, mob, now); });
      }
      if (kind === WINDSTEP.species && ranged) after.push(() => {
        const { arrows, windowMs, markMs } = config.mark;
        const hits = (mob.markHits ?? []).filter(h => now - h.at < windowMs && mate(by, h.by));
        hits.push({ by, at: now });
        mob.markHits = hits.slice(-arrows);
        if (hits.length < arrows) return;
        if (now >= (mob.markUntil ?? 0)) emit('mark', by, mob, now);   // 이미 표식이 있으면 시간만 새로
        Object.assign(mob, { markBy: by, markUntil: now + markMs });
      });
      // 연계의 각성석: 연계가 붙은 타격(피해·치명타 보정)만 더 아프다
      if (amount !== plain || crit) amount = Math.round(amount * (1 + boost(by)));
      return { amount, crit, done(critical) { for (const run of after) run(critical); } };
    },
    // 지팡이 폭발: 도발당한 적이 닿을 만한 곳에 있으면 반경이 늘어난다
    widen(by, mobs, now) {
      return species(by) === CHARGE.species && together(by) && mobs.some(m => taunted(m, by, now)) ? config.burst.radius : 0;
    },
    // 수녀의 신성 파동 보호 중 완벽 회피
    dodge(target, now) {
      const nun = target.waveBy;
      if (!nun || now >= (target.waveUntil ?? 0) || !together(target.id) || !mate(target.id, nun) || online(nun)?.zone !== target.zone) return;
      const { extendMs, mp, everyMs } = config.grace;
      if (now - (graced.get(nun) ?? -Infinity) < everyMs) return;
      graced.set(nun, now);
      target.waveUntil += extendMs;
      target.blessUntil = Math.max((target.blessUntil ?? 0) + extendMs, target.waveUntil);
      gainMp(nun, maxMp(nun) * mp, now);
      emit('grace', target.id, target, now);
    },
    view(zone, now) {
      while (events.length && now - events[0].at > KEEP_MS) events.shift();
      return events.filter(e => e.zone === zone).map(({ at, zone: _, ...e }) => ({ ...e, age: now - at }));
    },
  };
}

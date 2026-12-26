// 수녀의 '기도로 일으키기'. 판정은 여기(서버)서만 한다. 일으키는 것 자체는 battle.raise.
import { REVIVE } from './balance.mjs';

const reach = (a, b) => Math.hypot((a.x - b.x) * 4.8, (a.y - b.y) * 2.7);

export function createRevive({ battle, party, config = REVIVE, seenMs = 3000, castMs = () => config.castMs }) {
  const praying = new Map();   // 수녀 id → { target, at, x, y }
  const rested = new Map();    // 수녀 id → 다시 쓸 수 있는 시각(성공했을 때만)
  const here = (p, now) => p.seen === undefined || now - p.seen <= seenMs;
  const mates = (a, b) => a.id !== b.id && a.zone === b.zone && party.members(a.id).includes(b.id);
  const sister = p => p.species === config.species;

  // 지금 일으킬 수 있는 가장 가까운 쓰러진 파티원
  function candidate(nun, players, now) {
    if (!sister(nun) || battle.isDown(nun.id) || (rested.get(nun.id) ?? 0) > now) return null;
    const near = players.filter(p => mates(nun, p) && here(p, now) && battle.isDown(p.id) && reach(nun, p) <= config.range);
    return near.sort((a, b) => reach(nun, a) - reach(nun, b))[0] ?? null;
  }
  return {
    candidate,
    // 쓰러진 사람에게 올 수녀가 있는가(있으면 귀환을 늦춘다)
    // false · true · 'praying'(지금 기도를 받는 중)
    waiting(p, players, now) {
      for (const prayer of praying.values()) if (prayer.target === p.id) return 'praying';
      return players.some(n => sister(n) && mates(p, n) && here(n, now) && !battle.isDown(n.id));
    },
    praying: id => praying.get(id) ?? null,
    cooldownLeft: (id, now) => Math.max(0, (rested.get(id) ?? 0) - now),
    start(nun, players, now) {
      if (praying.has(nun.id)) return praying.get(nun.id);
      const target = candidate(nun, players, now);
      if (!target) return null;
      const prayer = { target: target.id, at: now, x: nun.x, y: nun.y };
      praying.set(nun.id, prayer);
      return prayer;
    },
    // 움직였거나 맞았거나 상대가 사라지면 끊는다(재사용 대기 없음). 일어난 사람 목록을 돌려준다.
    step(now, players, hurts) {
      const risen = [];
      for (const [id, prayer] of praying) {
        const nun = players.find(p => p.id === id), target = players.find(p => p.id === prayer.target);
        const broken = !nun || !target || !here(nun, now) || !here(target, now) || battle.isDown(id) || !battle.isDown(target.id) || !mates(nun, target)
          || nun.x !== prayer.x || nun.y !== prayer.y || hurts.some(h => h.player === id && h.at >= prayer.at);
        if (broken) { praying.delete(id); continue; }
        if (now - prayer.at < castMs(id)) continue;
        praying.delete(id);
        if (!battle.raise(target, now)) continue;
        rested.set(id, now + config.cooldownMs);
        target.risenBy = id;
        risen.push(target);
      }
      return risen;
    },
  };
}

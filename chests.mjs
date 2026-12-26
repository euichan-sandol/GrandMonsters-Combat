// GM 보물상자 쟁탈전: 쉼터 곳곳에 상자를 뿌리고, 제한 시간 안에 먼저 연 사람이 갖는다. 상자는 메모리에만 있다.
import { CHEST_EVENT } from './balance.mjs';
import { SHORE } from './shore-layout.mjs';
import { isBlocked } from './maps.mjs';

export function createChests({ rewards, say = () => {}, random = Math.random }) {
  let event = null, seq = 0;
  const between = ([lo, hi]) => lo + Math.floor(random() * (hi - lo + 1));
  // 걸어서 닿는 뭍: 경기장 밖, 서로 40px 넘게 떨어진 자리
  function spot(taken) {
    for (let i = 0; i < 400; i++) {
      const x = Math.round(40 + random() * (SHORE.W - 80)), y = Math.round(90 + random() * (SHORE.H - 130));
      const ring = ((x - SHORE.ring.x) / (SHORE.arena.outer.rx + 8)) ** 2 + ((y - SHORE.ring.y) / (SHORE.arena.outer.ry + 8)) ** 2;
      if (ring <= 1 || [[0, 0], [-10, 0], [10, 0], [0, -8], [0, 8]].some(([dx, dy]) => isBlocked('shore', x + dx, y + dy))) continue;
      if (taken.some(t => Math.hypot(t.x - x, t.y - y) < 40)) continue;
      return { x, y };
    }
    return null;
  }
  const alive = now => event && now < event.until && event.boxes.length;
  const api = {
    start(now) {
      if (alive(now)) return { ok: false, reason: 'running' };
      const boxes = [];
      while (boxes.length < CHEST_EVENT.count) {
        const at = spot(boxes);
        if (!at) break;
        boxes.push({ id: ++seq, ...at });
      }
      event = { until: now + CHEST_EVENT.durationMs, boxes, opened: 0 };
      say('🎁 [보물상자 쟁탈전] 남쪽 쉼터에 보물상자 ' + boxes.length + '개가 나타났어요! ' + CHEST_EVENT.durationMs / 1000 + '초 안에 여세요!', now);
      return { ok: true, count: boxes.length };
    },
    open(player, id, now) {
      if (!alive(now)) return { ok: false, reason: 'over' };
      if (player.zone !== 'shore') return { ok: false, reason: 'far' };
      const box = event.boxes.find(b => b.id === id);
      if (!box) return { ok: false, reason: 'taken' };
      if (Math.hypot(player.x * 4.8 - box.x, player.y * 2.7 - box.y) > CHEST_EVENT.reach) return { ok: false, reason: 'far' };
      event.boxes.splice(event.boxes.indexOf(box), 1); event.opened++;   // 먼저 빼고 지급해 두 번 열리지 않는다
      const got = { gold: between(CHEST_EVENT.gold), shards: between(CHEST_EVENT.shards), metal: between(CHEST_EVENT.metal) };
      rewards.transact(() => { rewards.grant({ characterId: player.id, xp: 0, gold: got.gold, shards: got.shards }); rewards.addMaterial(player.id, 'metal', got.metal); });
      if (!event.boxes.length) say('🎁 [보물상자 쟁탈전] 상자가 모두 열렸어요!', now);
      return { ok: true, ...got };
    },
    step(now) {
      if (event && now >= event.until) {
        if (event.boxes.length) say('🎁 [보물상자 쟁탈전] 시간 종료! 남은 상자 ' + event.boxes.length + '개가 사라졌어요.', now);
        event = null;
      }
    },
    view(now) { return alive(now) ? { left: event.until - now, boxes: event.boxes } : null; },
  };
  return api;
}

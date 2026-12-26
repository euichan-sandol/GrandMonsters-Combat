// 마을 귀환: 잠깐 시전한 뒤 분수대로 옮긴다. 움직이거나 맞으면 취소되고, 성공했을 때만 재사용 대기가 돈다.
// 보스방에서 귀환하면 포탈로 나간 것과 같다(구역이 바뀌므로 raid.update 가 잠금을 푼다).
import { SPAWN } from './maps.mjs';
import { RECALL } from './balance.mjs';

export const ARRIVE_MS = 2000;
export function createRecall({ castMs = RECALL.castMs, cooldownMs = RECALL.cooldownMs } = {}) {
  const casts = new Map(), until = new Map(), done = new Map();
  const left = (id, now) => Math.max(0, (until.get(id) ?? 0) - now);
  return {
    // 시전 중에 다시 누르면 취소한다
    start(player, { now, hp, down = false }) {
      if (casts.delete(player.id)) return { ok: true, canceled: true };
      if (player.zone === 'village') return { ok: false, reason: 'village' };
      if (down) return { ok: false, reason: 'down' };
      if (left(player.id, now)) return { ok: false, reason: 'cooldown', left: left(player.id, now) };
      casts.set(player.id, { at: now, zone: player.zone, x: player.x, y: player.y, hp });
      return { ok: true, castMs };
    },
    // 반환: null(시전 아님) · 'casting' · 'canceled' · 'done'
    update(player, { now, hp, down = false, input = false, hurt = false }) {
      const c = casts.get(player.id);
      if (!c) return null;
      if (down || input || hurt || hp < c.hp || player.zone !== c.zone || Math.hypot(player.x - c.x, player.y - c.y) > 0.05) {
        casts.delete(player.id);
        return 'canceled';
      }
      c.hp = hp;   // 시전 중에 회복한 양은 기준에 반영한다
      if (now - c.at < castMs) return 'casting';
      casts.delete(player.id);
      until.set(player.id, now + cooldownMs);
      done.set(player.id, now);
      Object.assign(player, { zone: 'village', ...SPAWN, moving: false });
      return 'done';
    },
    startedAt: id => casts.get(id)?.at ?? null,
    cancel: id => casts.delete(id),
    // 다른 사람 화면의 연출용: 시전한 시간(ms), 도착한 뒤 지난 시간(ms)
    look(id, now) {
      const c = casts.get(id), at = done.get(id);
      return { ...(c && { recall: Math.min(castMs, Math.max(1, now - c.at)) }), ...(at !== undefined && now - at < ARRIVE_MS && { arrive: now - at }) };
    },
    view(id, now) {
      const c = casts.get(id);
      return { cast: c ? Math.max(1, castMs - (now - c.at)) : 0, cooldown: left(id, now) };
    },
  };
}

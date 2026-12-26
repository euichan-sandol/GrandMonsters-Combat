// 보스 재등장 알림. 보스는 사람마다 따로 돌아오므로, 그 사람의 재도전 대기가 끝난 순간을 본인에게만 알린다.
// 채팅에는 남기지 않고 /move 응답의 boss_respawn_notice 로만 보낸다.
import { BOSS_NOTICE } from './balance.mjs';

export function createBossNotice({ remaining, bosses, config = BOSS_NOTICE }) {
  const states = new Map();   // id → { checkedAt, waiting:Set, items:[] }
  let seq = 0;
  return {
    view(id, now) {
      let s = states.get(id);
      if (!s) states.set(id, s = { checkedAt: -Infinity, waiting: new Set(), items: [] });
      if (now - s.checkedAt >= config.checkMs) {
        s.checkedAt = now;
        for (const [zone, boss] of Object.entries(bosses)) {
          if (remaining(zone, id, now) > 0) s.waiting.add(zone);
          else if (s.waiting.delete(zone)) {
            seq = Math.max(now, seq + 1);
            s.items.push({ seq, at: now, zone, ...boss });
          }
        }
      }
      // 응답 하나를 놓쳐도 받을 수 있게 잠깐 다시 보낸다(화면은 seq 로 한 번만 띄운다)
      s.items = s.items.filter(n => now - n.at < config.keepMs);
      return s.items.map(({ at, ...n }) => n);
    },
  };
}

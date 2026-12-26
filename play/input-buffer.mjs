// 선입력: 동작이나 쿨타임이 끝나기 직전에 누른 스킬·이동기를 잡아 두었다가 끝나는 즉시 내보낸다.
export const BUFFER_MS = 150;

export function createBuffer(windowMs = BUFFER_MS) {
  let queued = null;
  return {
    // lockUntil: 지금 동작이 끝나는 시각, readyAt: 그 기술의 쿨타임이 끝나는 시각.
    // 'fire' 지금 발동, 'queued' 예약, 'rejected' 아직 멀었음. 동작 중에 누른 것은 동작이 끝날 때 나간다.
    press(kind, now, { lockUntil = 0, readyAt = 0 } = {}) {
      if (readyAt - now > windowMs) return 'rejected';
      if (Math.max(lockUntil, readyAt) <= now) { queued = null; return 'fire'; }
      queued = kind;                       // 마지막에 누른 것 하나만
      return 'queued';
    },
    // 나갈 때가 됐으면 예약된 기술을 꺼낸다.
    take(now, { lockUntil = 0, readyAt = () => 0 } = {}) {
      if (!queued || Math.max(lockUntil, readyAt(queued)) > now) return null;
      const kind = queued; queued = null; return kind;
    },
    clear() { queued = null; },
    get queued() { return queued; },
  };
}

// 보스 동작: 대기 300ms, 공격 선딜 70 → 타격(히트스톱) 50 → 후딜 90ms
export const GUARDIAN_MS = { idle: 300, windup: 70, stop: 50, after: 90, hit: 120 };
export function guardianFrame(boss, { now, attackAt = -1e9, attack = 'strike', deadAt = now, shieldAt = now, marks = [] }) {
  if (boss.state === 'dead') return 'down' + Math.min(3, Math.floor((now - deadAt) / 260));
  if (boss.state === 'shield') return now - shieldAt < 300 ? 'shield0' : 'shield' + (1 + Math.floor(now / 300) % 2);
  if (boss.state === 'groggy') return 'shield3';
  const t = now - attackAt, { windup, stop, after } = GUARDIAN_MS;
  if (t >= 0 && t < windup + stop + after) return attack + (t < windup ? 0 : t < windup + stop ? 1 : 2);
  if (t >= 0 && t < windup + stop + after * 2) return attack + 3;
  if (marks.some(m => m.kind === 'gust')) return 'sneeze0';
  return 'idle' + Math.floor(now / GUARDIAN_MS.idle) % 4;
}
// /move 의 천공 성채 상태(boss 는 매 틱 값, skyCue 는 바뀔 때만 오는 값)를 원래의 boss·sky 모양으로 되돌린다.
export function expandSky(state) {
  const live = state.boss, cue = state.skyCue;
  if (live?.kind !== 'sky' || live.name !== undefined || !cue) return state;
  const { now, at = [], ...tick } = live, { shieldUntil, marks, scene, notice, ...fixed } = cue;
  state.boss = { ...fixed, ...tick, invincible: tick.shield > 0, shieldLeft: tick.shield > 0 ? Math.max(0, shieldUntil - now) : 0,
    marks: marks.map(({ at: from, hitAt, ...m }) => {
      const spot = at.find(a => a[0] === m.id);
      return { ...m, x: spot ? spot[1] : m.x ?? 0, y: spot ? spot[2] : m.y ?? 0, p: Math.min(1, (now - from) / (hitAt - from)), left: Math.max(0, hitAt - now) };
    }) };
  state.sky = { ...scene, notice: notice && { ...notice, age: now - notice.seq } };   // 알림 번호는 알린 시각(ms)이다
  return state;
}

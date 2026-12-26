// 보스 챌린지(하드) 모드. 보스 코드는 config 를 그때그때 읽으므로, 방마다 복사본을 주고
// 값만 제자리에서 바꾼다(중첩 객체를 붙들고 있는 보스 코드에도 그대로 반영된다).
import { CHALLENGE } from './balance.mjs';

const POWER = new Set(['damage', 'tickRatio']);                       // 공격력
const WINDUP = new Set(['windupMs', 'windupMsAdd', 'crouchMs', 'runeMs', 'crackMs', 'followMs']);   // 예고
const COOLDOWN = new Set(['firstDelayMs', 'patternDelayMs', 'recoverMs', 'everyMs']);   // 대기

export const liveConfig = base => structuredClone(base);
// zone 을 주면 그 보스의 추가 기믹(extra)까지 바꾼다. rage: 광폭화 시간 초과로 더 세지는 배율
export function applyDifficulty(live, base, on, spec = CHALLENGE, zone = null, rage = 1) {
  const walk = (to, from, path) => {
    for (const [key, value] of Object.entries(from)) {
      // 목록 속 항목(아누비스의 연속 베기 등)도 같은 배율을 받는다
      if (Array.isArray(value)) { value.forEach((v, i) => { if (v && typeof v === 'object' && !Array.isArray(v)) walk(to[key][i], v, [...path, key, i]); }); continue; }
      if (value && typeof value === 'object') { walk(to[key], value, [...path, key]); continue; }
      if (typeof value !== 'number') continue;
      const k = !on ? 1
        : !path.length && key === 'hp' ? spec.hp
        : !path.length && key === 'hpPerExtraPlayer' ? spec.partyHp
        : path.length === 1 && path[0] === 'reward' ? spec.reward[key] ?? 1
        : POWER.has(key) ? spec.damage * rage
        : WINDUP.has(key) ? spec.windup
        : COOLDOWN.has(key) ? spec.cooldown : 1;
      to[key] = k === 1 ? value : key === 'tickRatio' ? value * k : Math.round(value * k);
    }
  };
  walk(live, base, []);
  for (const [path, how, amount] of spec.extra?.[zone] ?? []) {
    const keys = path.split('.'), last = keys.pop();
    const to = keys.reduce((o, k) => o[k], live), from = keys.reduce((o, k) => o[k], base);
    // 'mul' 은 위에서 이미 바뀐 값에 곱하지 않고 원본에 곱한다
    to[last] = !on ? (Array.isArray(from[last]) ? [...from[last]] : from[last])
      : how === 'set' ? structuredClone(amount) : how === 'mul' ? Math.round(from[last] * amount) : from[last] + amount;
  }
  return live;
}

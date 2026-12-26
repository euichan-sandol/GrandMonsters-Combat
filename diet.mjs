// /move 응답 다이어트: 잘 안 바뀌는 큰 필드는 화면이 같은 것을 갖고 있으면 보내지 않는다.
import { createHash } from 'node:crypto';

export const HEAVY = ['equipment', 'quest', 'skillGuide', 'inventory', 'enhance', 'forge', 'qSkill', 'skillR', 'progress', 'formula', 'stats', 'critRule'];
// JSON.stringify 용: 소수는 셋째 자리까지(거인 좌표·탄 방향처럼 slim 이 손대지 않는 값)
export const short = (_, v) => typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v;
const stamp = value => createHash('sha1').update(JSON.stringify(value) ?? '').digest('base64').slice(0, 6);

// 접속자·몬스터 목록에서 '없음'과 같은 값은 빼고 좌표는 소수 셋째 자리까지만 보낸다(화면은 빠진 값을 꺼짐으로 읽는다).
// 방향·이동·쓰러짐처럼 화면이 그대로 쓰는 참/거짓 값은 그대로 둔다.
const IDLE = { players: ['dash', 'dodge', 'emote', 'act', 'summon', 'title', 'arriving', 'bless', 'frenzy'], monsters: ['alert', 'downAt', 'attack', 'tele', 'slow', 'mark'] };
export function slim(state) {
  for (const [list, keys] of Object.entries(IDLE)) for (const item of state[list] ?? []) {
    if (item.same) continue;   // 화면이 이미 갖고 있는 모습
    for (const key of keys) if (!item[key]) delete item[key];
    // 빈 보조손·강화 0 은 보내지 않는다(화면은 ?? 0 으로 읽는다)
    if (item.gear) for (const key of ['off', 'mainPlus', 'offPlus']) if (!item.gear[key]) delete item.gear[key];
    item.x = Math.round(item.x * 1000) / 1000;
    item.y = Math.round(item.y * 1000) / 1000;
  }
  return state;
}

// state 를 고쳐서 돌려준다. have 는 화면이 갖고 있는 { 필드: 도장 }. state.v 에는 지금 도장이 담긴다.
// slots: 다시 쓰는 값(값 → [시각, 값, 도장])은 도장을 한 번만 찍는다
export function diet(state, have, slots, extra = []) {
  state.v = {};
  for (const key of [...HEAVY, ...extra]) {
    if (state[key] === undefined) continue;
    const slot = slots?.get(state[key]);
    state.v[key] = slot ? (slot[2] ??= stamp(state[key])) : stamp(state[key]);
    if (have?.[key] === state.v[key]) delete state[key];
  }
  return state;
}

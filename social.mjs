// 이모티콘 말풍선. 서버가 종류와 쿨다운을 정하고, 같은 구역 화면에 잠깐 실어 보낸다.
import { EMOTE } from './balance.mjs';
const PICTURES = new Set(EMOTE.list.map(([id]) => id));
export const EMOTES = { wave: '👋', like: '👍', heart: '❤️', warn: '⚠️' };   // 예전 화면이 보내는 값
// 원터치 퀵 채팅: 정해진 문구만 받는다. 쿨다운은 이모티콘과 함께 쓴다.
export const QUICK_CHATS = { boss: '여기 보스!', together: '같이 잡아요!', town: '잠시 마을', thanks: '감사합니다!', gg: '수고하셨어요!' };
// 원터치 핑: 머리 위 픽셀 이모지와 말풍선, 파티원에게는 위치 표시
export const PINGS = { 'ping-help': '도움!', 'ping-fire': '모닥불!', 'ping-care': '주의!', 'ping-lol': 'ㅋㅋ', 'ping-boss': '보스전!' };
export const EMOTE_MS = 2000;
export const QUICK_MS = 2500;
const showMs = kind => PICTURES.has(kind) ? EMOTE.showMs : Object.hasOwn(QUICK_CHATS, kind) ? QUICK_MS : EMOTE_MS;
export const EMOTE_COOLDOWN_MS = EMOTE.cooldownMs;
export function sendEmote(player, kind, seq, now) {
  if (typeof kind !== 'string' || !(PICTURES.has(kind) || Object.hasOwn(EMOTES, kind) || Object.hasOwn(QUICK_CHATS, kind) || Object.hasOwn(PINGS, kind))) return 'invalid';
  if (player.emote && now - player.emote.at < EMOTE_COOLDOWN_MS) return 'cooldown';
  player.emote = { kind, seq, at: now };
  return 'ok';
}
export const emoteView = (player, now) => player.emote && now - player.emote.at < showMs(player.emote.kind)
  ? { kind: player.emote.kind, seq: player.emote.seq, age: now - player.emote.at } : null;

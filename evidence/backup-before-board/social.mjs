// 이모티콘 말풍선. 서버가 종류와 쿨다운을 정하고, 같은 구역 화면에 잠깐 실어 보낸다.
export const EMOTES = { wave: '👋', like: '👍', heart: '❤️', warn: '⚠️' };
export const EMOTE_MS = 2000;
export const EMOTE_COOLDOWN_MS = 1500;
export function sendEmote(player, kind, seq, now) {
  if (typeof kind !== 'string' || !Object.hasOwn(EMOTES, kind)) return 'invalid';
  if (player.emote && now - player.emote.at < EMOTE_COOLDOWN_MS) return 'cooldown';
  player.emote = { kind, seq, at: now };
  return 'ok';
}
export const emoteView = (player, now) => player.emote && now - player.emote.at < EMOTE_MS
  ? { kind: player.emote.kind, seq: player.emote.seq, age: now - player.emote.at } : null;

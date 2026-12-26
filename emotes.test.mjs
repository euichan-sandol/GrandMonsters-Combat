import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { EMOTE } from './balance.mjs';
import { sendEmote, emoteView } from './social.mjs';

test('말풍선 12종: 에셋이 있고, 2.5초 떠 있으며 1.5초 안에는 다시 못 보낸다', () => {
  assert.equal(EMOTE.list.length, 12);
  const p = {};
  EMOTE.list.forEach(([id], i) => {
    assert.ok(existsSync(new URL(`assets/emotes-v1/${id}.png`, import.meta.url)), id);
    assert.equal(sendEmote(p, id, i + 1, i * 2000), 'ok');
  });
  assert.equal(sendEmote(p, 'emote_fire', 20, 22000 + EMOTE.cooldownMs - 1), 'cooldown');
  assert.equal(emoteView(p, 22000 + EMOTE.showMs - 1).kind, 'emote_duel');
  assert.equal(emoteView(p, 22000 + EMOTE.showMs), null);
  assert.match(readFileSync(new URL('server.mjs', import.meta.url), 'utf8'), /'\/emotes\.mjs'/);
});

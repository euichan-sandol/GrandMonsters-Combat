import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const dir = 'assets/shop-npcs-derpy-v2.3-gemini/';
const size = name => { const png = readFileSync(dir + name); return [png.readUInt32BE(16), png.readUInt32BE(20)]; };

test('대장장이·물약 상점 NPC: 여관주인과 같은 48x48 규격, 서버 경로, 같은 배율', () => {
  assert.deepEqual(size('blacksmith-cat.png'), [96, 96]);   // 48x48 네 컷(2x2)
  const server = readFileSync('server.mjs', 'utf8'), page = readFileSync('play/index.html', 'utf8');
  for (const name of ['potion_idle_0', 'potion_idle_1', 'potion_wink', 'potion_cheer']) {
    assert.deepEqual(size(name + '.png'), [48, 48], name);
    assert.ok(server.includes("'" + name + "'"), name);
  }
  assert.ok(!page.includes('.npc.smith{height'), '대장장이만 크게 그리지 않는다');
});

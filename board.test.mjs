import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRewards } from './rewards.mjs';
import { createEquipment } from './equipment.mjs';
import { createStats } from './stats.mjs';
import { createBattle } from './battle.mjs';
import { createShop } from './shop.mjs';
import { createDex } from './dex.mjs';
import { createQuests, HUNTS } from './quests.mjs';
import { createSalvage } from './salvage.mjs';
import { createPrefs } from './prefs.mjs';
import { backupNow } from './backup.mjs';
import { ITEMS, SHOPS } from './balance.mjs';
import { createSound, BGM, BGM_VOLUME_KEY, BGM_KEY } from './play/sound.mjs';
import { stampText, goalText } from './play/quest-board.mjs';

function setup(db = new DatabaseSync(':memory:')) {
  const rewards = createRewards(db), equipment = createEquipment(db), stats = createStats(db, rewards);
  const battle = createBattle({ rewards, statsOf: id => stats.get(id) });
  return { db, rewards, equipment, stats, battle, dex: createDex(db, rewards), quests: createQuests(db, rewards), prefs: createPrefs(db),
    salvage: createSalvage({ rewards, equipment }), shop: createShop(db, { rewards, equipment, battle, stats }) };
}
const at = (shopId, over = {}) => ({ id: 'a', species: 0, zone: 'village', x: SHOPS[shopId].x, y: SHOPS[shopId].y, ...over });
const give = (s, gold = 0, shards = 0, xp = 0) => s.rewards.transact(() => s.rewards.grant({ characterId: 'a', xp, gold, shards }));
const wallet = s => { const p = s.rewards.progress('a'); return [p.gold, p.shards]; };

test('장비 판매·분해: 대장장이 앞에서만, 여러 개를 한 번에, 처음 주는 장비는 제외', () => {
  const s = setup(), player = at('blacksmith');
  s.equipment.ensure('a');
  for (const id of ['leather-cap', 'leather-boots', 'leather-armor']) s.equipment.grant('a', id);
  const ids = s.salvage.list('a').map(e => e.id);
  assert.ok(!ids.includes('training-weapon'));
  assert.equal(s.salvage.run({ player: at('blacksmith', { zone: 'field' }), mode: 'sell', ids: ['leather-cap'] }).reason, 'far');
  assert.equal(s.salvage.run({ player, mode: 'sell', ids: ['training-weapon'] }).reason, 'none');
  assert.equal(s.salvage.run({ player, mode: 'sell', ids: ['leather-cap', 'leather-cap'] }).reason, 'invalid');
  const sold = s.salvage.run({ player, mode: 'sell', ids: ['leather-cap', 'leather-boots'] });
  assert.equal(sold.gold, Math.floor(ITEMS['leather-cap'].price / 2) + Math.floor(ITEMS['leather-boots'].price / 2));
  const broken = s.salvage.run({ player, mode: 'dismantle', ids: ['leather-armor'] });
  assert.ok(broken.shards >= 1 && broken.gold === 0);
  assert.deepEqual(wallet(s), [sold.gold, broken.shards]);
  assert.equal(s.equipment.owns('a', 'leather-cap'), false);
  assert.equal(s.salvage.run({ player, mode: 'sell', ids: ['leather-cap'] }).reason, 'none');
});

test('장착 중·+3 이상 장비는 확인해야 처리되고, 강화 단계도 함께 사라진다', () => {
  const s = setup(), player = at('blacksmith');
  s.equipment.ensure('a'); s.equipment.grant('a', 'iron-sword'); s.equipment.grant('a', 'leather-cap');
  s.equipment.setPlus('a', 'iron-sword', 3); s.equipment.equip('a', 'head', 'leather-cap');
  for (const id of ['iron-sword', 'leather-cap']) assert.equal(s.salvage.run({ player, mode: 'dismantle', ids: [id] }).reason, 'confirm');
  assert.ok(s.equipment.owns('a', 'iron-sword'));
  assert.equal(s.salvage.run({ player, mode: 'dismantle', ids: ['iron-sword', 'leather-cap'], confirm: true }).ok, true);
  assert.equal(s.equipment.equipped('a', 'leather-cap'), false);
  s.equipment.grant('a', 'iron-sword');
  assert.equal(s.equipment.plus('a', 'iron-sword'), 0);
  // 구매 탭의 판매도 +3 이상은 확인을 받는다
  s.equipment.setPlus('a', 'iron-sword', 4);
  assert.equal(s.shop.sell({ player, shop: 'blacksmith', item: 'iron-sword' }).reason, 'confirm');
  assert.equal(s.shop.sell({ player, shop: 'blacksmith', item: 'iron-sword', confirm: true }).ok, true);
});

test('사서 되팔거나 분해해도 골드가 늘지 않는다', () => {
  const s = setup();
  s.equipment.grant('a', 'iron-sword'); s.equipment.grant('a', 'leather-boots');
  for (const e of s.salvage.list('a')) assert.ok(e.gold < ITEMS[e.id].price, e.id);
});

test('스탯 초기화 물약: 비싼 값, 마시면 포인트 전액 반환, 되돌릴 게 없으면 남는다', () => {
  const s = setup(), player = at('potion');
  assert.deepEqual([ITEMS['stat-reset'].price, ITEMS['stat-reset'].shards], [1500, 5]);
  give(s, 1500, 4, 5000);
  assert.equal(s.shop.buy({ player, shop: 'potion', item: 'stat-reset' }).reason, 'shards');
  give(s, 0, 1);
  assert.equal(s.shop.buy({ player, shop: 'potion', item: 'stat-reset' }).ok, true);
  assert.deepEqual(wallet(s), [0, 0]);
  assert.equal(s.shop.use({ player, item: 'stat-reset' }).reason, 'nothing');
  const points = s.stats.get('a').statPoints;
  assert.ok(points > 0);
  assert.equal(s.stats.allocate('a', { str: points }).ok, true);
  assert.equal(s.shop.use({ player, item: 'stat-reset' }).reset, true);
  assert.deepEqual([s.stats.get('a').str, s.stats.get('a').statPoints], [0, points]);
  assert.equal(s.shop.use({ player, item: 'stat-reset' }).reason, 'none');
});

test('새 반복 의뢰는 그 지역 몬스터만 세고, 보상을 받으면 다시 받을 수 있다', () => {
  const s = setup(), q = id => s.quests.view('a').list.find(x => x.id === id);
  for (const id of ['meadow', 'forest', 'volcano', 'golem']) assert.equal(s.quests.accept('a', id).ok, true);
  s.quests.kill('a', 'poison_slime', 'dark');
  assert.deepEqual([q('forest').count, q('volcano').count, q('meadow').count], [1, 0, 0]);
  for (let i = 0; i < 8; i++) s.quests.kill('a', 'moss_goblin', 'volcano');
  assert.deepEqual([q('volcano').state, q('forest').count], ['ready', 1]);
  assert.equal(s.quests.claim('a', 'volcano').ok, true);
  assert.deepEqual(wallet(s), [450, 40]);
  assert.equal(s.quests.accept('a', 'volcano').ok, true);
  s.quests.kill('a', 'golem_lord', 'altar');
  assert.equal(q('golem').state, 'ready');
  assert.equal(HUNTS.filter(h => h.board === 'boss').length, 3);
  assert.equal(stampText('active'), '수락됨');
  assert.equal(stampText('ready'), '완료');
  assert.match(goalText(q('forest')), /8마리 처치 \(1\/8\)/);
});

test('보스 처치 칭호 셋을 해금해 장착한다', () => {
  const s = setup();
  for (const [type, id, name] of [['boss', 'kkurtan', '멧돼지 학살자'], ['mush', 'mush', '포자 정복자'], ['golem_lord', 'golem', '용암 군주']]) {
    assert.equal(s.dex.equip('a', id).reason, 'locked');
    s.dex.record('a', type);
    assert.equal(s.dex.equip('a', id).ok, true);
    assert.equal(s.dex.title('a').name, name);
  }
});

test('의뢰·칭호·초기화·소리 설정이 자동 백업에서 복원된다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-board-'));
  const s = setup(new DatabaseSync(join(dir, 'a.sqlite')));
  s.db.exec("CREATE TABLE characters (token TEXT); INSERT INTO characters VALUES ('t')");
  s.quests.accept('a', 'forest'); s.quests.kill('a', 'poison_slime', 'dark');
  s.dex.record('a', 'golem_lord'); s.dex.equip('a', 'golem');
  s.equipment.grant('a', 'leather-boots');
  s.salvage.run({ player: at('blacksmith'), mode: 'sell', ids: ['leather-boots'] });
  assert.equal(s.prefs.set('a', { bgmVolume: 35, bgmMuted: true }).ok, true);
  assert.equal(s.prefs.set('a', { bgmVolume: 101, bgmMuted: true }).ok, false);
  assert.equal(s.prefs.set('a', { bgmVolume: 10, bgmMuted: 'no' }).ok, false);
  const file = backupNow(s.db, join(dir, 'bk'));
  s.db.close();
  const r = setup(new DatabaseSync(join(dir, 'bk', file.split(/[\\/]/).pop())));
  assert.deepEqual(r.prefs.get('a'), { bgmVolume: 35, bgmMuted: true });
  assert.equal(r.quests.view('a').list.find(x => x.id === 'forest').count, 1);
  assert.equal(r.dex.title('a').name, '용암 군주');
  assert.equal(r.equipment.owns('a', 'leather-boots'), false);
  r.db.close();
  rmSync(dir, { recursive: true, force: true });
});

test('구역별 BGM 곡이 있고, 곡마다 소리가 다르며, 음소거·볼륨이 저장된다', () => {
  assert.deepEqual(Object.keys(BGM), ['village', 'field', 'dark', 'volcano', 'snow', 'boss']);
  assert.ok(BGM.village.step > BGM.field.step && BGM.field.step > BGM.boss.step);
  const scores = Object.values(BGM).map(track => {
    const notes = [];
    const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime(v) { assert.ok(v > 0); } });
    const node = () => ({ connect: n => n, start() {}, stop() {}, gain: param(), frequency: param(), Q: param() });
    const ctx = { currentTime: 0, sampleRate: 8000, createGain: node, createBiquadFilter: node, createBufferSource: node,
      createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n) }),
      createOscillator: () => { const o = node(); o.frequency.setValueAtTime = v => notes.push(o.type + Math.round(v)); return o; } };
    for (let i = 0; i < track.steps; i++) track.at(ctx, node(), i * track.step, i);
    assert.ok(notes.length > 20);
    return notes.join();
  });
  assert.equal(new Set(scores).size, scores.length);
  const store = new Map(), win = { AudioContext: class {}, addEventListener() {}, localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } };
  const sound = createSound(win);
  sound.setBgmVolume(140); sound.setBgmMuted(true);
  assert.deepEqual([sound.bgmVolume, store.get(BGM_VOLUME_KEY), store.get(BGM_KEY)], [100, '100', '1']);
  assert.equal(createSound(win).bgmVolume, 100);
});

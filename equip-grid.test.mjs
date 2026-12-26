// 장비창 그리드: 아이콘 3단계 폴백, 필터·정렬과 상태 유지
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { iconChain, weaponGroup, emblemSvg, RIG_ART, WEAPON_GROUPS, WEAPON_SHEETS } from './weapon-skins.mjs';
import { buildEntries, visibleEntries, loadPrefs, savePrefs, gradeOf, TABS } from './play/equip-model.mjs';
import { weaponIconReport } from './weapon-icons.mjs';
import { CATALOG } from './equipment.mjs';

const steps = (id, opts) => iconChain(id, opts).map(s => s.step);

test('아이콘: 전용 그림 → 무기군 기본 그림 → 색 엠블럼', () => {
  assert.deepEqual(steps('sword-t2'), ['item', 'group', 'emblem']);
  assert.deepEqual(steps('iron-sword'), ['item', 'item', 'group', 'emblem']);   // 전용 96px → 든 그림 → 무기군
  // 등록하지 않은 itemId: 무기군 그림, 무기군도 모르면 엠블럼
  for (const [id, group] of [['moon-sword', 'sword'], ['old-greatsword', 'greatsword'], ['tin-shield', 'shield'], ['star-bow', 'bow'], ['void-staff', 'staff'], ['cat-gauntlet', 'gauntlet'], ['toy-harp', 'instrument'], ['big-hammer', 'blunt']]) {
    const chain = iconChain(id);
    assert.equal(weaponGroup(id), group, id);
    assert.deepEqual(chain.map(s => s.step), ['group', 'emblem'], id);
    assert.equal(chain[0].url, WEAPON_GROUPS[group].icon);
  }
  const unknown = iconChain('mystery-thing', { tier: 3 });
  assert.deepEqual(unknown.map(s => s.step), ['emblem']);
  assert.match(decodeURIComponent(unknown[0].url), /^data:image\/svg\+xml,<svg .*#4a8fe8/);
  assert.match(decodeURIComponent(iconChain('frost-thing')[0].url), /#5cc8ff/);
  assert.match(emblemSvg(null, '#fff'), /<path d="M/);
});

test('아이콘: 모든 손 장비가 빈칸 없이 그려지고, 매핑한 파일이 실제로 있다', () => {
  for (const item of Object.values(CATALOG)) if (['mainhand', 'offhand'].includes(item.slot)) assert.equal(iconChain(item.id, { art: item.art }).at(-1).step, 'emblem', item.id);
  const report = weaponIconReport();
  assert.deepEqual(report.sheets, []);
  assert.deepEqual(report.missing, []);
  assert.equal(weaponIconReport(CATALOG, () => false).sheets.length, WEAPON_SHEETS.length);
  assert.ok(weaponIconReport({ x: { id: 'ghost-blade', name: '유령 칼', slot: 'mainhand' } }).missing.some(m => m.id === 'ghost-blade'));
  const server = readFileSync(new URL('server.mjs', import.meta.url), 'utf8');
  assert.ok(server.includes('logWeaponIcons()'));
  assert.ok(existsSync(new URL('assets/human-v2.3-gemini/offhand_knight_shield.png', import.meta.url)));
  // 화면의 RIG_ITEM 과 목록이 어긋나지 않는다
  const html = readFileSync(new URL('play/index.html', import.meta.url), 'utf8');
  const rig = html.match(/const RIG_ITEM=\{([^}]*)\}/)[1].split(',').map(p => p.split(':')[0].replace(/'/g, '').trim());
  assert.deepEqual([...RIG_ART].sort(), rig.sort());
});

const item = (id, extra) => ({ id, name: id, ...extra });
const SLOTS = [
  { slot: 'mainhand', label: '주무기', item: item('worn-sword', { plus: 1 }), options: [item('legend-sword', { rarity: 'legend' }), item('plus6-sword', { plus: 6 })] },
  { slot: 'offhand', label: '보조무기', fixed: true, item: null, options: [] },
  { slot: 'head', label: '머리', item: null, options: [item('cap', { tier: 2 })] },
  { slot: 'ring', label: '반지', item: item('ring', { rarity: 'rare', gem: { short: '흡혈' } }), options: [] },
];
const BAG = [{ id: 'gem-ruin', name: '파괴의 각성석', quantity: 2 }, { id: 'summon-stone', name: '소환석', quantity: 1 }, { id: 'gem-sun', name: '태양', quantity: 0 }];

test('필터·정렬', () => {
  const all = buildEntries(SLOTS, BAG), ids = (tab, sort = 'equipped') => visibleEntries(all, { tab, sort }).map(e => e.item.id);
  assert.deepEqual(TABS.map(t => t[1]), ['전체', '무기', '방어구', '보조/장신구', '각성석']);
  assert.deepEqual(ids('all'), ['ring', 'worn-sword', 'legend-sword', 'cap', 'plus6-sword', 'gem-ruin']);
  assert.deepEqual(ids('weapon', 'plus'), ['plus6-sword', 'worn-sword', 'legend-sword']);
  assert.deepEqual(ids('weapon', 'grade'), ['legend-sword', 'plus6-sword', 'worn-sword']);
  assert.deepEqual(ids('armor'), ['cap']);
  assert.deepEqual(ids('accessory'), ['ring']);
  assert.deepEqual(ids('gem'), ['ring', 'gem-ruin']);
  assert.equal(gradeOf({}), 1);
});

test('필터·정렬 상태 유지: 저장하고 다시 읽는다', () => {
  const store = new Map(), storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.deepEqual(loadPrefs(storage), { tab: 'all', sort: 'equipped' });
  savePrefs(storage, { tab: 'armor', sort: 'grade' });
  assert.deepEqual(loadPrefs(storage), { tab: 'armor', sort: 'grade' });
  store.set('gm-equip-view', '{"tab":"nope","sort":5}');
  assert.deepEqual(loadPrefs(storage), { tab: 'all', sort: 'equipped' });
  assert.deepEqual(loadPrefs(null), { tab: 'all', sort: 'equipped' });
  savePrefs(null, { tab: 'all', sort: 'plus' });   // 저장소를 못 써도 멈추지 않는다
});

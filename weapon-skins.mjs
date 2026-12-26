// T2·T3 무기 전용 그림(tools/slice-weapons.py 가 만든다)과 강화 오라 색상표. 화면 전용이라 판정에는 쓰지 않는다.
import { COSMETIC_SKINS, SKIN_TICKET, ticketCostOf } from './balance.mjs';
import { payLook } from './skins.mjs';
export const SKIN_VERSION = 'w2';
export const SKINS = {
  'sword-t2': { grip: [4, 6] },
  'sword-t3': { grip: [4, 6] },
  'greatsword-t2': { grip: [6, 7] },
  'greatsword-t3': { grip: [6, 8] },
  'shortbow-t2': { grip: [5, 12] },
  'shortbow-t3': { grip: [7, 14] },
  'longbow-t2': { grip: [6, 17] },
  'longbow-t3': { grip: [9, 18] },
  'fire-t2': { grip: [7, 4] },
  'fire-t3': { grip: [7, 6] },
  'ice-t2': { grip: [7, 5] },
  'ice-t3': { grip: [8, 7] },
  'mace-t2': { grip: [5, 6] },
  'mace-t3': { grip: [6, 6] },
  'axe-t2': { grip: [5, 8] },
  'axe-t3': { grip: [6, 9] },
  'tome-t2': { grip: [8, 10], flat: true },
  'tome-t3': { grip: [9, 10], flat: true },
  'wand-t2': { grip: [5, 5] },
  'wand-t3': { grip: [5, 7] },
  // 제작 전용 직업 무기(tools/slice-crafted.py)
  'greatsword-frost': { grip: [6, 8], dir: 'crafted' },
  'longbow-frost': { grip: [10, 18], dir: 'crafted' },
  'ice-frost': { grip: [7, 8], dir: 'crafted' },
  'mace-frost': { grip: [6, 10], dir: 'crafted' },
  'tome-frost': { grip: [9, 10], flat: true, dir: 'crafted' },
  'greatsword-sun': { grip: [6, 8], dir: 'crafted' },
  'longbow-sun': { grip: [10, 18], dir: 'crafted' },
  'ice-sun': { grip: [7, 8], dir: 'crafted' },
  'mace-sun': { grip: [6, 10], dir: 'crafted' },
  'tome-sun': { grip: [9, 10], flat: true, dir: 'crafted' },
  // 엘프 바드의 기타·하프(tools/build_elf_bard_v23.py)
  'lute-t1': { grip: [6, 18], dir: 'bard' },
  'lute-t2': { grip: [6, 18], dir: 'bard' },
  'lute-t3': { grip: [6, 18], dir: 'bard' },
  'lute-frost': { grip: [6, 18], dir: 'bard' },
  'lute-sun': { grip: [6, 18], dir: 'bard' },
  'harp-t1': { grip: [8, 12], dir: 'bard' },
  'harp-t2': { grip: [8, 12], dir: 'bard' },
  'harp-t3': { grip: [8, 12], dir: 'bard' },
  'harp-frost': { grip: [8, 12], dir: 'bard' },
  'harp-sun': { grip: [8, 12], dir: 'bard' },
};
// 제작 전용 방어구·장신구의 아이콘(손에 들지 않는다)
export const GEAR_ICONS = ['sky-crown', 'sky-plate', 'sky-boots', 'sky-ring', 'kkur-boots', 'spore-ring', 'golem-pauldron', 'giant-heart', 'claw-dragonkin', 'claw-iron', 'claw-obsidian', 'claw-molten', 'claw-frost', 'claw-inferno', 'claw-sun', 'sun-armor', 'sun-crown', 'abyss-armor', 'abyss-crown', 'iron-helm', 'adventurer-armor', 'copper-ring', 'traveler-necklace', 'anubis-hood', 'sandstorm-boots', 'tide-boots', 'sandstorm-ring', 'oasis-necklace', 'tide-crown', 'coral-plate', 'tide-ring', 'pearl-necklace', 'leather-cap', 'leather-armor', 'chain-armor', 'dragon-armor', 'leather-boots', 'kkur-hide-armor', 'kkur-rage-ring', 'spore-crown-necklace', 'mush-lord-ring', 'golem-rock-armor', 'abyss-core-necklace', 'frost-giant-armor', 'frost-heart-ring'];
export const CRAFT_VERSION = 'c2';
const craftedUrl = path => '/crafted/' + path + '.png?v=' + CRAFT_VERSION;
export const BARD_VERSION = 'eb1';
export const iconUrl = id => SKINS[id]?.dir === 'bard' ? '/bard/icons/' + id + '.png?v=' + BARD_VERSION : GEAR_ICONS.includes(id) || SKINS[id]?.dir ? craftedUrl(id) : '/weapons/' + id + '.png?v=' + SKIN_VERSION;
export const rigUrl = id => SKINS[id]?.dir === 'bard' ? '/bard/rig/' + id + '.png?v=' + BARD_VERSION : SKINS[id]?.dir ? craftedUrl('rig/' + id) : '/weapons/rig/' + id + '.png?v=' + SKIN_VERSION;

// 강화 단계별 오라. min 이상이면 그 오라(높은 것부터 본다). pulse 는 숨쉬는 주기(ms)
export const AURAS = [
  { min: 6, key: 'gold', color: '#ffc21a', spark: '#ffe36a', blur: 5, pulse: 1400, sparks: 5 },
  { min: 5, key: 'sapphire', color: '#1fb4ff', spark: '#b8f0ff', blur: 4, pulse: 1800, sparks: 3 },
  { min: 3, key: 'sky', color: '#a8e0ff', spark: '#e6f7ff', blur: 3, pulse: 0, sparks: 1 },
];
export const auraOf = level => AURAS.find(a => level >= a.min) ?? null;

// 변형 무기의 이펙트 색(화면 전용). main/sub: 'r,g,b', arcs: 참격 호 세 겹, sparks: 입자 색. 빛 기둥은 main.
const look = (main, sub, a, b, core) => ({ main, sub, hex: a, arcs: [core, main, sub], sparks: [a, b, '#ffffff'] });
export const VARIANT_LOOK = {
  sun:    look('255,190,40', '120,70,10', '#ffc328', '#fff0a8', '255,244,190'),   // 태양 세트 무기
  abyss:  look('255,46,76', '31,20,41', '#ff2e4c', '#1f1429', '255,150,165'),
  sakura: look('255,158,199', '255,255,255', '#ff9ec7', '#ffd6e8', '255,225,240'),
  nebula: look('76,29,149', '56,189,248', '#38bdf8', '#4c1d95', '190,235,255'),
  magma:  look('255,107,26', '42,26,23', '#ff6b1a', '#2a1a17', '255,205,130'),
  moon:   look('184,225,255', '216,180,254', '#b8e1ff', '#d8b4fe', '240,249,255'),
};
export const DROP_COLOR = { rare: '#a855f7', legend: '#ffc21a' };

// 손에 든 상위 무기의 배치 규칙(리그 px). out: 손에서 몸 바깥쪽으로, dy: 아래(+)·위(-)
export const HOLD = {
  sword: { out: 2, dy: 0 }, greatsword: { out: 2, dy: 0 }, mace: { out: 5, dy: 1 }, axe: { out: 5, dy: 1 },
  shortbow: { out: 7, dy: -4, side: true, right: [6, 2] }, longbow: { out: 8, dy: -6, side: true, right: [6, 2] },
  fire: { out: 2, dy: -2 }, ice: { out: 2, dy: -2 }, wand: { out: 2, dy: -1, side: true }, tome: { out: 0, dy: 0, side: true },
  // 악기: carry 는 대기·걷기(어깨 뒤에 메고 목이 위로), play 는 평타·스킬(턱 아래 허리·배 높이). angle 은 도(시계 방향)
  lute: { instrument: true, carry: { angle: 0 }, play: { angle: 34 } },
  harp: { instrument: true, carry: { angle: 22, out: { down: [3, -3], 'down-right': [3, -3], right: [-2, -3] } }, play: { angle: -8 } },
};
export const holdOf = id => HOLD[id.slice(0, id.lastIndexOf('-'))];
// 앞: 손이 몸 앞이라 무기를 몸 위에. 뒤: 몸 뒤에. 옆: 어깨에 멘 무기·지팡이는 뒤로, 손에 든 활·성서·성물은 앞에
// 악기는 반대로 본다: 메고 있을 때는 정면에서 어깨 뒤(얼굴을 가리지 않게), 연주할 때는 정면에서 몸 앞
export const skinInFront = (dir, hold, playing = false) => {
  if (hold?.instrument) return playing ? dir === 'down' || dir === 'down-right' || dir === 'right' : dir === 'up' || dir === 'up-right';
  return dir === 'down' || dir === 'down-right' || (dir === 'right' && Boolean(hold?.side));
};

// 심해(6단계) 무기 전용 아이콘(tools/build_abyssal_weapons_v1.py). 화면 전용이라 판정·그림(art)에는 쓰지 않는다.
export const ABYSS_VERSION = 'aw1';
export const ABYSS_ART_IDS = ['abyss_sword', 'abyss_greatsword', 'abyss_shield', 'abyss_bow', 'abyss_staff', 'abyss_gauntlet', 'abyss_lute', 'abyss_cannon', 'abyss_harp', 'abyss_hammer', 'abyss_tome'];
// ABYSS_ITEMS 무기 키 → 아이콘. 하프·망치·성서는 06번 시트의 전용 그림. 한손검 아이콘은 대응하는 심해 무기가 아직 없다.
export const ABYSS_ICON = { 'greatsword-abyss': 'abyss_greatsword', 'longbow-abyss': 'abyss_bow', 'ice-abyss': 'abyss_staff', 'claw-abyss': 'abyss_gauntlet',
  'lute-abyss': 'abyss_lute', 'harp-abyss': 'abyss_harp', 'mace-abyss': 'abyss_hammer', 'tome-abyss': 'abyss_tome' };
export const abyssIconUrl = name => '/abyssal-weapons/' + name + '.png?v=' + ABYSS_VERSION;

// ── 무기 아이콘 매핑과 3단계 폴백: 전용 그림 → 무기군 기본 그림 → 색 엠블럼 ──
// 원본 시트와 잘라 낸 아이콘이 있는 곳(한곳에 모아 둔다)
export const WEAPON_SHEETS = [
  'assets/weapons-t2t3/source-sheet.png',          // T2·T3 무기
  'assets/crafted-v1/source-weapons.png',          // 제작 무기(서리·태양)
  'assets/crafted-v1/source-gear.png',             // 건틀렛·장신구
  'Visuals/GM-ElfBard-Weapons-10-v2.3.png',        // 바드 악기
  'Visuals/GM-Weapons-Abyssal-v1.png',             // 심해 무기
  'assets/human-v2.3-gemini/offhand_knight_shield.png',
];
// 캐릭터 리그 시트 안의 무기 그림을 그대로 아이콘으로 쓰는 것(index.html 의 RIG_ITEM 과 같다)
export const RIG_ART = ['training-weapon', 'iron-sword', 'greatsword', 'knight-shield', 'iron-shield', 'elf-bow', 'elf-longbow', 'bone-staff', 'flame-staff',
  'hammer_wood', 'axe_iron', 'hammer_war', 'cross_wood', 'cross_silver', 'cross_gold', 'claw-dragonkin', 'claw-iron', 'claw-obsidian', 'claw-molten', 'claw-frost', 'claw-inferno', 'claw-sun'];
// 기본·초반 장비의 전용 아이콘(96px). 손에 든 그림(RIG_ART)은 그대로고, 아이콘만 바꾼다. 못 불러오면 예전처럼 든 그림을 쓴다.
export const BASIC_ICONS = ['training-weapon', 'iron-sword', 'greatsword', 'knight-shield', 'iron-shield', 'elf-longbow', 'flame-staff', 'axe_iron', 'hammer_war', 'cross_silver', 'cross_gold'];
export const basicIconUrl = id => '/top5-v1/weapons/' + id + '.png';
export const WEAPON_GROUPS = {
  greatsword: { label: '대검', match: /greatsword/, icon: '/weapons/greatsword-t2.png' },
  sword:      { label: '검', match: /sword|training-weapon|blade/, icon: '/weapons/sword-t2.png' },
  shield:     { label: '방패', match: /shield/, icon: '/human-v23/offhand_knight_shield.png' },
  bow:        { label: '활', match: /bow/, icon: '/weapons/shortbow-t2.png' },
  gauntlet:   { label: '건틀렛', match: /claw|gauntlet/, icon: '/crafted/claw-iron.png' },
  instrument: { label: '악기', match: /lute|harp|flute|drum/, icon: '/bard/icons/lute-t1.png' },
  staff:      { label: '지팡이', match: /staff|wand|tome|cross|^fire|^ice/, icon: '/weapons/fire-t2.png' },
  blunt:      { label: '둔기', match: /mace|hammer|axe/, icon: '/weapons/mace-t2.png' },
};
export const weaponGroup = id => Object.keys(WEAPON_GROUPS).find(g => WEAPON_GROUPS[g].match.test(String(id))) ?? null;
const ELEMENT_TINT = [[/frost|ice/, '#5cc8ff'], [/sun/, '#ffc43d'], [/flame|fire|inferno|molten/, '#ff6b35'], [/obsidian|abyss/, '#8a5cc2']];
const TIER_TINT = { 1: '#b08a5a', 2: '#4fb05a', 3: '#4a8fe8', 4: '#ffc43d' };
export const tintOf = (id, tier) => ELEMENT_TINT.find(([re]) => re.test(String(id)))?.[1] ?? TIER_TINT[tier] ?? TIER_TINT[1];
// 약식 엠블럼(16×16). 그림 파일 없이도 그려진다
const EMBLEM = {
  greatsword: 'M7 1h2v9h2v2H9v3H7v-3H5v-2h2z', sword: 'M7 2h2v8h2v1H9v3H7v-3H5v-1h2z', shield: 'M3 2h10v7l-5 5-5-5z',
  bow: 'M5 1h2v1h2v2h1v3h1v2h-1v3H9v2H7v1H5v-1h2v-2h1V9h1V7H8V4H7V2H5zM4 2h1v12H4z', gauntlet: 'M4 6h8v8H4zM4 2h2v4H4zM7 1h2v5H7zM10 2h2v4h-2z',
  helmet: 'M5 2h6v1h2v3h1v8h-3V9H5v5H2V6h1V3h2z', armor: 'M2 3h3l1-1h4l1 1h3v4h-2v7H4V7H2z', boots: 'M4 2h4v8h5v4H4z',
  ring: 'M6 2h4v2h2v2h1v5h-1v2h-2v1H6v-1H4v-2H3V6h1V4h2zM6 6v1H5v4h1v1h4v-1h1V7h-1V6z', necklace: 'M3 1h2v3h1v2h1v2h2V6h1V4h1V1h2v4h-1v2h-1v2h-1v1h1v3H9v1H7v-1H5v-3h1V9H5V7H4V5H3z',
  potion: 'M6 1h4v2H9v3h2v2h1v5h-1v1H5v-1H4V8h1V6h2V3H6z', material: 'M6 2h5v2h3v6h-2v3H6v-2H2V6h2V4h2z',
  instrument: 'M9 1h3v3h-1v4h1v5h-2v2H5v-2H3V8h2V7h4z', staff: 'M6 1h4v1h1v3h-1v1H9v9H7V6H6V5H5V2h1z', blunt: 'M4 2h8v5H9v8H7V7H4z', other: 'M8 2l6 6-6 6-6-6z',
};
export function emblemSvg(group, color) {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges"><rect width="16" height="16" rx="2" fill="' + color + '" fill-opacity=".28"/><path d="' + (EMBLEM[group] ?? EMBLEM.other) + '" fill="' + color + '" stroke="#2a1a12" stroke-width=".6"/></svg>';
}
// 손에 드는 장비(주·보조무기)의 아이콘 후보. 앞에서부터 되는 것을 쓰고, 마지막 엠블럼은 항상 된다
export function iconChain(itemId, { art, tier } = {}) {
  const chain = [], names = [itemId, art].filter(Boolean);
  // 심해 전용 그림이 먼저고, 못 불러오면 아래의 기존 폴백으로 넘어간다
  if (Object.hasOwn(ABYSS_ICON, itemId)) chain.push({ step: 'item', type: 'png', url: abyssIconUrl(ABYSS_ICON[itemId]) });
  const own = names.find(n => Object.hasOwn(SKINS, n) || GEAR_ICONS.includes(n));
  if (own) chain.push({ step: 'item', type: 'png', url: iconUrl(own) });
  else {
    const basic = names.find(n => BASIC_ICONS.includes(n)); if (basic) chain.push({ step: 'item', type: 'png', url: basicIconUrl(basic) });
    const rig = names.find(n => RIG_ART.includes(n)); if (rig) chain.push({ step: 'item', type: 'rig', name: rig });
  }
  const group = weaponGroup(itemId) ?? (art ? weaponGroup(art) : null);
  if (group) chain.push({ step: 'group', type: 'png', url: WEAPON_GROUPS[group].icon });
  chain.push({ step: 'emblem', type: 'png', url: 'data:image/svg+xml,' + encodeURIComponent(emblemSvg(group, tintOf(itemId, tier))) });
  return chain;
}

// ── 외형상점 코믹 스킨(tools/build_comic_skins_v1.py). grip 은 <id>_rig.png 에서 손이 잡는 점. 가격·이름은 balance.mjs.
export const COMIC_VERSION = 'cs1';
export const COMIC_GRIPS = {
  skin_wpn_leek: [6, 12], skin_wpn_mallet: [6, 16], skin_wpn_pan: [6, 13], skin_wpn_catpaw: [6, 8],
  skin_shd_potlid: [10, 10], skin_shd_board: [9, 11], skin_shd_panlid: [10, 10], skin_shd_toast: [10, 11],
  // 천공 무기(tools/build_sky_citadel.py)
  skin_wpn_sky_warrior: [6, 8], skin_wpn_sky_bow: [20, 17], skin_wpn_sky_claw: [6, 5], skin_wpn_sky_staff: [11, 12], skin_wpn_sky_hammer: [7, 12], skin_wpn_sky_wand: [5, 5], skin_wpn_sky_lute: [10, 10],
};
// 천공 무기는 타격 순간에 전용 이펙트가 따라 나온다
export const COMIC_VFX = {
  skin_wpn_sky_warrior: 'slash', skin_wpn_sky_claw: 'slash', skin_wpn_sky_staff: 'bolt', skin_wpn_sky_hammer: 'bolt',
  skin_wpn_sky_wand: 'gust', skin_wpn_sky_lute: 'gust', skin_wpn_sky_bow: 'shot',
};
export const comicVfxUrl = kind => '/skins-v1/sky_vfx_' + kind + '.png?v=' + COMIC_VERSION;
export const comicIconUrl = id => '/skins-v1/' + id + '.png?v=' + COMIC_VERSION;
export const comicRigUrl = id => '/skins-v1/' + id + '_rig.png?v=' + COMIC_VERSION;

// 서버 전용: 보유(owned_skins)와 착용(equipped_skins). 직업 제한 없이 캐릭터마다 산다.
export function createComicSkins(db, { rewards }) {
  db.exec('CREATE TABLE IF NOT EXISTS owned_skins (character_id TEXT NOT NULL, skin TEXT NOT NULL, PRIMARY KEY (character_id,skin))');
  db.exec('CREATE TABLE IF NOT EXISTS equipped_skins (character_id TEXT PRIMARY KEY, equipped_weapon_skin TEXT, equipped_shield_skin TEXT)');
  const items = COSMETIC_SKINS.items, has = skin => Object.hasOwn(items, skin ?? '');
  const column = slot => slot === 'shield' ? 'equipped_shield_skin' : 'equipped_weapon_skin';
  const owned = db.prepare('SELECT 1 FROM owned_skins WHERE character_id=? AND skin=?');
  const add = db.prepare('INSERT INTO owned_skins (character_id,skin) VALUES (?,?)');
  const worn = db.prepare('SELECT equipped_weapon_skin AS weapon, equipped_shield_skin AS shield FROM equipped_skins WHERE character_id=?');
  const put = Object.fromEntries(['weapon', 'shield'].map(slot => [slot, db.prepare('INSERT INTO equipped_skins (character_id,' + column(slot) + ') VALUES (?,?) ON CONFLICT(character_id) DO UPDATE SET ' + column(slot) + '=excluded.' + column(slot))]));
  const owns = (id, skin) => Boolean(owned.get(id, skin));
  const tickets = id => rewards.material(id, SKIN_TICKET.id);
  // { weaponSkin, shieldSkin } 중 착용한 것만. 없으면 빈 객체
  const active = id => {
    const row = worn.get(id), out = {};
    for (const slot of ['weapon', 'shield']) { const skin = row?.[slot]; if (has(skin) && items[skin].slot === slot && owns(id, skin)) out[slot + 'Skin'] = skin; }
    return out;
  };
  return {
    owns, active, tickets,
    buy(id, skin, pay) {
      if (!has(skin) || items[skin].drop || !['gold', 'ticket'].includes(pay)) return { ok: false, reason: 'invalid' };
      return rewards.transact(() => {
        if (owns(id, skin)) return { ok: false, reason: 'owned' };
        const short = payLook(rewards, id, pay, COSMETIC_SKINS.price, items[skin]);
        if (short) return { ok: false, reason: short };
        add.run(id, skin);
        return { ok: true, name: items[skin].name };
      });
    },
    // on 이 false 면 벗는다. 같은 부위의 다른 스킨은 바꿔 낀다
    // 레이드 보상 지급(구매 불가 품목). 이미 있으면 false
    grant(id, skin) {
      if (!has(skin) || owns(id, skin)) return false;
      add.run(id, skin); return true;
    },
    set(id, skin, on = true, species) {
      if (!has(skin)) return { ok: false, reason: 'invalid' };
      if (on && items[skin].species !== undefined && items[skin].species !== species) return { ok: false, reason: 'class' };
      if (!owns(id, skin)) return { ok: false, reason: 'owner' };
      const slot = items[skin].slot;
      if (on) put[slot].run(id, skin);
      else if (active(id)[slot + 'Skin'] === skin) put[slot].run(id, null);
      return { ok: true };
    },
    shop(id) {
      const now = active(id);
      return Object.entries(items).filter(([skin, c]) => !c.drop || owns(id, skin)).map(([skin, c]) => ({ id: skin, name: c.name, slot: c.slot, tickets: ticketCostOf(c), owned: owns(id, skin), on: now[c.slot + 'Skin'] === skin }));
    },
  };
}

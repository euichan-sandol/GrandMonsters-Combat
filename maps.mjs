// 3개 구역의 배치·충돌·구역 전환 데이터. 서버, 화면, 단위 테스트가 함께 쓴다.
// 배치 좌표는 480x270 논리 픽셀(물체는 밑변 가운데), 캐릭터 위치는 화면 %.
import { ROAD, NORTH_ROAD, X as FX, moveInField, isBlocked as fieldBlocked, blocksProjectile as fieldShotBlocked, FIELD_OBJECTS, W as FIELD_W, H as FIELD_H } from './field-terrain.mjs';

import * as DARK from './dark-terrain.mjs';
import * as VOLCANO from './volcano-terrain.mjs';
import * as SNOW from './snow-terrain.mjs';
import { ROOM_ZONES } from './rooms.mjs';
import { DESERT_AREAS, GATES, SNOW_PORTAL } from './desert-terrain.mjs';
import { SHORE, arenaWall } from './shore-layout.mjs';
import { CAMPPROPS, SPAWN, NPC_SPOTS } from './balance.mjs';

export const W = 480, H = 270;
export const pct = (x, y) => ({ x: x / 4.8, y: y / 2.7 });
// 보스방 인스턴스의 zone('boss#3')에서 번호를 뗀 구역 이름
export const baseZone = zone => { const i = zone?.indexOf?.('#') ?? -1; return i < 0 ? zone : zone.slice(0, i); };

export const BOSS_SPAWN = pct(240, 140);                    // 보스 아레나 중앙 제단 문양(꾸르탄 배치)
export { SPAWN, NPC_SPOTS };

export const PLACES = {
  quest: { zone: 'village', name: '의뢰 게시판', action: '살펴보기', ...pct(158, 180), range: 30 },
  inn:   { zone: 'village', name: '여관·창고', action: '들어가기', ...pct(390, 260), range: 34 },
  travel: { zone: 'village', name: '원정 포탈', action: '열기', ...pct(240, 30), range: 40 },
  chest:   { zone: 'village', name: '서클 공용 상자', action: '열기', ...pct(322, 216), range: 28 },
  mailbox: { zone: 'village', name: '우편함', action: '확인하기', ...pct(356, 190), range: 26 },
  craft:   { zone: 'village', name: '제작 의뢰', action: '살펴보기', ...pct(66, 180), range: 28 },
  wish:    { zone: 'village', name: '분수대', action: '소원 빌기', ...pct(206, 156), range: 28 },
  moved:   { zone: 'village', name: '외형 상점 이전 안내', action: '안내 보기', ...pct(302, 126), range: 20 },
};
// 여관 내부(안전 구역). 남쪽 문으로 나가면 마을 여관 문 앞이다.
export const INN = { entry: pct(240, 232), door: { x: 240, half: 30, y: 256 }, outside: pct(390, 262), fire: [240, 112], beds: [[150, 138], [330, 138]] };
// 벽난로·침대 곁(px): 가만히 있으면 더 빨리 존다
export const cozy = (px, py) => [INN.fire, ...INN.beds].some(([x, y]) => Math.hypot(px - x, py - y) <= 64);
export const INN_PLACES = {
  storage: { zone: 'inn', name: '보관 상자', action: '창고 열기', ...pct(96, 184), range: 36 },
  rest: { zone: 'inn', name: '여관주인', action: '대화', ...pct(392, 196), range: 36 },
};
export const DUMMY = { hp: 100, recoverMs: 3000 };
export const DUMMIES = [pct(62, 234), pct(116, 234)];

// 그림 크기(논리 px)는 원본 ÷ 2.5.
// box: [왼쪽, 위, 너비, 높이], oval: [dx, dy, rx, ry] — 모두 물체 밑변 가운데 기준 충돌 영역.
// low: 이동만 막고 화살·마법은 넘어간다.
const o = (sprite, x, y, extra = {}) => ({ sprite, x, y, ...extra });
const tree = (sprite, x, y) => o(sprite, x, y, { oval: [0, -4, 7, 5] });
const rock = (sprite, x, y) => o(sprite, x, y, { oval: [0, -7, 11, 7] });
const fence = (x, y) => o('fence', x, y, { box: [-16, -6, 32, 6], low: true });
const post = y => [o('fence_post', 22, y, { box: [-3, -10, 6, 10], low: true }), o('fence_post', 166, y, { box: [-3, -10, 6, 10], low: true })];

const VILLAGE = [
  o('vanity_sign', 304, 134, { low: true }),   // 외형 상점 이전 안내 팻말
  o('smithy', 94, 118, { box: [-52, -46, 104, 46] }),
  o('potion_shop', 382, 118, { box: [-48, -44, 96, 44] }),
  o('inn', 390, 250, { box: [-43, -40, 86, 40], use: 'inn' }),
  o('wish_fountain_0', 240, 160, { oval: [0, -15, 26, 15], use: 'wish' }),
  // 마을 소셜 소품
  o('circle_chest_0', 322, 206, { box: [-13, -10, 26, 10], use: 'chest' }),
  o('mailbox_0', 356, 180, { oval: [0, -3, 6, 4], low: true, use: 'mailbox' }),
  o('craft_board', 66, 170, { box: [-17, -10, 34, 10], use: 'craft' }),
  o('shop_sign', 338, 119, { lift: 30 }),   // 물약 상점 벽 간판(충돌 없음)
  // 북쪽 원정 포탈의 열린 관문 그림. 바닥에 깔아 캐릭터가 항상 앞에 보인다.
  o('shortcut_open', 240, 32, { flat: true }),
  o('quest_board', 158, 170, { box: [-16, -10, 32, 10], use: 'quest' }),
  // 훈련장: 위쪽 가운데가 입구
  fence(38, 190), fence(70, 190), fence(150, 190),
  fence(38, 266), fence(70, 266), fence(102, 266), fence(134, 266), fence(150, 266),
  ...[200, 210, 220, 230, 240, 250, 260].flatMap(post),
  o('targets', 48, 208, { box: [-20, -8, 40, 8], low: true }),
  o('sword_rack', 146, 208, { box: [-13, -7, 26, 7], low: true }),
  // 관문
  o('arch', 456, 137), o('signpost', 434, 136, { oval: [0, -3, 5, 3], low: true }),
  o('lamp_1', 212, 32, { oval: [0, -3, 4, 3], low: true }), o('lamp_1', 268, 32, { oval: [0, -3, 4, 3], low: true }),
  // 광장 소품
  o('lamp_0', 172, 108, { oval: [0, -3, 4, 3], low: true }), o('lamp_0', 308, 108, { oval: [0, -3, 4, 3], low: true }),
  o('bench_0', 196, 196, { box: [-11, -8, 22, 8], low: true }), o('bench_1', 284, 196, { box: [-11, -8, 22, 8], low: true }),
  o('well', 312, 238, { oval: [0, -7, 12, 7] }),
  o('barrels', 448, 236, { box: [-14, -9, 28, 9], low: true }),
  // 자연물
  tree('oak_0', 20, 68), tree('pine_0', 18, 118), tree('oak_1', 16, 192), tree('pine_1', 176, 66),
  tree('oak_1', 196, 92), tree('oak_0', 298, 82), tree('pine_0', 312, 60), tree('pine_1', 456, 80),
  tree('oak_0', 462, 214), tree('pine_0', 458, 266), tree('oak_1', 196, 262), tree('pine_1', 286, 264),
  rock('rock_0', 190, 228), rock('rock_1', 448, 186),
  o('bush_0', 164, 90), o('bush_2', 326, 92), o('bush_berry', 446, 118), o('bush_1', 214, 252), o('bush_3', 262, 258),
  o('mushroom_2', 176, 248),
];

const FIELD = [...FIELD_OBJECTS, o('signpost', FX(52), 196), o('signpost', FX(672), 36), o('signpost', FX(728), 184)];
// 사냥터 숲 북쪽의 어두운 숲 입구
export const DARK_GATE = { left: FX(702) - 28, right: FX(702) + 28 };
// 보스방 왼쪽의 사냥터(폐허) 관문
// 포탈 판정 타원의 반경(px). 화면의 발판 빛 테두리(portal-fx.mjs)도 이 값 그대로 그린다: 테두리 안에 발이 닿으면 바로 넘어간다.
export const PORTAL_R = { rx: 28, ry: 18 };
export const onPortal = (at, px, py) => ((px - at.x) / PORTAL_R.rx) ** 2 + ((py - at.y) / PORTAL_R.ry) ** 2 <= 1;
export const ARENA_PORTAL = { x: 48, y: 118, ...PORTAL_R };
const inPortal = (px, py) => onPortal(ARENA_PORTAL, px, py);

export const ARENA = { x: 240, y: 140, rx: 225, ry: 126, gate: { left: 222, right: 258, top: 240 } };
const pillar = (x, y) => o('pillar_0', x, y, { oval: [0, -6, 10, 7] });
const BOSS = [
  o('dungeon_gate', 240, 52, { box: [-34, -36, 68, 36] }),
  pillar(112, 90), pillar(368, 90), pillar(112, 212), pillar(368, 212),   // 모서리 기둥 4개
  o('brazier_0', 184, 48, { oval: [0, -4, 7, 4] }), o('brazier_1', 296, 48, { oval: [0, -4, 7, 4] }),
  o('rubble', 48, 156, { box: [-22, -16, 44, 16] }),
  o('pillar_1', 430, 134, { oval: [0, -5, 8, 6] }), o('pillar_2', 442, 162, { oval: [0, -5, 8, 6] }),
  o('torch_0', 214, 250), o('torch_1', 266, 250),
  o('iron_gate_broken', 200, 262), o('iron_gate_open', 280, 262),
];

const INN_OBJECTS = [
  o('inn_fireplace', 240, 112, { box: [-40, -28, 80, 28] }),
  o('inn_bed_a', 150, 138, { box: [-22, -56, 44, 56] }), o('inn_bed_b', 330, 138, { box: [-22, -56, 44, 56] }),
  o('inn_table', 240, 196, { oval: [0, -26, 34, 18] }),
  o('inn_chest', 96, 166, { use: 'storage', box: [-28, -28, 56, 28] }),
  o('inn_counter', 396, 170, { use: 'rest', box: [-58, -42, 116, 42] }),
  o('inn_bookshelf', 40, 120, { box: [-16, -24, 32, 24] }),
  o('inn_barrel', 34, 250, { box: [-12, -16, 24, 16] }), o('inn_crate', 66, 254, { box: [-14, -16, 28, 16] }),
  o('inn_plant', 448, 250, { box: [-9, -10, 18, 10] }),
];

// 남쪽 축제 쉼터(안전 구역)
const bush = (sprite, x, y) => o(sprite, x, y);
const gatePost = (x, y) => o('pillar_0', x, y, { oval: [0, -6, 10, 7] });
const flame = (x, y) => o('brazier_0', x, y, { oval: [0, -4, 7, 4] });
const lamp = (x, y, sprite = 'lamp_0') => o(sprite, x, y, { oval: [0, -3, 4, 3], low: true });
const bench = (sprite, x, y) => o(sprite, x, y, { box: [-11, -8, 22, 8], low: true });
const solid = (sprite, x, y, w, h) => o(sprite, x, y, { box: [-w / 2, -h, w, h] });
const prop = (sprite, x, y, w, h) => o(sprite, x, y, { box: [-w / 2, -h, w, h], low: true });
const blocker = (x, y) => o('pillar_0', x, y, { oval: [0, -6, 10, 7], hidden: true });   // 그림 없이 막기만 한다
const SHORE_OBJECTS = [
  // 결투장: 바깥 동·서 출입구 기둥, 남쪽 정문과 해자 다리. 안쪽 담의 게이트·울타리·석주는 colosseum-view.mjs
  gatePost(476, 274), gatePost(476, 338), gatePost(24, 274), gatePost(24, 338),
  blocker(207, 488), blocker(293, 488), o('camp_gate', 250, 490), o('camp_bridge', 250, 486, { flat: true }),
  flame(190, 498), flame(310, 498), flame(496, 262), flame(496, 356),
  // 숲 가장자리와 단풍
  tree('autumn_0', 26, 70), tree('pine_0', 70, 48), tree('autumn_2', 122, 58), tree('pine_1', 372, 48), tree('autumn_1', 428, 70),
  tree('pine_0', 490, 44), tree('oak_1', 730, 56), tree('pine_1', 790, 44), tree('autumn_0', 896, 56), tree('pine_0', 938, 70),
  tree('autumn_1', 24, 528), tree('oak_1', 76, 538), tree('autumn_2', 430, 528), tree('autumn_0', 488, 538), tree('pine_0', 636, 540),
  tree('autumn_2', 776, 536), tree('autumn_1', 30, 178),
  // 마을에서 내려오는 캠핑장 문과 명예의 전당 앞
  o('camp_gate', 600, 96), blocker(559, 94), blocker(641, 94),
  lamp(484, 208, 'camp_lamp'), lamp(696, 208, 'camp_lamp'),
  // 캠핑장 소품 4종(모닥불 세트·어항·황금 단상·텐트 세트). 자리와 충돌은 balance.mjs CAMPPROPS
  ...CAMPPROPS.objects.map(({ sprite = 'pillar_0', x, y, ...extra }) => o(sprite, x, y, extra)),
  // 외형 상점
  o('vanity_stand', 796, 338, { oval: [0, -5, 16, 7], low: true, use: 'vanity' }),
];
// 물: 데크 위만 걸을 수 있다
const shoreWater = (px, py) => px > SHORE.lake.x && py > SHORE.lake.y && !(px <= SHORE.deck.x + SHORE.deck.w && py >= SHORE.deck.y + 6 && py <= SHORE.deck.y + SHORE.deck.h);
// 큰 게시판 밑변(160x10)
const shoreBoard = (px, py) => Math.abs(px - SHORE.board.x) <= 80 && py <= SHORE.board.y && py >= SHORE.board.y - 10;
const shoreFire = (px, py) => ((px - SHORE.fire.x) / 18) ** 2 + ((py - SHORE.fire.y + 7) / 11) ** 2 < 1;

export const ZONES = {
  desert: { name: '태양의 사막', objects: [], route: '위는 오아시스, 아래는 모래바람의 협곡, 왼쪽은 스핑크스의 제단. 셋을 모두 마치면 가운데 봉인문이 열려요. 권장 Lv.5' },
  oasis: { name: '오아시스', objects: [], route: '수호 몬스터를 물리치면 오아시스의 눈물을 얻어요.' },
  canyon: { name: '모래바람의 협곡', objects: [], route: '모래폭풍이 불면 바위나 모래골렘 뒤에 숨으세요. 동쪽 끝에 고대의 유물이 있어요.' },
  sphinx: { name: '스핑크스의 제단', objects: [], route: '스핑크스의 문제 3개를 맞히세요. 틀리면 파티 전원이 저주에 걸려요.' },
  anubis: { name: '아누비스의 신전', objects: [], route: '무적이 되면 태양·달·별 발판 중 둘에 두 사람이 함께 올라서세요.' },
  shore: { name: '남쪽 축제 쉼터', objects: SHORE_OBJECTS, route: '명예의 전당 아래 모닥불에서 쉬고, 왼쪽 경기장에서 친선전을 해요. 북쪽 길은 마을입니다.' },
  inn: { name: '여관', worldPos: { col: 0, row: -1 }, objects: INN_OBJECTS, route: '왼쪽 상자는 창고, 오른쪽 카운터에서 쉬고 음식을 살 수 있습니다. 남쪽 문은 마을입니다.' },
  village: { name: '초보자 마을', objects: VILLAGE, route: '북쪽 다리는 원정 포탈(보스 선택), 서쪽은 서리바람 고개, 동쪽 관문은 사냥터, 남쪽은 쉼터입니다.' },
  field: { name: '사냥터', objects: FIELD, route: '서쪽 끝은 마을, 동쪽 폐허 끝의 포탈은 보스 아레나입니다. 동쪽일수록 강합니다.' },
  dark: { name: '어두운 숲', objects: DARK.OBJECTS, route: '남쪽 길은 사냥터, 길목 세 곳을 뚫고 동쪽 끝 포탈로 포자왕 버섯킹에게 갑니다. 권장 Lv.2' },
  volcano: { name: '화산 고대 유적', objects: [], route: '서쪽 끝은 어두운 숲, 용암 위 돌다리 너머 포탈로 골렘 로드에게 갑니다. 권장 Lv.3' },
  mushroom: { name: '버섯킹의 공터', objects: [], route: '서쪽 포탈은 어두운 숲으로 돌아갑니다. 보스방은 나(우리 파티)만의 공간입니다.' },
  altar: { name: '심연의 제단', objects: [], route: '서쪽 포탈은 화산 유적으로 돌아갑니다. 보스방은 나(우리 파티)만의 공간입니다.' },
  snow: { name: '서리바람 고개', objects: [], route: '모닥불 곁에서 한기를 녹이세요. 동쪽 끝은 초보자 마을, 서쪽 얼음 문은 얼음 왕좌입니다. 권장 Lv.4' },
  throne: { name: '얼음 왕좌', objects: [], route: '서쪽 포탈은 서리바람 고개로 돌아갑니다. 보스방은 나(우리 파티)만의 공간입니다.' },
  abyssal_sanctum: { name: '심해 신전', objects: [], route: '등불 둘을 함께 밝히고, 성배 파편을 모으고, 발판에서 파도를 막으면 북쪽 심연의 문이 열려요.' },
  abyssal_lair: { name: '심연의 방', objects: [], route: '심해 감시자의 보스방이에요. 수압은 버블 존에서 씻어 내요.' },
  sky_citadel: { name: '천공 성채', objects: [], route: '4인 레이드예요. 강풍은 기둥 뒤에서, 붉은 표식은 흩어지고 푸른 표식에는 모이세요.' },
  boss: { name: '보스 아레나', objects: BOSS, route: '남쪽 입구는 마을, 왼쪽 포탈은 사냥터 폐허로 이어집니다.' },
};

// 마을 북쪽 강과 다리
export const RIVER = { bottom: 20, bridge: { left: 222, right: 258 } };
const FOOT_X = 4, FOOT_Y = 2;

function hitsObject(objects, px, py, forShot) {
  const fx = forShot ? 0 : FOOT_X, fy = forShot ? 0 : FOOT_Y;
  return objects.some(({ x, y, box, oval, low }) => {
    if (forShot && low) return false;
    if (box) return px > x + box[0] - fx && px < x + box[0] + box[2] + fx && py > y + box[1] - fy && py < y + box[1] + box[3] + fy;
    if (oval) return ((px - x - oval[0]) / (oval[2] + fx)) ** 2 + ((py - y - oval[1]) / (oval[3] + fy)) ** 2 < 1;
    return false;
  });
}
const inGate = (px, py) => px >= ARENA.gate.left && px <= ARENA.gate.right && py >= ARENA.gate.top;
// 타원 안쪽 여부. margin 만큼 벽에서 떨어져야 한다.
export const inRing = (px, py, margin = 0) => ((px - ARENA.x) / (ARENA.rx - margin)) ** 2 + ((py - ARENA.y) / (ARENA.ry - margin)) ** 2 <= 1;
const inArena = (px, py) => inRing(px, py) || inGate(px, py) || inPortal(px, py);

// 논리 px 위치에 서 있을 수 없으면 true
export function isBlocked(zone, px, py) {
  zone = baseZone(zone);
  if (DESERT_AREAS[zone]) return DESERT_AREAS[zone].isBlocked(px, py);
  if (ROOM_ZONES[zone]) return ROOM_ZONES[zone].isBlocked(px, py);
  if (zone === 'field') return fieldBlocked(px, py);
  if (zone === 'dark') return DARK.isBlocked(px, py);
  if (zone === 'volcano') return VOLCANO.isBlocked(px, py);
  if (zone === 'snow') return SNOW.isBlocked(px, py);
  if (zone === 'shore') return px < 6 || px > SHORE.W - 6 || py < 6 || py > SHORE.H - 4 || shoreWater(px, py) || shoreFire(px, py) || shoreBoard(px, py) || arenaWall(px, py) || hitsObject(SHORE_OBJECTS, px, py, false);
  if (px < 6 || px > W - 6 || py < 6 || py > H - 4) return true;
  if (zone === 'inn') return px < 12 || px > W - 12 || py < 96 || py > 262 || hitsObject(INN_OBJECTS, px, py, false);
  if (zone === 'boss') return !inArena(px, py) || hitsObject(BOSS, px, py, false);
  if (py < RIVER.bottom && (px < RIVER.bridge.left + FOOT_X || px > RIVER.bridge.right - FOOT_X)) return true;
  const dummy = DUMMIES.some(d => ((px - d.x * 4.8) / 11) ** 2 + ((py - (d.y * 2.7 - 4)) / 7) ** 2 < 1);
  return dummy || hitsObject(VILLAGE, px, py, false);
}
export function blocksShot(zone, px, py) {
  zone = baseZone(zone);
  if (DESERT_AREAS[zone]) return DESERT_AREAS[zone].blocksProjectile(px, py);
  if (ROOM_ZONES[zone]) return ROOM_ZONES[zone].blocksProjectile(px, py);
  if (zone === 'field') return fieldShotBlocked(px, py);
  if (zone === 'dark') return DARK.blocksProjectile(px, py);
  if (zone === 'volcano') return VOLCANO.blocksProjectile(px, py);
  if (zone === 'snow') return SNOW.blocksProjectile(px, py);
  if (zone === 'shore') return px < 0 || px > SHORE.W || py < 0 || py > SHORE.H || hitsObject(SHORE_OBJECTS, px, py, true);
  if (px < 0 || px > W || py < 0 || py > H) return true;
  if (zone === 'inn') return py < 90 || hitsObject(INN_OBJECTS, px, py, true);
  if (zone === 'boss') return !inArena(px, py) || hitsObject(BOSS, px, py, true);
  return hitsObject(VILLAGE, px, py, true);
}

// 퍼센트 좌표에 설 수 있는가(사냥터는 화면 가장자리 제한 포함)
export function canStand(zone, x, y) {
  zone = baseZone(zone);
  if (DESERT_AREAS[zone]) return !DESERT_AREAS[zone].isBlocked(x * 4.8, y * 2.7);
  if (ROOM_ZONES[zone]) return !ROOM_ZONES[zone].isBlocked(x * 4.8, y * 2.7);
  if (zone === 'dark') return !DARK.isBlocked(x * 4.8, y * 2.7);
  if (zone === 'volcano') return !VOLCANO.isBlocked(x * 4.8, y * 2.7);
  if (zone === 'snow') return !SNOW.isBlocked(x * 4.8, y * 2.7);
  if (zone === 'field' && (x * 4.8 < 10 || x * 4.8 > FIELD_W - 8 || y * 2.7 < 8 || y * 2.7 > FIELD_H - 6)) return false;
  return !isBlocked(zone, x * 4.8, y * 2.7);
}

// 퍼센트 좌표 이동. 작은 단계로 검사하고 막히면 축별로 미끄러진다.
export function moveInZone(zone, x, y, dx, dy) {
  zone = baseZone(zone);
  if (DESERT_AREAS[zone]) return DESERT_AREAS[zone].move(x, y, dx, dy);
  if (ROOM_ZONES[zone]) return ROOM_ZONES[zone].move(x, y, dx, dy);
  if (zone === 'dark') return DARK.move(x, y, dx, dy);
  if (zone === 'volcano') return VOLCANO.move(x, y, dx, dy);
  if (zone === 'snow') return SNOW.move(x, y, dx, dy);
  if (zone === 'field') {
    const m = moveInField(x, y, dx, dy);
    return { x: Math.max(10 / 4.8, Math.min((FIELD_W - 8) / 4.8, m.x)), y: Math.max(8 / 2.7, Math.min((FIELD_H - 6) / 2.7, m.y)) };
  }
  const n = Math.max(1, Math.ceil(Math.hypot(dx * 4.8, dy * 2.7)));
  for (let i = 0; i < n; i++) {
    // 저장된 위치가 장애물 안이면 빠져나올 수 있게 둔다
    const stuck = isBlocked(zone, x * 4.8, y * 2.7);
    const free = (nx, ny) => stuck || !isBlocked(zone, nx * 4.8, ny * 2.7);
    if (free(x + dx / n, y)) x += dx / n;
    if (free(x, y + dy / n)) y += dy / n;
  }
  return { x, y };
}

// 어두운 숲 동쪽 끝의 화산 유적 입구
export const VOLCANO_DOOR = { x: DARK.W - 14, y: 262 };
// 보스방 입구 포탈(일반 구역 쪽). 걸어 들어가면 넘어가고, 돌아오면 door 아래(back)에 선다.
export const DOORS = {
  mushroom: { zone: 'dark', x: DARK.LAIR.x, y: 120, back: [DARK.LAIR.x, 176] },
  altar: { zone: 'volcano', x: VOLCANO.LAIR.x, y: VOLCANO.LAIR.y - 40, back: [VOLCANO.LAIR.x - 70, VOLCANO.LAIR.y] },
  throne: { zone: 'snow', x: SNOW.GATE.x, y: SNOW.GATE.y, back: [560, 192] },
  abyssal_sanctum: { zone: 'desert', x: 600, y: 350, back: [540, 300] },
  abyssal_lair: { zone: 'abyssal_sanctum', x: 520, y: 70, back: [520, 132] },
  sky_citadel: { zone: 'village', x: 240, y: 58, back: [240, 104] },
};
// 빛기둥 포탈의 자리(px). 그림(PORTAL_SPOTS)과 이동 판정(EXITS)이 함께 쓰는 유일한 좌표다.
const at = (x, y) => ({ x, y });
export const GATE_AT = {
  shore: { village: at(600, 20) },
  village: { snow: at(28, 141), field: at(452, 151), travel: at(240, 22), shore: at(240, 250) },
  field: { village: at(28, 220), dark: at((DARK_GATE.left + DARK_GATE.right) / 2, 20), boss: at(FIELD_W - 30, 110) },
  dark: { field: at((DARK.GATE.left + DARK.GATE.right) / 2, DARK.H - 20), volcano: at(DARK.W - 30, VOLCANO_DOOR.y), mushroom: DOORS.mushroom },
  volcano: { dark: at(30, 210), altar: DOORS.altar },
  mushroom: { back: ROOM_ZONES.mushroom.EXIT },
  altar: { back: ROOM_ZONES.altar.EXIT },
  throne: { back: ROOM_ZONES.throne.EXIT },
  boss: { field: ARENA_PORTAL, village: at(240, 250) },
  abyssal_sanctum: { back: ROOM_ZONES.abyssal_sanctum.EXIT },
  abyssal_lair: { back: ROOM_ZONES.abyssal_lair.EXIT },
  sky_citadel: { back: ROOM_ZONES.sky_citadel.EXIT },
  snow: { village: at(SNOW.W - 30, SNOW.EXIT.y), throne: DOORS.throne, desert: SNOW_PORTAL },
};
// 포탈 판정. 도착 지점(land)은 반대편 포탈의 테두리에서 12px 넘게 떨어뜨려 바로 되돌아가지 않게 한다.
const gate = (from, to, land) => ({ to, ...pct(...land), when: (px, py) => onPortal(GATE_AT[from][to], px, py) });
const enterRoom = (from, to) => gate(from, to, [ROOM_ZONES[to].ENTRY.x, ROOM_ZONES[to].ENTRY.y]);
const leaveRoom = from => ({ to: DOORS[from].zone, ...pct(...DOORS[from].back), when: (px, py) => onPortal(GATE_AT[from].back, px, py) });
// 사막 포탈: 들어갈 자격은 서버가 따로 본다.
const gateTo = ([to, x, y, land]) => ({ to, ...pct(...land), when: (px, py) => onPortal({ x, y }, px, py) });
// 태양의 사막 남동쪽의 심해 신전 문(px). 닿으면 옮기지 않고 난이도 선택 창을 연다
export const ABYSS_DOOR = at(DOORS.abyssal_sanctum.x, DOORS.abyssal_sanctum.y);
// 심해 감시자의 방 동쪽에 있는 천공 성채 입구(px). 닿으면 옮기지 않고 입장 창을 연다
export const SKY_GATE = [650, 208];
// 여관 문만 건물 입구라 방향을 따진다(빛기둥이 없다).
const EXITS = {
  ...Object.fromEntries(Object.entries(GATES).map(([zone, list]) => [zone, list.map(gateTo)])),
  // 북쪽 심연의 문: 문 바로 앞까지 올라서면 보스방(열렸는지는 passGate 가 본다)
  abyssal_sanctum: [leaveRoom('abyssal_sanctum'), { to: 'abyssal_lair', ...pct(ROOM_ZONES.abyssal_lair.ENTRY.x, ROOM_ZONES.abyssal_lair.ENTRY.y), when: (px, py) => Math.abs(px - DOORS.abyssal_lair.x) <= 40 && py <= DOORS.abyssal_lair.y + 16 }],
  abyssal_lair: [leaveRoom('abyssal_lair'), { to: 'sky_gate', ...pct(...SKY_GATE), when: (px, py) => onPortal({ x: SKY_GATE[0], y: SKY_GATE[1] }, px, py) }],
  sky_citadel: [leaveRoom('sky_citadel')],
  snow: [gate('snow', 'desert', [DESERT_AREAS.desert.ENTRY.x, DESERT_AREAS.desert.ENTRY.y]), enterRoom('snow', 'throne'), gate('snow', 'village', [74, 141])],
  throne: [leaveRoom('throne')],
  shore: [gate('shore', 'village', SHORE.village.back)],
  inn: [{ to: 'village', ...INN.outside, when: (px, py, dx, dy) => dy > 0 && py >= INN.door.y && Math.abs(px - INN.door.x) <= INN.door.half }],
  village: [
    gate('village', 'shore', SHORE.entry),
    gate('village', 'snow', [SNOW.ENTRY.x, SNOW.ENTRY.y]),
    { to: 'inn', ...INN.entry, when: (px, py, dx, dy) => dy < 0 && Math.abs(px - 390) <= 18 && py >= 244 && py <= 258 },
    gate('village', 'field', [74, 220]),
    gate('village', 'travel', [240, 58]),   // 옮겨지지 않고 원정 포탈 창만 연다
  ],
  mushroom: [leaveRoom('mushroom')],
  altar: [leaveRoom('altar')],
  volcano: [
    enterRoom('volcano', 'altar'),
    gate('volcano', 'dark', [DARK.W - 72, VOLCANO_DOOR.y]),
  ],
  dark: [
    enterRoom('dark', 'mushroom'),
    gate('dark', 'volcano', [76, 210]),
    gate('dark', 'field', [FX(702), 62]),
  ],
  field: [
    gate('field', 'dark', [100, DARK.H - 65]),
    gate('field', 'village', [406, 151]),
    gate('field', 'boss', [82, 140]),
  ],
  boss: [
    gate('boss', 'village', [240, 58]),
    gate('boss', 'field', [FIELD_W - 80, 110]),
  ],
};
EXITS.desert.push({ to: 'abyssal_sanctum', ...pct(ROOM_ZONES.abyssal_sanctum.ENTRY.x, ROOM_ZONES.abyssal_sanctum.ENTRY.y), when: (px, py) => onPortal(ABYSS_DOOR, px, py) });
// 구역 사이의 포탈 연결(이동 판정 EXITS 에서 뽑는다). 전체 지도가 읽는다. 구역이 아닌 도착지(원정 창)는 뺀다
export const PORTAL_LINKS = Object.entries(EXITS).flatMap(([from, list]) => list.map(e => [from, e.to])).filter(([, to]) => Object.hasOwn(ZONES, to));
// 포탈 안내판과 미니맵에 쓰는 자리. [논리 x, y, 이름, 종류]
export const PORTALS = {
  desert: [[660, 196, '서리바람 고개 →', 'out'], [360, 98, '↑ 오아시스', 'out', 'green'], [360, 360, '↓ 모래바람의 협곡', 'out', 'orange'], [74, 190, '← 스핑크스의 제단', 'out', 'orange'], [360, 160, '☠ [보스] 아누비스의 신전', 'boss'], [600, 318, '🌊 [6단계] 심해 신전', 'boss']],
  abyssal_sanctum: [[58, 276, '← 태양의 사막', 'out']],
  abyssal_lair: [[46, 184, '← 심해 신전', 'out'], [650, 184, '천공 성채 ↑', 'out', 'green']],
  sky_citadel: [[68, 184, '← 마을', 'out']],
  oasis: [[360, 362, '↓ 사막', 'out']],
  canyon: [[70, 46, '← 사막', 'out']],
  sphinx: [[660, 196, '사막 →', 'out']],
  anubis: [[46, 184, '← 사막', 'out']],
  shore: [[600, 26, '↑ 초보자 마을', 'out', 'green'], [796, 264, '🐱 외형 상점', 'out', 'orange']],
  inn: [[240, 262, '↓ 마을', 'out']],
  snow: [[SNOW.W - 56, 190, '초보자 마을 →', 'out'], [SNOW.GATE.x, SNOW.GATE.y - 44, '☠ [보스] 얼음 왕좌', 'boss'], [SNOW_PORTAL.x + 34, SNOW_PORTAL.y - 34, '← 태양의 사막 Lv.5 (2인 파티)', 'out', 'orange']],
  village: [[52, 178, '← 서리바람 고개', 'out'], [456, 98, '초원 Lv.1 →', 'out', 'green'], [292, 62, '↑ 원정 포탈', 'out', 'red'], [240, 222, '↓ 남쪽 쉼터', 'out', 'orange']],
  field: [[64, 160, '← 초보자 마을', 'out'], [FX(702), 46, '↑ 어두운 숲 Lv.2', 'out', 'orange'], [FIELD_W - 74, 56, '[보스] 꾸르탄의 둥지 →', 'boss']],
  dark: [[100, 366, '↓ 초원 Lv.1', 'out', 'green'], [DARK.LAIR.x, 150, '☠ [보스] 버섯킹의 공터', 'boss'], [DARK.W - 62, 232, '화산 유적 Lv.3 →', 'out', 'red']],
  volcano: [[66, 160, '← 어두운 숲 Lv.2', 'out', 'orange'], [VOLCANO.LAIR.x, VOLCANO.LAIR.y - 12, '☠ [보스] 심연의 제단', 'boss']],
  mushroom: [[46, 184, '← 어두운 숲', 'out']],
  altar: [[46, 184, '← 화산 유적', 'out']],
  throne: [[46, 184, '← 서리바람 고개', 'out']],
  boss: [[240, 222, '↓ 초보자 마을', 'out'], [52, 90, '↖ 초원 Lv.1', 'out', 'green']],
};
// 빛기둥 포탈을 세우는 자리(논리 px): [x, y, 색(path 청록·boss 붉은 금빛), 보스방 입구 장식 여부]
// 보스로 가는 문은 붉은 금빛 + 입구 장식. 사막의 아누비스 문은 봉인이 풀려야 빛기둥이 보인다(종류 'seal').
const BOSS_DOORS = new Set(['village>travel', 'field>boss', 'dark>mushroom', 'volcano>altar', 'snow>throne']);
export const PORTAL_SPOTS = {
  ...Object.fromEntries(Object.entries(GATE_AT).map(([zone, gates]) => [zone, Object.entries(gates).map(([to, p]) =>
    BOSS_DOORS.has(zone + '>' + to) ? [p.x, p.y, 'boss', true] : [p.x, p.y, 'path'])])),
  ...Object.fromEntries(Object.entries(GATES).map(([zone, list]) => [zone, list.map(([to, x, y]) => [x, y, to === 'anubis' ? 'seal' : 'path'])])),
};
PORTAL_SPOTS.desert.push([ABYSS_DOOR.x, ABYSS_DOOR.y, 'boss', true]);
export const ZONE_TITLES = { sky_citadel: '천공 성채 (7단계 레이드)', desert: '태양의 사막 (Lv.5)', oasis: '오아시스 (Lv.5)', canyon: '모래바람의 협곡 (Lv.5)', sphinx: '스핑크스의 제단 (Lv.5)', anubis: '아누비스의 신전 (보스)', abyssal_sanctum: '심해 신전 (Lv.6)', abyssal_lair: '심연의 방 (보스)', shore: '남쪽 축제 쉼터 (안전 구역)', snow: '서리바람 고개 (Lv.4)', inn: '여관 (안전 구역)', village: '초보자 마을 (안전 구역)', field: '초원 사냥터 (Lv.1)', dark: '어두운 숲 (Lv.2)', boss: '꾸르탄의 둥지 (보스)', mushroom: '버섯킹의 공터 (보스)', altar: '심연의 제단 (보스)', throne: '얼음 왕좌 (보스)', volcano: '화산 고대 유적 (Lv.3)' };
export const CHOKES = DARK.CHOKES;
// 리젠까지 남은 시간 MM:SS (남은 ms 를 올림)
export const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
export { VOLCANO, SNOW, ROAD, NORTH_ROAD };
export const THRONE = ROOM_ZONES.throne;
export { DESERT_AREAS, GATES, SNOW_PORTAL };
export const zoneSizeOf = zone => DESERT_AREAS[zone] ? [DESERT_AREAS[zone].W, DESERT_AREAS[zone].H] : zone === 'field' ? [FIELD_W, FIELD_H] : zone === 'dark' ? [DARK.W, DARK.H] : zone === 'volcano' ? [VOLCANO.W, VOLCANO.H] : zone === 'snow' ? [SNOW.W, SNOW.H] : zone === 'shore' ? [SHORE.W, SHORE.H] : ROOM_ZONES[zone] ? [ROOM_ZONES[zone].W, ROOM_ZONES[zone].H] : [W, H];
export function exitFor(zone, x, y, dx, dy) {
  const e = (EXITS[zone] ?? []).find(e => e.when(x * 4.8, y * 2.7, dx, dy));
  return e ? { zone: e.to, x: e.x, y: e.y } : null;
}
export const LAIR_SEALED = '심연의 문이 봉인되어 있어요. 세 봉인을 먼저 풀어 주세요.';
export const SNOW_LOCKED = '3단계 보스를 처치하면 열려요';
// 원정 포탈(마을 북쪽). need 는 도감의 처치 기록 종류. 도착점은 원래 쓰던 입구(전투가 바로 시작되지 않는 곳).
export const TRAVEL = [
  { id: 'kkurtan', name: 'Lv.1 · 꾸르탄', where: '보스 아레나', need: 'kkurtan', lock: '꾸르탄 처치 또는 폐허 포탈로 둥지 도달 시 해금', zone: 'boss', ...pct(240, 204) },
  { id: 'mush', name: 'Lv.2 · 포자왕 버섯킹', where: '어두운 숲', need: 'mush', lock: '포자왕 버섯킹 처치 후 해금', zone: 'dark', ...pct(...DOORS.mushroom.back) },
  { id: 'golem', name: 'Lv.3 · 골렘 로드', where: '화산 유적', need: 'golem_lord', lock: '골렘 로드 처치 후 해금', zone: 'volcano', ...pct(...DOORS.altar.back) },
  { id: 'snow', name: '서리바람 고개 입구', openName: '[신규 지역] 서리바람 고개 입구', where: 'Lv.4 · 안쪽 포탈에서 빙결 거인', need: ['kkurtan', 'mush', 'golem_lord'], zone: 'snow', ...pct(SNOW.ENTRY.x, SNOW.ENTRY.y) },
  { id: 'giant', name: 'Lv.4 · 빙결 거인', where: '얼음 왕좌 문 앞 모닥불', need: 'frost_giant', lock: '서리바람 고개 안쪽 포탈에서 1회 처치 시 바로가기 해금', zone: 'snow', ...pct(...DOORS.throne.back) },
  // 아누비스는 신전 문 앞까지만 데려다준다. 파티 2명·봉인 조건은 그대로이고 챌린지는 신전 안에서 고른다
  { id: 'anubis', name: 'Lv.5 · 태양신 아누비스', where: '태양의 사막 아누비스 신전 앞 · 챌린지는 신전 안에서', need: 'anubis', lock: '아누비스를 1회 처치하면 해금', zone: 'desert', ...pct(360, 262) },
  { id: 'abyss', name: 'Lv.6 · 심해 감시자', where: '태양의 사막 심해 신전 앞', need: 'abyssal_warden', lock: '심해 신전에서 심해 감시자를 1회 처치하면 해금', zone: 'desert', ...pct(...DOORS.abyssal_sanctum.back) },
  { id: 'sky', name: 'Lv.7 · 천공의 수호자', where: '4인 파티 레이드 · 하루 3회 · 4명이 포탈 앞에 모여 입장', need: 'abyssal_warden', lock: '심해 감시자를 1회 처치하면 해금', zone: 'sky_citadel', ...pct(160, 208) },
];
// 서리바람 고개 입구: 선행 보스 3종을 모두 한 번 이상 잡아야 열린다
export const SNOW_NEED = [['kkurtan', '꾸르탄'], ['mush', '버섯킹'], ['golem_lord', '골렘 로드']];
export const snowOpen = count => SNOW_NEED.every(([kind]) => count(kind) > 0);
export const SNOW_OPENED = '선행 보스 3종 처치 완료! 마을 왼쪽 길로 [서리바람 고개]에 갈 수 있어요.';
const snowLock = count => '선행 보스 3종 처치 필요 (' + SNOW_NEED.map(([kind, name]) => name + (count(kind) > 0 ? ' ✓' : ' ✗')).join(' · ') + ')';
const opened = (t, count) => [t.need].flat().every(kind => count(kind) > 0);
// count(kind) 는 그 캐릭터의 처치 횟수. 해금 판정은 여기 한 곳.
// reached: 폐허 포탈로 꾸르탄의 둥지에 가 본 캐릭터(예전 마을 북쪽 지름길 해금)는 잡기 전에도 갈 수 있다
const usable = (t, count, reached) => opened(t, count) || Boolean(reached && t.id === 'kkurtan');
export const travelList = (count, reached) => TRAVEL.map(t => {
  const unlocked = usable(t, count, reached), snow = t.id === 'snow';
  return { id: t.id, name: unlocked && t.openName || t.name, where: t.where, lock: snow ? snowLock(count) : t.lock, unlocked,
    ...(snow && unlocked && { fresh: true }), ...(!snow && unlocked && { kills: count(t.need) }) };
});
export function travelTo(dest, count, reached) {
  const t = TRAVEL.find(t => t.id === dest);
  if (!t) return { ok: false, reason: 'invalid' };
  return usable(t, count, reached) ? { ok: true, zone: t.zone, x: t.x, y: t.y } : { ok: false, reason: 'locked' };
}
// 잠긴 설원 길 앞에 멈추는 자리(px): 판정 타원 바로 오른쪽
const LOCK_X = GATE_AT.village.snow.x + PORTAL_R.rx + 1;
// 관문에 닿은 플레이어를 옮긴다. 걷기와 이동기가 같이 쓴다. player.bossShortcutUnlocked 를 읽고 쓴다.
export function passGate(player, dx, dy) {
  if (player.atTravel && (player.zone !== 'village' || !onPortal(GATE_AT.village.travel, player.x * 4.8, player.y * 2.7))) player.atTravel = false;
  if (player.atSky && (baseZone(player.zone) !== 'abyssal_lair' || !onPortal({ x: SKY_GATE[0], y: SKY_GATE[1] }, player.x * 4.8, player.y * 2.7))) player.atSky = false;
  if (player.atAbyss && (player.zone !== 'desert' || !onPortal(ABYSS_DOOR, player.x * 4.8, player.y * 2.7))) player.atAbyss = false;
  const from = baseZone(player.zone), gate = exitFor(from, player.x, player.y, dx, dy);
  if (!gate) return null;
  if (from === 'desert' && gate.zone === 'abyssal_sanctum') {   // 심해 신전 문은 일반/도전 선택 창을 연다
    if (player.atAbyss) return null;
    player.atAbyss = true;
    return { abyss: true };
  }
  if (from === 'abyssal_sanctum' && gate.zone === 'abyssal_lair' && !player.lairOpen) return { blocked: LAIR_SEALED };
  if (gate.zone === 'sky_gate') {   // 천공 성채 입구는 입장 창을 연다(한 번 벗어나야 다시 열린다)
    if (player.atSky) return null;
    player.atSky = true;
    return { sky: true };
  }
  if (from === 'village' && gate.zone === 'snow' && !player.snowUnlocked) {
    player.x = Math.max(player.x, LOCK_X / 4.8);
    return { blocked: SNOW_LOCKED };
  }
  if (from === 'village' && gate.zone === 'travel') {   // 북쪽 관문은 원정 포탈 창을 연다(한 번 벗어나야 다시 열린다)
    if (player.atTravel) return null;
    player.atTravel = true;
    return { travel: true };
  }
  Object.assign(player, gate);
  if (from === 'field' && gate.zone === 'boss') player.bossShortcutUnlocked = true;
  return { zone: gate.zone };
}
// w 가 있는 시설(큰 게시판)은 그 너비 어디에서든 잰다
// 사막·심해 신전 입구의 안내 표지판 (지형 물체는 desert-terrain / abyssal-terrain)
export const GUIDE_PLACES = {
  guideDesert: { zone: 'desert', guide: 'desert', name: '사막 안내 표지판', action: '안내 읽기', ...pct(548, 246), range: 46 },
  guideAbyss: { zone: 'abyssal_sanctum', guide: 'abyss', name: '심해 안내 석비', action: '안내 읽기', ...pct(178, 238), range: 46 },
};
export const near = (player, place) => player.zone === place.zone &&
  Math.hypot(Math.max(0, Math.abs(player.x - place.x) * 4.8 - (place.w ?? 0) / 2), (player.y - place.y) * 2.7) <= place.range;
export const SHORE_PLACES = { fame: { zone: 'shore', name: '명예의 전당', action: '자세히 보기', ...pct(SHORE.board.x, SHORE.board.y), w: SHORE.board.w, range: 40 },
  vanity: { zone: 'shore', name: '외형 상점', action: '구경하기', ...pct(796, 346), range: 30 },
  ascend: { zone: 'shore', name: '각성의 제단', action: '각성 · 환생', ...pct(520, 318), range: 30 },
  ...Object.fromEntries(Object.entries(CAMPPROPS.spots).map(([id, s]) => [id, { zone: 'shore', lounge: true, name: s.name, action: s.action, ...pct(s.x, s.y), range: s.range }])) };

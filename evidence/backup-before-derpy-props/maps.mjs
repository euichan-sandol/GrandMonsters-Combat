// 3개 구역의 배치·충돌·구역 전환 데이터. 서버, 화면, 단위 테스트가 함께 쓴다.
// 배치 좌표는 480x270 논리 픽셀(물체는 밑변 가운데), 캐릭터 위치는 화면 %.
import { moveInField, isBlocked as fieldBlocked, blocksProjectile as fieldShotBlocked, FIELD_OBJECTS, W as FIELD_W, H as FIELD_H } from './field-terrain.mjs';

export const W = 480, H = 270;
export const pct = (x, y) => ({ x: x / 4.8, y: y / 2.7 });

export const SPAWN = pct(240, 182);                         // 분수대 앞: 최초 접속·부활 지점
export const BOSS_SPAWN = pct(240, 140);                    // 보스 아레나 중앙 제단 문양(꾸르탄 배치)
export const NPC_SPOTS = { blacksmith: pct(124, 134), potion: pct(350, 134) };

export const PLACES = {
  quest: { zone: 'village', name: '의뢰 게시판', action: '살펴보기', ...pct(158, 180), range: 30 },
  inn:   { zone: 'village', name: '여관·창고', action: '들어가기', ...pct(390, 260), range: 34 },
};
export const QUESTS = [
  { id: 'acorn', title: '도토리 소탕', text: '사냥터의 도토리 몬스터를 처치한다.' },
  { id: 'shard', title: '도토리 조각 모으기', text: '떨어진 도토리 조각을 주워 온다.' },
  { id: 'boss', title: '아레나 정찰', text: '북쪽 다리 너머 보스 아레나를 둘러본다.' },
];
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
  o('smithy', 94, 118, { box: [-52, -46, 104, 46] }),
  o('potion_shop', 382, 118, { box: [-48, -44, 96, 44] }),
  o('inn', 390, 250, { box: [-43, -40, 86, 40], use: 'inn' }),
  o('fountain', 240, 160, { oval: [0, -15, 26, 15] }),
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
  o('barrels', 318, 204, { box: [-14, -9, 28, 9], low: true }),
  // 자연물
  tree('oak_0', 20, 68), tree('pine_0', 18, 118), tree('oak_1', 16, 164), tree('pine_1', 176, 66),
  tree('oak_1', 196, 92), tree('oak_0', 298, 82), tree('pine_0', 312, 60), tree('pine_1', 456, 80),
  tree('oak_0', 462, 214), tree('pine_0', 458, 266), tree('oak_1', 196, 262), tree('pine_1', 286, 264),
  rock('rock_0', 190, 228), rock('rock_1', 448, 186),
  o('bush_0', 164, 90), o('bush_2', 326, 92), o('bush_berry', 446, 118), o('bush_1', 214, 252), o('bush_3', 262, 258),
  o('mushroom_0', 30, 134), o('mushroom_2', 176, 248),
];

const FIELD = [...FIELD_OBJECTS, o('signpost', 52, 196)];
// 보스방 북동쪽의 사냥터(폐허) 관문
export const ARENA_PORTAL = { x: 418, y: 72, rx: 16, ry: 20 };
const inPortal = (px, py) => ((px - ARENA_PORTAL.x) / ARENA_PORTAL.rx) ** 2 + ((py - ARENA_PORTAL.y) / ARENA_PORTAL.ry) ** 2 <= 1;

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

export const ZONES = {
  village: { name: '초보자 마을', objects: VILLAGE, route: '동쪽 관문은 사냥터, 북쪽 다리는 보스 아레나 숏컷(폐허에서 먼저 도달해야 열림)입니다.' },
  field: { name: '사냥터', objects: FIELD, route: '서쪽 끝은 마을, 동쪽 폐허 끝의 포탈은 보스 아레나입니다. 동쪽일수록 강합니다.' },
  boss: { name: '보스 아레나', objects: BOSS, route: '남쪽 입구는 마을, 북동쪽 포탈은 사냥터 폐허로 이어집니다.' },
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
  if (zone === 'field') return fieldBlocked(px, py);
  if (px < 6 || px > W - 6 || py < 6 || py > H - 4) return true;
  if (zone === 'boss') return !inArena(px, py) || hitsObject(BOSS, px, py, false);
  if (py < RIVER.bottom && (px < RIVER.bridge.left + FOOT_X || px > RIVER.bridge.right - FOOT_X)) return true;
  const dummy = DUMMIES.some(d => ((px - d.x * 4.8) / 11) ** 2 + ((py - (d.y * 2.7 - 4)) / 7) ** 2 < 1);
  return dummy || hitsObject(VILLAGE, px, py, false);
}
export function blocksShot(zone, px, py) {
  if (zone === 'field') return fieldShotBlocked(px, py);
  if (px < 0 || px > W || py < 0 || py > H) return true;
  if (zone === 'boss') return !inArena(px, py) || hitsObject(BOSS, px, py, true);
  return hitsObject(VILLAGE, px, py, true);
}

// 퍼센트 좌표에 설 수 있는가(사냥터는 화면 가장자리 제한 포함)
export function canStand(zone, x, y) {
  if (zone === 'field' && (x * 4.8 < 10 || x * 4.8 > FIELD_W - 8 || y * 2.7 < 8 || y * 2.7 > FIELD_H - 6)) return false;
  return !isBlocked(zone, x * 4.8, y * 2.7);
}

// 퍼센트 좌표 이동. 작은 단계로 검사하고 막히면 축별로 미끄러진다.
export function moveInZone(zone, x, y, dx, dy) {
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

// 관문: 그 방향으로 걸어 들어갈 때만 넘어간다. 도착 지점은 반대편 관문 앞.
const EXITS = {
  village: [
    { to: 'field', ...pct(34, 220), when: (px, py, dx) => dx > 0 && px >= 468 && py >= 136 && py <= 166 },
    { to: 'boss', ...pct(240, 240), when: (px, py, dx, dy) => dy < 0 && py <= 9 && px >= RIVER.bridge.left && px <= RIVER.bridge.right },
  ],
  field: [
    { to: 'village', ...pct(446, 150), when: (px, py, dx) => dx < 0 && px <= 14 && py >= 196 && py <= 244 },
    { to: 'boss', ...pct(386, 92), when: (px, py, dx) => dx > 0 && px >= FIELD_W - 16 && py >= 84 && py <= 134 },
  ],
  boss: [
    { to: 'village', ...pct(240, 36), when: (px, py, dx, dy) => dy > 0 && py >= 261 && px >= ARENA.gate.left && px <= ARENA.gate.right },
    { to: 'field', ...pct(1552, 110), when: (px, py, dx, dy) => (dx > 0 || dy < 0) && inPortal(px, py) },
  ],
};
export function exitFor(zone, x, y, dx, dy) {
  const e = (EXITS[zone] ?? []).find(e => e.when(x * 4.8, y * 2.7, dx, dy));
  return e ? { zone: e.to, x: e.x, y: e.y } : null;
}
// 보스방 동선: 폐허 포탈은 언제나 열려 있고, 마을 북쪽 관문은 폐허 포탈로 한 번 들어가야 열린다.
export const SHORTCUT_LOCKED = '사냥터 끝(폐허)에서 보스방에 먼저 도달하면 해금됩니다';
const LOCK_Y = 10;   // 잠긴 관문 앞에 멈추는 높이(px). 관문 판정은 py <= 9
// 관문에 닿은 플레이어를 옮긴다. 걷기와 이동기가 같이 쓴다. player.bossShortcutUnlocked 를 읽고 쓴다.
export function passGate(player, dx, dy) {
  const from = player.zone, gate = exitFor(from, player.x, player.y, dx, dy);
  if (!gate) return null;
  if (from === 'village' && gate.zone === 'boss' && !player.bossShortcutUnlocked) {
    player.y = Math.max(player.y, LOCK_Y / 2.7);
    return { blocked: SHORTCUT_LOCKED };
  }
  Object.assign(player, gate);
  if (from === 'field' && gate.zone === 'boss') player.bossShortcutUnlocked = true;
  return { zone: gate.zone };
}
export const near = (player, place) => player.zone === place.zone &&
  Math.hypot((player.x - place.x) * 4.8, (player.y - place.y) * 2.7) <= place.range;

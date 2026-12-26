// ZONE 6(5단계) 태양의 사막: 허브와 서브맵 셋, 아누비스의 신전. 캐릭터 좌표는 x% = px/4.8, y% = px/2.7.
// balance.mjs 는 maps.mjs 를 거쳐 이 파일을 읽으므로 여기서는 balance 를 불러오지 않는다(순환).
const SX = 4.8, SY = 2.7;
const prop = (sprite, x, y, rx, ry, low = false) => ({ sprite, x, y, oval: [0, -ry, rx, ry], low });
const palm = (x, y) => prop('palm', x, y, 9, 7);
const cactus = (x, y) => prop('cactus', x, y, 11, 7);
const rocks = (x, y) => prop('rocks', x, y, 28, 14);
const pillar = (x, y) => prop('pillar', x, y, 22, 11);
const jars = (x, y) => prop('jars', x, y, 20, 9, true);
const brazier = (x, y) => prop('brazier', x, y, 12, 8, true);

function area(spec) {
  const { W, H, objects, water = [], lair = null } = spec;
  const inOval = (px, py, x, y, rx, ry) => ((px - x) / rx) ** 2 + ((py - y) / ry) ** 2 <= 1;
  const outside = lair
    ? (px, py) => !inOval(px, py, lair.x, lair.y, lair.rx, lair.ry) && !(px >= 20 && px <= lair.x - lair.rx + 40 && Math.abs(py - lair.y) <= 34)
    : (px, py) => px < 14 || px > W - 8 || py < 56 || py > H - 10;
  const hit = (px, py, o) => inOval(px, py, o.x + o.oval[0], o.y + o.oval[1], o.oval[2], o.oval[3]);
  const isBlocked = (px, py) => outside(px, py) || water.some(w => inOval(px, py, ...w)) || objects.some(o => hit(px, py, o));
  const blocksProjectile = (px, py) => outside(px, py) || objects.some(o => !o.low && hit(px, py, o));
  const move = (x, y, dx, dy) => {
    let px = x * SX, py = y * SY;
    const mx = dx * SX, my = dy * SY, n = Math.max(1, Math.ceil(Math.max(Math.abs(mx), Math.abs(my))));
    const sx = mx / n, sy = my / n;
    for (let i = 0; i < n; i++) {
      const stuck = isBlocked(px, py);
      if (stuck || !isBlocked(px + sx, py + sy)) { px += sx; py += sy; }
      else if (!isBlocked(px + sx, py)) px += sx;
      else if (!isBlocked(px, py + sy)) py += sy;
      else break;
    }
    return { x: px / SX, y: py / SY };
  };
  return { ...spec, water, isBlocked, blocksProjectile, isSolid: blocksProjectile, move };
}

// 허브: 동쪽 설원, 북 오아시스, 남 협곡, 서 제단, 가운데 봉인문
export const desert = area({
  W: 720, H: 405, floor: 'sand', patch: 'dune', ENTRY: { x: 640, y: 222 },
  objects: [palm(250, 110), palm(470, 104), palm(150, 340), cactus(560, 140), cactus(120, 120), cactus(520, 360), rocks(190, 380), rocks(640, 100),
    pillar(285, 250), pillar(435, 250), jars(580, 300), brazier(318, 172), brazier(402, 172), prop('relic', 660, 330, 18, 9), prop('signpost', 548, 240, 10, 6, true)],
});
export const oasis = area({
  W: 720, H: 405, floor: 'grass', patch: 'sand', ENTRY: { x: 360, y: 340 }, water: [[360, 150, 120, 52], [150, 250, 48, 26]],
  objects: [palm(228, 128), palm(492, 124), palm(214, 210), palm(512, 200), palm(90, 110), palm(640, 300), rocks(80, 370), rocks(652, 108), cactus(660, 190), jars(470, 320), prop('relic', 360, 84, 18, 9)],
});
export const canyon = area({
  W: 1100, H: 405, floor: 'cracked', patch: 'dune', ENTRY: { x: 90, y: 90 },
  objects: [rocks(260, 150), rocks(400, 300), rocks(540, 140), rocks(690, 290), rocks(820, 150), rocks(930, 310), pillar(180, 320), pillar(620, 380),
    pillar(1000, 130), cactus(330, 90), cactus(760, 380), prop('relic', 1040, 240, 18, 9)],
  STORM_ROCKS: [[260, 150], [400, 300], [540, 140], [690, 290], [820, 150], [930, 310]],
});
export const sphinx = area({
  W: 720, H: 405, floor: 'brick', patch: 'sand', ENTRY: { x: 640, y: 222 }, STATUE: { x: 170, y: 180 },
  objects: [{ sprite: 'sphinx_idle', x: 170, y: 180, oval: [0, -18, 54, 20] }, pillar(78, 112), pillar(262, 112), pillar(78, 320), pillar(262, 320),
    brazier(110, 230), brazier(232, 230), cactus(600, 110), rocks(590, 370), jars(330, 90), prop('sphinx_head', 660, 92, 24, 12)],
});
const LAIR = { x: 400, y: 208, rx: 320, ry: 176 };
export const anubis = area({
  W: 760, H: 405, floor: 'brick', patch: null, lair: LAIR, ENTRY: { x: 124, y: 208 }, EXIT: { x: 36, y: 208 }, LAIR,
  objects: [pillar(270, 130), pillar(540, 130), pillar(270, 320), pillar(540, 320), brazier(400, 62), brazier(160, 118), brazier(160, 320)],
  // 태양·달·별 발판
  PLATES: [['plate_sun', 410, 92], ['plate_moon', 255, 232], ['plate_star', 565, 232]], PLATE_R: 34,
});

export const DESERT_AREAS = { desert, oasis, canyon, sphinx, anubis };
export const DESERT_ZONES = Object.keys(DESERT_AREAS);
export const LOOK = { mummy: ['미라', 46], scorpion: ['스콜피온', 60], sandworm: ['샌드웜', 70], sand_golem: ['모래골렘', 88] };
export const SPAWNS = {
  oasis: [['mummy', 160, 130], ['scorpion', 560, 150], ['mummy', 570, 290], ['scorpion', 150, 330], ['mummy', 360, 250], ['scorpion', 620, 370]],
  canyon: [['sandworm', 320, 220], ['sand_golem', 480, 230], ['sandworm', 600, 220], ['sand_golem', 750, 210], ['sandworm', 870, 250], ['sand_golem', 990, 230]],
  sphinx: [['mummy', 440, 120], ['scorpion', 470, 310], ['sand_golem', 540, 220]],
};
// 설원 왼쪽 위의 사막 포탈과, 사막에서 돌아왔을 때 서는 자리
export const SNOW_PORTAL = { x: 52, y: 92, back: [112, 96] };
// 포탈: [도착 구역, 여기서의 자리, 도착해 서는 자리(px)]
export const GATES = {
  desert: [['snow', 690, 222, SNOW_PORTAL.back], ['oasis', 360, 72, [360, 330]], ['canyon', 360, 386, [90, 120]], ['sphinx', 30, 222, [620, 222]], ['anubis', 360, 214, [124, 208]]],
  oasis: [['desert', 360, 388, [360, 112]]],
  canyon: [['desert', 32, 70, [360, 346]]],
  sphinx: [['desert', 690, 222, [72, 222]]],
  anubis: [['desert', 36, 208, [360, 262]]],
};
export const SEAL = { x: 360, y: 214 };
export const DESERT_NEED_TEXT = '빙결 거인을 처치한 사람이 2명 이상의 파티로만 들어갈 수 있어요.';

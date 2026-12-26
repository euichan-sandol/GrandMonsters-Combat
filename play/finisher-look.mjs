// 무기별 평타 3타(피니시) 연출 값. 화면 전용이라 피해·범위에는 영향이 없다.
export const SLASH_LOOK = {
  'training-weapon': { colors: ['255,255,255', '214,226,242', '138,156,188'], wide: 8, grow: 4, life: 300, sparks: 8, spark: ['#ffffff', '#dfe8f5'], ring: '235,242,255' },
  'iron-sword': { colors: ['236,252,255', '90,208,255', '24,122,235'], wide: 14, grow: 14, life: 370, sparks: 28, spark: ['#ffffff', '#9fe6ff', '#38b6ff'], ring: '110,210,255' },
  greatsword: { colors: ['255,244,180', '255,176,46', '232,96,16'], wide: 21, grow: 20, life: 480, sparks: 30, spark: ['#fff3b0', '#ffb02e', '#d9c49a'], ring: '255,196,80',
    crack: { lines: 10, len: 30 }, stop: 150, shake: { px: 9, ms: 260 } },
  // 고블린 분쇄자: 나무 충격파 → 은·호박빛 참격 → 황금·주황 지진. tint 는 충격파 그림에 덧입히는 색
  hammer_wood: { colors: ['255,236,200', '201,139,74', '122,78,40'], wide: 10, grow: 4, life: 320, sparks: 14, spark: ['#fff1d0', '#c98b4a', '#8a5a2e'], ring: '216,170,110', tint: '#b9824a' },
  axe_iron: { colors: ['255,255,255', '214,226,240', '255,176,60'], wide: 14, grow: 10, life: 380, sparks: 26, spark: ['#ffffff', '#dfe7f0', '#ffb84a'], ring: '255,214,150', tint: '#f4e3c4' },
  hammer_war: { colors: ['255,248,190', '255,190,40', '230,90,10'], wide: 22, grow: 18, life: 500, sparks: 36, spark: ['#fff3b0', '#ffab24', '#d9c49a'], ring: '255,170,40', tint: null,
    crack: { lines: 12, len: 34 }, stop: 160, shake: { px: 10, ms: 280 } },
};
export const ARROW_LOOK = {
  'elf-bow': { rgb: '214,255,170', trail: 30, width: 4, gap: 5, scale: 1, rings: 2, ringScale: 0.8, ring: ['225,255,190', '255,255,255'], pop: 13, sparks: ['#ffffff', '#d8ff9e'] },
  'elf-longbow': { rgb: '30,255,150', trail: 68, width: 9, gap: 7, scale: 1.25, rings: 3, ringScale: 1.9, ring: ['40,255,150', '170,255,215'], pop: 22, sparks: ['#eafff4', '#3dffa0', '#12c46a'] },
};
export const ORB_LOOK = {
  'bone-staff': { rgb: '176,96,255', orb: 1.3, glow: 13, circle: 34, sparks: ['#ffffff', '#c58bff', '#9b5cff'], drops: 0 },
  'flame-staff': { rgb: '40,205,255', orb: 1.45, glow: 17, circle: 46, sparks: ['#ffffff', '#8fe6ff', '#2ad4e8', '#2f7dff'], drops: 22 },
};
// 슬라임 수녀 십자가: 민트 → 은빛 민트 → 황금
export const HOLY_LOOK = {
  cross_wood: { rgb: '150,240,200', core: '#f4fff8', glow: 9, sparks: ['#ffffff', '#b8ffdc', '#ffe9a0'], rings: 1, scale: 1 },
  cross_silver: { rgb: '110,235,230', core: '#ffffff', glow: 12, sparks: ['#ffffff', '#c8fbff', '#7dffd0'], rings: 2, scale: 1.2 },
  cross_gold: { rgb: '255,206,70', core: '#fffbe0', glow: 15, sparks: ['#ffffff', '#ffe27a', '#ffb83a'], rings: 3, scale: 1.45 },
};
export const holyLook = weapon => HOLY_LOOK[weapon] ?? HOLY_LOOK.cross_wood;
export const slashLook = weapon => SLASH_LOOK[weapon] ?? SLASH_LOOK['training-weapon'];
export const arrowLook = weapon => ARROW_LOOK[weapon] ?? ARROW_LOOK['elf-bow'];
export const orbLook = weapon => ORB_LOOK[weapon] ?? ORB_LOOK['bone-staff'];

// 검기 그림(vfx_slash) 배치. 화면 전용이라 판정 거리는 그대로다(balance.mjs).
// edge: 사거리를 이 값으로 나눠 배율을 정한다(작을수록 크다). forward: 몸 가운데에서 겨눈 쪽으로 더 내미는 거리(px).
// 1~3번 프레임의 바깥 끝이 무기 끝(칼끝)보다 바깥, 판정 거리+몸통 반경보다 안쪽에 오는 값이다.
export const BLADE_ARC = { edge: 56, forward: 6 };
// 삼연속 베기(한손검 Q) 3단 연출. everyMs 는 서버 타격 간격(weapon-skills.mjs)과 같다.
export const TRIPLE_CUT = {
  everyMs: 110, drawMs: 55, fadeMs: 150,
  // from: 화면에서 칼자국이 시작하는 쪽(오른쪽을 볼 때. 왼쪽을 보면 좌우를 뒤집는다)
  strokes: [
    { dir: [-0.76, -0.65], len: 1.2, width: 7, edge: '70,170,255', core: '235,252,255' },    // 1타: 우하단 → 좌상단
    { dir: [0.76, -0.65], len: 1.35, width: 8.5, edge: '150,110,255', core: '245,235,255' },  // 2타: 좌하단 → 우상단(X자)
  ],
  finish: { scale: 1.35, tint: '255,196,48', edge: '255,170,30', core: '255,250,215', width: 12, len: 1.9, ghostMs: 45, ghostScale: 1.02, ghostAlpha: 0.55 },
  abyss: { edge: '30,190,180', core: '225,255,250' },
};
export const isTripleBlade = weapon => weapon !== 'greatsword' && /sword|training-weapon/.test(weapon ?? '');

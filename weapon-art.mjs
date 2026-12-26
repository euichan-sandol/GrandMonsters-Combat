// 코드로 그리는 오버사이즈 SD 무기·방패. 단위는 리그 1px(캐릭터 키 약 44px).
// 검·지팡이는 +x 를 향해, 활·방패는 세워서 그린다. grip 은 손이 잡는 점.
export const BODY_HEIGHT = 44;
export const WEAPON_SIZE = {
  weapon_wood: 32, weapon_iron: 46, weapon_greatsword: 60,
  shield_wood: 23, shield_iron: 28,
  bow_wood: 34, bow_long: 50,
  staff_bone: 38, staff_flame: 58,
};
const OUTLINE = '#1c1420';

// 다각형·원을 픽셀로 찍고 바깥에 1px 외곽선을 두른다
function sprite(w, h, shapes) {
  const c = document.createElement('canvas'); c.width = w + 2; c.height = h + 2;
  const g = c.getContext('2d'), grid = new Array((w + 2) * (h + 2)).fill(null);
  const inside = (pts, x, y) => {
    let hit = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[j];
      if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) hit = !hit;
    }
    return hit;
  };
  for (const [color, shape] of shapes) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x + 0.5, py = y + 0.5;
    const on = Array.isArray(shape) ? inside(shape, px, py) : Math.hypot((px - shape.x) / shape.rx, (py - shape.y) / (shape.ry ?? shape.rx)) <= 1;
    if (on) grid[(y + 1) * (w + 2) + x + 1] = color;
  }
  for (let y = 0; y < h + 2; y++) for (let x = 0; x < w + 2; x++) {
    const i = y * (w + 2) + x;
    const color = grid[i] ?? ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => x + dx >= 0 && x + dx < w + 2 && grid[i + dy * (w + 2) + dx]) ? OUTLINE : null);
    if (color) { g.fillStyle = color; g.fillRect(x, y, 1, 1); }
  }
  return c;
}
const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const circle = (x, y, rx, ry = rx) => ({ x, y, rx, ry });

// 검: 손잡이 끝 → 가드(x=guard) → 칼날
function sword({ length: L, half, guardH, guard = 11, hilt, blade, light, shade, edge, gem }) {
  const h = guardH + 1, cy = h / 2, tip = half * 1.3;
  const body = (grow) => [[guard + 2, cy - half - grow], [L - tip, cy - half - grow], [L + grow - 1, cy], [L - tip, cy + half + grow], [guard + 2, cy + half + grow]];
  const shapes = [
    [hilt[1], circle(2.5, cy, 2.6)], [hilt[0], rect(4, cy - 1.8, guard - 4, 3.6)],
    ...(edge ? [[edge, body(0)], [blade, body(-2)]] : [[blade, body(0)]]),
    [light, [[guard + 3, cy - half + (edge ? 2 : 1)], [L - tip, cy - half + (edge ? 2 : 1)], [L - 4, cy], [guard + 3, cy]]],
    [shade, rect(guard + 4, cy - 0.6, L - guard - tip - 6, 1.4)],
    [hilt[1], [[guard - 1, cy - guardH / 2], [guard + 3, cy - guardH / 2 + 1], [guard + 4, cy], [guard + 3, cy + guardH / 2 - 1], [guard - 1, cy + guardH / 2]]],
    ...(gem ? [[gem, circle(guard + 1, cy, 2.4)]] : []),
  ];
  return { img: sprite(Math.ceil(L), Math.ceil(h), shapes), grip: [Math.round(guard / 2) + 2, Math.round(cy) + 1] };
}
function woodShield() {
  return { img: sprite(21, 23, [
    ['#6b4020', circle(10.5, 11.5, 10.5, 11.5)], ['#b07438', circle(10.5, 11.5, 8, 9)],
    ['#8a5728', rect(6.6, 3, 1.4, 17)], ['#8a5728', rect(13, 3, 1.4, 17)], ['#d09a58', rect(4, 6, 2, 8)],
    ['#8f8a80', circle(10.5, 11.5, 3.2)], ['#e4ded0', circle(9.8, 10.8, 1.3)],
  ]), grip: [11, 13] };
}
function ironShield() {
  const heater = k => [[k, k], [24 - k, k], [24 - k, 15], [12, 28 - k * 1.4], [k, 15]];
  return { img: sprite(24, 28, [
    ['#dfe7f0', heater(0)], ['#56647a', heater(2)], ['#3c4a66', heater(4)],
    ['#f2c14e', rect(10.5, 5, 3, 17)], ['#f2c14e', rect(6, 9.5, 12, 3)], ['#ffffff', rect(3, 3, 7, 1.4)], ['#e8495a', circle(12, 11, 2.2)],
  ]), grip: [13, 15] };
}
// 활: 시위는 왼쪽, 몸체는 오른쪽으로 부푼다
function bow({ H, belly, thick, wood, light, string, tips, gems }) {
  const w = belly + thick + 4, mid = H / 2;
  const curve = (off, t) => {
    const pts = [], n = 14;
    for (let i = 0; i <= n; i++) { const q = i / n * 2 - 1; pts.push([2 + belly * (1 - q * q) + off, mid + q * (mid - 2)]); }
    return [...pts, ...pts.slice().reverse().map(([x, y]) => [x + t, y])];
  };
  return { img: sprite(Math.ceil(w), H, [
    [string, rect(2.4, 3, 1.1, H - 6)], [wood, curve(0, thick)], [light, curve(0, 1.4)],
    ...(tips ? [[tips, [[1, 0], [8, 3], [3, 7]]], [tips, [[1, H], [8, H - 3], [3, H - 7]]]] : []),
    ['#4a2a16', rect(belly + 1, mid - 4, thick + 2, 8)],
    ...(gems ? [[gems, circle(belly + 2 + thick / 2, mid - 7, 2.6)], [gems, circle(belly + 2 + thick / 2, mid + 7, 2.6)],
      [gems, circle(belly * 0.6 + 3, mid * 0.36, 1.8)], [gems, circle(belly * 0.6 + 3, H - mid * 0.36, 1.8)]] : []),
  ]), grip: [Math.round(belly + thick / 2) + 3, Math.round(H * (H > 40 ? 0.48 : 0.5))] };
}
function boneStaff() {
  const cy = 7, grip = 13, orb = 32;
  return { img: sprite(38, 14, [
    ['#7a5a48', rect(0, cy - 1.6, 30, 3.2)], ['#d8ccb4', rect(27, cy - 2.6, 3, 5.2)],
    ['#e9e0cc', [[28, cy - 3], [36, cy - 6], [34, cy - 2]]], ['#e9e0cc', [[28, cy + 3], [36, cy + 6], [34, cy + 2]]],
    ['#8a3cc8', circle(orb, cy, 4.6)], ['#e6b8ff', circle(orb - 1, cy - 1, 1.8)],
  ]), grip: [grip + 1, cy + 1], muzzle: orb - grip };
}
function flameStaff() {
  const cy = 11, grip = 15, orb = 47;
  return { img: sprite(58, 22, [
    ['#3a2c46', rect(0, cy - 2.2, 40, 4.4)], ['#f2c14e', circle(2.5, cy, 2.8)], ['#f2c14e', rect(8, cy - 3, 3, 6)], ['#f2c14e', rect(36, cy - 3.5, 4, 7)],
    ['#f2c14e', [[38, cy - 3], [48, cy - 11], [56, cy - 7], [48, cy - 8], [42, cy - 2]]],
    ['#f2c14e', [[38, cy + 3], [48, cy + 11], [56, cy + 7], [48, cy + 8], [42, cy + 2]]],
    ['#2ad4e8', [[orb - 2, cy - 7], [58, cy - 3], [53, cy - 1], [58, cy + 3], [orb - 2, cy + 7]]],
    ['#21b6d6', circle(orb, cy, 7.4)], ['#8ff4ff', circle(orb, cy, 4.8)], ['#ffffff', circle(orb - 1.6, cy - 1.8, 2.2)],
  ]), grip: [grip + 1, cy + 1], muzzle: orb - grip };
}

export function makeWeaponArt() {
  return {
    weapon_wood: sword({ length: 32, half: 3.6, guardH: 11, hilt: ['#5a3418', '#8a5a2a'], blade: '#b9824a', light: '#e2b476', shade: '#8a5a2a' }),
    weapon_iron: sword({ length: 46, half: 4.2, guardH: 17, hilt: ['#3a2a40', '#8fa4bd'], blade: '#9fbbd8', light: '#f2f8ff', shade: '#5c7694', gem: '#4aa8ff' }),
    weapon_greatsword: sword({ length: 60, half: 10, guardH: 28, guard: 14, hilt: ['#4a2818', '#f2c14e'], blade: '#8ea4bc', light: '#d4e2f0', shade: '#56708c', edge: '#ffd76a', gem: '#e8495a' }),
    shield_wood: woodShield(),
    shield_iron: ironShield(),
    bow_wood: bow({ H: 34, belly: 8, thick: 3, wood: '#8a5630', light: '#c98b4a', string: '#e8e0c8' }),
    bow_long: bow({ H: 50, belly: 12, thick: 4.2, wood: '#1f8a5c', light: '#7cf0b0', string: '#eafff4', tips: '#f2c14e', gems: '#4dffa6' }),
    staff_bone: boneStaff(),
    staff_flame: flameStaff(),
  };
}

import { RAID, RAID_GATE } from "../../shared/raid.mjs";
import { externalMonster, monsterTextureKey } from "./art-slots.mjs";

const FLOOR = "raid-floor", BOSS = "raid-kkureutan";
function rect(c, color, x, y, w, h) { c.fillStyle = color; c.fillRect(x, y, w, h); }
function oval(c, color, x, y, rx, ry) {
  for (let dy = -ry; dy <= ry; dy++) {
    const w = Math.floor(rx * Math.sqrt(1 - (dy / ry) ** 2));
    rect(c, color, x - w, y + dy, 2 * w + 1, 1);
  }
}
function texture(scene, key, w, h, paint) {
  if (scene.textures.exists(key)) return;
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  paint(canvas.getContext("2d"));
  scene.textures.addCanvas(key, canvas)?.setFilter?.(1);
}
function floor(c) {
  rect(c, "#233341", 0, 0, 480, 270);
  let seed = 741;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let y = 0; y < 270; y += 12) for (let x = -12; x < 480; x += 24) {
    const xx = x + ((y / 12) % 2) * 12;
    rect(c, "#2f4350", xx + 1, y + 1, 22, 10);
    rect(c, "#384e5c", xx + 2, y + 1, 20, 1);
    if (rand() < .45) rect(c, "#2b404c", xx + 4 + Math.floor(rand() * 15), y + 7, 3, 2);
  }
  // A stepped ring and scattered moss give the floor a readable boundary.
  for (let y = 0; y < 270; y++) for (let x = 0; x < 480; x++) {
    const d = ((x - 240) / 228) ** 2 + ((y - 135) / 122) ** 2;
    if (d > .95 && d < 1.02) rect(c, ((x + y) & 3) ? "#6a5a3f" : "#85734d", x, y, 1, 1);
    else if (d >= 1.02 && rand() < .19) rect(c, rand() < .5 ? "#365446" : "#426453", x, y, 2, 1);
  }
  for (const [x, y] of [[32,55],[448,55],[32,215],[448,215],[120,20],[360,20]]) {
    rect(c, "#202e38", x-5, y+5, 12, 4);
    rect(c, "#586b72", x-4, y-5, 9, 11);
    rect(c, "#819096", x-3, y-5, 7, 2);
    rect(c, "#bda35d", x-1, y-1, 3, 4);
  }
}
function boss(c) {
  const edge="#302637", shade="#69466d", mid="#976788", light="#c18b9d", gold="#e4b95b";
  oval(c, "#202733", 20, 33, 17, 3);
  rect(c, edge, 7, 27, 10, 7); rect(c, edge, 24, 27, 10, 7);
  rect(c, shade, 9, 27, 7, 5); rect(c, shade, 25, 27, 7, 5);
  oval(c, edge, 20, 19, 17, 14); oval(c, shade, 20, 19, 15, 12);
  oval(c, mid, 19, 16, 13, 9); oval(c, light, 15, 12, 6, 3);
  // Small stepped horns and a gold crest.
  for (let i=0;i<7;i++) {
    rect(c, edge, 5+i, 3+i, 4, 3); rect(c, gold, 6+i, 4+i, 2, 2);
    rect(c, edge, 32-i, 3+i, 4, 3); rect(c, gold, 33-i, 4+i, 2, 2);
  }
  rect(c, edge, 17, 3, 7, 9); rect(c, gold, 18, 4, 5, 6);
  rect(c, "#f8dd8a", 19, 4, 2, 3);
  rect(c, edge, 10, 15, 7, 3); rect(c, edge, 24, 15, 7, 3);
  rect(c, "#fff1ce", 12, 16, 4, 2); rect(c, "#fff1ce", 25, 16, 4, 2);
  rect(c, edge, 14, 16, 2, 2); rect(c, edge, 25, 16, 2, 2);
  oval(c, edge, 20, 23, 8, 4); oval(c, light, 20, 22, 6, 3);
  rect(c, shade, 17, 22, 2, 2); rect(c, shade, 22, 22, 2, 2);
}
export function drawRaid(scene) {
  texture(scene, FLOOR, 480, 270, floor);
  texture(scene, BOSS, 40, 38, boss);
  const map = scene.add.image(0, 0, FLOOR).setOrigin(0, 0)
    .setDisplaySize(RAID.width, RAID.height).setDepth(-1000).setVisible(false);
  return map;
}
export function drawRaidBoss(scene) {
  // External 64px boss sheet (idle frame 0) when its slot is active and loaded; else the built-in 40x38 canvas.
  const key = monsterTextureKey("kkureutan");
  if (externalMonster("kkureutan") && scene.textures.exists(key)) {
    return scene.add.image(RAID.bossX, RAID.bossY, key, 0).setOrigin(.5, .55)
      .setDisplaySize(80, 80).setDepth(RAID.bossY);
  }
  return scene.add.image(RAID.bossX, RAID.bossY, BOSS).setOrigin(.5, .55)
    .setDisplaySize(80, 76).setDepth(RAID.bossY);
}
// The painted warning uses the same endpoints and width as the server hit test.
export function drawChargeWarning(g, s, active = false) {
  g.clear();
  const dx = s.endX - s.pathX, dy = s.endY - s.pathY, len = Math.hypot(dx, dy);
  if (len < 1) return;
  const ux = dx / len, uy = dy / len, half = RAID.chargeWidth / 2;
  const p = (u, v) => ({ x: s.pathX + ux*u - uy*v, y: s.pathY + uy*u + ux*v });
  const corners = [p(0,-half),p(len,-half),p(len,half),p(0,half)];
  g.fillStyle(0xd9703a, active ? .08 : .16).beginPath().moveTo(corners[0].x, corners[0].y);
  for (const c of corners.slice(1)) g.lineTo(c.x,c.y);
  g.closePath().fillPath();
  g.lineStyle(1, 0xffe3aa, .85);
  for (let u=0;u<len;u+=12) {
    const a=p(u,-half+2), b=p(Math.min(len,u+8),half-2);
    g.lineBetween(a.x,a.y,b.x,b.y);
  }
  g.lineStyle(2,0xffb34f,1);
  for (let i=0;i<4;i++) {
    const a=corners[i], b=corners[(i+1)%4]; g.lineBetween(a.x,a.y,b.x,b.y);
  }
  g.fillStyle(0xfff1cd,1);
  for (let u=22;u<len-4;u+=32) {
    const a=p(u-6,-7), b=p(u+5,0), c=p(u-6,7);
    g.fillTriangle(a.x,a.y,b.x,b.y,c.x,c.y);
  }
}
export function drawRaidGate(scene) {
  const g = scene.add.graphics().setDepth(-800);
  const { x, y } = RAID_GATE;
  g.fillStyle(0x3b2514, 1).fillRect(x-25, y-9, 50, 18);
  g.fillStyle(0xb58a45, 1).fillRect(x-23, y-7, 46, 14);
  g.fillStyle(0x654927, 1).fillRect(x-19, y-5, 38, 10);
  g.fillStyle(0xf4d35e, 1).fillRect(x-3, y-6, 6, 3).fillRect(x-6, y-3, 12, 3).fillRect(x-2, y, 4, 4);
  const label = scene.add.text(x, y+9, "원정 입구", { fontFamily: "sans-serif", fontSize: "12px",
    color: "#fff1bd", stroke: "#3b2514", strokeThickness: 3 }).setOrigin(.5, 0).setDepth(-799);
  return { setVisible: v => { g.setVisible(v); label.setVisible(v); } };
}

// 모든 맵의 포탈: 바닥 타원 빛 위로 빛줄기와 알갱이가 솟구친다. 보스방 입구에는 어두운 석재 바닥·기둥·횃불 장식을 더한다.
// 그림만 담당한다. 이동 판정·충돌은 maps.mjs 그대로. 발판 테두리는 판정 타원(PORTAL_R)과 같은 크기다.
import { PORTAL_SPOTS, PORTAL_R } from '/maps.mjs';
import { lite, sight } from '/lite.mjs';

const W = PORTAL_R.rx * 2 + 4, FOOT = 84, H = FOOT + PORTAL_R.ry + 4, S = 2;   // 논리 px. 발판 중심은 그림의 (W/2, FOOT)
const TONE = {
  path: { core: '225,255,255', glow: '80,220,255', spark: '#c8fbff' },
  boss: { core: '255,244,200', glow: '255,92,70', spark: '#ffd76a' },
};
let live = [], focus = null, frameId = 0, last = 0;
export const setPortalFocus = (x, y) => { focus = x === undefined ? null : [x, y]; };

function draw(p, dt) {
  const g = p.g, tone = TONE[p.kind] ?? TONE.path;
  const near = focus && Math.hypot(focus[0] - p.x, focus[1] - p.y) < 60;
  p.boost += ((near ? 1 : 0) - p.boost) * Math.min(1, dt / 180);
  p.clock += dt * (1 + p.boost * 1.2);
  const t = p.clock, a = 1 + p.boost * 0.45, cx = W / 2;
  g.setTransform(S, 0, 0, S, 0, 0); g.clearRect(0, 0, W, H);
  g.globalCompositeOperation = 'source-over';
  // 발판 빛
  for (const [rx, ry, color, alpha] of [[PORTAL_R.rx, PORTAL_R.ry, tone.glow, .24], [18, 10, tone.glow, .55], [10, 5, tone.core, .9]]) {
    g.fillStyle = 'rgba(' + color + ',' + Math.min(1, alpha * a) + ')';
    g.beginPath(); g.ellipse(cx, FOOT, rx, ry, 0, 0, Math.PI * 2); g.fill();
  }
  // 테두리: 이 안에 발이 닿으면 넘어간다
  g.strokeStyle = 'rgba(' + tone.core + ',' + Math.min(1, .75 * a) + ')'; g.lineWidth = 1.5;
  g.beginPath(); g.ellipse(cx, FOOT, PORTAL_R.rx - .75, PORTAL_R.ry - .75, 0, 0, Math.PI * 2); g.stroke();
  // 빛기둥: 위로 갈수록 옅어진다
  // 그라데이션은 밝기(a)가 달라질 때만 새로 만든다
  const step = Math.round(a * 20) / 20;
  if (p.lit !== step) {
    p.lit = step;
    p.beams = [[17, tone.glow, .5], [10, tone.glow, .55], [4, tone.core, .8]].map(([half, color, alpha]) => {
      const beam = g.createLinearGradient(0, FOOT, 0, 4);
      beam.addColorStop(0, 'rgba(' + color + ',' + Math.min(1, alpha * step) + ')'); beam.addColorStop(1, 'rgba(' + color + ',0)');
      return [half, beam];
    });
  }
  for (const [half, beam] of p.beams) { g.fillStyle = beam; g.fillRect(cx - half, 4, half * 2, FOOT - 4); }
  // 솟구치는 빛줄기
  for (let i = 0; i < 6; i++) {
    const k = ((t / (900 + i * 90)) + i * 0.173) % 1, x = cx + Math.sin(i * 2.4) * 14, len = 14 + (i % 3) * 6;
    const y = FOOT - k * (FOOT - 8);
    g.fillStyle = 'rgba(' + tone.core + ',' + Math.min(1, (1 - k) * .85 * a) + ')';
    g.fillRect(x - 1, y - len, 2, len);
  }
  // 빛 알갱이(저사양은 수만 줄인다)
  const count = lite.on ? 6 : 18;
  g.fillStyle = tone.spark;
  for (let i = 0; i < count; i++) {
    const k = ((t / (1100 + (i % 5) * 160)) + i * 0.618) % 1, x = cx + Math.sin(i * 7.3 + k * 3) * (6 + (i % 4) * 5), size = i % 3 ? 1.5 : 2.5;
    g.globalAlpha = Math.min(1, (1 - k) * a);
    g.fillRect(x, FOOT - k * (FOOT - 6), size, size);
  }
  g.globalAlpha = 1;
}
function tick(now) {
  live = live.filter(p => p.el.isConnected);
  if (!live.length) { frameId = 0; return; }
  if (now - last >= 33) {   // 30fps 면 충분하다
    const dt = Math.min(80, now - last); last = now;
    for (const p of live) if (sight.has(p.x, p.y - 40)) draw(p, dt);   // 화면 밖 빛기둥은 그리지 않는다
  }
  frameId = requestAnimationFrame(tick);
}

const image = name => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = '/map/' + name + '.png'; });
const place = (el, x, y, z) => Object.assign(el.style, { left: x / 4.8 + '%', top: y / 2.7 + '%', zIndex: z });

// 보스방 입구 바닥: 어두운 석재 + 붉은 테두리 + 균열 + 해골
async function paintEntrance(g, w, h) {
  const tiles = await Promise.all([0, 1, 2, 3].map(i => image('dark_' + i)));
  g.save(); g.beginPath(); g.ellipse(w / 2, h / 2, w / 2 - 2, h / 2 - 2, 0, 0, Math.PI * 2); g.clip();
  g.fillStyle = '#2a2734'; g.fillRect(0, 0, w, h);
  for (let y = 0, j = 0; y < h; y += 32, j++) for (let x = 0, i = 0; x < w; x += 32, i++) { const t = tiles[(i % 2) + 2 * (j % 2)]; if (t) g.drawImage(t, x, y, 32, 32); }
  g.fillStyle = 'rgba(20,6,30,.42)'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(10,0,10,.85)'; g.lineWidth = 1.5;
  for (const line of [[[.5, .5], [.34, .38], [.24, .44], [.1, .34]], [[.5, .5], [.66, .66], [.7, .8], [.82, .86]], [[.5, .5], [.68, .36], [.9, .34]]]) {
    g.beginPath(); line.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * w, y * h)); g.stroke();
  }
  g.restore();
  g.beginPath(); g.ellipse(w / 2, h / 2, w / 2 - 3, h / 2 - 3, 0, 0, Math.PI * 2);
  g.lineWidth = 5; g.strokeStyle = '#1a1020'; g.stroke();
  g.lineWidth = 2; g.strokeStyle = '#e0483c'; g.setLineDash([9, 6]); g.stroke(); g.setLineDash([]);
  const skull = (x, y) => {
    g.fillStyle = '#e8e2cf'; g.fillRect(x - 4, y - 5, 9, 7); g.fillRect(x - 2, y + 2, 5, 2);
    g.fillStyle = '#241a22'; g.fillRect(x - 2, y - 2, 2, 2); g.fillRect(x + 1, y - 2, 2, 2);
  };
  const bone = (x, y, dx) => { g.strokeStyle = '#d8d0bc'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx, y + 4); g.stroke(); };
  skull(w * .2, h * .7); skull(w * .78, h * .2); skull(w * .3, h * .18);
  bone(w * .24, h * .74, 10); bone(w * .7, h * .24, -9); bone(w * .62, h * .78, 11);
}
function decorate(world, x, y) {
  const floor = document.createElement('canvas'), w = 128, h = 86;
  floor.width = w * S; floor.height = h * S; floor.className = 'portal-floor'; floor.setAttribute('aria-hidden', 'true');
  floor.style.width = w / 4.8 + '%'; place(floor, x, y, 0);
  const g = floor.getContext('2d'); g.imageSmoothingEnabled = false; g.scale(S, S);
  paintEntrance(g, w, h);
  world.append(floor);
  for (const [name, dx, dy] of [['pillar_0', -42, -4], ['pillar_0', 42, -4], ['torch_0', -30, 30], ['torch_1', 30, 30], ['rubble', -52, 34]]) {
    const img = document.createElement('img');
    img.className = 'obj portal-deco'; img.alt = '';
    place(img, x + dx, y + dy, Math.round((y + dy) / 2.7 * 10));
    img.onload = () => { img.style.width = img.naturalWidth / 2.5 / 4.8 + '%'; };
    img.src = '/map/' + name + '.png';
    world.append(img);
  }
}

export function addPortals(world, zone) {
  for (const [x, y, kind, entrance] of PORTAL_SPOTS[zone] ?? []) {
    if (entrance) decorate(world, x, y);
    const el = document.createElement('canvas');
    el.width = W * S; el.height = H * S; el.className = 'portal-fx ' + kind; el.setAttribute('aria-hidden', 'true');
    if (kind === 'seal') el.hidden = true;   // 봉인이 풀리면 desert-view 가 켠다
    el.style.width = W / 4.8 + '%'; el.style.translate = '-50% -' + FOOT / H * 100 + '%'; place(el, x, y, Math.max(1, Math.round(y / 2.7 * 10) - 2));
    world.append(el);
    live.push({ el, g: el.getContext('2d'), x, y, kind, boost: 0, clock: x * 7 });
  }
  if (!frameId && live.length) frameId = requestAnimationFrame(tick);
}

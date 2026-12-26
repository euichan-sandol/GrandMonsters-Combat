// 보스 장판 전조(화면 전용): 옅은 위험 구역 + 발동 시점까지 차오르는 게이지 + 픽셀 테두리.
// 발동 직전 0.25초는 테두리가 점멸한다(백스텝 타이밍). 판정·피해·기믹은 서버가 정한다.
export const BLINK_MS = 250;
const TAU = Math.PI * 2;

export const inBlink = leftMs => leftMs > 0 && leftMs <= BLINK_MS;
export const blinkOn = (leftMs, now, still = false) => inBlink(leftMs) && (still || Math.floor(now / 60) % 2 === 0);

// 모양: (g, k) 로 k(0~1)만큼 차오른 윤곽을 그린다
export const circle = (x, y, r) => (g, k) => g.arc(x, y, Math.max(1, r * k), 0, TAU);
export const cone = (x, y, r, at, half) => half >= Math.PI ? circle(x, y, r) : (g, k) => { g.moveTo(x, y); g.arc(x, y, Math.max(1, r * k), at - half, at + half); g.closePath(); };
export const rect = (x, y, ux, uy, len, half) => (g, k) => {
  const nx = -uy * half, ny = ux * half, l = len * k;
  g.moveTo(x + nx, y + ny); g.lineTo(x + nx + ux * l, y + ny + uy * l); g.lineTo(x - nx + ux * l, y - ny + uy * l); g.lineTo(x - nx, y - ny); g.closePath();
};
// 끝이 둥근 돌진 길(폭이 판정 그대로)
export const capsule = (ax, ay, bx, by, r) => (g, k) => {
  const at = Math.atan2(by - ay, bx - ax), x = ax + (bx - ax) * k, y = ay + (by - ay) * k;
  g.arc(x, y, r, at - Math.PI / 2, at + Math.PI / 2); g.arc(ax, ay, r, at + Math.PI / 2, at + Math.PI * 1.5); g.closePath();
};
export const ring = (x, y, outer, inner) => (g, k) => { g.arc(x, y, inner + (outer - inner) * k, 0, TAU); g.moveTo(x + inner, y); g.arc(x, y, inner, 0, TAU, true); };
// 진행 방향 표시에 쓰는 축
export const lane = (ax, ay, bx, by, half) => { const len = Math.hypot(bx - ax, by - ay) || 1; return { x: ax, y: ay, ux: (bx - ax) / len, uy: (by - ay) / len, len, half }; };

// 흐르는 점선과 화살표(직선 돌진·브레스·조류)
function arrows(g, { x, y, ux, uy, len, half }, now, still) {
  const s = Math.min(16, half * .42), gap = 46, shift = still ? 0 : now / 14 % gap;
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.setLineDash([10, 9]); g.lineDashOffset = still ? 0 : -(now / 14 % 19);
  g.lineWidth = 2; g.strokeStyle = 'rgba(255,240,220,.4)';
  g.beginPath(); g.moveTo(x, y); g.lineTo(x + ux * len, y + uy * len); g.stroke(); g.setLineDash([]);
  g.lineWidth = 3; g.strokeStyle = 'rgba(255,240,220,.6)';
  for (let d = 30 + shift; d < len - 4; d += gap) {
    const px = x + ux * d, py = y + uy * d;
    g.beginPath(); g.moveTo(px - ux * s - uy * s, py - uy * s + ux * s); g.lineTo(px, py); g.lineTo(px - ux * s + uy * s, py - uy * s - ux * s); g.stroke();
  }
}

// rgb 는 '255,80,60' 꼴. k = 지난 시간 비율, left = 남은 ms
export function drawTelegraph(g, shape, { k, left, rgb = '255,70,50', now = 0, still = false, flow = null }) {
  const fill = Math.max(0, Math.min(1, k)), flash = blinkOn(left, now, still);
  const path = scale => { g.beginPath(); shape(g, scale); };
  g.save(); g.setLineDash([]); g.lineJoin = 'miter';
  path(1); g.fillStyle = 'rgba(' + rgb + ',.2)'; g.fill();
  path(fill); g.fillStyle = 'rgba(' + rgb + ',.3)'; g.fill(); g.lineWidth = 2; g.strokeStyle = 'rgba(255,236,190,.85)'; g.stroke();   // 차오르는 게이지 링
  if (flow) arrows(g, flow, now, still);
  path(1);
  if (flash) { g.fillStyle = 'rgba(255,255,255,.16)'; g.fill(); }
  g.lineWidth = 5; g.strokeStyle = 'rgba(40,6,6,.8)'; g.stroke();
  g.lineWidth = flash ? 3.5 : 2; g.strokeStyle = flash ? '#ffffff' : 'rgb(' + rgb + ')'; g.stroke();
  g.restore();
}

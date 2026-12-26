// 사냥터 바닥을 캔버스 한 장(1600x405)에 그린다. 물체 그림은 map-view.mjs 가 겹친다.
import { W, H, TIERS, ROAD, PONDS, hash } from './field-terrain.mjs';

export function paintField(g) {
  // 티어별 바닥색. 경계는 16px 칸을 섞어 부드럽게 넘어간다.
  const tile = 8;
  for (let y = 0; y < H; y += tile) for (let x = 0; x < W; x += tile) {
    const jitter = (hash(x, y, 3) - 0.5) * 40;
    const tier = TIERS.find(t => x + jitter < t.x1) ?? TIERS.at(-1);
    g.fillStyle = tier.ground[hash(x >> 4, y >> 4, 5) < 0.6 ? 0 : 1];
    g.fillRect(x, y, tile, tile);
  }
  // 풀·자갈 무늬
  for (let i = 0; i < 2600; i++) {
    const x = hash(i, 1) * W | 0, y = hash(i, 2) * H | 0;
    g.fillStyle = x > 1200 ? 'rgba(200,190,220,.22)' : 'rgba(20,50,20,.25)';
    g.fillRect(x, y, x > 1200 ? 3 : 1, 2);
  }
  // 폐허의 석판
  g.strokeStyle = 'rgba(20,16,30,.5)'; g.lineWidth = 1;
  for (let y = 18; y < H - 20; y += 34) for (let x = 1220 + (y / 34 % 2 ? 18 : 0); x < 1570; x += 44) if (hash(x, y, 8) < 0.55) g.strokeRect(x, y, 34, 26);
  g.lineCap = g.lineJoin = 'round';
  const road = (width, style) => {
    g.lineWidth = width; g.strokeStyle = style; g.beginPath();
    g.moveTo(...ROAD[0]);
    for (let i = 1; i < ROAD.length - 1; i++) g.quadraticCurveTo(ROAD[i][0], ROAD[i][1], (ROAD[i][0] + ROAD[i + 1][0]) / 2, (ROAD[i][1] + ROAD[i + 1][1]) / 2);
    g.lineTo(...ROAD.at(-1)); g.stroke();
  };
  road(34, '#8f7450'); road(29, '#c4a574');
  for (let i = 0; i < 500; i++) {
    const k = hash(i, 9) * (ROAD.length - 1), j = Math.min(ROAD.length - 2, k | 0), t = k - j;
    g.fillStyle = i % 2 ? '#b39464' : '#d3b684';
    g.fillRect(ROAD[j][0] + (ROAD[j + 1][0] - ROAD[j][0]) * t + hash(i, 4) * 18 - 9, ROAD[j][1] + (ROAD[j + 1][1] - ROAD[j][1]) * t + hash(i, 6) * 18 - 9, 2, 2);
  }
  // 연못(통과 가능)
  for (const [x, y, rx, ry] of PONDS) {
    g.beginPath(); g.ellipse(x, y, rx + 3, ry + 3, 0, 0, Math.PI * 2); g.fillStyle = '#9b7b4c'; g.fill();
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fillStyle = '#4aaeb0'; g.fill();
    g.fillStyle = '#c8eeea'; g.fillRect(x - rx / 2, y - 3, 8, 1); g.fillRect(x + 4, y + 4, 6, 1);
  }
  // 깊은 숲의 석조 아치 윗돌(기둥 두 개 위에 걸친다. 아래는 지나갈 수 있다)
  g.fillStyle = '#6c6980'; g.fillRect(956, 136, 66, 9);
  g.fillStyle = '#8b889c'; g.fillRect(956, 136, 66, 3);
  // 북동쪽 출구 포탈
  g.save(); g.translate(1590, 108);
  for (const [r, c] of [[26, 'rgba(150,90,255,.35)'], [18, 'rgba(180,130,255,.6)'], [9, 'rgba(240,225,255,.9)']]) { g.beginPath(); g.ellipse(0, 0, r * 0.55, r, 0, 0, Math.PI * 2); g.fillStyle = c; g.fill(); }
  g.restore();
}

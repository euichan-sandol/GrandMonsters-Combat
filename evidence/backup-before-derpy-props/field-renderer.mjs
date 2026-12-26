// 사냥터 바닥을 캔버스 한 장(1600x405)에 그린다. 물체 그림은 map-view.mjs 가 겹친다.
import { W, H, TIERS, ROAD, PONDS, hash } from './field-terrain.mjs';

// tiles: 32x32 바닥 타일 { meadow, flower, grass, forest, ruins: [img], dirt: img }
export function paintField(g, tiles) {
  // 티어별 바닥. 경계는 8px 칸을 섞어 부드럽게 넘어간다.
  const cell = 8, size = 32;
  const pick = (id, h) => id === 1 ? (h < 0.8 ? tiles.meadow[h * 997 % 3 | 0] : tiles.flower[h * 991 % 3 | 0])
    : (id === 2 ? tiles.grass : id === 3 ? tiles.forest : tiles.ruins)[h * 983 % (id === 2 ? 6 : id === 3 ? 3 : 4) | 0];
  for (let y = 0; y < H; y += cell) for (let x = 0; x < W; x += cell) {
    const jitter = (hash(x, y, 3) - 0.5) * 40;
    const tier = TIERS.find(t => x + jitter < t.x1) ?? TIERS.at(-1);
    g.drawImage(pick(tier.id, hash(x / size | 0, y / size | 0, 5)), x % size, y % size, cell, cell, x, y, cell, cell);
    // 숲은 마을 잔디를 어둡게, 깊은 숲은 살짝 그늘지게
    if (tier.id === 2 || tier.id === 3) { g.fillStyle = tier.id === 2 ? 'rgba(25,70,30,.34)' : 'rgba(8,30,20,.22)'; g.fillRect(x, y, cell, cell); }
  }
  g.lineCap = g.lineJoin = 'round';
  const road = (width, style) => {
    g.lineWidth = width; g.strokeStyle = style; g.beginPath();
    g.moveTo(...ROAD[0]);
    for (let i = 1; i < ROAD.length - 1; i++) g.quadraticCurveTo(ROAD[i][0], ROAD[i][1], (ROAD[i][0] + ROAD[i + 1][0]) / 2, (ROAD[i][1] + ROAD[i + 1][1]) / 2);
    g.lineTo(...ROAD.at(-1)); g.stroke();
  };
  road(34, '#8f6a45'); road(29, g.createPattern(tiles.dirt, 'repeat'));
  // 연못(통과 가능)
  for (const [x, y, rx, ry] of PONDS) {
    g.beginPath(); g.ellipse(x, y, rx + 3, ry + 3, 0, 0, Math.PI * 2); g.fillStyle = '#9b7b4c'; g.fill();
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fillStyle = '#4aaeb0'; g.fill();
    g.fillStyle = '#c8eeea'; g.fillRect(x - rx / 2, y - 3, 8, 1); g.fillRect(x + 4, y + 4, 6, 1);
  }
  // 북동쪽 출구 포탈
  g.save(); g.translate(1590, 108);
  for (const [r, c] of [[26, 'rgba(150,90,255,.35)'], [18, 'rgba(180,130,255,.6)'], [9, 'rgba(240,225,255,.9)']]) { g.beginPath(); g.ellipse(0, 0, r * 0.55, r, 0, 0, Math.PI * 2); g.fillStyle = c; g.fill(); }
  g.restore();
}

// 어두운 숲 바닥을 캔버스 한 장(W x H)에 그린다. 기존 타일에 보랏빛을 덧입힌다.
import { W, H, LAIR, GATE, CHOKES } from './dark-terrain.mjs';
import { hash } from './field-terrain.mjs';
import { surface, material, ground, scatter, road, stones, paint, all, oval, wavy, path } from './ground.mjs';

// tiles: { grass: [img], forest: [img], dirt: img }
export function paintDark(g, tiles) {
  const art = surface(W, H), floor = material(tiles.grass), woods = material(tiles.forest);
  ground(art, all(W, H), floor, { tint: [40, 26, 62, .66] });
  for (let i = 0; i < 40; i++) {
    const x = hash(i, 1, 31) * W, y = hash(i, 2, 31) * H;
    ground(art, wavy(oval(x, y, 20 + hash(i, 3, 31) * 44, 12 + hash(i, 4, 31) * 22), 9, i), woods, { tint: [28, 16, 40, .55], seed: i, feather: 11 });
  }
  scatter(art, all(W, H), woods, { cell: 24, chance: .55, seed: 2 });
  scatter(art, all(W, H), floor, { cell: 19, chance: .4, seed: 4 });
  paint(art, all(W, H), () => [24, 6, 44, .46]);
  // 입구에서 공터까지의 흙길(길목의 열린 곳을 차례로 지난다)
  const way = [[100, H + 20]];
  for (let t = .1; t <= 1; t += .1) way.push([(1 - t) ** 2 * 100 + 2 * (1 - t) * t * 110 + t * t * 260, (1 - t) ** 2 * (H + 10) + 2 * (1 - t) * t * 240 + t * t * 220]);
  for (const { x, gap: [a, b] } of CHOKES) { const y = (a + b) / 2; way.push([x - 90, y], [x + 90, y]); }
  way.push([LAIR.x - LAIR.rx - 40, 212], [LAIR.x - 70, 212]);
  road(art, wavy(path(way, 30), 4, 33), { base: [112, 82, 104], details: material([tiles.dirt]).details.slice(0, 2) }, { rim: '#33223c', lip: '#5d4258', pebbles: .15, tufts: woods });
  // 버섯킹 공터: 둥근 돌바닥과 보랏빛 균사 고리
  stones(art, wavy(oval(LAIR.x, LAIR.y, LAIR.rx, LAIR.ry), 4, 35), { size: 15, colors: ['#6a5a7c', '#5f5071', '#736286', '#584a69'], mortar: '#2f2240', rim: '#2b1838', moss: '#6a3f8a', seed: 9 });
  g.drawImage(art.canvas, 0, 0);
  g.beginPath(); g.ellipse(LAIR.x, LAIR.y, LAIR.rx - 6, LAIR.ry - 6, 0, 0, Math.PI * 2);
  g.lineWidth = 2; g.strokeStyle = '#9b5fd0'; g.setLineDash([10, 8]); g.stroke(); g.setLineDash([]);
  // 남쪽 출구 표시
  g.fillStyle = 'rgba(210,190,120,.28)'; g.fillRect(GATE.left, H - 16, GATE.right - GATE.left, 16);
  // 떠다니는 포자 점
  for (let i = 0; i < 160; i++) {
    g.fillStyle = i % 3 ? 'rgba(180,120,235,.5)' : 'rgba(150,230,110,.45)';
    g.fillRect(hash(i, 7, 2) * W | 0, hash(i, 13, 4) * H | 0, 2, 2);
  }
}

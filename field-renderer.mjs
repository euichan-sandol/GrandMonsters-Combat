// 사냥터 바닥을 캔버스 한 장(W x H)에 그린다. 물체 그림은 map-view.mjs 가 겹친다.
import { W, H, TIERS, ROAD, NORTH_ROAD, PONDS, hash } from './field-terrain.mjs';
import { surface, material, ground, scatter, road, stones, paint, soft, noise, all, rect, oval, union, wavy, path } from './ground.mjs';

// tiles: 바닥 타일 { meadow, flower, grass, forest, ruins: [img], dirt: img, ponds: [img] }
export function paintField(g, tiles) {
  const art = surface(W, H);
  const grass = material(tiles.grass), meadow = material(tiles.meadow), flower = material(tiles.flower), woods = material(tiles.forest);
  // 티어 경계는 세로선 대신 크게 굽이치는 선으로 섞는다
  const region = t => Object.assign((x, y) => x - (t.x0 - 18 + (noise(x, y, 46, t.id) - .5) * 70 + (noise(x, y, 11, t.id + 5) - .5) * 18), { box: [Math.max(0, t.x0 - 50), 0, W, H] });
  const [one, two, three, four] = TIERS;
  ground(art, all(W, H), meadow);
  scatter(art, rect(0, 0, two.x0 + 50, H), meadow, { cell: 15, chance: .55 });
  scatter(art, rect(0, 0, two.x0 - 20, H), flower, { cell: 34, chance: .28, seed: 9, clump: 1 });
  // 숲: 짙은 풀밭
  ground(art, region(two), grass, { tint: [34, 84, 36, .36], seed: 3, feather: 36 });
  scatter(art, rect(two.x0 - 56, 0, 92, H), grass, { cell: 12, chance: .5, seed: 41, clump: .5 });
  scatter(art, region(two), woods, { cell: 40, chance: .3, seed: 4, clump: 1 });
  scatter(art, region(two), grass, { cell: 17, chance: .4, seed: 6 });
  paint(art, region(two), soft(() => [25, 70, 30, .22], 36));
  // 깊은 숲: 더 어두운 풀밭 + 흙 드러난 자리 + 덤불
  ground(art, region(three), grass, { tint: [44, 62, 34, .55], seed: 7, feather: 36 });
  scatter(art, rect(three.x0 - 56, 0, 92, H), woods, { cell: 18, chance: .4, seed: 43, clump: .5 });
  for (let i = 0; i < 26; i++) {
    const x = three.x0 + 40 + hash(i, 1, 8) * (four.x0 - three.x0 - 60), y = 20 + hash(i, 2, 8) * (H - 40);
    ground(art, wavy(oval(x, y, 18 + hash(i, 3, 8) * 34, 10 + hash(i, 4, 8) * 18), 8, i), woods, { seed: i, tint: [30, 30, 16, .2], feather: 9 });
  }
  scatter(art, region(three), woods, { cell: 27, chance: .6, seed: 12 });
  paint(art, region(three), soft(() => [8, 30, 20, .18], 36));
  // 폐허: 깨진 판석 사이로 흙과 이끼
  ground(art, region(four), woods, { tint: [70, 66, 78, .7], seed: 14, feather: 30 });
  scatter(art, rect(four.x0 - 48, 0, 90, H), woods, { cell: 16, chance: .45, seed: 45, clump: .5 });
  const slabs = Object.assign((x, y) => Math.min(region(four)(x, y) - 14, (noise(x, y, 44, 22) * .7 + noise(x, y, 13, 23) * .3 - .4) * 60), { box: [four.x0 - 40, 0, W, H] });
  stones(art, slabs, { size: 22, square: 1, colors: ['#625d70', '#6b6579', '#5a5567', '#736c80'], mortar: '#3b3647', rim: '#3b3647', moss: '#56713c', seed: 18 });
  scatter(art, region(four), grass, { cell: 26, chance: .25, seed: 19, clump: 1 });
  const north = wavy(path([...NORTH_ROAD, [NORTH_ROAD.at(-1)[0], -30]], 32), 3, 25);
  const points = [];
  for (let i = 1; i < ROAD.length - 1; i++) {
    const a = i === 1 ? ROAD[0] : [(ROAD[i - 1][0] + ROAD[i][0]) / 2, (ROAD[i - 1][1] + ROAD[i][1]) / 2], c = ROAD[i], b = [(ROAD[i][0] + ROAD[i + 1][0]) / 2, (ROAD[i][1] + ROAD[i + 1][1]) / 2];
    for (let t = 0; t < 1; t += .2) points.push([0, 1].map(k => (1 - t) ** 2 * a[k] + 2 * (1 - t) * t * c[k] + t * t * b[k]));
  }
  points.push(ROAD.at(-1));
  road(art, union(wavy(path(points, 30), 4, 26), north), material([tiles.dirt]), { rim: '#7d5c38', lip: '#a47c50', tufts: grass });
  g.drawImage(art.canvas, 0, 0);
  // 북쪽 길 가장자리 돌
  for (let y = 14; y < 190; y += 22) for (const side of [-24, 24]) {
    const x = NORTH_ROAD[0][0] + side + (hash(y, side, 9) - 0.5) * 8;
    g.fillStyle = '#4d4a55'; g.beginPath(); g.ellipse(x, y + 2, 6, 4, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#a9a6b2'; g.beginPath(); g.ellipse(x, y, 5, 3.5, 0, 0, Math.PI * 2); g.fill();
  }
  // 연못·징검다리(통과 가능)
  PONDS.forEach(([x, y, rx, ry], i) => g.drawImage(tiles.ponds[i % tiles.ponds.length], x - rx - 3, y - ry - 3, (rx + 3) * 2, (ry + 3) * 2));
}

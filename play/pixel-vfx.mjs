// 픽셀 시트 VFX: 전투 공용 4종(베기·타격·치명타·얼음 파편)과 희귀 보물상자. combat-fx 의 캔버스에 함께 그린다(DOM 없음).
import { createPool } from '/pool.mjs';
import { lite } from '/lite.mjs';

export const VFX = {
  combat: { src: '/vfx/combat-vfx.png', cell: 128, cols: 5, rows: 4 },
  // 베기·물보라·화염·번개 4프레임(tools/build_vfx_v1.py). 한 프레임 50ms
  v1: { src: '/vfx/vfx-v1.png', cell: 128, cols: 4, rows: 4 },
  chest: { src: '/vfx/rare-drop-chest.png', cell: 64, cols: 4, rows: 4, pivotY: 60 },
  // 줄, 재생 시간(ms)
  kinds: { slash: { row: 0, life: 220 }, spark: { row: 1, life: 240 }, crit: { row: 2, life: 340 }, ice: { row: 3, life: 420 },
    vfx_slash: { row: 0, life: 200, sheet: 'v1' }, vfx_water: { row: 1, life: 200, sheet: 'v1' }, vfx_fire: { row: 2, life: 200, sheet: 'v1' }, vfx_lightning: { row: 3, life: 200, sheet: 'v1' } },
  cap: 40, liteCap: 14,
  // 결과 칸에서 초승달 바깥 끝까지의 거리(px). 판정 거리를 이것으로 나눠 배율을 정한다.
  slashEdge: 53,
  fall: 440, settle: 700, glint: 170, open: 130, beam: 300, coins: 160, fade: 450,
  openReach: 30, autoOpen: 30000, maxChests: 6,
};
const ESSENTIAL = new Set(['slash', 'ice', 'vfx_slash']);   // 저사양에서도 남기는 것

async function slice({ src, cell, cols, rows }) {
  const blob = await (await fetch(src)).blob();
  return Promise.all(Array.from({ length: rows }, (_, row) =>
    Promise.all(Array.from({ length: cols }, (_, col) => createImageBitmap(blob, col * cell, row * cell, cell, cell)))));
}

export function createPixelVfx() {
  const pool = createPool(VFX.cap, { kind: '', x: 0, y: 0, born: 0, life: 1, angle: 0, scale: 1, mirror: false, tint: '' });
  const chests = [], tints = new Map();
  let combat = null, chest = null, v1 = null;
  const stats = { slash: 0, spark: 0, crit: 0, ice: 0, chests: 0, opened: 0, culled: 0, vfx_slash: 0, vfx_water: 0, vfx_fire: 0, vfx_lightning: 0 };
  const ready = Promise.all([slice(VFX.combat), slice(VFX.chest), slice(VFX.v1)]).then(([a, b, c]) => { combat = a; chest = b; v1 = c; return true; })
    .catch(e => { console.warn('pixel vfx unavailable', e); return false; });

  // 변형 무기 색: 칸마다 한 번만 물들여 둔다
  function dyed(col, rgb, multiply) {
    const key = col + '|' + rgb + (multiply ? '|' + multiply : '');
    if (!tints.has(key)) {
      const c = document.createElement('canvas'); c.width = c.height = VFX.combat.cell;
      const g = c.getContext('2d');
      const source = multiply ? v1[0][col] : combat[0][col];
      g.drawImage(source, 0, 0);
      // 'color': 밝기는 그림 것, 색만 바꾼다(금빛 검기)
      g.globalCompositeOperation = multiply === 'color' ? 'color' : multiply ? 'multiply' : 'source-atop'; g.globalAlpha = multiply ? 1 : 0.65; g.fillStyle = 'rgb(' + rgb + ')'; g.fillRect(0, 0, c.width, c.height);
      if (multiply) { g.globalCompositeOperation = 'destination-in'; g.drawImage(source, 0, 0); }
      tints.set(key, c);
    }
    return tints.get(key);
  }

  // opts: angle(라디안), scale, mirror(세로 뒤집기: 되받아 베기·왼쪽 향함), delay, tint('r,g,b')
  function spawn(kind, x, y, { angle = 0, scale = 1, mirror = false, delay = 0, tint = '', multiply = false, alpha = 1 } = {}) {
    if (!combat) return false;
    // 같은 자리의 같은 폭발이 겹쳐 오면 한 번만 그린다
    if (kind.startsWith('vfx_') && kind !== 'vfx_slash' && pool.items.slice(0, pool.length).some(p => p.kind === kind && Math.hypot(p.x - x, p.y - y) < 24 && Math.abs(p.born - performance.now() - Math.max(0, delay)) < 80)) return true;
    // 감옥 파괴와 빙결 해제가 같은 자리에서 함께 오면 한 번만
    if (kind === 'ice' && pool.items.some(p => p.kind === 'ice' && Math.hypot(p.x - x, p.y - y) < 30 && Math.abs(p.born - performance.now() - Math.max(0, delay)) < 250)) return true;
    const cap = lite.on ? VFX.liteCap : VFX.cap;
    if (pool.length >= cap) {
      const i = pool.items.findIndex(p => !ESSENTIAL.has(p.kind));
      if (i >= 0) pool.release(i);
      else if (!ESSENTIAL.has(kind)) return true;   // 핵심 연출로 꽉 찼으면 새 타격 불꽃은 버린다
      else pool.release(0);
    }
    Object.assign(pool.take(), { kind, x, y, born: performance.now() + Math.max(0, delay), life: VFX.kinds[kind].life, angle, scale, mirror, tint, multiply, alpha });
    stats[kind]++;
    return true;
  }

  const outside = (seen, x, y, r) => seen && (x + r < seen[0] || x - r > seen[0] + seen[2] || y + r < seen[1] || y - r > seen[1] + seen[3]);

  function drawEffects(ctx, t, seen) {
    const size = VFX.combat.cell, cols = VFX.combat.cols;
    for (let i = pool.length - 1; i >= 0; i--) {
      const e = pool.items[i], p = (t - e.born) / e.life;
      if (p >= 1) { pool.release(i); continue; }
      if (p < 0) continue;
      if (outside(seen, e.x, e.y, size * e.scale / 2)) { stats.culled++; continue; }
      const spec = VFX.kinds[e.kind], extra = spec.sheet === 'v1';
      const n = extra ? VFX.v1.cols : cols, col = Math.min(n - 1, p * n | 0);
      ctx.save();
      ctx.globalAlpha = (p > 0.8 ? (1 - p) * 5 : 1) * (e.alpha ?? 1);
      ctx.translate(Math.round(e.x), Math.round(e.y));
      if (e.angle) ctx.rotate(e.angle);
      ctx.scale(e.scale, e.mirror ? -e.scale : e.scale);
      ctx.drawImage(e.tint && (!extra || e.multiply) ? dyed(col, e.tint, e.multiply) : (extra ? v1 : combat)[spec.row][col], -size / 2, -size / 2);
      ctx.restore();
    }
  }

  // ── 희귀 보물상자: 낙하(1행) → 닫힌 채 반짝임(2행) → 열림(3행) → 금화 여운 후 소멸(4행)
  function addChest({ x, y, name }, onOpen) {
    if (!chest) return false;
    if (chests.length >= VFX.maxChests) open(chests.find(c => c.state === 'closed') ?? chests[0]);
    chests.push({ x, y, name, onOpen, born: performance.now(), state: 'closed', openAt: 0 });
    stats.chests++;
    return true;
  }
  function open(c) {
    if (!c || c.state !== 'closed') return;
    c.state = 'open'; c.openAt = performance.now(); stats.opened++;
    c.onOpen?.();
  }
  // 내 캐릭터가 가까이 가면 연다. 착지해 놓인 모습이 잠깐은 보여야 한다.
  function near(x, y) {
    const now = performance.now();
    for (const c of chests) if (c.state === 'closed' && now - c.born >= VFX.fall + VFX.settle && Math.hypot(c.x - x, c.y - y) <= VFX.openReach) open(c);
  }
  const openTime = VFX.open * 3 + VFX.beam, coinTime = VFX.coins * VFX.chest.cols;
  function chestFrame(c, t) {
    if (c.state === 'closed') {
      const age = Math.max(0, t - c.born);
      if (age < VFX.fall) return { row: 0, col: Math.min(3, age / VFX.fall * 4 | 0), lift: Math.max(0, 1 - age / (VFX.fall / 2)) * 36, alpha: 1 };
      return { row: 1, col: ((age - VFX.fall) / VFX.glint | 0) % 4, lift: 0, alpha: 1 };
    }
    const age = Math.max(0, t - c.openAt);
    if (age < openTime) return { row: 2, col: age < VFX.open * 2 ? age / VFX.open | 0 : age < VFX.open * 2 + VFX.beam ? 2 : 3, lift: 0, alpha: 1 };
    const rest = age - openTime;
    if (rest >= coinTime + VFX.fade) return null;
    return { row: 3, col: Math.min(3, rest / VFX.coins | 0), lift: 0, alpha: rest < coinTime ? 1 : 1 - (rest - coinTime) / VFX.fade };
  }
  function drawChests(ctx, t, seen) {
    const { cell, pivotY } = VFX.chest;
    for (let i = chests.length - 1; i >= 0; i--) {
      const c = chests[i];
      if (c.state === 'closed' && t - c.born > VFX.autoOpen) open(c);
      const f = chestFrame(c, t);
      if (!f) { chests.splice(i, 1); continue; }
      if (outside(seen, c.x, c.y - 20, cell)) continue;
      ctx.globalAlpha = f.alpha;
      ctx.drawImage(chest[f.row][f.col], Math.round(c.x - cell / 2), Math.round(c.y - pivotY - f.lift));
      // 이름표는 놓여 있을 때만, 상자 바로 위에(열릴 때의 빛기둥과 겹치지 않는다)
      if (c.state === 'closed' && f.row === 1 && c.name) {
        const y = Math.round(c.y - 42), x = Math.round(c.x);
        ctx.font = 'bold 7px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        ctx.lineJoin = 'round'; ctx.lineWidth = 2; ctx.strokeStyle = '#2a0f45'; ctx.strokeText(c.name, x, y);
        ctx.fillStyle = '#f3e3ff'; ctx.fillText(c.name, x, y);
      }
      ctx.globalAlpha = 1;
    }
  }

  return {
    ready, stats, spawn, near, addChest,
    get loaded() { return Boolean(combat); },
    busy: () => pool.length > 0 || chests.length > 0,
    chestCount: () => chests.length,
    drawChests, drawEffects,
    // 지역 이동 등으로 화면을 비울 때: 안 연 상자는 연 것으로 치고 알림을 내보낸다
    clear() { for (const c of chests) open(c); chests.length = 0; pool.clear(); },
  };
}

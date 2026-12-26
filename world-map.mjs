// 전체 지도: 구역과 포탈 연결을 읽어 노드·연결선을 만든다. 새 구역은 maps.mjs 에 더하면 여기를 고치지 않아도 나온다.
// 구역 정의(ZONES)의 선택 항목: worldPos {col,row} · theme '#색' · level · boss '보스 이름' · monsters ['이름'] · safe
import { ZONES, ZONE_TITLES, PORTAL_LINKS, GATE_AT, GATES, DOORS, zoneSizeOf, baseZone, VOLCANO, SNOW, DESERT_AREAS } from './maps.mjs';
import { FIELD_SPAWNS } from './field-terrain.mjs';
import * as DARK from './dark-terrain.mjs';
import { SPAWNS as DESERT_SPAWNS, LOOK as DESERT_LOOK } from './desert-terrain.mjs';

const THEME = { village: '#f2c14e', inn: '#d99a6c', shore: '#f08fb0', field: '#6cbf5c', boss: '#c65a4a', dark: '#8a63b8', mushroom: '#a455a8',
  volcano: '#e8703a', altar: '#c4472f', snow: '#8fd0f0', throne: '#5aa9e6', desert: '#e3c27a', oasis: '#5fc7b2', canyon: '#cf9a58', sphinx: '#d9ad62', anubis: '#b98a2e', abyssal_sanctum: '#2f9fb0', abyssal_lair: '#1d6f8f', sky_citadel: '#cfd8ff' };
const BOSS = { boss: ['꾸르탄', 1], mushroom: ['포자왕 버섯킹', 2], altar: ['심연의 골렘 로드', 3], throne: ['빙결 거인', 4], anubis: ['태양신 아누비스', 5], sky_citadel: ['천공의 수호자', 7], abyssal_lair: ['심해 감시자', 6] };
const FIELD_NAMES = { slime: '슬라임', acorn: '도토리 몬스터', mushroom: '포자 버섯', goblin: '고블린', armedGoblin: '무장 고블린', boar: '야생 멧돼지', golem: '폐허 룬 골렘', skeletonKnight: '폐허 해골 기사' };
const names = (spawns = [], look) => [...new Set(spawns.map(([type]) => [look[type]].flat()[0] ?? type))];
const MONSTERS = {
  field: () => names(FIELD_SPAWNS, FIELD_NAMES), dark: () => names(DARK.SPAWNS, DARK.LOOK), volcano: () => names(VOLCANO.SPAWNS, VOLCANO.LOOK),
  snow: () => names(SNOW.SPAWNS, SNOW.LOOK), oasis: () => names(DESERT_SPAWNS.oasis, DESERT_LOOK), canyon: () => names(DESERT_SPAWNS.canyon, DESERT_LOOK),
  sphinx: () => names(DESERT_SPAWNS.sphinx, DESERT_LOOK),
};

export function zoneInfo(zone, def = ZONES[zone] ?? {}, title = ZONE_TITLES[zone] ?? '') {
  const boss = def.boss ?? BOSS[zone]?.[0] ?? (title.includes('(보스)') ? def.name ?? zone : null);
  const level = def.level ?? Number(/Lv\.(\d+)/.exec(title)?.[1] ?? BOSS[zone]?.[1] ?? 0);
  const safe = def.safe ?? title.includes('(안전 구역)');
  return { id: zone, name: def.name ?? zone, theme: def.theme ?? THEME[zone] ?? '#a9b4a0', level, safe, boss,
    difficulty: safe ? '안전 구역' : boss ? '보스 · Lv.' + (level || '?') : level ? '권장 Lv.' + level : '탐험 구역',
    monsters: def.monsters ?? MONSTERS[zone]?.() ?? [] };
}

// 포탈이 구역의 어느 쪽에 있는지: 지도에서 이웃을 놓을 방향
function heading(from, to) {
  const desert = GATES[from]?.find(g => g[0] === to), at = GATE_AT[from]?.[to] ?? (DOORS[to]?.zone === from ? DOORS[to] : null) ?? (desert && { x: desert[1], y: desert[2] });
  if (!at || !zoneSizeOf(from)) return null;
  const [w, h] = zoneSizeOf(from), dx = at.x / w - 0.5, dy = at.y / h - 0.5;
  if (Math.hypot(dx, dy) < 0.1) return null;   // 한가운데 문(아누비스)
  return Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
}

// 빈 칸 찾기: 원하는 칸에서 가까운 순
function freeCell(used, col, row) {
  for (let r = 0; ; r++) {
    const ring = [];
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r) ring.push([dx, dy]);
    ring.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    const hit = ring.find(([dx, dy]) => !used.has(col + dx + ',' + (row + dy)));
    if (hit) return [col + hit[0], row + hit[1]];
  }
}

// worldPos 가 있으면 그 칸, 없으면 root 부터 너비 우선으로 포탈 방향의 가까운 빈 칸
export function buildWorld({ zones = ZONES, links = PORTAL_LINKS, root = 'village', direction = heading } = {}) {
  const ids = Object.keys(zones), edges = [], next = new Map(ids.map(id => [id, []]));
  for (const [from, to] of links) {
    if (!next.has(from) || !next.has(to) || from === to || next.get(from).includes(to)) continue;
    next.get(from).push(to); next.get(to).push(from); edges.push([from, to]);
  }
  const at = new Map(), used = new Set();
  const put = (id, col, row) => { at.set(id, [col, row]); used.add(col + ',' + row); };
  for (const id of ids) { const p = zones[id].worldPos; if (p && !used.has(p.col + ',' + p.row)) put(id, p.col, p.row); }
  const seen = new Set();
  for (const start of [root, ...ids]) {
    if (!next.has(start) || seen.has(start)) continue;
    // 마을과 이어지지 않은 구역은 아래쪽에 따로
    if (!at.has(start)) put(start, ...freeCell(used, 0, start !== root && at.size ? Math.max(...[...at.values()].map(p => p[1])) + 1 : 0));
    const queue = [start]; seen.add(start);
    while (queue.length) {
      const from = queue.shift(), [col, row] = at.get(from);
      // 방향이 정해진 이웃부터 제자리를 잡는다
      const around = [...next.get(from)].sort((a, b) => Boolean(direction(from, b)) - Boolean(direction(from, a)));
      for (const to of around) {
        if (seen.has(to)) continue;
        if (!at.has(to)) { const [dx, dy] = direction(from, to) ?? [1, 0]; put(to, ...freeCell(used, col + dx, row + dy)); }
        seen.add(to); queue.push(to);
      }
    }
  }
  const cols = [...at.values()].map(p => p[0]), rows = [...at.values()].map(p => p[1]), left = Math.min(...cols), top = Math.min(...rows);
  return {
    cols: Math.max(...cols) - left + 1, rows: Math.max(...rows) - top + 1,
    nodes: ids.map(id => ({ ...zoneInfo(id, zones[id], ZONE_TITLES[id] ?? ''), col: at.get(id)[0] - left, row: at.get(id)[1] - top, links: next.get(id) })),
    edges,
  };
}
export { baseZone };

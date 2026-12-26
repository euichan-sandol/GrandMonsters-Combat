// 전체 지도 창: world-map.mjs 의 그래프를 SVG 선 + 버튼 노드로 그린다. 그림 에셋 없음, M 키 또는 [지도] 버튼.
import { buildWorld, baseZone } from '/world-map.mjs';

const CSS = `#map-open{pointer-events:auto;margin-top:4px;min-height:32px;padding:2px 14px;font:13px Jua,system-ui,sans-serif;color:#4a2f27;background:#ffd76a;border:2px solid #4a2f27;border-radius:999px}
#world-map{box-sizing:border-box;width:min(960px,calc(100vw - 16px));height:min(720px,calc(100dvh - 16px));max-width:none;max-height:none;padding:8px;border:3px solid #4a2f27;border-radius:16px;background:#fff6e4;color:#4a2f27;font:14px Jua,system-ui,sans-serif}
#world-map[open]{display:flex;flex-direction:column;gap:6px}
#world-map header{display:flex;align-items:center;gap:8px}#world-map h2{margin:0;font-size:18px;flex:1;white-space:nowrap}
#world-map header small{font-size:12px}#world-map header button{width:44px;margin:0;flex:none;min-height:36px;border:2px solid #4a2f27;border-radius:10px;background:#ffd76a;color:#4a2f27;font-size:18px}
#world-map .view{flex:1;min-height:0;overflow:auto;border-radius:10px;background:#2f4a3c;touch-action:pan-x pan-y;cursor:grab;overscroll-behavior:contain}
#world-map .sheet{position:relative;margin:auto}#world-map .stage{position:absolute;left:0;top:0;transform-origin:0 0}#world-map svg{position:absolute;inset:0}
#world-map .node{position:absolute;box-sizing:border-box;width:128px;height:66px;padding:3px 4px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;border:3px solid #241812;border-radius:12px;color:#241812;font:13px/1.15 Jua,system-ui,sans-serif;text-align:center;word-break:keep-all}
#world-map .node small{font-size:11px;opacity:.8}#world-map .node .who{position:absolute;top:-10px;left:-4px;right:-4px;display:flex;justify-content:center;gap:3px;pointer-events:none}
#world-map .node .who b{font-weight:400;font-size:11px;padding:0 6px;border-radius:999px;border:2px solid #241812;background:#fff;white-space:nowrap}#world-map .node .who b.me{background:#ff4b6e;color:#fff;line-height:1.5}
#world-map .node.here{border-color:#fff;box-shadow:0 0 0 4px #ff4b6e}#world-map .node.picked{outline:4px solid #ffd23f;outline-offset:2px}#world-map .node.locked{filter:grayscale(.75)}
#world-map .card{max-height:34%;overflow:auto;padding:6px 10px;border:2px solid #4a2f27;border-radius:10px;background:#fff;font-size:13px;line-height:1.4}
#world-map .card h3{margin:0 0 2px;font-size:15px}#world-map .card p{margin:0}
@media(prefers-reduced-motion:no-preference){body:not(.lite) #world-map .node.here .who b.me{animation:map-bob .9s ease-in-out infinite alternate}}
@media(orientation:landscape){#world-map[open]{display:grid;grid-template:auto minmax(0,1fr)/minmax(0,1fr) 220px}#world-map header{grid-column:1/-1}#world-map .card{max-height:none;min-height:0}}
@keyframes map-bob{to{transform:translateY(-4px)}}`;

const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
const COL = 156, ROW = 108, W = 128, H = 66, PAD = 24;
const mmss = ms => { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + '분 ' + String(s % 60).padStart(2, '0') + '초'; };

export function createWorldMap({ token }) {
  const world = buildWorld(), byId = new Map(world.nodes.map(n => [n.id, n]));
  const width = (world.cols - 1) * COL + W + PAD * 2, height = (world.rows - 1) * ROW + H + PAD * 2;
  const center = n => [PAD + n.col * COL + W / 2, PAD + n.row * ROW + H / 2];
  document.head.append(el('style', '', CSS));
  let state = null, info = { locks: {}, raid: {} }, fetchedAt = 0, picked = null, scale = 1;

  const dialog = el('dialog'); dialog.id = 'world-map'; dialog.setAttribute('aria-label', '전체 지도');
  const head = el('header'), title = el('h2', '', '🗺 전체 지도'), hint = el('small'), close = el('button', '', '×');
  close.type = 'button'; close.setAttribute('aria-label', '지도 닫기'); head.append(title, hint, close);
  const view = el('div', 'view'), sheet = el('div', 'sheet'), stage = el('div', 'stage'), card = el('div', 'card');
  card.setAttribute('role', 'status'); stage.style.width = width + 'px'; stage.style.height = height + 'px';
  sheet.append(stage); view.append(sheet); dialog.append(head, view, card); document.body.append(dialog);

  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', width); svg.setAttribute('height', height); stage.append(svg);
  for (const [a, b] of world.edges) {
    const [x1, y1] = center(byId.get(a)), [x2, y2] = center(byId.get(b)), line = document.createElementNS(NS, 'line');
    for (const [k, v] of Object.entries({ x1, y1, x2, y2, stroke: '#f3e3b5', 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-dasharray': '2 9' })) line.setAttribute(k, v);
    svg.append(line);
  }
  const buttons = new Map(world.nodes.map(n => {
    const button = el('button', 'node'); button.type = 'button'; button.dataset.zone = n.id;
    button.style.left = PAD + n.col * COL + 'px'; button.style.top = PAD + n.row * ROW + 'px'; button.style.background = n.theme;
    button.onclick = () => { picked = n.id; paint(); };
    stage.append(button);
    return [n.id, button];
  }));

  function paint() {
    if (!state || !dialog.open) return;
    const here = baseZone(state.zone), mates = (state.party?.members ?? []).filter(m => m.id !== state.self);
    for (const n of world.nodes) {
      const button = buttons.get(n.id), locked = Boolean(info.locks[n.id]) && n.id !== here, party = mates.filter(m => m.zone === n.id);
      const who = [...(n.id === here ? [['me', '📍 나']] : []), ...party.map(m => ['', '🤝 ' + m.name])];
      const key = [locked, who.join(), picked === n.id, n.id === here].join('|');
      if (button.dataset.v === key) continue;
      button.dataset.v = key;
      button.classList.toggle('here', n.id === here); button.classList.toggle('locked', locked); button.classList.toggle('picked', picked === n.id);
      const badges = el('span', 'who'); badges.append(...who.map(([c, t]) => el('b', c, t)));
      button.replaceChildren(el('span', '', (locked ? '🔒 ' : '') + (n.boss ? '👑 ' : '') + n.name), el('small', '', n.difficulty), badges);
    }
    const n = byId.get(picked);
    if (!n) return;
    const wait = Math.max(0, (info.raid[n.id] ?? 0) - (performance.now() - fetchedAt));
    const lines = [
      '포탈: ' + (n.links.map(id => byId.get(id).name).join(', ') || '없음'),
      n.boss ? '보스: ' + n.boss : n.monsters.length ? '몬스터: ' + n.monsters.join(', ') : '몬스터 없음',
      ...(n.boss ? ['내 보스 쿨타임: ' + (wait > 0 ? mmss(wait) + ' 남음' : '없음 · 도전 가능')] : []),
      ...(info.locks[n.id] && n.id !== here ? ['🔒 ' + info.locks[n.id]] : []),
      ...(n.id === here ? ['📍 지금 있는 곳이에요'] : []),
    ];
    const text = [n.id, ...lines].join('|');
    if (card.dataset.v !== text) { card.dataset.v = text; card.replaceChildren(el('h3', '', n.name + ' · ' + n.difficulty), ...lines.map(t => el('p', '', t))); }
  }
  // 글자가 읽히는 크기(0.7) 아래로는 줄이지 않고, 넘치면 끌어서 본다
  function fit() {
    scale = Math.max(0.7, Math.min(1.25, view.clientWidth / width, view.clientHeight / height));
    stage.style.transform = 'scale(' + scale + ')';
    sheet.style.width = width * scale + 'px'; sheet.style.height = height * scale + 'px';
  }
  function focus(zone) {
    const n = byId.get(zone); if (!n) return;
    const [x, y] = center(n);
    view.scrollLeft = x * scale - view.clientWidth / 2; view.scrollTop = y * scale - view.clientHeight / 2;
  }
  async function refresh() {
    try {
      const res = await fetch('/world', { method: 'POST', body: JSON.stringify({ id: token() }) });
      if (res.ok) { info = await res.json(); fetchedAt = performance.now(); paint(); }
    } catch { /* 지도는 연결이 끊겨도 볼 수 있다 */ }
  }
  let timer = 0;
  function open() {
    if (dialog.open || !state || document.querySelector('dialog[open]')) return;
    const here = baseZone(state.zone);
    picked = here;
    dialog.showModal();
    hint.textContent = here === 'village' ? '📍 여기서 출발! 끌어서 보고 눌러 보세요' : '끌어서 보고 눌러 보세요';
    fit(); paint(); focus(here); refresh();
    timer = setInterval(() => { paint(); if (performance.now() - fetchedAt > 5000) refresh(); }, 1000);
  }
  close.onclick = () => dialog.close();
  dialog.addEventListener('close', () => clearInterval(timer));
  addEventListener('resize', () => { if (dialog.open) { fit(); focus(picked); } });
  // 마우스로도 끌어서 옮긴다(손가락은 브라우저 스크롤)
  let drag = null;
  view.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && !e.target.closest('button')) { drag = [e.clientX, e.clientY]; view.setPointerCapture(e.pointerId); } });
  view.addEventListener('pointermove', e => { if (drag) { view.scrollLeft -= e.clientX - drag[0]; view.scrollTop -= e.clientY - drag[1]; drag = [e.clientX, e.clientY]; } });
  for (const type of ['pointerup', 'pointercancel']) view.addEventListener(type, () => { drag = null; });
  addEventListener('keydown', e => {
    if (e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, select, textarea')) return;
    if (dialog.open) dialog.close(); else open();
  });
  const minimap = document.querySelector('#minimap'), button = el('button', '', ' 지도(M)'), icon = document.createElement('img');
  icon.className = 'hud-art'; icon.src = '/top5-v1/hud/map.png'; icon.alt = ''; icon.draggable = false; icon.onerror = () => icon.replaceWith('🗺'); button.prepend(icon);
  button.id = 'map-open'; button.type = 'button'; button.onclick = open;
  minimap.insertBefore(button, minimap.lastElementChild);
  return { sync(next) { state = next; paint(); } };
}

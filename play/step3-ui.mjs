// STEP 3 화면: 원터치 핑, 확정 제작, 거래·선물 창, 협동 버튼과 연출. 판정은 전부 서버가 한다.
const el = (tag, props = {}, ...kids) => { const node = Object.assign(document.createElement(tag), props); node.append(...kids); return node; };
const button = (text, onclick, props = {}) => el('button', { type: 'button', textContent: text, onclick, ...props });
const NS = 'http://www.w3.org/2000/svg';
const shape = (tag, attrs) => { const node = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v); return node; };

// 9×9 픽셀 아이콘. . 은 비움
const PALETTE = { r: '#e0453a', o: '#ff9a2e', y: '#ffd23f', k: '#2a1c24', w: '#fff', p: '#ff8fb0' };
const PING = {
  'ping-help': ['도움!', '#e0453a', ['...rrr...', '...rrr...', '...rrr...', '...rrr...', '....r....', '....r....', '.........', '...rrr...', '...rrr...']],
  'ping-fire': ['모닥불!', '#ff9a2e', ['....o....', '...oo....', '..ooo.o..', '..oyooo..', '.ooyyooo.', '.oyyyyoo.', '..oyyoo..', '.kkkkkkk.', 'kk.....kk']],
  'ping-care': ['주의!', '#e0a200', ['....k....', '...kyk...', '...kyk...', '..kyryk..', '..kyryk..', '.kyyryyk.', '.kyyyyyk.', 'kyyyryyyk', 'kkkkkkkkk']],
  'ping-lol':  ['ㅋㅋ', '#e06090', ['..kkkkk..', '.kyyyyyk.', 'kykyyykyk', 'kkykykykk', 'kyyyyyyyk', 'kykkkkkyk', 'kykpppkyk', '.kykkkyk.', '..kkkkk..']],
  'ping-boss': ['보스전!', '#7b3fd0', ['..kkkkk..', '.kwwwwwk.', 'kwwwwwwwk', 'kwkkwkkwk', 'kwkrwkrwk', 'kwwwkwwwk', '.kwwwwwk.', '..kwkwk..', '..kkkkk..']],
};
// 12번 시트의 핑 아이콘. 못 받으면 아래의 9×9 도트
const PING_ART = { 'ping-help': 'heal', 'ping-fire': 'gather', 'ping-care': 'warn', 'ping-lol': 'ok', 'ping-boss': 'attack' };
const iconCache = new Map();
function pingIcon(kind) {
  if (!iconCache.has(kind)) {
    const c = el('canvas', { width: 9, height: 9 }), g = c.getContext('2d');
    PING[kind][2].forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') { g.fillStyle = PALETTE[ch]; g.fillRect(x, y, 1, 1); } }));
    iconCache.set(kind, c.toDataURL());
  }
  const img = el('img', { alt: '', className: 'ping-icon' });
  img.onerror = () => { img.onerror = null; img.src = iconCache.get(kind); };
  img.src = '/pack2-v1/pings/' + PING_ART[kind] + '.png';
  return img;
}

const CSS = `
#ping-bar{position:absolute;left:50%;translate:-50% 0;bottom:calc(var(--b) + 40px);display:flex;gap:4px;pointer-events:auto;z-index:3}
#hud #ping-bar button{display:flex;flex-direction:column;align-items:center;justify-content:center;width:40px;height:40px;padding:0;margin:0;border-radius:12px;background:#fff7e3e6;border:2px solid #4a2f27;color:#4a2f27;font:8.5px/10px Jua,system-ui,sans-serif;white-space:nowrap}
#ping-bar .ping-icon{width:24px;height:24px;image-rendering:pixelated}
#world .actor .bubble.ping{display:flex;align-items:center;gap:3px;font:12px/18px Jua,system-ui,sans-serif;white-space:nowrap;color:#1c1420}
#world .actor .bubble.ping img{position:static;width:22px;height:22px;image-rendering:pixelated;animation:none}
#coop-button{position:absolute;left:50%;translate:-50% 0;bottom:calc(var(--b) + 86px);min-height:40px;padding:6px 14px;border-radius:999px;border:3px solid #4a2f27;background:#8ff0c2;color:#173a2a;font:14px Jua,system-ui,sans-serif;white-space:nowrap;pointer-events:auto;z-index:3}
#coop-button:disabled{background:#d8d2c4;color:#77706a}
#coop-button[hidden]{display:none}
@media(orientation:portrait){#ping-bar{left:8px;translate:none;bottom:calc(var(--b) + 196px)}#coop-button{bottom:calc(var(--b) + 244px)}}
#coop-fx{position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:6000}
#world .actor[data-coop=throw]>canvas,#world .actor[data-coop=throw]>img{animation:coop-fly .6s linear!important}
#world .actor[data-coop=ride]>canvas,#world .actor[data-coop=ride]>img{translate:0 calc(-1 * var(--lift,18px));animation:none}
#world .actor[data-coop=rope]>canvas,#world .actor[data-coop=rope]>img{rotate:-18deg}
#world .actor[data-coop=bubble]>canvas,#world .actor[data-coop=bubble]>img{translate:0 -6px;animation:coop-jelly .45s ease-in-out infinite alternate!important}
@keyframes coop-jelly{from{scale:1.06 .94}to{scale:.94 1.06}}
@keyframes coop-fly{0%{translate:0 0;rotate:0deg}50%{translate:0 -34px;rotate:360deg}100%{translate:0 0;rotate:720deg}}
#world .actor[data-player]:not(.mine){cursor:pointer}
#player-menu{position:fixed;z-index:45;display:flex;flex-direction:column;gap:4px;padding:8px;background:#fff7e3;border:3px solid #4a2f27;border-radius:14px;font:13px Jua,system-ui,sans-serif;color:#4a2f27;text-align:center}
#player-menu[hidden]{display:none}
#player-menu button,dialog.s3 button,#craft-panel button{min-height:38px;margin:0;padding:4px 12px;font:13px Jua,system-ui,sans-serif;color:#4a2f27;background:#ffd76a;border:2.5px solid #4a2f27;border-radius:12px}
dialog.s3 button:disabled,#craft-panel button:disabled{background:#eee3cf;color:#9a8574}
dialog.s3{width:min(94vw,560px);max-height:92vh;max-height:92dvh;box-sizing:border-box;overflow:auto;padding:10px;background:#fff7e3;color:#4a2f27;border:3px solid #4a2f27;border-radius:18px;font:13px Jua,system-ui,sans-serif}
dialog.s3 h2{margin:0 0 6px;font-size:16px}
dialog.s3 ul,#craft-panel ul{list-style:none;margin:0;padding:0}
#trade-sides{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#trade-sides section{min-width:0;padding:6px;background:#fff;border:2px solid #4a2f27;border-radius:12px}
#trade-sides section.ready{background:#e6ffe9}
#trade-sides h3{margin:0 0 4px;font-size:13px}
#trade-sides li,#trade-bag li{display:flex;justify-content:space-between;align-items:center;gap:6px;margin:0 0 4px;overflow-wrap:anywhere}
#trade-bag{max-height:26vh;overflow:auto;margin:6px 0;border-top:2px dashed #4a2f27;padding-top:6px}
#trade-bag button,#trade-sides button{min-height:30px;padding:2px 8px}
#trade-gold{width:90px;min-height:32px;font:14px Jua,system-ui,sans-serif;border:2px solid #4a2f27;border-radius:8px}
#trade-actions{display:flex;gap:6px;justify-content:center;flex-wrap:wrap;position:sticky;bottom:-10px;padding:6px 0;background:#fff7e3}
#craft-panel{padding:8px;display:grid;gap:8px;color:#4a2f27}
#craft-panel[hidden]{display:none}
#craft-panel li{display:flex;gap:8px;align-items:center;margin:0 0 6px;padding:8px;background:#fff;border:2px solid #4a2f27;border-radius:13px}
#craft-panel li>div{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;font-size:12px}
#craft-panel li b{font-size:14px}
#craft-panel .short{color:#c23a3a}
#craft-panel nav{display:flex;gap:6px;flex-wrap:wrap}
#craft-panel nav button[aria-selected=true]{background:#4a2f27;color:#fff}
#craft-panel li>img{flex:none;width:56px;height:56px;image-rendering:pixelated}
#craft-panel .odds{padding:6px 8px;background:#fff;border:2px dashed #4a2f27;border-radius:10px;font-size:12px}
#craft-panel .odds i{font-style:normal;margin-right:8px}
#craft-panel .odds i:nth-child(2){color:#1f66c4}
#craft-panel .odds i:nth-child(3){color:#9a6a00}
#craft-panel .trait{color:#6a3fb5}
.gift-button{margin-left:6px}
dialog.s3 .q-fine{color:#1f66c4;font-weight:700}
dialog.s3 .q-master{color:#9a6a00;font-weight:700}
`;

const TRADE_FAIL = { offline: '상대가 접속해 있지 않아요', far: '같은 구역에 있어야 해요', busy: '상대가 다른 거래 중이에요', down: '쓰러진 동안에는 할 수 없어요', expired: '신청이 만료됐어요', invalid: '올린 내용을 확인하세요',
  changed: '상대가 내용을 바꿨어요. 다시 확인하세요', notready: '둘 다 준비해야 해요', party: '파티원에게만 선물할 수 있어요', gone: '지금은 건넬 수 없는 물건이에요', owned: '상대가 이미 가진 장비예요', species: '상대 직업이 쓸 수 없는 무기예요',
  level: '상대 레벨이 부족해요', stack: '상대 물약이 최대예요', bag: '가방이 가득 차요', gold: '골드가 부족해요' };
const CRAFT_FAIL = { far: '대장장이에게 더 가까이 가세요', owned: '이미 가진 장비예요', bag: '가방이 가득 찼어요', token: '보스 증표가 부족해요', gold: '골드가 부족해요', shards: '마정석 조각이 부족해요', metal: '금속 파편이 부족해요', ice: '얼음 결정이 부족해요', down: '쓰러져 있어요' };

export function createStep3({ world, actors, token, toast, ask, shopToast, wallet, sync, clearKeys }) {
  document.head.append(el('style', { textContent: CSS }));
  const hud = document.querySelector('#hud');
  async function post(url, body) {
    try { const res = await fetch(url, { method: 'POST', body: JSON.stringify({ id: token(), ...body }) }); return await res.json().catch(() => ({ ok: res.ok })); }
    catch { toast('연결을 확인하세요'); return { ok: false }; }
  }
  let state = null;

  /* ── 원터치 핑 ── */
  const pingBar = el('div', { id: 'ping-bar' });
  for (const [kind, [label]] of Object.entries(PING)) {
    const b = button('', () => { b.blur(); fetch('/emote', { method: 'POST', body: JSON.stringify({ id: token(), emote: kind }) }).catch(() => {}); });
    b.dataset.ping = kind; b.setAttribute('aria-label', label); b.append(pingIcon(kind), label); pingBar.append(b);
  }
  hud.append(pingBar);
  const pingBubble = kind => PING[kind] ? el('span', { className: 'bubble ping' }, pingIcon(kind), PING[kind][0]) : null;

  /* ── 협동 ── */
  const coopButton = el('button', { type: 'button', id: 'coop-button', hidden: true });
  coopButton.onclick = async () => {
    coopButton.blur();
    const release = state?.coop?.release && !state.coop.ready;
    const result = await post('/coop', { action: release ? 'release' : 'use' });
    if (!result.ok && result.reason === 'target') toast('가까운 파티원이 없어요');
  };
  hud.append(coopButton);
  addEventListener('keydown', e => { if (e.code === 'KeyG' && !e.repeat && !coopButton.hidden && !e.target.closest?.('input, select, textarea') && !document.querySelector('dialog[open]')) coopButton.click(); });

  const svg = shape('svg', { id: 'coop-fx', viewBox: '0 0 480 270', preserveAspectRatio: 'none' });
  let effects = [], pingSeen = new Map(), liveCoops = [], frame = 0;
  // 화면에 보이는 발밑 위치(전환 중인 위치 그대로)를 그림 좌표로
  function spot(id) {
    const marker = actors.get(id), matrix = svg.getScreenCTM();
    if (!marker || !matrix) return null;
    const r = marker.getBoundingClientRect(), p = new DOMPoint(r.left + r.width / 2, r.bottom).matrixTransform(matrix.inverse());
    return [p.x, p.y];
  }
  function draw() {
    const lite = document.body.classList.contains('lite');   // 저사양: 입자·광원만 줄이고 연출은 그대로
    frame = 0;
    if (!svg.isConnected) world.append(svg);
    const now = performance.now(), nodes = [];
    for (const c of liveCoops) {
      const ally = spot(c.ally), caster = spot(c.caster);
      if (!ally || !caster) continue;
      const age = c.age + (now - c.seen);
      if (c.kind === 'rope') {
        nodes.push(shape('line', { x1: caster[0], y1: caster[1] - 18, x2: ally[0], y2: ally[1] - 18, stroke: '#c99a58', 'stroke-width': 2, 'stroke-dasharray': '4 2' }));
        const ox = c.origin.x * 4.8, oy = c.origin.y * 2.7;
        nodes.push(shape('ellipse', { cx: ox, cy: oy, rx: 56, ry: 26, fill: '#ffd23f22', stroke: '#ffd23f' }));
        for (let i = 0; i < (lite ? 4 : 9); i++) { const x = ox - 44 + (i * 37) % 90, y = oy - 70 + ((age * .22 + i * 23) % 70); nodes.push(shape('path', { d: `M${x} ${y}l-3 12m3 -12l-1 -5`, stroke: '#fff3c0', 'stroke-width': 1.6, fill: 'none' })); }
      }
      if (c.kind === 'bubble') nodes.push(shape('ellipse', { cx: ally[0], cy: ally[1] - 20, rx: 22 + Math.sin(age / 90) * 2, ry: 25 - Math.sin(age / 90) * 2, fill: '#8ff0ff55', stroke: '#e9ffff', 'stroke-width': 2 }),
        ...(lite ? [] : [shape('ellipse', { cx: ally[0] - 8, cy: ally[1] - 32, rx: 5, ry: 3, fill: '#ffffffcc' })]));
      if (c.kind === 'tether') {
        const points = Array.from({ length: 11 }, (_, i) => { const t = i / 10, jag = i && i < 10 ? Math.sin(age / 40 + i * 2.7) * 6 : 0; return `${caster[0] + (ally[0] - caster[0]) * t},${caster[1] - 18 + (ally[1] - caster[1]) * t + jag}`; }).join(' ');
        nodes.push(...(lite ? [] : [shape('polyline', { points, fill: 'none', stroke: '#7a5cff', 'stroke-width': 6, opacity: .45 })]), shape('polyline', { points, fill: 'none', stroke: lite ? '#9d86ff' : '#e6f4ff', 'stroke-width': 2 }));
      }
      if (c.kind === 'ride') for (let i = 1; i < (lite ? 2 : 5); i++) nodes.push(shape('circle', { cx: caster[0] - i * 11 * (c.dir ?? 1), cy: caster[1] - 3, r: 7 - i, fill: '#e8d6b0', opacity: .7 }));
    }
    effects = effects.filter(f => now - f.at < f.ms);
    for (const f of effects) {
      const t = (now - f.at) / f.ms, wave = (t * f.waves) % 1;
      nodes.push(shape('ellipse', { cx: f.x, cy: f.y, rx: 6 + wave * f.size, ry: 3 + wave * f.size * .5, fill: 'none', stroke: f.color, 'stroke-width': 3, opacity: 1 - wave }));
    }
    svg.replaceChildren(...nodes);
    if (liveCoops.length || effects.length) frame = requestAnimationFrame(draw);
  }
  const ripple = (x, y, color, size = 26, waves = 2, ms = 1200) => effects.push({ x, y, color, size, waves, ms, at: performance.now() });
  function paintCoop() {
    const before = liveCoops, seen = performance.now();
    liveCoops = (state.coopState ?? []).map(c => ({ ...c, seen, dir: actors.get(c.caster)?.style.getPropertyValue('--facing') < 0 ? -1 : 1 }));
    for (const c of before) if (c.kind === 'throw' && !liveCoops.some(l => l.seq === c.seq)) ripple(c.to.x * 4.8, c.to.y * 2.7, '#ffd23f', 62, 1, 450);
    for (const marker of actors.values()) delete marker.dataset.coop;
    for (const c of liveCoops) { const marker = actors.get(c.ally); if (marker) {
      // 업힌 사람은 논리 좌표 16px 위, 업은 사람보다 앞에 그린다
      if (c.kind === 'ride') { marker.style.setProperty('--lift', 16 * world.clientHeight / 270 + 'px'); marker.style.zIndex = Number(actors.get(c.caster)?.style.zIndex || 0) + 1; } marker.dataset.coop = c.kind; if (c.kind !== 'tether') { marker.act = null; marker.lunge?.cancel(); } } }
    const view = state.coop, release = view?.release && !view.ready;
    coopButton.hidden = !(view?.ready || view?.release);
    if (!coopButton.hidden) {
      coopButton.textContent = release ? '🫧 방울 터뜨리기' : '🤝 ' + view.name + ' → ' + view.target;
      coopButton.disabled = false;
    } else if (view?.cooldown > 0) { coopButton.hidden = false; coopButton.disabled = true; coopButton.textContent = '🤝 ' + view.name + ' ' + Math.ceil(view.cooldown / 1000) + '초'; }
  }
  function paintPings() {
    const me = state.players.find(p => p.id === state.self);
    const list = (state.party?.members ?? []).filter(m => m.id !== state.self && m.ping).map(m => ({ ...m.ping, name: m.name, zone: m.zone, id: m.id }));
    if (me?.emote && PING[me.emote.kind]) list.push({ ...me.emote, x: me.x, y: me.y, zone: state.zone, id: me.id });
    for (const p of list) {
      if ((pingSeen.get(p.id) ?? 0) >= p.seq) continue;
      pingSeen.set(p.id, p.seq);
      if (p.zone === state.zone) ripple(p.x * 4.8, p.y * 2.7, PING[p.kind][1], 30, 3, 1800);
      else toast(p.name + ': ' + PING[p.kind][0] + ' (다른 구역)');
    }
  }

  /* ── 플레이어 메뉴, 선물 ── */
  const menu = el('div', { id: 'player-menu', hidden: true });
  document.body.append(menu);
  const mates = () => (state?.party?.members ?? []).filter(m => m.id !== state.self && m.zone === state.zone);
  async function requestTrade(target, name) {
    const result = await post('/trade', { action: 'request', target });
    toast(result.ok ? name + '님에게 거래를 신청했어요' : TRADE_FAIL[result.reason] ?? '거래를 신청할 수 없어요');
  }
  world.parentElement.addEventListener('click', e => {
    const marker = e.target.closest?.('[data-player]');
    if (!marker || marker.dataset.player === state?.self) { menu.hidden = true; return; }
    const target = marker.dataset.player, name = state.players.find(p => p.id === target)?.name ?? '';
    menu.replaceChildren(el('b', { textContent: name }), button('거래 신청', () => { menu.hidden = true; requestTrade(target, name); }),
      ...(mates().some(m => m.id === target) ? [] : [button('파티 초대', () => { menu.hidden = true; post('/party', { action: 'invite', target }); })]),
      ...(state.zone === 'shore' && !state.shore?.bout ? [button('결투 신청', () => { menu.hidden = true; post('/duel', { action: 'request', target }).then(r => toast(r.ok ? name + '님에게 결투를 신청했어요' : '지금은 결투를 신청할 수 없어요')); })] : []),
      button('닫기', () => { menu.hidden = true; }));
    menu.hidden = false;
    menu.style.left = Math.min(innerWidth - 130, Math.max(4, e.clientX - 55)) + 'px';
    menu.style.top = Math.min(innerHeight - 150, Math.max(4, e.clientY - 30)) + 'px';
  });
  const giftDialog = el('dialog', { className: 's3', id: 'gift' });
  document.body.append(giftDialog);
  function gift(item) {
    const list = mates();
    if (!list.length) { toast('같은 구역에 파티원이 없어요'); return; }
    const kind = item.id === 'acorn-shard' ? 'shard' : item.slot ? 'gear' : 'potion', id = kind === 'shard' ? 'shard' : item.id;
    const count = el('input', { type: 'number', min: 1, max: item.quantity ?? 1, value: 1, id: 'trade-gold' });
    giftDialog.replaceChildren(el('h2', { textContent: '🎁 ' + item.name + ' 선물' }), ...(kind === 'gear' ? [] : [el('p', {}, '개수 ', count)]),
      el('div', { id: 'trade-actions' }, ...list.map(m => button(m.name + '에게', async () => {
        giftDialog.close();
        const result = await post('/trade', { action: 'gift', target: m.id, kind, item: id, qty: kind === 'gear' ? 1 : Number(count.value) });
        toast(result.ok ? m.name + '님에게 ' + result.name + ' 선물!' : TRADE_FAIL[result.reason] ?? '선물할 수 없어요');
        sync();
      })), button('취소', () => giftDialog.close())));
    if (!giftDialog.open) giftDialog.showModal();
  }
  // 인벤토리 항목에 선물 버튼(터치)과 우클릭 메뉴를 붙인다
  function decorate(li, item) {
    if (!mates().length || item.equipped || item.base || String(item.id).startsWith('variant:') || ['training-weapon', 'greatsword', 'knight-shield'].includes(item.id)) return;
    const open = () => { document.querySelector('#inventory').close(); gift(item); };
    li.lastElementChild.append(button('파티원 선물', open, { className: 'gift-button' }));
    li.oncontextmenu = e => { e.preventDefault(); open(); };
  }

  /* ── 거래 창 ── */
  const tradeDialog = el('dialog', { className: 's3', id: 'trade' });
  document.body.append(tradeDialog);
  const asked = el('dialog', { className: 's3', id: 'trade-request' });
  document.body.append(asked);
  for (const d of [giftDialog, tradeDialog, asked]) d.addEventListener('close', clearKeys);
  let tradeKey = '', noteSeq = 0, askedFrom = null;
  tradeDialog.addEventListener('cancel', e => { e.preventDefault(); post('/trade', { action: 'cancel' }); });
  asked.addEventListener('cancel', e => { e.preventDefault(); post('/trade', { action: 'decline' }); });
  async function tradeAction(body) {
    const result = await post('/trade', body);
    if (!result.ok) toast(TRADE_FAIL[result.reason] ?? '거래를 진행할 수 없어요');
    sync();
  }
  function paintTrade() {
    const view = state.trade, session = view?.session;
    if (view?.note && view.note.seq > noteSeq) { noteSeq = view.note.seq; toast(view.note.text); }
    const request = session ? null : view?.request;
    if (request && askedFrom !== request.from) {
      askedFrom = request.from;
      asked.replaceChildren(el('h2', { textContent: request.name + '님의 거래 신청' }), el('div', { id: 'trade-actions' },
        button('수락', () => tradeAction({ action: 'accept' })), button('거절', () => tradeAction({ action: 'decline' }))));
      document.querySelector('dialog[open]')?.close();
      asked.showModal();
    }
    if (!request) { askedFrom = null; if (asked.open) asked.close(); }
    if (!session) { tradeKey = ''; if (tradeDialog.open) tradeDialog.close(); return; }
    const key = JSON.stringify(session);
    if (key === tradeKey) return;
    tradeKey = key;
    const { mine, theirs, tradable, version, gold } = session;
    const offer = (items, money) => tradeAction({ action: 'offer', offer: { gold: money, items: items.map(i => ({ kind: i.kind, id: i.id, qty: i.qty })) } });
    const add = (item, qty) => {
      const had = mine.items.find(i => i.kind === item.kind && i.id === item.id);
      const next = Math.min(item.qty, (had?.qty ?? 0) + qty);
      offer(had ? mine.items.map(i => i === had ? { ...i, qty: next } : i) : [...mine.items, { ...item, qty: next }], mine.gold);
    };
    // 제작 장비는 품질 색과 각인을 함께 보여 준다
    const named = i => el('span', { className: i.quality ? 'q-' + i.quality : '', textContent: (i.quality && i.quality !== 'normal' ? (i.quality === 'master' ? '[명품] ' : '[상급] ') : '') + i.name + (i.engraving ? ' ' + i.engraving : '') + (i.qty > 1 ? ' ×' + i.qty : '') });
    const side = (title, data, editable) => el('section', { className: data.confirm ? 'ready' : data.ready ? 'ready' : '' },
      el('h3', { textContent: title + (data.confirm ? ' ✔ 확정' : data.ready ? ' ✔ 준비' : '') }), el('div', { textContent: '💰 ' + data.gold + ' G' }),
      el('ul', {}, ...data.items.map(i => el('li', {}, named(i),
        ...(editable ? [button('빼기', () => offer(mine.items.filter(o => o !== i), mine.gold))] : [])))));
    const money = el('input', { type: 'number', id: 'trade-gold', min: 0, max: gold, value: mine.gold, inputMode: 'numeric' });
    money.onchange = () => offer(mine.items, Math.max(0, Math.min(gold, Math.floor(Number(money.value) || 0))));
    const both = mine.ready && theirs.ready;
    tradeDialog.replaceChildren(el('h2', { textContent: theirs.name + '님과 거래' }),
      el('div', { id: 'trade-sides' }, side('내가 주는 것', mine, true), side(theirs.name + '님이 주는 것', theirs, false)),
      el('div', { id: 'trade-bag' }, el('p', {}, '골드 ', money, ' / ' + gold),
        el('ul', {}, ...tradable.map(i => el('li', {}, named(i),
          el('span', {}, button('+1', () => add(i, 1)), ...(i.qty > 1 ? [button('전부', () => add(i, i.qty))] : [])))))),
      el('div', { id: 'trade-actions' },
        button(mine.ready ? '준비됨' : '준비', () => tradeAction({ action: 'ready', version }), { disabled: mine.ready, id: 'trade-ready' }),
        button(mine.confirm ? '상대 확정 대기…' : '거래 확정', () => tradeAction({ action: 'confirm', version }), { disabled: !both || mine.confirm, id: 'trade-confirm' }),
        button('취소', () => tradeAction({ action: 'cancel' }))));
    if (!tradeDialog.open) { document.querySelector('dialog[open]')?.close(); tradeDialog.showModal(); }
  }

  /* ── 확정 제작 ── */
  const craftPanel = el('div', { id: 'craft-panel', hidden: true });
  document.querySelector('#enhance-panel').after(craftPanel);
  let craftKey = '', crafting = false, craftGroup = 'gear';
  const GROUPS = [['gear', '공용 장비'], ['weapon', '직업 무기'], ['boss', '보스 장비']];
  const JOBS = { 0: '전사', 3: '용족', 10: '궁수', 4: '마법사', 2: '고블린', 11: '수녀', 12: '바드' };
  const mySpecies = () => state?.players.find(p => p.id === state.self)?.species;
  async function make(item, question) {
    if (!await ask(question, '제작')) return;
    crafting = true;
    const result = await post('/craft', { item: item.id });
    crafting = false; craftKey = '';
    const label = { fine: '상급', master: '✨ 명품' }[result.quality];
    shopToast(result.ok ? (label ? label + ' ' : '') + result.name + ' 제작 완료!' : CRAFT_FAIL[result.reason] ?? '만들 수 없어요', result.ok);
    if (result.ok) cheer();
    await sync();
  }
  const needLine = need => el('span', {}, ...need.map(([label, have, cost]) => el('span', { className: have < cost ? 'short' : '', textContent: label + ' ' + have + '/' + cost + '  ' })));
  function signatureCard(s, gold) {
    const need = [...s.tokens.map(t => [t.name + ' 증표', t.have, t.need]), ...s.materials.map(m => [m.name, m.have, m.need]), ['골드', gold, s.gold]];
    const other = s.species !== undefined && s.species !== mySpecies();
    const go = button(s.owned ? '보유 중' : '제작', () => make(s, s.name + '을(를) 만들까요? 증표와 재료가 사용됩니다.' + (other ? ' 장착은 ' + JOBS[s.species] + '만 할 수 있어요(선물·거래용).' : '')),
      { disabled: s.owned || need.some(([, have, cost]) => have < cost) });
    go.dataset.craft = s.id;
    return el('li', {}, el('img', { src: '/crafted/' + s.id + '.png?v=c2', alt: '' }),
      el('div', {}, el('b', { textContent: s.name + (s.species !== undefined ? ' (' + JOBS[s.species] + ')' : '') }), el('span', { textContent: s.stat }),
        el('span', { className: 'trait', textContent: s.trait }), needLine(need)), go);
  }
  function renderCraft() {
    const forge = state?.forge, { gold, shards } = wallet();
    if (craftPanel.hidden || !forge || crafting) return;
    const key = JSON.stringify([forge, gold, shards, craftGroup, mySpecies()]);
    if (key === craftKey) return;
    craftKey = key;
    const { materials } = forge;
    craftPanel.replaceChildren(
      el('b', { textContent: '🔩 금속 파편 ' + materials.metal + ' · ❄ 얼음 결정 ' + materials.ice + ' · 마정석 ' + shards }),
      el('nav', {}, ...GROUPS.map(([group, label]) => {
        const tab = button(label, () => { craftGroup = group; craftKey = ''; renderCraft(); });
        tab.dataset.group = group; tab.setAttribute('aria-selected', String(group === craftGroup));
        return tab;
      })),
      craftGroup === 'boss'
        ? el('span', { textContent: '보스를 잡을 때마다 증표 1개. 모으면 원하는 장비를 반드시 만들어요.' })
        : el('span', { className: 'odds' }, ...forge.odds.map(q => el('i', { textContent: q.label + ' ' + Math.round(q.chance * 100) + '%' + (q.bonus ? ' (주 스탯 +' + Math.round(q.bonus * 100) + '%' + (q.label === '명품' ? ' · 각인' : '') + ')' : '') }))),
      el('ul', {}, ...(craftGroup === 'boss' ? forge.recipes.map(r => {
        const need = [[r.bossName + ' 증표', r.tokens, r.cost.token], ['골드', gold, r.cost.gold], ['마정석', shards, r.cost.shards], ['금속 파편', materials.metal, r.cost.metal], ['얼음 결정', materials.ice, r.cost.ice ?? 0]].filter(n => n[2]);
        const go = button(r.owned ? '보유 중' : '제작', () => make(r, r.name + '을(를) 만들까요? 증표와 재료가 사용됩니다.'), { disabled: r.owned || need.some(([, have, cost]) => have < cost) });
        go.dataset.craft = r.id;
        return el('li', {}, el('div', {}, el('b', { textContent: r.name }), el('span', { textContent: r.stat }), needLine(need)), go);
      }) : forge.signature.filter(s => s.group === craftGroup).sort((a, b) => (b.species === mySpecies()) - (a.species === mySpecies())).map(s => signatureCard(s, gold)))));
  }
  function cheer() {
    const npc = document.querySelector('.npc[data-shop=blacksmith]');
    if (!npc) return;
    npc.dataset.cheer = '1';
    setTimeout(() => delete npc.dataset.cheer, 1600);
  }

  return {
    pingBubble, decorate, cheer,
    giftKey: () => mates().map(m => m.id).join(),
    point(x, y, color) { ripple(x, y, color, 34, 4, 2600); if (!frame) frame = requestAnimationFrame(draw); },
    craftTab(shown) { craftPanel.hidden = !shown; craftKey = ''; renderCraft(); },
    sync(next) {
      state = next;
      paintCoop(); paintPings(); paintTrade(); renderCraft();
      if (!menu.hidden && !state.players.some(p => p.name === menu.firstChild.textContent)) menu.hidden = true;
      if ((liveCoops.length || effects.length) && !frame) frame = requestAnimationFrame(draw);
      else if (!liveCoops.length && !effects.length) svg.replaceChildren();
    },
  };
}

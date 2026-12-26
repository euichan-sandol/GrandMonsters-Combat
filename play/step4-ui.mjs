// STEP 4 화면: 한 줄 목표 배너(접기·끄기)와 보스방 재합류 버튼. 값과 판정은 서버가 정한다.
import { nearBoard } from '/shore-layout.mjs';
const el = (tag, props = {}, ...kids) => { const node = Object.assign(document.createElement(tag), props); node.append(...kids); return node; };
const KEY = 'gm-goal';
const read = () => { try { return localStorage.getItem(KEY) ?? 'full'; } catch { return 'full'; } };
const write = v => { try { localStorage.setItem(KEY, v); } catch {} };
const ARROWS = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];

const CSS = `
#goal-stack{position:absolute;left:50%;translate:-50% 0;top:calc(var(--t) + 56px);display:flex;flex-direction:column;align-items:center;gap:6px;width:max-content;max-width:min(320px,calc(100vw - 16px));pointer-events:none;z-index:4;font:12px Jua,system-ui,sans-serif}
#goal-stack[hidden],#goal-stack [hidden]{display:none}
#hud #goal-stack button{pointer-events:auto;margin:0;font:12px Jua,system-ui,sans-serif;color:#4a2f27;background:#fff7e3f0;border:2px solid #4a2f27;border-radius:999px;min-height:30px;padding:2px 10px}
#goal-bar{display:flex;gap:4px;align-items:center;max-width:100%;transition:opacity .35s}
#goal-bar.faded{opacity:0}
#hud #goal-stack #goal-bar.faded button{pointer-events:none}
#hud #goal-bar #goal-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left}
#hud #goal-bar .mini{width:30px;padding:0;flex:none}
#hud #goal-stack #follow-button{min-height:42px;padding:4px 16px;font-size:14px;background:#ffd76a;border-width:3px;white-space:nowrap}
#hud #actions #dash{translate:-4px -6px}
@media(max-width:520px){#hud #me{width:calc(100vw - 254px)}}
@media(orientation:portrait){#goal-stack{left:8px;translate:none;align-items:flex-start}}
`;

export function createStep4({ token, toast, sync, mapData, point }) {
  document.head.append(el('style', { textContent: CSS }));
  const text = el('button', { type: 'button', id: 'goal-text' });
  const fold = el('button', { type: 'button', className: 'mini', id: 'goal-fold' });
  const off = el('button', { type: 'button', className: 'mini', id: 'goal-off', textContent: '✕' });
  off.setAttribute('aria-label', '목표 안내 끄기');
  const bar = el('div', { id: 'goal-bar' }, text, fold, off);
  const follow = el('button', { type: 'button', id: 'follow-button', hidden: true });
  const stack = el('div', { id: 'goal-stack' }, bar, follow);
  document.querySelector('#hud').append(stack);

  const toggle = el('button', { type: 'button', id: 'goal-toggle' });
  document.querySelector('#lite-toggle').after(toggle);
  let mode = read(), state = null, target = null, placedAt = 0;
  const setMode = next => { mode = next; write(next); paint(); };
  fold.onclick = () => { fold.blur(); setMode(mode === 'fold' ? 'full' : 'fold'); };
  off.onclick = () => { off.blur(); setMode('off'); toast('설정에서 목표 안내를 다시 켤 수 있어요'); };
  toggle.onclick = () => setMode(mode === 'off' ? 'full' : 'off');
  text.onclick = () => {
    text.blur();
    if (!target) { toast('마을로 귀환하면 길을 알려 드려요'); return; }
    point(target[0], target[1], '#ffd23f');
    toast('화살표 방향의 노란 고리를 따라가세요');
  };
  follow.onclick = async () => {
    follow.blur();
    let result = { ok: false };
    try { result = await (await fetch('/follow', { method: 'POST', body: JSON.stringify({ id: token(), action: 'go' }) })).json(); } catch {}
    toast(result.ok ? result.boss + ' 전장으로 왔어요' : '지금은 따라갈 수 없어요');
    sync();
  };

  // 단계와 지금 구역에 맞는 문장과 가리킬 곳(논리 px)
  function goal() {
    const maps = mapData(), zone = state.zone, spots = maps?.PORTAL_SPOTS;
    const ready = state.food || (state.inventory ?? lastInventory)?.some(i => i.id === 'hp-potion-percent' && i.quantity > 0);
    const step = state.goal.step === 1 && ready ? 2 : state.goal.step;
    const at = (z, i) => spots?.[z]?.[i]?.slice(0, 2);
    if (step === 1) return ['① 마을 준비: 여관 음식·상급 물약', { village: [390, 250], inn: [392, 196] }[zone]];
    if (step === 2) return ['② 초원 사냥 → 꾸르탄 도전', { village: at('village', 1), field: at('field', 2) }[zone]];
    if (step === 3) return ['③ 어두운 숲에서 버섯킹 처치', { village: at('village', 1), field: at('field', 1), dark: at('dark', 2) }[zone]];
    if (step === 4) return ['④ 골렘 로드 처치 → 서리바람 고개 열기', { village: at('village', 1), field: at('field', 1), dark: at('dark', 1), volcano: at('volcano', 1) }[zone]];
    const inside = zone === 'snow' || zone === 'throne';
    return [inside ? '⑤ 안쪽 포탈에서 빙결 거인 공략' : '⑤ 마을 서쪽 → 서리바람 고개', { village: at('village', 0), snow: at('snow', 1) }[zone]];
  }
  let lastInventory = null;

  // 세로 화면은 왼쪽 위에 쌓인 것들(상태창·퀘스트·파티 카드·지도·GM) 바로 아래에 둔다
  function place() {
    // GM 툴바는 상태창 아래로(약화 표시로 상태창이 길어져도 가리지 않게). 파티 카드는 그 아래에서 시작한다.
    const gm = document.querySelector('#gm-tools'), me = document.querySelector('#me');
    if (gm) gm.style.top = me.getBoundingClientRect().bottom + 4 + 'px';
    const hud = document.querySelector('#hud').getBoundingClientRect();
    // 보스 체력 막대가 떠 있으면 목표·재합류 버튼은 그 아래로 내린다
    const bar = document.querySelector('.boss-bar')?.getBoundingClientRect(), barBottom = bar?.height ? bar.bottom : 0;
    if (!matchMedia('(orientation:portrait)').matches) { stack.style.top = barBottom ? barBottom - hud.top + 6 + 'px' : ''; return; }
    let under = barBottom;
    for (const node of document.querySelectorAll('#me,#quest-track,#party-cards .pcard,#minimap,#party-open,#emote-open,#gm-tools .gm-head')) {
      const r = node.getBoundingClientRect();
      if (r.height && r.top < innerHeight * .45) under = Math.max(under, r.bottom);
    }
    stack.style.top = under - hud.top + 6 + 'px';
  }

  function paint() {
    toggle.textContent = '목표 안내: ' + (mode === 'off' ? '꺼짐' : '켜짐');
    toggle.setAttribute('aria-pressed', String(mode !== 'off'));
    if (!state?.goal) return;
    const option = state.follow;
    follow.hidden = !option;
    if (option) {
      const label = option.kind === 'follow' ? '⚔ ' + option.name + '님 따라가기 · ' + option.boss : '↻ ' + option.boss + ' 다시 도전';
      if (follow.textContent !== label) follow.textContent = label;
    }
    const [line, to] = goal();
    target = to ?? null;
    bar.hidden = mode === 'off';
    let arrow = '';
    const me = state.players.find(p => p.id === state.self);
    // 쉼터의 명예의 전당 게시판 곁에서는 배너가 게시판 윗부분을 가리지 않게 흐려 없앤다
    bar.classList.toggle('faded', state.zone === 'shore' && Boolean(me) && nearBoard(me.x * 4.8, me.y * 2.7));
    if (to && me) {
      const dx = to[0] - me.x * 4.8, dy = to[1] - me.y * 2.7;
      if (Math.hypot(dx, dy) > 30) arrow = ' ' + ARROWS[(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8];
    }
    const shown = mode === 'fold' ? '🎯' + arrow : line + arrow;
    if (text.textContent !== shown) text.textContent = shown;
    text.title = line;
    fold.textContent = mode === 'fold' ? '▸' : '▴';
    fold.setAttribute('aria-label', mode === 'fold' ? '목표 펼치기' : '목표 접기');
    off.hidden = mode === 'fold';
  }

  return {
    sync(next) {
      if (next.inventory) lastInventory = next.inventory;
      state = next;
      paint();
      if (performance.now() - placedAt > 500) { placedAt = performance.now(); place(); }
    },
  };
}

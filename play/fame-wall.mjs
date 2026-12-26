// 축제 쉼터의 명예의 전당 큰 게시판과 상세 창. 의뢰 게시판의 명예의 전당 탭도 같은 목록(fameSections)을 쓴다.
import { FAME } from '../balance.mjs';   // 브라우저에서는 /balance.mjs

const { wallTop: TOP_WALL, rotateMs: ROTATE_MS, newMs: NEW_MS } = FAME, HOLD_MS = 10000;
const SEEN_KEY = 'gm-fame-seen';

export const fmtTime = ms => {
  const tenth = Math.round(ms / 100), s = tenth / 10;
  return s >= 60 ? Math.floor(s / 60) + '분 ' + ((tenth % 600) / 10).toFixed(1) + '초' : s.toFixed(1) + '초';
};
export const partyText = names => names.length > 3 ? names.slice(0, 3).join(', ') + ' 외 ' + (names.length - 3) + '명' : names.join(', ');
// 환생 ★·2차 각성 표시를 붙인 이름. marks 는 서버가 지금 상태로 채운다
export const markedNames = r => r.names.map((name, i) => { const m = r.marks?.[i]; return m ? (m.rb ? '★' + m.rb + ' ' : '') + name + (m.aw ? '〈' + m.aw + '〉' : '') : name; });
// 같은 내용을 그림 마크로. 그림이 안 오면 글자(★n)로 남는다. max 를 넘는 이름은 '외 n명'
export function markedNodes(r, max = Infinity) {
  const out = [];
  r.names.slice(0, max).forEach((name, i) => {
    const m = r.marks?.[i], icon = (id, alt) => { const img = document.createElement('img'); img.className = 'rank-mark'; img.alt = alt; img.src = '/top5-v1/marks/' + id + '.png'; img.onerror = () => img.replaceWith(alt); return img; };
    if (i) out.push(', ');
    if (m?.rb) out.push(icon('rb' + m.rb, '★' + m.rb + ' '));
    out.push(name);
    if (m?.aw) out.push(icon('aw', ''), '〈' + m.aw + '〉');
  });
  if (r.names.length > max) out.push(' 외 ' + (r.names.length - max) + '명');
  return out;
}
// 큰 판에 돌릴 면: 챌린지 → 일반, 기록 없는 면은 건너뛴다. 전부 비면 안내 한 면.
export function wallPages(fame) {
  const pages = ['challenge', 'normal'].flatMap(mode => (fame ?? []).filter(b => b[mode]?.length).map(b => ({ boss: b.boss, name: b.name, mode, ranks: b[mode].slice(0, TOP_WALL) })));
  return pages.length ? pages : [{ empty: true }];
}
const rowKey = (boss, mode, r) => [boss, mode, r.ms, r.names.join(',')].join('|');
export const snapshot = fame => Object.fromEntries((fame ?? []).flatMap(b => ['normal', 'challenge'].flatMap(mode => (b[mode] ?? []).map((r, i) => [rowKey(b.boss, mode, r), i + 1]))));
// 마지막으로 본 순위와 비교한 표시. 처음 보는 사람(seen 없음)에게는 아무것도 달지 않는다.
export function rankMark(seen, boss, mode, r, rank) {
  if (!seen) return '';
  const before = seen[rowKey(boss, mode, r)];
  return before === undefined ? 'NEW' : before > rank ? '▲' + (before - rank) : before < rank ? '▼' + (rank - before) : '';
}
// 상세 창의 내 기록 줄. 받는 기록이 TOP 5 까지라 그 밖은 "TOP 5 에 없음"으로 말한다.
export function myLine(ranks, name) {
  const i = ranks.findIndex(r => r.names.includes(name));
  if (i < 0) return 'TOP 5에 아직 없어요 · 원정 포탈에서 도전해 보세요';
  return i === 0 ? '지금 1위예요' : '내 최고 ' + fmtTime(ranks[i].ms) + ' · 1위까지 ' + fmtTime(ranks[i].ms - ranks[0].ms);
}
// 1위가 바뀐 면(번쩍임 대상). 처음 받은 목록은 비교하지 않는다.
export function newLeader(before, after) {
  if (!before) return null;
  const lead = fame => new Map(fame.flatMap(b => ['challenge', 'normal'].filter(mode => b[mode]?.length).map(mode => [b.boss + ':' + mode, rowKey(b.boss, mode, b[mode][0])])));
  const old = lead(before);
  for (const [at, key] of lead(after)) if (old.get(at) !== key) { const [boss, mode] = at.split(':'); return { boss, mode }; }
  return null;
}

const el = (tag, cls, ...kids) => { const node = document.createElement(tag); if (cls) node.className = cls; node.append(...kids); return node; };
// records: null 이면 불러오는 중. extra: { me, seen, now } 는 상세 창에서만 쓴다.
export function fameSections(records, mode, { me, seen, now = Date.now() } = {}) {
  if (!records) return [el('p', '', '불러오는 중…')];
  return records.map(boss => {
    const section = el('section'), ranks = boss[mode] ?? [];
    section.append(el('h3', '', boss.name));
    if (me !== undefined) section.append(el('p', 'mine', myLine(ranks, me)));
    if (!ranks.length) { section.append(el('p', '', '아직 기록이 없어요')); return section; }
    const ol = el('ol');
    ol.append(...ranks.map((r, i) => {
      const li = el('li');
      if (r.at && now - r.at < NEW_MS) li.append(el('b', 'new', 'NEW'), ' ');
      li.append((r.ms / 1000).toFixed(1) + '초 · ', ...markedNodes(r));
      const mark = rankMark(seen, boss.boss, mode, r, i + 1);
      if (mark) li.append(' ', el('em', mark.startsWith('▼') ? 'down' : 'up', mark));
      li.append(el('small', '', (r.noDeath ? '노데스 · ' : '') + '완벽 회피 ' + r.dodges + '회'));
      return li;
    }));
    section.append(ol);
    return section;
  });
}

// 큰 판 192x104 논리 px (cqw: 판 너비의 1% = 1.92 px)
const CSS = `
#fame-wall{position:absolute;left:105%;top:45.926%;width:40%;height:38.519%;box-sizing:border-box;container-type:size;display:flex;flex-direction:column;align-items:center;margin:0;padding:1.4cqw 2cqw;overflow:hidden;cursor:pointer;pointer-events:auto;font-family:Jua,system-ui,sans-serif;text-align:center;white-space:nowrap;color:#4a2f27;background:repeating-linear-gradient(180deg,#e9c58a 0 9cqw,#ddb576 9cqw 9.6cqw);border:.55cqw solid #141114;box-shadow:inset 0 0 0 1.05cqw #f2c14e,inset 0 0 0 1.6cqw #6b4226,0 2.5cqw 0 #5b4030}
#fame-wall>*{max-width:100%;overflow:hidden;text-overflow:ellipsis;line-height:1.18}
#fame-wall header{font-size:4.4cqw;color:#fff7e3;background:#8c2f2a;border-radius:2cqw;padding:.2cqw 4cqw;margin-top:.6cqw}
#fame-wall h4{margin:0;font-size:6cqw;font-weight:400}
#fame-wall h4 i{font-style:normal;font-size:4.4cqw;color:#fff;background:#2b5f8a;border-radius:1.5cqw;padding:0 1.5cqw;margin-right:1.5cqw}
#fame-wall h4 i[data-mode=challenge]{background:#d9362b}
#fame-wall .best{font-size:10cqw;color:#8c2f2a;text-shadow:0 .5cqw 0 #fff3d0}
#fame-wall .who{font-size:5cqw}
#fame-wall .who b{font-weight:400;font-size:3.8cqw;background:#3f8a46;color:#fff;border-radius:1.5cqw;padding:0 1.2cqw;margin-left:1cqw}
#fame-wall .rest{font-size:4.4cqw;color:#6b4226}
#fame-wall footer{white-space:normal;flex:none;margin-top:auto;margin-bottom:1cqw;font-size:3.7cqw;color:#fff7e3;background:#4a2f27;border-radius:1.5cqw;padding:.2cqw 2cqw}
#fame-wall.flash{animation:fame-flash .6s ease-in-out 2}
@keyframes fame-flash{50%{box-shadow:inset 0 0 0 60cqw #ffd23f,0 0 8cqw 3cqw #ffd23f}}
body.lite #fame-wall.flash{animation:none}
@media(prefers-reduced-motion:reduce){#fame-wall.flash{animation:none}}
@media(orientation:portrait){#fame-wall .rest{display:none}#fame-wall .best{font-size:14cqw}}
#fame{width:min(92vw,620px);max-height:86vh;overflow:auto;border:3px solid #4a2f27;border-radius:16px;background:#fff7e3;padding:12px;font-family:Jua,system-ui,sans-serif}
#fame h2{margin:0 0 8px;display:flex;justify-content:space-between;align-items:center;font-size:18px;font-weight:400;color:#4a2f27}
#fame h2 button{min-width:40px;min-height:36px;margin:0}
.fame .mine{margin:0 0 4px;font-size:12px;color:#2b5f8a}
.fame .new{font-size:10px;background:#d9362b;color:#fff;border-radius:6px;padding:0 4px}
.fame em{font-style:normal;font-size:11px;color:#3f8a46}
.fame em.down{color:#d9362b}
`;

export function createFameWall({ world, token, play, use, closed }) {
  document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
  let records = null, pages = wallPages([]), page = 0, seq = 0, loading = false, board = null, timer = 0, holdUntil = 0, mode = 'challenge', me = '', seen;
  const readSeen = () => { try { return JSON.parse(localStorage.getItem(SEEN_KEY)); } catch { return null; } };

  const dialog = el('dialog'); dialog.id = 'fame';
  const close = el('button', '', '✕'); close.type = 'button'; close.setAttribute('aria-label', '닫기'); close.onclick = () => dialog.close();
  const list = el('div', 'fame');
  dialog.append(el('h2', '', '🏆 명예의 전당', close), list);
  document.body.append(dialog);
  dialog.addEventListener('close', () => {
    if (records) try { localStorage.setItem(SEEN_KEY, JSON.stringify(snapshot(records))); } catch {}
    closed?.();
  });
  function paintDialog() {
    if (!dialog.open) return;
    const modes = el('div', 'modes');
    for (const [id, name] of [['normal', '일반'], ['challenge', '챌린지']]) {
      const b = el('button', '', name); b.type = 'button'; b.dataset.mode = id; b.setAttribute('aria-pressed', String(mode === id));
      b.onclick = () => { mode = id; paintDialog(); play?.('paper'); };
      modes.append(b);
    }
    list.replaceChildren(modes, ...fameSections(records, mode, { me, seen }));
  }

  function paintWall() {
    if (!board) return;
    const view = pages[page % pages.length], head = el('header', '', '🏆 명예의 전당');
    const foot = el('footer', '', (records ?? []).map(b => b.name.split(' ').pop() + ' ' + (b.challenge?.length ? fmtTime(b.challenge[0].ms) : '- -')).map(t => t.replace(/ /g, '\u00a0')).join(' · ') || '챌린지 1위 - -');
    if (view.empty) { board.replaceChildren(head, el('h4', '', records ? '아직 기록이 없어요' : '불러오는 중…'), el('div', 'who', records ? '첫 이름을 새겨 보세요' : ''), foot); return; }
    const [first, ...rest] = view.ranks;
    const tag = el('i', '', view.mode === 'challenge' ? '챌린지' : '일반'); tag.dataset.mode = view.mode;
    const who = el('div', 'who', ...markedNodes(first, 3));
    if (first.noDeath) who.append(el('b', '', '노데스'));
    board.replaceChildren(head, el('h4', '', tag, view.name), el('div', 'best', fmtTime(first.ms)), who,
      ...rest.map((r, i) => el('div', 'rest', (i + 2) + '위 ' + fmtTime(r.ms) + ' · ', ...markedNodes(r, 3))), foot);
  }
  async function load() {
    if (loading) return false;
    loading = true;
    try {
      const fame = (await (await fetch('/fame', { method: 'POST', body: JSON.stringify({ id: token() }) })).json()).fame;
      const lead = newLeader(records, fame);
      records = fame; pages = wallPages(records);
      if (lead && board) {
        page = Math.max(0, pages.findIndex(p => p.boss === lead.boss && p.mode === lead.mode));
        holdUntil = Date.now() + HOLD_MS; play?.('stamp');
        board.classList.remove('flash'); void board.offsetWidth; board.classList.add('flash');
      } else page %= pages.length;
      paintWall(); paintDialog();
      return true;
    } catch { return false; }
    finally { loading = false; }
  }
  function unmount() {
    clearInterval(timer); timer = 0; board?.remove(); board = null;
    records = null; pages = wallPages([]); page = 0; seq = 0;
    if (dialog.open) dialog.close();
  }
  function mount() {
    board = el('div'); board.id = 'fame-wall'; board.style.zIndex = Math.round(228 / 2.7 * 10); board.onclick = () => use?.();
    world.append(board); paintWall();
    let turned = Date.now();
    clearInterval(timer);
    timer = setInterval(() => {
      const now = Date.now();
      if (now < holdUntil || now - turned < ROTATE_MS || pages.length < 2) return;
      turned = now; page = (page + 1) % pages.length; paintWall();
    }, 500);
  }
  return {
    open() { seen = readSeen(); dialog.showModal(); paintDialog(); load(); },
    sync(state) {
      if (state.zone !== 'shore') { if (board || records) unmount(); return; }
      me = state.players.find(p => p.id === state.self)?.name ?? me;
      if (!board?.isConnected) mount();
      // 들어올 때 한 번, 그 뒤에는 기록이 바뀐 때만 받는다
      const next = state.shore?.fameSeq ?? 0;
      if (next !== seq && !loading) { const want = next; load().then(ok => { if (ok) seq = want; }); }
    },
  };
}

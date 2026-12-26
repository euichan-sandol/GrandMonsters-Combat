// 의뢰 게시판: 코르크 보드에 압정으로 꽂은 양피지 의뢰서. 누르면 크게 보고, 수락·보상 때 도장이 찍힌다.
import { fameSections } from './fame-wall.mjs';
const STAMP = { active: '수락됨', ready: '완료', claimed: '수령함' };
export const stampText = state => STAMP[state] ?? '';
export const rewardText = q => '💰 ' + q.gold + ' · 경험치 ' + q.xp + ' · 마정석 ' + q.shards;
export const goalText = q => q.target + ' ' + q.need + q.unit + ' ' + (q.verb ?? '처치') + (q.state === 'open' ? '' : ' (' + q.count + '/' + q.need + ')');
export function leftText(ms) {
  const min = Math.max(0, Math.ceil(ms / 60000)), d = Math.floor(min / 1440), h = Math.floor(min / 60) % 24;
  return d ? d + '일 ' + h + '시간' : h ? h + '시간 ' + min % 60 + '분' : min + '분';
}
const isTask = q => q.board === 'daily' || q.board === 'weekly';
// 과제는 수락이 없어 진행 중에는 도장을 찍지 않는다
const stampState = q => isTask(q) && q.state === 'active' ? 'open' : q.state;

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const button = (text, cls, run) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = run; return b; };

// send(action, questId) → 서버가 받아들였는지. play(효과음 이름).
export function createBoard(root, { send, play, fame }) {
  let list = [], tab = 'hunt', open = null, key = '', busy = false;
  const tabs = el('nav', 'board-tabs'), cork = el('div', 'cork'), sheet = el('div', 'sheet-wrap');
  sheet.hidden = true;
  // 명예의 전당: 보스별 최단 클리어. 탭을 열 때마다 새로 받아 온다
  const hall = el('div', 'fame');
  hall.hidden = true;
  let records = null, mode = 'normal';
  async function loadFame() {
    records = null; paintFame();
    try { records = (await fame())?.fame ?? []; } catch { records = []; }
    paintFame();
  }
  function paintFame() {
    if (tab !== 'fame') return;
    const modes = el('div', 'modes');
    for (const [id, name] of [['normal', '일반'], ['challenge', '챌린지']]) {
      const b = button(name, '', () => { mode = id; paintFame(); play('paper'); });
      b.dataset.mode = id; b.setAttribute('aria-pressed', String(mode === id)); modes.append(b);
    }
    hall.replaceChildren(modes, ...fameSections(records, mode));
  }
  const tabButtons = [['hunt', '반복 의뢰'], ['boss', '현상수배'], ['daily', '일일 과제'], ['weekly', '주간 과제'], ['fame', '명예의 전당']].map(([id, name]) => {
    const b = button(name, '', () => { tab = id; open = null; key = ''; paint(); play('paper'); if (id === 'fame') loadFame(); });
    b.dataset.board = id; tabs.append(b); return b;
  });
  const all = button('', 'all', takeAll), note = el('p', 'all-note');
  all.dataset.all = ''; note.setAttribute('role', 'status');
  root.replaceChildren(tabs, all, note, cork, sheet, hall);
  sheet.onclick = e => { if (e.target === sheet && !busy) { open = null; key = ''; paint(); } };

  const stampEl = state => { const s = el('span', 'stamp ' + state, stampText(state)); s.hidden = !stampText(state); return s; };

  async function takeAll() {
    if (busy) return;
    busy = true; all.disabled = true;
    const result = await send('all');
    if (result) {
      note.textContent = [result.claimed && '보상 ' + result.claimed + '건 · ' + rewardText(result), result.accepted && '새 의뢰 ' + result.accepted + '개 수락'].filter(Boolean).join(' / ');
      play('stamp');
    }
    busy = false; key = ''; paint();
  }

  async function act(action, quest, paper) {
    if (busy) return;
    busy = true;
    const ok = await send(action, quest.id);
    if (ok && action !== 'abandon') {
      // 도장이 쾅 찍힌 뒤 종이를 뜯어 간다
      const mark = stampEl(action === 'accept' ? 'active' : 'ready');
      paper.querySelector('.stamp')?.remove();
      mark.classList.add('slam'); paper.append(mark); play('stamp');
      await new Promise(done => setTimeout(done, 420));
      paper.classList.add('torn'); play('paper');
      await new Promise(done => setTimeout(done, 450));
    }
    open = null; busy = false; key = ''; paint();
  }

  function paint() {
    const next = JSON.stringify([tab, open, list]);
    if (busy || next === key) return;
    key = next;
    for (const b of tabButtons) {
      b.setAttribute('aria-selected', String(b.dataset.board === tab));
      b.classList.toggle('alert', list.some(q => q.board === b.dataset.board && q.state === 'ready'));
    }
    hall.hidden = tab !== 'fame';
    all.hidden = note.hidden = cork.hidden = tab === 'fame';
    const ready = list.filter(q => q.state === 'ready').length, fresh = list.filter(q => q.state === 'open').length;
    all.disabled = !ready && !fresh;
    all.textContent = all.disabled ? '지금은 받을 것이 없어요' : '한 번에 받기' + (ready ? ' · 보상 ' + ready : '') + (fresh ? ' · 새 의뢰 ' + fresh : '');
    cork.replaceChildren(...list.filter(q => q.board === tab).map(q => {
      const card = button('', 'paper ' + q.state, () => { open = q.id; key = ''; paint(); play('paper'); });
      card.dataset.quest = q.id;
      card.append(el('i', 'pin'), el('b', '', q.title), el('span', 'goal', goalText(q)), el('span', 'reward', rewardText(q)), stampEl(stampState(q)));
      return card;
    }));
    const q = list.find(x => x.id === open);
    sheet.hidden = !q;
    if (!q) { sheet.replaceChildren(); return; }
    const paper = el('article', 'sheet');
    const acts = el('div', 'acts');
    if (isTask(q)) { if (q.state === 'ready') acts.append(button('보상 받기', 'claim', () => act('claim', q, paper))); }
    else if (q.state === 'open') acts.append(button('의뢰 수락', 'main', () => act('accept', q, paper)));
    else if (q.state === 'ready') acts.append(button('보상 받기', 'claim', () => act('claim', q, paper)));
    else acts.append(button('의뢰 포기', '', () => act('abandon', q, paper)));
    acts.append(button('돌려놓기', '', () => { open = null; key = ''; paint(); }));
    paper.append(el('i', 'seal'), el('h3', '', q.title), el('p', 'goal', goalText(q)), el('p', 'reward', '보상: ' + rewardText(q)), el('p', 'note', isTask(q) ? (q.board === 'daily' ? '매일 0시' : '매주 월요일 0시') + '(한국 시간)에 새로 시작해요 · ' + leftText(q.resetAt - Date.now()) + ' 남음' : '보상을 받으면 다시 수락할 수 있어요.'), stampEl(stampState(q)), acts);
    sheet.replaceChildren(paper);
  }
  return {
    update(hunts, tasks = []) { list = [...hunts, ...tasks]; paint(); },
    close() { open = null; busy = false; key = ''; note.textContent = ''; paint(); },
  };
}

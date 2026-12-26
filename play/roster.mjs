// 「내 캐릭터 선택」 화면. 목록은 서버(/characters)가 주고, 여기서는 그리고 고르기만 한다.
export const PER_PAGE = 7;   // 한 쪽에 7명 + [새 캐릭터] 칸
// 캐릭터가 하나라도 있으면 목록, 하나도 없으면 바로 직업 선택(생성)
export const screenFor = count => count > 0 ? 'roster' : 'create';
export function lastSeen(at, now = Date.now()) {
  if (!at) return '접속 기록 없음';
  const min = Math.floor(Math.max(0, now - at) / 60000);
  return min < 1 ? '방금 접속' : min < 60 ? min + '분 전' : min < 1440 ? Math.floor(min / 60) + '시간 전' : Math.floor(min / 1440) + '일 전';
}
const make = (tag, props = {}, ...children) => { const el = Object.assign(document.createElement(tag), props); el.append(...children); return el; };

export function createRoster(root, { look, jobName, onEnter, onNew }) {
  const grid = make('div', { className: 'roster-grid' });
  grid.setAttribute('role', 'listbox'); grid.setAttribute('aria-label', '내 캐릭터');
  const enter = make('button', { type: 'button', id: 'roster-enter', textContent: '입장하기' });
  const share = make('button', { type: 'button', id: 'roster-share', textContent: '다른 기기에서 보기' });
  const code = make('p', { id: 'roster-code', hidden: true });
  const prev = make('button', { type: 'button', textContent: '‹', ariaLabel: '이전 쪽' }), next = make('button', { type: 'button', textContent: '›', ariaLabel: '다음 쪽' });
  const count = make('span'), pager = make('div', { className: 'roster-pager' }, prev, count, next);
  root.append(make('h2', { textContent: '내 캐릭터 선택' }), grid, make('div', { className: 'roster-foot' }, pager, enter, share), code);
  let data = { characters: [] }, selected = null, page = 0;

  function select(id) {
    selected = id;
    for (const card of grid.querySelectorAll('[data-id]')) card.setAttribute('aria-selected', String(card.dataset.id === id));
    enter.disabled = !id;
    const c = data.characters.find(c => c.id === id);
    enter.textContent = c ? c.name + ' 입장하기' : '입장하기';
  }
  const go = () => { const c = data.characters.find(c => c.id === selected); if (c) onEnter(c); };
  function card(c) {
    const art = look(c.species), picture = make('img', { alt: '', src: art.art, draggable: false });
    // 일러스트를 못 불러오면 도트 시트의 첫 칸을 보여 준다
    picture.onerror = () => { const canvas = make('canvas', { width: 48, height: 48 }), sheet = new Image(); sheet.onload = () => canvas.getContext('2d').drawImage(sheet, 0, 0, 48, 48, 0, 0, 48, 48); sheet.src = art.sheet; picture.replaceWith(canvas); };
    const el = make('button', { type: 'button', className: 'roster-card' },
      make('span', { className: 'art' }, picture),
      make('span', { className: 'who' },
        make('b', { textContent: c.name }),
        make('small', { textContent: 'Lv.' + c.level + ' ' + jobName(c.species) }),
        make('small', { textContent: '📍 ' + c.zoneName }),
        make('small', { className: 'gear', textContent: c.weapon ?? '' }),
        make('small', { className: 'seen', textContent: c.online ? '● 접속 중' : lastSeen(c.updatedAt) })));
    el.dataset.id = c.id; el.setAttribute('role', 'option');
    el.onclick = () => select(c.id);
    el.ondblclick = () => { select(c.id); go(); };
    return el;
  }
  function paint() {
    const pages = Math.max(1, Math.ceil(data.characters.length / PER_PAGE));
    page = Math.max(0, Math.min(page, pages - 1));
    const add = make('button', { type: 'button', className: 'roster-card roster-new', id: 'roster-new' }, make('b', { textContent: '+ 새 캐릭터 만들기' }));
    add.onclick = onNew;
    grid.replaceChildren(...data.characters.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map(card), add);
    pager.hidden = pages < 2; count.textContent = (page + 1) + '/' + pages; prev.disabled = page === 0; next.disabled = page === pages - 1;
    select(selected);
  }
  prev.onclick = () => { page--; paint(); };
  next.onclick = () => { page++; paint(); };
  enter.onclick = go;
  share.onclick = () => {
    code.hidden = !code.hidden;
    code.textContent = '계정 코드 ' + (data.accountCode ?? '').match(/.{1,5}/g)?.join('-') + ' · 다른 기기 첫 화면의 코드 칸에 넣으세요. 남에게는 보여 주지 마세요.';
  };
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.closest('.roster-card[data-id]')) { e.preventDefault(); select(e.target.closest('.roster-card').dataset.id); go(); } });
  return {
    show(next_) {
      data = next_; code.hidden = true;
      // 마지막에 하던 캐릭터, 없으면 가장 최근에 접속한 캐릭터를 미리 골라 둔다
      selected = data.characters.find(c => c.id === data.selected)?.id ?? data.characters[0]?.id ?? null;
      page = Math.max(0, Math.floor(data.characters.findIndex(c => c.id === selected) / PER_PAGE));
      root.hidden = false; paint();
    },
    hide() { root.hidden = true; },
  };
}

// 캐릭터 창의 [2차 각성 / 환생] 탭과 남쪽 쉼터의 '각성의 제단'. 판정은 전부 서버(/ascend), 여기서는 그리기만 한다.
const FAIL = {
  level: 'Lv.99 를 달성해야 해요', far: '남쪽 쉼터에서 해 주세요', gold: '골드가 모자라요', max: '환생은 3번까지예요',
  down: '쓰러져 있을 때는 할 수 없어요', duel: '친선전 중에는 할 수 없어요', same: '이미 고른 각성이에요', invalid: '할 수 없어요', confirm: '확인이 필요해요',
};
const el = (tag, text, cls) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (cls) node.className = cls; return node; };
const num = n => n.toLocaleString('ko-KR');
const CSS = `
#stat-tabs{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:0 0 10px}
#stat-tabs button{min-height:40px;margin:0;padding:4px 6px}#stat-tabs button[aria-pressed=true]{background:#7c4dbf;color:#fff}
dialog#stat[data-tab=ascend]{width:min(94vw,560px);max-height:calc(100vh - 16px);max-height:calc(100dvh - 16px)}
dialog#stat[data-tab=ascend]>.dlg-body>:not(#stat-tabs):not(#ascend-panel){display:none}
#ascend-panel{font-size:13px;word-break:keep-all}#ascend-panel[hidden]{display:none}
#ascend-panel h3{margin:8px 0 4px;font-size:15px}#ascend-panel p{margin:3px 0}
#ascend-panel .lock{padding:8px 10px;border:2px dashed currentColor;border-radius:12px}
#ascend-panel .cards{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#ascend-panel .card{display:flex;flex-direction:column;gap:4px;padding:8px;color:#2a1c14;background:#fff;border:2px solid #4a2f27;border-radius:12px}
#ascend-panel .card[data-on=true]{background:#f3e8ff;border-color:#7c4dbf;box-shadow:inset 0 0 0 2px #7c4dbf}
#ascend-panel .card b{font-size:14px;font-weight:400}#ascend-panel .card span{flex:1}
#ascend-panel button{min-height:40px;margin:0;padding:4px 10px}#ascend-panel button:disabled{opacity:.5}
#ascend-panel ul{margin:4px 0;padding-left:18px}
#ascend-msg{min-height:18px;color:#c2416b}
@media(max-width:480px){#ascend-panel .cards{grid-template-columns:1fr}}
#rebirth-confirm{width:min(92vw,380px);box-sizing:border-box;max-height:calc(100dvh - 16px);overflow:auto;padding:14px;color:#2a1c14;background:#fff7e3;border:3px solid #4a2f27;border-radius:16px;font:14px Jua,system-ui,sans-serif;word-break:keep-all}
#rebirth-confirm::backdrop{background:rgba(0,0,0,.6)}#rebirth-confirm div{display:flex;gap:8px;margin-top:10px}#rebirth-confirm button{flex:1;min-height:44px;margin:0}
#ascend-altar{position:absolute;width:19%;aspect-ratio:192/207;translate:-50% -68%;margin:0;padding:0;border:0;background:none;cursor:pointer;pointer-events:auto;font-family:Jua,system-ui,sans-serif}
#ascend-altar img{position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated;pointer-events:none}
#ascend-altar i{position:absolute;left:4px;right:4px;bottom:0;height:34px;border:2px solid #2a1c14;border-radius:14px 14px 4px 4px;background:linear-gradient(#b9a7e6,#6a55a8);font-style:normal;font-size:20px;line-height:32px;color:#ffe27a;text-align:center}
#ascend-altar span{position:absolute;left:50%;bottom:100%;translate:-50% 4px;white-space:nowrap;font-size:10px;color:#fff;text-shadow:0 1px 2px #000,0 0 2px #000}
`;

export function createAscendView({ world, token, sync, play, spot, use }) {
  document.head.append(el('style', CSS));
  const dialog = document.querySelector('#stat');
  const tabs = el('div'); tabs.id = 'stat-tabs';
  const panel = el('div'); panel.id = 'ascend-panel'; panel.hidden = true;
  const msg = el('p'); msg.id = 'ascend-msg'; msg.setAttribute('role', 'status');
  const body = el('div'); panel.append(msg, body);
  const buttons = [['stats', '능력치'], ['ascend', '2차 각성 / 환생']].map(([id, name]) => {
    const b = el('button', name); b.type = 'button'; b.dataset.tab = id; b.onclick = () => show(id); return b;
  });
  tabs.append(...buttons);
  // 창은 머리말 + .dlg-body 로 다시 짜여 있다
  dialog.querySelector('.dlg-body').prepend(tabs, panel);
  const confirmBox = el('dialog'); confirmBox.id = 'rebirth-confirm';
  document.body.append(confirmBox);
  let view = null, busy = false, altar = null;

  function ask(title, lines, yes, run) {
    const ok = el('button', yes), no = el('button', '취소'); ok.type = no.type = 'button'; ok.dataset.yes = ''; no.dataset.no = '';
    no.onclick = () => confirmBox.close();
    ok.onclick = () => { confirmBox.close(); run(); };
    const row = el('div'); row.append(no, ok);
    confirmBox.replaceChildren(el('b', title), ...lines.map(t => el('p', t)), row);
    confirmBox.showModal();
  }
  async function act(action, data = {}) {
    if (busy) return;
    busy = true;
    try {
      const result = await (await fetch('/ascend', { method: 'POST', body: JSON.stringify({ id: token(), action, ...data }) })).json();
      if (result.options) { view = result; paint(); }
      msg.textContent = result.ok ? (action === 'awaken' ? '각성했어요' : action === 'rebirth' ? '환생했어요! Lv.1 부터 다시 시작해요' : '') : FAIL[result.reason] ?? '할 수 없어요';
      if (result.ok && action !== 'list') { play?.('stat'); sync?.(); }
    } catch { msg.textContent = '연결을 확인하세요'; }
    finally { busy = false; }
  }
  const button = (text, onclick, disabled) => { const b = el('button', text); b.type = 'button'; b.onclick = onclick; b.disabled = Boolean(disabled); return b; };

  function card(o) {
    const v = view, on = v.awakening === o.id, box = el('div', undefined, 'card'); box.dataset.on = String(on); box.dataset.awaken = o.id;
    box.append(el('b', o.name + (on ? ' ✓ 사용 중' : '')), el('span', o.text));
    if (on) box.append(button('사용 중', null, true));
    else if (v.awakening) box.append(button('골드로 변경 (' + num(v.changeCost) + 'G)', () => ask('각성을 [' + o.name + '](으)로 바꿀까요?', [num(v.changeCost) + ' 골드를 써요. (보유 ' + num(v.gold) + 'G)'], '골드로 변경', () => act('awaken', { choice: o.id })), v.gold < v.changeCost));
    else box.append(button('각성 선택', () => act('awaken', { choice: o.id }), v.level < v.cap || !v.here));
    return box;
  }
  function paint() {
    const v = view;
    if (!v) { body.replaceChildren(el('p', '불러오는 중…')); return; }
    const full = v.level >= v.cap, max = v.rebirth >= v.max, nodes = [];
    if (!full && !v.awakening && !v.rebirth) nodes.push(el('p', '🔒 Lv.' + v.cap + ' 를 달성하면 열려요. (현재 Lv.' + v.level + ')', 'lock'));
    else if (full && !v.here) nodes.push(el('p', '각성과 환생은 남쪽 쉼터(각성의 제단 또는 이 창)에서 해요.', 'lock'));
    const cards = el('div', undefined, 'cards'); cards.append(...v.options.map(card));
    nodes.push(el('h3', '2차 각성 · 2택 1'), el('p', '직업 패시브라 어떤 무기를 들어도 유지돼요. 첫 선택은 무료예요.'), cards);
    const info = el('ul');
    info.append(el('li', '초기화: 레벨만 Lv.1'),
      el('li', '초기화: 레벨·찍은 스탯·남은 포인트 (레벨업마다 다시 받아요) · 유지: 장비(레벨 제한 없이 착용)·2차 각성·골드·재료'),
      el('li', '보상: 경험치 +' + v.xpPct.join('% / +') + '% · 공격력·최대 HP 환생당 +' + v.statPct + '% (콜로세움 제외) · ★ 마크와 발밑 오라'));
    const go = button('환생하기', () => ask('환생할까요? (' + (v.rebirth + 1) + '/' + v.max + ')', [
      '레벨이 Lv.1 로, 찍은 스탯과 남은 포인트도 처음으로 돌아가요. 되돌릴 수 없어요.', '장비·2차 각성은 그대로예요.', '이번 환생의 경험치 보너스: +' + v.xpPct[v.rebirth] + '%',
    ], '환생하기', () => act('rebirth', { confirm: true })), max || !full || !v.here);
    go.id = 'rebirth-go';
    nodes.push(el('h3', '선택형 환생 ' + v.rebirth + '/' + v.max), info, go);
    if (max) nodes.push(el('p', '환생을 모두 마쳤어요.'));
    else if (!full) nodes.push(el('p', '환생 조건: Lv.' + v.cap + ' (현재 Lv.' + v.level + ')'));
    body.replaceChildren(...nodes);
  }
  function show(tab) {
    dialog.dataset.tab = tab; panel.hidden = tab !== 'ascend';
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
    if (tab === 'ascend') { msg.textContent = ''; view = null; paint(); act('list'); }
  }
  dialog.addEventListener('close', () => { if (confirmBox.open) confirmBox.close(); show('stats'); });
  show('stats');

  return {
    open() { if (!dialog.open) dialog.showModal(); show('ascend'); },
    // 쉼터에 있을 때만 제단을 세운다
    sync(state) {
      if (state.zone !== 'shore') { altar?.remove(); altar = null; return; }
      if (altar?.isConnected) return;
      altar = el('button'); altar.id = 'ascend-altar'; altar.type = 'button'; altar.setAttribute('aria-label', spot.name);
      altar.style.left = spot.x + '%'; altar.style.top = spot.y + '%'; altar.style.zIndex = 2; // 바닥 장식처럼: 캐릭터는 늘 위에 선다
      const art = el('img'); art.alt = ''; art.draggable = false; art.src = '/top5-v1/altar.png';
      art.onerror = () => art.replaceWith(el('i', '★'));   // 새 그림을 모르는 예전 서버에서는 임시 도형
      altar.append(art, el('span', spot.name)); altar.onclick = () => use?.();
      world.append(altar);
    },
  };
}

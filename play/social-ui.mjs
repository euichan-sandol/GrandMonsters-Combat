// 마을 소셜 창(공용 상자·우편함·제작 의뢰·분수대)과 외형 상점, 보스방 소환석 버튼.
// 판정은 전부 서버(/village)가 하고, 여기서는 받은 상태를 그리기만 한다.
const TITLES = { chest: '서클 공용 상자', mailbox: '우편함', craft: '제작 의뢰 게시판', wish: '분수대 소원', vanity: '외형 상점' };
const GROUP = { chest: 'chest', mailbox: 'mail', craft: 'order', wish: 'wish', vanity: 'skin' };
const FAIL = {
  far: '더 가까이에서 해 주세요', down: '쓰러져 있을 때는 할 수 없어요', gold: '골드가 모자라요', ticket: '스킨 교환권이 없어요', gone: '이미 없거나 옮길 수 없어요', quantity: '수량을 확인하세요',
  full: '공용 상자가 가득 찼어요 (24칸)', bag: '가방이 가득 찼어요 (24칸)', stack: '물약은 더 들 수 없어요', owned: '이미 가지고 있어요', species: '이 직업은 쓸 수 없어요', level: '레벨이 모자라요',
  noname: '그런 닉네임이 없어요', ambiguous: '같은 닉네임이 여럿이라 보낼 수 없어요', self: '나에게는 할 수 없어요', material: '재료나 증표가 모자라요', limit: '동시에 할 수 있는 의뢰 수를 넘었어요',
  taken: '이미 다른 사람이 맡았어요', shards: '마정석이 모자라요', none: '소환석이 없어요', alive: '보스가 아직 살아 있어요', room: '보스방 안에서만 쓸 수 있어요', owner: '먼저 구매해야 해요', invalid: '할 수 없어요',
};
const gold = n => n.toLocaleString('ko-KR') + 'G';
const el = (tag, text, cls) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (cls) node.className = cls; return node; };
const CSS = `
#social{width:min(560px,calc(100vw - 16px));color:var(--ink);background:var(--cream);border:3px solid var(--ink);border-radius:22px;box-shadow:0 6px 0 var(--ink);padding:0;overflow:hidden;font-family:Jua,system-ui,sans-serif}
#social[open]{display:flex;flex-direction:column;max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px)}
#social>header{flex:none;display:flex;align-items:center;gap:8px;padding:6px 8px 6px 14px;background:var(--pink);border-bottom:3px solid var(--ink)}
#social h2{flex:1;margin:0;font-size:18px}#social header button{width:44px;height:44px}
#social .dlg-body{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;padding:10px 12px 14px;font-size:13px}
#social h3{margin:12px 0 6px;font-size:15px}#social p{margin:4px 0}
#social ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}
#social li{display:flex;align-items:center;gap:8px;padding:6px 8px;background:#fff;border:2px solid var(--ink);border-radius:12px}
#social li>div{flex:1;min-width:0}#social li b{display:block;font-weight:400;font-size:14px}#social li small{color:#7a5648}
#social button{min-height:40px;padding:4px 10px}#social button:disabled{opacity:.5}
#social select,#social input{min-height:40px;box-sizing:border-box;max-width:100%;border:2px solid var(--ink);border-radius:10px;background:#fff;color:var(--ink);font:inherit;padding:4px 8px}
#social input[type=number]{width:84px}#social .row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
#social-msg{position:sticky;top:-10px;z-index:2;margin:0;padding:2px 0;background:var(--cream);min-height:18px;color:#a2304a}
#social .vanity-tabs{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px}#social .vanity-tabs button{min-width:0;font-size:12px;margin:0;padding-left:2px;padding-right:2px;white-space:nowrap}
#social .skins{grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}
#social .skins li{flex-direction:column;text-align:center;gap:4px}#social .skins li>div{flex:none}
#social .skins canvas{width:96px;height:96px;image-rendering:pixelated}
#social .skins li[data-on=true]{background:#f3e8ff;border-color:#7c4dbf}
#social .skins img{width:96px;height:96px;image-rendering:pixelated;object-fit:contain}
#social .comic-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px;position:sticky;top:-2px;z-index:2;padding:4px 0;background:#fff7e3}#social .comic-bar .row{margin:0;flex-wrap:wrap}
#social ul.comics{grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}#social ul.comics li{padding:0;border:0;background:none;min-width:0}
#social ul.comics button{width:100%;height:100%;margin:0;padding:4px 2px;display:flex;flex-direction:column;align-items:center;gap:2px;background:#fff;word-break:keep-all;line-height:1.25}
#social ul.comics img{width:48px;height:48px;image-rendering:pixelated}#social ul.comics b{font-weight:400;font-size:12px}#social ul.comics small{font-size:11px;color:#7a5648}
#social ul.comics li[data-on=true] button{background:#f3e8ff}#social ul.comics button[aria-pressed=true]{outline:3px solid #7c4dbf;outline-offset:-3px}
#social .skins.mounts{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}#social .skins.mounts li{min-width:0;padding:6px 4px;word-break:keep-all}#social .skins.mounts img{width:72px;height:72px}
@media(orientation:landscape){#social .skins.mounts{grid-template-columns:repeat(4,minmax(0,1fr))}}
#social [data-tab]{min-width:88px}#social [data-tab][aria-pressed=true]{background:#7c4dbf;color:#fff}
#summon-use{position:fixed;right:calc(env(safe-area-inset-right,0px) + 190px);top:calc(env(safe-area-inset-top,0px) + 170px);z-index:30;min-width:104px;height:40px;padding:0 10px;white-space:nowrap;font-family:Jua,system-ui,sans-serif}
@media(orientation:portrait) and (max-width:839px){#summon-use{right:calc(env(safe-area-inset-right,0px) + 8px);top:calc(env(safe-area-inset-top,0px) + 372px)}}
#summon-use[hidden]{display:none}
#summon-use::before,#social li.stone b::before{content:'';display:inline-block;width:22px;height:22px;margin-right:4px;vertical-align:-6px;background:url(/vanity/summon_stone.png) center/contain no-repeat;image-rendering:pixelated}
#social .vanity-tabs button::before{content:'';display:block;width:22px;height:22px;margin:0 auto;background:center/contain no-repeat;image-rendering:pixelated}
#social .vanity-tabs [data-tab=skin]::before{background-image:url(/vanity/skin_cat.png)}#social .vanity-tabs [data-tab=mount]::before{background-image:url(/mounts/mount_slime_icon.png)}
#social .vanity-tabs [data-tab=deco]::before{background-image:url(/cosmetics/crown_coral_icon.png)}#social .vanity-tabs [data-tab=trail]::before{background-image:url(/vanity/step_petal.png)}
#social .vanity-tabs [data-tab=comic]::before{background-image:url(/skins-v1/skin_wpn_leek.png)}`;

export function createSocialUi({ world, token, sync, play, closed, toast, joined }) {
  document.head.append(el('style', CSS));
  const dialog = el('dialog'); dialog.id = 'social'; dialog.setAttribute('aria-labelledby', 'social-title');
  const header = el('header'), title = el('h2'), x = el('button', '✕'), body = el('div', undefined, 'dlg-body'), msg = el('p'), content = el('div');
  title.id = 'social-title'; x.type = 'button'; x.setAttribute('aria-label', '닫기'); msg.id = 'social-msg'; msg.setAttribute('role', 'status');
  header.append(title, x); body.append(msg, content); dialog.append(header, body); document.body.append(dialog);
  const summon = el('button'); summon.id = 'summon-use'; summon.type = 'button'; summon.hidden = true; document.body.append(summon);
  let kind = null, vanityTab = 'skin', comicPick = null, busy = false, previews = [], frame = 0, mailCount = null, circleOn = null;
  const art = new Map();
  const image = src => { if (!art.has(src)) { const img = new Image(); img.src = src; art.set(src, img); } return art.get(src); };
  // 마을 물체 그림 바꾸기(열린 상자·깃발 올린 우체통·분수 2프레임)
  const prop = (use, name) => { const img = world.querySelector('img[data-use="' + use + '"]'); if (img && !img.src.endsWith('/map/' + name + '.png')) img.src = '/map/' + name + '.png'; };

  async function call(op, data) {
    const res = await fetch('/village', { method: 'POST', body: JSON.stringify({ id: token(), op, data }) });
    return res.json();
  }
  async function run(op, data, done) {
    if (busy) return;
    busy = true;
    try {
      const result = await call(op, data);
      msg.textContent = result.ok ? done?.(result) ?? '' : FAIL[result.reason] ?? '할 수 없어요';
      if (result.view && dialog.open) paint(result.view);
      if (result.ok && op.includes('-')) { play(op.endsWith('-buy') ? 'buy' : op.endsWith('-equip') ? 'equip' : 'coin'); sync(); }
    } catch { msg.textContent = '연결을 확인하세요'; }
    finally { busy = false; }
  }
  const button = (text, onclick, disabled) => { const b = el('button', text); b.type = 'button'; b.onclick = onclick; b.disabled = Boolean(disabled); return b; };
  const row = (name, note, ...buttons) => { const li = el('li'), text = el('div'); text.append(el('b', name), el('small', note ?? '')); li.append(text, ...buttons); return li; };
  const stoneRow = li => { li.className = 'stone'; return li; };
  const list = (rows, empty) => { if (!rows.length) return el('p', empty); const ul = el('ul'); ul.append(...rows); return ul; };
  // 건넬 물건 고르기: 종류 선택 + 수량
  function picker(mine) {
    const select = el('select'), qty = el('input');
    select.setAttribute('aria-label', '물건'); qty.type = 'number'; qty.min = 1; qty.value = 1; qty.setAttribute('aria-label', '수량');
    mine.forEach((e, i) => { const o = el('option', e.name + (e.qty > 1 ? ' × ' + e.qty : '')); o.value = i; select.append(o); });
    return { nodes: [select, qty], empty: !mine.length, value: () => { const e = mine[Number(select.value)]; return e && { kind: e.kind, id: e.id, qty: Number(qty.value) || 1 }; } };
  }

  const PAINT = {
    chest(v) {
      const pick = picker(v.mine), add = el('div', undefined, 'row');
      add.append(...pick.nodes, button('맡기기', () => run('chest-in', pick.value(), r => r.name + '을(를) 상자에 넣었어요'), pick.empty));
      const logTime = at => new Date(at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      return [el('p', '이번 주 서클 보스 ' + v.kills + ' / ' + v.need + (v.kills >= v.need ? ' · 전원 공격력 +' + Math.round(v.attack * 100) + '% 적용 중!' : ' · 달성하면 전원 공격력 +' + Math.round(v.attack * 100) + '% (월요일 0시 초기화)')),
        el('h3', '상자 ' + v.items.length + ' / ' + v.slots), list(v.items.map(e => row(e.name + (e.qty > 1 ? ' × ' + e.qty : '') + (e.plus ? ' +' + e.plus : ''), e.by + '님이 맡김', button('꺼내기', () => run('chest-out', { slot: e.slot }, r => r.name + '을(를) 꺼냈어요')))), '상자가 비어 있어요'),
        el('h3', '맡기기'), add, el('h3', '최근 기록'), list(v.logs.map(l => row(l.name + ' · ' + (l.action === 'in' ? '맡김' : '꺼냄'), logTime(l.at) + ' · ' + l.item + ' × ' + l.qty)), '아직 기록이 없어요')];
    },
    mailbox(v) {
      const to = el('input'), pick = picker(v.mine), form = el('div', undefined, 'row');
      to.placeholder = '받는 사람 닉네임'; to.maxLength = 20; to.setAttribute('aria-label', '받는 사람 닉네임');
      form.append(to, ...pick.nodes, button('보내기 (' + gold(v.fee) + ')', () => run('mail-send', { to: to.value, ...pick.value() }, r => r.name + '을(를) 보냈어요'), pick.empty));
      const left = m => m.expiresAt ? ' · ' + Math.max(1, Math.ceil((m.expiresAt - Date.now()) / 86400000)) + '일 남음' : '';
      return [el('h3', '받은 우편 ' + v.items.length), list(v.items.map(m => row(m.parts.map(p => p.name + (p.qty > 1 ? ' × ' + p.qty.toLocaleString('ko-KR') : '')).join(', '), m.fromName + (m.note ? ' · ' + m.note : '') + left(m), button('받기', () => run('mail-claim', { mailId: m.id }, r => r.name + '을(를) 받았어요')))), '받은 우편이 없어요'),
        el('h3', '보내기'), el('p', '접속하지 않은 사람에게도 보낼 수 있어요. 7일 안에 안 받으면 되돌아와요.'), form];
    },
    craft(v) {
      const select = el('select'), fee = el('input'), cost = el('p'), form = el('div', undefined, 'row');
      select.setAttribute('aria-label', '만들 장비'); fee.type = 'number'; fee.min = 0; fee.step = 100; fee.value = 1000; fee.setAttribute('aria-label', '수고비');
      for (const r of v.recipes) { const o = el('option', r.name); o.value = r.id; select.append(o); }
      const show = () => { const r = v.recipes.find(e => e.id === select.value); cost.textContent = '맡기는 것: ' + r.cost.map(c => c.id === 'gold' ? '제작비 ' + gold(c.qty) : c.name + ' ' + c.qty).join(' · ') + ' + 수고비'; };
      select.onchange = show; show();
      form.append(select, el('span', '수고비'), fee, button('의뢰하기', () => run('order-post', { item: select.value, fee: Number(fee.value) || 0 }, r => r.name + ' 의뢰를 올렸어요')));
      const orders = v.orders.map(o => {
        const state = o.taker ? o.taker + '님 제작 중 · ' + Math.ceil(o.left / 3600000) + '시간 남음' : '맡을 사람을 기다려요';
        const actions = o.mine ? [button('취소', () => run('order-cancel', { orderId: o.id }, () => '맡긴 것은 우편함으로 돌려드렸어요'), Boolean(o.taker))]
          : o.taking ? [button('제작 완료', () => run('order-complete', { orderId: o.id }, r => r.name + ' 완성! 수고비 ' + gold(r.fee)))]
            : [button('수락', () => run('order-accept', { orderId: o.id }, () => '맡았어요. 24시간 안에 완성하세요'), Boolean(o.taker))];
        return row(o.name + ' · 수고비 ' + gold(o.fee), o.owner + '님 의뢰 · ' + state, ...actions);
      });
      const stone = v.stone;
      return [el('h3', '의뢰 목록'), list(orders, '올라온 의뢰가 없어요'), el('h3', '새 의뢰'), form, cost,
        el('h3', '보스 소환석'), list([stoneRow(row('보스 소환석 (보유 ' + stone.have + ')', '마정석 ' + stone.shards + '개 (보유 ' + stone.myShards + ') + ' + gold(stone.gold) + ' · 처치한 보스방 안에서 사용',
          button('제작', () => run('order-stone', {}, () => '보스 소환석을 만들었어요'))))], '')];
    },
    wish(v) {
      return [el('p', gold(v.gold) + '를 던지면 1시간 동안 무작위 축복을 받아요 (경험치·골드·드랍률·이동 속도 중 하나).'),
        el('p', v.buff ? '지금 축복: ' + v.buff.name + ' · ' + Math.ceil(v.buff.left / 60000) + '분 남음' : '지금 받은 축복이 없어요'),
        button('소원 빌기 (' + gold(v.gold) + ')', () => run('wish-pray', {}, r => '✨ ' + r.name + ' 축복을 받았어요!')),
        el('p', '내 누적 기부 ' + gold(v.total) + ' · ' + gold(v.titleAt) + '부터 칭호 [분수의 후원자]'),
        el('h3', '기부 랭킹'), list(v.ranking.map((r, i) => row((i + 1) + '위 ' + r.name, gold(r.total))), '아직 아무도 기부하지 않았어요')];
    },
    vanity(v) {
      previews = [];
      const tabs = el('div', undefined, 'row vanity-tabs');
      for (const [tab, label] of [['skin', '스킨'], ['mount', '탈것'], ['deco', '장식'], ['trail', '발자국'], ['comic', '무기·방패']]) {
        const b = button(label, () => { if (vanityTab === tab) return; vanityTab = tab; msg.textContent = ''; run(tab); });
        b.dataset.tab = tab; b.setAttribute('aria-pressed', String(vanityTab === tab));
        tabs.append(b);
      }
      if (v.mounts) return [tabs, ...mountTab(v)];
      if (v.wears) return [tabs, ...wearTab(v)];
      if (v.comics) return [tabs, ...comicTab(v)];
      const ul = el('ul', undefined, 'skins');
      for (const s of v.skins) {
        const li = el('li'), text = el('div'), c = el('canvas'); c.width = c.height = 48;
        c.setAttribute('role', 'img'); c.setAttribute('aria-label', s.name + ' 미리보기');
        previews.push({ c, img: image('/skins/' + s.id + '/body_48x48.png') });
        li.dataset.skin = s.id; li.dataset.on = s.on;
        text.append(el('b', s.name), el('small', s.on ? '착용 중' : s.owned ? '보유 중' : gold(s.price)));
        let b;
        if (s.owned && s.fits) b = button(s.on ? '해제' : '장착', () => run('skin-equip', { skin: s.on ? null : s.id }, () => s.on ? '기본 옷으로 갈아입었어요' : s.name + '을 입었어요'));
        else if (!s.fits) b = button('다른 직업', null, true);
        else if (!s.ready) b = button('준비 중', null, true);
        else {
          b = button('구매 ' + gold(s.price), () => {
            if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '한 번 더 눌러 구매'; return; }
            run('skin-buy', { skin: s.id }, r => r.name + ' 구매 완료! [장착]을 누르세요');
          }, v.gold < s.price);
        }
        li.append(c, text, b);
        if (!s.owned && s.fits && s.ready) li.append(ticketButton(v, s, 'skin-buy', { skin: s.id }));
        if (s.fits) ul.prepend(li); else ul.append(li);
      }
      requestAnimationFrame(drawPreviews);
      return [tabs, el('p', purse(v) + ' · 몸 그림만 바뀌고 무기·능력치·강화 오라는 그대로예요.'), ul];
    },
  };
  // [교환권 사용]: 두 번 눌러야 쓴다. 보유한 품목에는 붙이지 않는다
  function ticketButton(v, item, op, data) {
    // 서버가 교환권 수를 안 보내면 아직 다시 켜지 않은 옛 서버다. 옛 서버는 교환권 요청도 골드로 계산하므로 누를 수 없게 한다
    if (!Number.isInteger(v.tickets)) { const b = button('서버 재시작 필요', null, true); b.dataset.pay = 'ticket'; return b; }
    const need = item.tickets ?? 1;
    const b = button('교환권 사용' + (need > 1 ? ' (' + need + '장)' : ''), () => {
      if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '한 번 더'; return; }
      run(op, { ...data, pay: 'ticket' }, r => r.name + ' 교환 완료! [장착]을 누르세요');
    }, v.tickets < need);
    b.dataset.pay = 'ticket';
    return b;
  }
  const purse = v => '보유 골드 ' + gold(v.gold) + (Number.isInteger(v.tickets) ? ' · 교환권 ' + v.tickets + '장' : '');
  function mountTab(v) {
    const ul = el('ul', undefined, 'skins mounts');
    for (const m of v.mounts) {
      const li = el('li'), text = el('div'), icon = el('img');
      icon.src = '/mounts/' + m.id + '_icon.png'; icon.alt = m.name + ' 미리보기'; icon.width = icon.height = 96;
      li.dataset.mount = m.id; li.dataset.on = m.on;
      text.append(el('b', m.name), el('small', '이동 속도 +' + Math.round(m.speedBonus * 100) + '% · ' + (m.on ? '장착 중' : m.owned ? '보유 중' : gold(m.price))));
      let b;
      if (m.owned) b = button(m.on ? '해제' : '장착', () => run('mount-equip', { mount: m.on ? null : m.id }, () => m.on ? '탈것에서 내렸어요' : m.name + ' 장착! 전투가 끝나면 다시 타요'));
      else b = button('구매', () => {
        if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '한 번 더'; return; }
        run('mount-buy', { mount: m.id }, r => r.name + ' 구매 완료! [장착]을 누르세요');
      }, v.gold < m.price);
      li.append(icon, text, b);
      if (!m.owned) li.append(ticketButton(v, m, 'mount-buy', { mount: m.id }));
      ul.append(li);
    }
    return [el('p', purse(v) + ' · 타고 있으면 이동 속도가 올라요. 전투하면 내리고, 4초 뒤 다시 타요.'), ul];
  }
  // 코믹 스킨: 아이콘·이름·상태만 늘어놓고, 고른 것의 버튼은 위쪽 한 줄에 모은다
  function comicTab(v) {
    const picked = v.comics.find(c => c.id === comicPick) ?? v.comics[0];
    const state = c => c.on ? '장착 중' : c.owned ? '보유' : '미보유';
    const bar = el('div', undefined, 'comic-bar'), actions = el('div', undefined, 'row');
    bar.append(el('b', picked.name + ' · ' + state(picked)), actions);
    const sure = (label, pay, disabled) => {
      const b = button(label, () => {
        if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '한 번 더 눌러 확인'; return; }
        run('comic-buy', { item: picked.id, pay }, r => r.name + ' 구매 완료! [장착]을 누르세요');
      }, disabled);
      b.dataset.pay = pay;
      return b;
    };
    if (picked.owned) actions.append(button(picked.on ? '해제' : '장착', () => run('comic-equip', { item: picked.id, on: !picked.on }, () => picked.on ? '원래 모습으로 돌아왔어요' : picked.name + ' 장착!')));
    else actions.append(sure(v.price.toLocaleString('ko-KR') + 'G 구매', 'gold', v.gold < v.price), sure('교환권 ' + (picked.tickets ?? 1) + '장 사용', 'ticket', v.tickets < (picked.tickets ?? 1)));
    const out = [el('p', '골드 ' + gold(v.gold) + ' · 교환권 ' + v.tickets + '장'), bar];
    for (const [slot, title] of [['weapon', '무기'], ['shield', '방패 (방패를 든 상태에서만 보여요)']]) {
      const ul = el('ul', undefined, 'comics');
      for (const c of v.comics.filter(c => c.slot === slot)) {
        const li = el('li'), pick = button('', () => { comicPick = c.id; paint(v); }), icon = el('img');
        icon.src = '/skins-v1/' + c.id + '.png?v=cs1'; icon.alt = ''; icon.width = icon.height = 48;
        pick.append(icon, el('b', c.name), el('small', state(c)));
        pick.setAttribute('aria-pressed', String(c.id === picked.id));
        li.dataset.comic = c.id; li.dataset.on = c.on; li.append(pick); ul.append(li);
      }
      out.push(el('h3', title), ul);
    }
    return out;
  }
  function wearTab(v) {
    const ul = el('ul', undefined, 'skins mounts wears');
    for (const w of v.wears) {
      const li = el('li'), text = el('div'), icon = el('img');
      icon.src = '/cosmetics/' + w.id + '_icon.png'; icon.alt = w.name + ' 미리보기'; icon.width = icon.height = 64;
      li.dataset.wear = w.id; li.dataset.on = w.on;
      text.append(el('b', w.name), el('small', w.on ? '착용 중' : w.owned ? '보유 중' : gold(w.price)));
      let b;
      if (w.owned) b = button(w.on ? '해제' : '장착', () => run(v.tab + '-equip', { item: w.id, on: !w.on }, () => w.on ? w.name + '을(를) 벗었어요' : w.name + ' 착용!'));
      else b = button('구매', () => {
        if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '한 번 더'; return; }
        run(v.tab + '-buy', { item: w.id }, r => r.name + ' 구매 완료! [장착]을 누르세요');
      }, v.gold < w.price);
      li.append(icon, text, b);
      if (!w.owned) li.append(ticketButton(v, w, v.tab + '-buy', { item: w.id }));
      ul.append(li);
    }
    const note = v.tab === 'trail' ? '걸을 때 바닥에 잠깐 남아요. 하나만 착용해요.' : '모습만 바뀌고 능력치는 그대로예요. 등·머리 하나씩 착용해요.';
    return [el('p', purse(v) + ' · ' + note), ul];
  }
  // idle 0↔1 호흡: 아틀라스 첫 줄(정면)의 0·1열
  function drawPreviews() {
    for (const { c, img } of previews) {
      if (!img.complete || !img.naturalWidth) continue;
      const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.clearRect(0, 0, 48, 48);
      g.drawImage(img, frame * 48, 0, 48, 48, 0, 0, 48, 48);
      c.dataset.frame = frame;
    }
  }
  function paint(view) {
    const top = body.scrollTop;
    content.replaceChildren(...PAINT[kind](view));
    body.scrollTop = top;
  }
  setInterval(() => {
    frame ^= 1;
    if (dialog.open && kind === 'vanity') drawPreviews();
    if (!document.body.classList.contains('lite')) prop('wish', 'wish_fountain_' + frame);
  }, 500);
  x.onclick = () => dialog.close();
  dialog.addEventListener('close', () => { prop('chest', 'circle_chest_0'); previews = []; closed(); });
  summon.onclick = async () => {
    summon.disabled = true;
    try {
      const result = await call('stone-use', {});
      toast(result.ok ? '🔮 소환석이 빛나며 보스가 다시 나타났어요!' : FAIL[result.reason] ?? '쓸 수 없어요');
      if (result.ok) sync();
    } catch { toast('연결을 확인하세요'); }
    summon.disabled = false;
  };

  return {
    open(next) {
      kind = next; title.textContent = TITLES[kind]; msg.textContent = ''; content.replaceChildren(el('p', '불러오는 중…'));
      if (!dialog.open) dialog.showModal();
      if (kind === 'chest') prop('chest', 'circle_chest_1');
      run(kind === 'vanity' ? vanityTab : GROUP[kind]);
    },
    // /move 로 받은 상태 반영
    render(state) {
      const s = state.social;
      if (!s || !joined()) { summon.hidden = true; return; }
      if (state.zone === 'village') prop('mailbox', 'mailbox_' + (s.mail ? 1 : 0));
      if (mailCount !== null && s.mail > mailCount) toast('📮 새 우편이 도착했어요');
      mailCount = s.mail;
      if (circleOn === false && s.circle.on) toast('🏰 서클 주간 목표 달성! 전원 공격력이 올랐어요');
      circleOn = s.circle.on;
      summon.hidden = !(s.stones && (state.boss?.state === 'dead' || (state.abyssal?.part === 'field' && !state.abyssal.open)));   // 심해 신전은 문이 열리기 전에도(봉인 건너뛰기)
      if (!summon.hidden) { summon.textContent = '🔮 소환석 ×' + s.stones; summon.setAttribute('aria-label', '보스 소환석 사용 (보유 ' + s.stones + ')'); }
    },
  };
}

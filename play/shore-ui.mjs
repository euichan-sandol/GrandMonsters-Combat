// 남쪽 축제 쉼터 화면: 모닥불 연출, [캠핑의 온기] 표시, 결투 신청·진행·결과, 낚시·상자·응원. 판정은 서버가 한다.
import { fishSrc } from '/fish-art.mjs';
import { SHORE } from '/shore-layout.mjs';
import { CAMPPROPS } from '/balance.mjs';
const CAMP_RADIUS = 60;   // balance.mjs CAMP.radius
const CSS = `
#world .campfire{position:absolute;width:6%;aspect-ratio:72/92;translate:-50% -100%;transform:none;pointer-events:none;transform-origin:50% 100%}
#world .campfire img{position:absolute;left:50%;bottom:0;width:100%;translate:-50% 0;image-rendering:pixelated;animation:camp-burn .5s ease-in-out infinite alternate;transform-origin:50% 100%}
#world .camp-glow{position:absolute;width:30%;aspect-ratio:1.25;translate:-50% -50%;transform:none;pointer-events:none;z-index:1;background:radial-gradient(closest-side,rgba(255,176,60,.42),rgba(255,120,30,.15) 55%,transparent);animation:flicker 1.6s ease-in-out infinite alternate;transition:width .6s}
#world.cozy .camp-glow{width:40%}
#world .campfire[data-stage="2"] img{width:112%}
#world .campfire[data-stage="3"] img{width:126%}
#world .campfire i{position:absolute;left:var(--x);bottom:34%;width:4%;aspect-ratio:1;border-radius:50%;background:#ffd45a;box-shadow:0 0 4px #ff8a2a;opacity:0;display:none}
#world.cozy .campfire i{display:block;animation:camp-ember 1.7s ease-out infinite;animation-delay:var(--d)}
#world .crowd{animation:crowd-idle 2.4s ease-in-out infinite}
#world .crowd-1,#world .crowd-2{animation-delay:-1.2s}
#world.cheer .crowd{animation:crowd-cheer .42s ease-in-out infinite alternate}
#world.cheer .crowd-1,#world.cheer .crowd-2{animation-delay:-.21s}
#world .fan-f1{visibility:hidden}
#world .fan-f0{animation:crowd-idle 2.4s ease-in-out infinite}
#world.cheer .fan-f0{animation:crowd-cheer .42s ease-in-out infinite alternate,fan-out .84s steps(1) infinite}
#world.cheer .fan-f1{animation:crowd-cheer .42s ease-in-out infinite alternate,fan-in .84s steps(1) infinite}
#world .crowd.crowd-1,#world .crowd.crowd-2{animation-delay:-1.2s}
#world.cheer .crowd.crowd-1,#world.cheer .crowd.crowd-2{animation-delay:-.21s,0s}
@keyframes fan-out{50%{visibility:hidden}}
@keyframes fan-in{50%{visibility:visible}}
#world .flag{transform-origin:12% 50%;animation:flag-wave 1.8s ease-in-out infinite alternate}
@keyframes crowd-idle{50%{translate:0 -.5%}}
@keyframes crowd-cheer{to{translate:0 -3%}}
@keyframes flag-wave{to{transform:skewY(5deg) scaleX(.93)}}
body.lite #world .crowd,body.lite #world .flag{animation:none!important}
@media(prefers-reduced-motion:reduce){#world .crowd,#world .flag{animation:none!important}}
@keyframes camp-burn{from{filter:brightness(1)}to{filter:brightness(1.14)}}
@keyframes camp-ember{15%{opacity:1}to{opacity:0;translate:var(--drift) -900%}}
body.lite #world .campfire img,body.lite #world .camp-glow{animation:none}
body.lite #world .campfire i{display:none!important}
body.lite #world.cozy .camp-glow{width:30%}
body.lite #world .campfire img{width:100%}
@media(prefers-reduced-motion:reduce){#world .campfire img,#world .camp-glow,#world .campfire i{animation:none}}
#me #me-camp{position:absolute;left:50px;top:calc(100% + 6px);min-width:62px;height:20px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:2px;margin:0;padding:0 5px;border-radius:9px;border:2px solid #4a2f27;background:#ffcf8a;color:#4a2f27;font:10px/1 Jua,system-ui,sans-serif;white-space:nowrap;cursor:pointer;pointer-events:auto}
#me #me-camp[hidden]{display:none}
#duel-ask,#duel-bar,#duel-count{position:fixed;z-index:40;left:50%;translate:-50% 0;font-family:Jua,system-ui,sans-serif;color:#4a2f27;text-align:center}
#duel-ask[hidden],#duel-bar[hidden],#duel-count[hidden],#duel-record[hidden]{display:none}
#duel-ask{top:30%;background:#fff7e3;border:3px solid #4a2f27;border-radius:14px;padding:8px 12px;font-size:14px;white-space:nowrap}
#duel-ask div{display:flex;gap:6px;justify-content:center;margin-top:6px}
#duel-ask button{min-height:38px;margin:0;padding:4px 18px;font:14px Jua,system-ui,sans-serif;color:#4a2f27;background:#ffd76a;border:2.5px solid #4a2f27;border-radius:12px}
#duel-ask button[data-no]{background:#fff}
#duel-bar{top:calc(env(safe-area-inset-top,0px) + 66px);width:min(330px,62vw);background:#fff7e3ee;border:2.5px solid #4a2f27;border-radius:12px;padding:4px 8px;font-size:11px;pointer-events:none}
#duel-bar .row{display:grid;grid-template-columns:1fr 46px 1fr;gap:6px;align-items:center}
#duel-bar b{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:400}
#duel-bar span{display:block;height:8px;border-radius:5px;background:#4a2f2733;overflow:hidden}
#duel-bar span i{display:block;height:100%;background:#e0453a}
#duel-bar .row>strong{font-size:16px;font-weight:400}
#duel-count{top:38%;font-size:64px;color:#fff;-webkit-text-stroke:5px #4a2f27;paint-order:stroke fill;pointer-events:none;white-space:nowrap}
#duel-record{position:absolute;left:52.1%;top:156%;translate:-50% 0;font:10px/1.2 Jua,system-ui,sans-serif;color:#fff7e3;background:#4a2f27cc;border-radius:8px;padding:2px 7px;white-space:nowrap;pointer-events:none;z-index:2}
body.dueling #goal-stack,body.fighting #recall-open,body.fighting #minimap{display:none!important}
@media(orientation:portrait){#duel-bar{top:calc(env(safe-area-inset-top,0px) + 134px);width:min(330px,88vw)}}
#shore-act{position:fixed;z-index:35;left:50%;translate:-50% 0;bottom:calc(env(safe-area-inset-bottom,0px) + 98px);display:flex;gap:6px;justify-content:center;pointer-events:none;font-family:Jua,system-ui,sans-serif}
#shore-act[hidden],#shore-act button[hidden],#chest-timer[hidden]{display:none}
#shore-act button{pointer-events:auto;min-width:64px;min-height:48px;margin:0;padding:4px 12px;display:flex;align-items:center;justify-content:center;gap:4px;font:15px/1 Jua,system-ui,sans-serif;color:#4a2f27;background:#ffd76a;border:2.5px solid #4a2f27;border-radius:14px;white-space:nowrap;touch-action:manipulation}
#shore-act button.sub{background:#fff7e3;min-width:48px}
#shore-act button.bite{background:#ff6a4a;color:#fff;animation:bite-pulse .25s ease-in-out infinite alternate}
#shore-act img{width:26px;height:26px;image-rendering:pixelated}
@keyframes bite-pulse{to{scale:1.1}}
#world .shore-prop{position:absolute;translate:-50% -100%;image-rendering:pixelated;margin:0;padding:0;border:0;background:none;min-width:0;min-height:0;transform:none;pointer-events:auto;cursor:pointer;box-shadow:none;border-radius:0}
#world .shore-prop img{display:block;width:100%;pointer-events:none}
#world .shore-npc{width:10%}
#world.feast .campfire img{width:140%}
#world .shore-chest{width:7.4%;animation:chest-hop .9s ease-in-out infinite alternate}
#world .shore-chest.loot{pointer-events:none;animation:chest-open 1.1s ease-out forwards}
@keyframes chest-hop{to{translate:-50% -108%}}
@keyframes chest-open{60%{opacity:1}to{opacity:0;translate:-50% -130%}}
#world .bobber{position:absolute;width:4.6%;translate:-50% -50%;pointer-events:none;image-rendering:pixelated;animation:bob 1.2s ease-in-out infinite alternate}
@keyframes bob{to{translate:-50% -36%}}
#world .fishrig{position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none}
#world .fishrig path{fill:none;stroke:#f4f1ff;stroke-width:.8;stroke-linecap:round}
#world .fishrig image{image-rendering:pixelated;transform-box:fill-box;transform-origin:11% 85%}
#world .fishrig.bite image{animation:rod-tug .18s ease-in-out infinite alternate}
@keyframes rod-tug{to{rotate:9deg}}
#world .actor .bite-mark{display:block;transform:none;max-height:none;position:absolute;left:50%;bottom:calc(100% + 14px);width:105%;translate:-50% 0;z-index:6;pointer-events:none;animation:bite-pop .18s ease-out}
@keyframes bite-pop{from{scale:.3}60%{scale:1.3}}
#world .actor .crown-mark{display:block;transform:none;max-height:none;position:absolute;left:50%;bottom:calc(100% - 4px);width:62%;translate:-50% 0;z-index:5;pointer-events:none;image-rendering:pixelated}
#world .fish-sign{display:block;width:auto;height:auto!important;box-shadow:none;position:absolute;translate:-50% -100%;transform:none;z-index:900;min-width:0;min-height:0;margin:0;padding:3px 6px;background:#fff7e3f0;border:2px solid #4a2f27;border-radius:8px;font:8px/1.25 Jua,system-ui,sans-serif;color:#4a2f27;text-align:left;white-space:nowrap;pointer-events:auto;cursor:pointer}
#world .fish-sign b{display:block;font-weight:400;font-size:9px;text-align:center}
#world .fish-sign b,#world .fish-sign span{position:static;display:block;width:auto;height:auto;translate:none;transform:none;line-height:1.3}
#world .spark{position:absolute;width:13%;translate:-50% -50%;z-index:70;pointer-events:none;opacity:0;animation:spark 1.1s ease-out forwards}
@keyframes spark{from{scale:.25;opacity:0}30%{opacity:1}to{scale:1.15;opacity:0}}
#chest-timer{position:fixed;z-index:34;left:50%;translate:-50% 0;top:calc(env(safe-area-inset-top,0px) + 108px);background:#fff7e3ee;border:2.5px solid #4a2f27;border-radius:12px;padding:3px 10px;font:13px/1.3 Jua,system-ui,sans-serif;color:#4a2f27;white-space:nowrap;pointer-events:none}
#fishing-dialog{width:min(380px,92vw);max-height:86vh;box-sizing:border-box;padding:10px 12px;border:3px solid #4a2f27;border-radius:16px;background:#fff7e3;color:#4a2f27;font:13px/1.45 Jua,system-ui,sans-serif;overflow:auto}
#fishing-dialog::backdrop{background:#0006}
#fishing-dialog h3{margin:8px 0 4px;font-size:14px;font-weight:400}
#fishing-dialog header{display:flex;justify-content:space-between;align-items:center}
#fishing-dialog header h3{margin:0;font-size:16px}
#fishing-dialog button{min-height:34px;margin:0;padding:3px 10px;font:13px Jua,system-ui,sans-serif;color:#4a2f27;background:#ffd76a;border:2px solid #4a2f27;border-radius:10px}
#fishing-dialog button:disabled{opacity:.45}
#fishing-dialog ul{list-style:none;margin:0;padding:0}
#fishing-dialog li{display:flex;justify-content:space-between;align-items:center;gap:6px;border-bottom:1px dashed #4a2f2744;padding:2px 0}
#fishing-dialog li img{width:26px;height:26px;image-rendering:pixelated;flex:none}
#fishing-dialog li span:first-of-type{flex:1}
#fishing-dialog li.none{opacity:.45}
.dex-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:10px}
#world .bobber.golden{width:6.4%;filter:drop-shadow(0 0 3px #ffd23f)}
#world .bobber.golden.bite{animation:bob .2s ease-in-out infinite alternate;filter:drop-shadow(0 0 3px #ff6a4a) drop-shadow(0 0 5px #ffd23f)}
#world .gold-glint{position:absolute;width:11%;aspect-ratio:1.6;translate:-50% -50%;pointer-events:none}
#world .gold-glint i{position:absolute;left:var(--x);top:var(--y);width:5px;height:5px;background:#fff3a0;box-shadow:0 0 5px 1px #ffc93c;clip-path:polygon(50% 0,65% 35%,100% 50%,65% 65%,50% 100%,35% 65%,0 50%,35% 35%);opacity:0;animation:glint 1.6s ease-in-out infinite;animation-delay:var(--d)}
@keyframes glint{45%{opacity:1;translate:0 -6px}}
body.lite #world .gold-glint{display:none}
#world .fishrig.golden image{filter:sepia(1) saturate(4) brightness(1.15) drop-shadow(0 0 2px #ffd23f)}
#fishing-dialog .rod-shop{display:flex;align-items:center;gap:8px;margin:8px 0 2px;padding:6px 8px;border:3px solid #d99a00;border-radius:12px;background:linear-gradient(135deg,#fff3c4,#ffe28a 50%,#fff3c4);box-shadow:0 0 8px #ffc93caa}
#fishing-dialog .rod-shop img{width:64px;height:64px;image-rendering:pixelated;flex:none}
#fishing-dialog .rod-shop div{flex:1;min-width:0}
#fishing-dialog .rod-shop b{display:block;font-weight:400;font-size:15px}
#fishing-dialog .rod-shop small{display:block;font-size:11px;line-height:1.35;word-break:keep-all}
#fishing-dialog .rod-shop button{display:block;margin-top:4px}
#catch-card.golden{border-color:#d99a00;background:#fff0b8;box-shadow:0 0 22px 6px #ffd23fcc}
#catch-card.golden small::before{content:'✦ 황금 낚싯대 ✦ '}
body.lite #world .shore-chest,body.lite #world .bobber,body.lite #world .fishrig image{animation:none}
body.lite #shore-act button.bite{animation:none}
#catch-card{position:fixed;left:50%;top:44%;transform:translate(-50%,-50%);z-index:60;display:flex;flex-direction:column;align-items:center;gap:2px;width:min(210px,70vw);min-height:0;margin:0;padding:10px 12px;color:#4a2f27;background:#fff7e3;border:5px solid #9aa4ad;border-radius:18px;box-shadow:0 8px 24px #0007;font:14px Jua,system-ui,sans-serif;animation:catch-pop .35s cubic-bezier(.2,1.6,.4,1)}
#catch-card[hidden]{display:none}
#catch-card.rare{border-color:#8a5cf0;box-shadow:0 0 18px #a27cffaa}
#catch-card.chest{border-color:#f0b323;box-shadow:0 0 18px #ffd45aaa}
#catch-card img{width:96px;height:96px;image-rendering:pixelated}
#catch-card small{font-size:11px;opacity:.75}#catch-card b{font-size:17px;font-weight:400;text-align:center}#catch-card span{font-size:12px;text-align:center}
#catch-card em{margin-top:3px;padding:1px 9px;font-style:normal;font-size:12px;color:#fff;background:#e0483b;border-radius:9px}
@keyframes catch-pop{from{scale:.5;opacity:0}}
body.lite #catch-card{animation:none}
@media(orientation:portrait){#shore-act{bottom:auto;top:calc(env(safe-area-inset-top,0px) + 334px)}#chest-timer{top:calc(env(safe-area-inset-top,0px) + 176px)}}
`;
const el = (tag, props = {}, ...kids) => { const node = Object.assign(document.createElement(tag), props); node.append(...kids); return node; };
const WHY = { busy: '지금은 결투가 진행 중이에요', offline: '상대가 접속해 있지 않아요', zone: '둘 다 남쪽 쉼터에 있어야 해요', down: '지금은 결투할 수 없어요', expired: '신청 시간이 지났어요', self: '자신에게는 신청할 수 없어요' };

const art = name => '/shore-v1/' + name + '.png';
const fishArt = name => '/fishing/' + name + '.png';
const at = (node, x, y) => { node.style.left = x / 4.8 + '%'; node.style.top = y / 2.7 + '%'; return node; };
const FISH_WHY = { far: '데크 위에서만 낚을 수 있어요', busy: '이미 낚싯줄을 드리웠어요', early: '너무 일찍 당겼어요', late: '놓쳤어요…', moved: '움직여서 낚시를 거뒀어요', down: '지금은 할 수 없어요', empty: '물고기가 없어요', none: '받을 보상이 없어요', idle: '' };
const ROD_WHY = { gold: '골드가 부족해요', owned: '이미 가지고 있어요', busy: '낚시를 거둔 뒤에 해 주세요', far: '남쪽 쉼터에서만 살 수 있어요', missing: '가지고 있지 않아요', down: '지금은 할 수 없어요' };
const BOX_WHY = { far: '상자에 더 가까이 가세요', taken: '다른 사람이 먼저 열었어요', over: '이벤트가 끝났어요', down: '지금은 열 수 없어요' };
const DOCK = SHORE.deck, ANGLER = [770, 392], CHEF = [578, 432], SIGN = [SHORE.board.x + SHORE.board.w / 2 + 50, SHORE.board.y + 20];
const COOK = [['food-skewer', '생선 꼬치', '15분 공격력 +10%'], ['food-skewer-salt', '소금 생선 꼬치', '15분 치명타 +4%']];
const caught = c => c.type === 'fish' ? '🎣 ' + c.name + ' ' + c.cm + 'cm!' + (c.rare ? ' (희귀)' : '')
  : c.type === 'pouch' ? '👝 ' + c.name + '! 골드 ' + c.gold + ' · 마정석 ' + c.shards + ' · 금속 파편 ' + c.metal
  : '🥾 ' + c.name + '… (골드 ' + c.gold + ')';

// 낚시·생선 굽기·주간 낚시왕·보물상자·연승 왕관·응원. 판정은 서버가 하고 여기서는 보여 주기만 한다.
function createFun({ world, token, toast, sync, play = () => {}, onBite = () => {} }) {
  const lite = () => document.body.classList.contains('lite');
  let state = null, me = null, bite = false, seenMissed = 0, seenCheer = 0, board = null, boardAt = 0, near = {};
  const post = async (path, body) => {
    try { return await (await fetch(path, { method: 'POST', body: JSON.stringify({ id: token(), ...body }) })).json(); }
    catch { toast('연결을 확인하세요'); return null; }
  };
  const fishApi = body => post('/fish', body);

  const button = (label, run, cls = '', icon) => {
    const b = el('button', { type: 'button', hidden: true, className: cls });
    if (icon) b.append(el('img', { src: art(icon), alt: '' }));
    if (icon === 'rod') b.querySelector('img').src = fishArt('fishing_rod');
    const caption = el('span', { textContent: label }); b.append(caption); b.caption = caption;
    // 챔질은 누르는 순간 판정한다(떼기를 기다리지 않는다)
    b.onpointerdown = e => { e.preventDefault(); run(); };
    b.onclick = e => { if (!e.detail) run(); };
    return b;
  };
  // 어획 카드: 그림 · 등급 테두리 · 새 도감 배지. 누르면 바로 닫힌다
  const card = el('button', { type: 'button', id: 'catch-card', hidden: true });
  let cardTimer = 0;
  card.onclick = () => { card.hidden = true; };
  function showCatch(c) {
    const chest = c.type === 'pouch', grade = chest ? 'chest' : c.rare ? 'rare' : 'common';
    card.className = grade + (c.rod === 'golden' ? ' golden' : '');
    card.replaceChildren(el('small', { textContent: chest ? '보물' : c.rare ? '★ 희귀 · 심해' : '일반' }),
      el('img', { src: fishSrc(chest ? 'chest' : c.fish), alt: '' }), el('b', { textContent: c.name }),
      el('span', { textContent: chest ? '골드 ' + c.gold + ' · 마정석 ' + c.shards + ' · 금속 파편 ' + c.metal : c.cm + 'cm · ' + c.gold + ' 골드' }),
      ...(c.first ? [el('em', { textContent: 'NEW 도감 등록' })] : []));
    card.hidden = false;
    play(chest || c.rare ? 'win' : 'buy');
    clearTimeout(cardTimer); cardTimer = setTimeout(() => { card.hidden = true; }, 3200);
  }
  async function fishAction() {
    if (!me) return;
    if (state.shore.fishing.seq) {
      const r = await fishApi({ action: 'hook' });
      // 낚은 것은 머리 위에 뜬다. 가운데 카드는 도감 첫 등록과 신기록만, 골드를 받는 것은 짧은 안내만
      if (r?.ok && r.catch.type === 'fish') { if (r.catch.first || r.catch.record) showCatch(r.catch); else play(r.catch.rare ? 'win' : 'buy'); }
      else if (r?.ok) { if (r.catch.first) showCatch(r.catch); else { toast((r.catch.rod === 'golden' ? '✨ ' : '') + caught(r.catch)); play('buy'); } }
      else if (r) toast(FISH_WHY[r.reason] ?? '놓쳤어요');
      if (r?.ok) boardAt = 0;
    } else {
      const r = await fishApi({ action: 'cast' });
      if (r && !r.ok) toast(FISH_WHY[r.reason] ?? '낚시를 할 수 없어요');
    }
    sync();
  }
  async function cheer() {
    const r = await post('/duel', { action: 'cheer' });
    if (r && !r.ok && r.reason === 'wait') toast('잠시 뒤에 다시 응원해요');
    sync();
  }
  async function openBox(id) {
    const r = await post('/chest', { slot: id });
    if (!r) return;
    toast(r.ok ? '🎁 골드 ' + r.gold + ' · 마정석 ' + r.shards + (r.metal ? ' · 금속 파편 ' + r.metal : '') : BOX_WHY[r.reason] ?? '열 수 없어요');
    if (r.ok) { const box = chests.get(id); if (box) { box.firstChild.src = art('chest_gold'); box.classList.add('loot'); chests.delete(id); setTimeout(() => box.remove(), 1100); } }
    sync();
  }

  const fishButton = button('낚시하기', fishAction, '', 'rod'), bookButton = button('수첩', () => openBook(), 'sub');
  const cookButton = button('생선 굽기', () => openCook(), '', 'skewer'), boxButton = button('상자 열기', () => near.box && openBox(near.box.id), '', 'chest');
  const cheerButton = button('응원', cheer, '', 'clap');
  const bar = el('div', { id: 'shore-act', hidden: true }, fishButton, bookButton, cookButton, boxButton, cheerButton);
  const timer = el('div', { id: 'chest-timer', hidden: true });
  const dialog = el('dialog', { id: 'fishing-dialog' });
  document.body.append(bar, timer, dialog, card);
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });

  const header = title => el('header', {}, el('h3', { textContent: title }), el('button', { type: 'button', textContent: '닫기', onclick: () => dialog.close() }));
  const row = (icon, name, side, none) => el('li', { className: none ? 'none' : '' }, el('img', { src: icon === 'skewer' ? art('skewer') : fishSrc(icon), alt: '' }), el('span', { textContent: name }), ...[side].flat().map(v => typeof v === 'string' ? el('span', { textContent: v }) : v));
  async function loadBoard() {
    boardAt = Date.now();
    const r = await fishApi({ action: 'board' });
    if (r?.ok) { board = r; paintSign(); }
    return board;
  }
  // 낚싯대 상점: 큰돈이 드는 물건이라 두 번 눌러야 산다
  function rodShop(b) {
    const rod = b.rods?.find(r => r.id === 'golden');
    if (!rod) return [];
    const price = rod.price.toLocaleString('ko-KR') + 'G';
    const act = async (action, item, done) => {
      const r = await fishApi({ action, item });
      toast(r?.ok ? done : ROD_WHY[r?.reason] ?? '지금은 할 수 없어요');
      if (r?.ok) play('buy');
      sync(); openBook();
    };
    let sure = false;
    const short = !rod.owned && b.gold < rod.price;
    const button = el('button', { type: 'button', disabled: short,
      textContent: !rod.owned ? (short ? '골드 부족 (보유 ' + b.gold.toLocaleString('ko-KR') + 'G)' : price + ' 구매') : rod.equipped ? '장착 해제' : '장착하기' });
    button.onclick = () => {
      if (rod.owned) { act('rod-equip', rod.equipped ? 'basic' : 'golden', rod.equipped ? '나무 낚싯대로 바꿨어요' : '황금 낚싯대를 들었어요'); return; }
      if (!sure) { sure = true; button.textContent = '한 번 더 누르면 ' + price + ' 를 써요'; return; }
      button.disabled = true;
      act('rod-buy', 'golden', '✨ 황금 낚싯대를 샀어요!');
    };
    return [el('section', { className: 'rod-shop' }, el('img', { src: fishArt('fishing_golden_rod'), alt: '' }),
      el('div', {}, el('b', { textContent: rod.name + ' (' + price + ')' + (rod.equipped ? ' · 장착 중' : rod.owned ? ' · 보유' : '') }), el('small', { textContent: rod.text }), button))];
  }
  async function openBook() {
    const b = await loadBoard();
    if (!b) return;
    const own = b.fish.filter(f => b.bag[f.id]), worth = own.reduce((sum, f) => sum + f.gold * b.bag[f.id], 0);
    const sell = el('button', { type: 'button', textContent: '모두 팔기 (' + worth + ' 골드)', disabled: !worth, onclick: async () => { const r = await fishApi({ action: 'sell' }); if (r?.ok) toast('물고기 ' + r.count + '마리를 ' + r.gold + ' 골드에 팔았어요'); sync(); openBook(); } });
    const rank = list => el('ul', {}, ...(list.length ? list.map(r => row(r.fish, r.rank + '위 ' + r.name + ' · ' + r.fishName, r.cm + 'cm')) : [el('li', { textContent: '아직 기록이 없어요. 첫 월척의 주인공이 되세요!' })]));
    const claim = b.prize && el('button', { type: 'button', textContent: '지난주 ' + b.prize.rank + '위 보상 받기 (' + b.prize.gold.toLocaleString('ko-KR') + 'G · 마정석 ' + b.prize.shards + ')', onclick: async () => { const r = await fishApi({ action: 'claim' }); if (r?.ok) toast(r.gold.toLocaleString('ko-KR') + ' 골드와 마정석 ' + r.shards + '개를 받았어요'); sync(); openBook(); } });
    dialog.replaceChildren(header('🎣 낚시 수첩'), ...rodShop(b),
      el('h3', { textContent: '🏆 주간 낚시왕 TOP 5 (월요일 0시 초기화)' }), rank(b.top),
      el('p', { textContent: '주간 보상 1~5위 · 골드 ' + b.goldRewards.map(g => g.toLocaleString('ko-KR')).join(' / ') + ' · 마정석 ' + b.rewards.join(' / ') }), ...(claim ? [claim] : []),
      el('h3', { textContent: '🐟 물고기 주머니' }), el('ul', {}, ...(own.length ? own.map(f => row(f.id, f.name, '×' + b.bag[f.id])) : [el('li', { textContent: '비어 있어요' })])), sell,
      el('h3', { textContent: '📖 어종 도감' }), el('ul', { className: 'dex-grid' }, ...b.fish.filter(f => !f.legacy).map(f => { const got = b.log[f.id]; return row(f.id, (got ? f.name : '???') + (f.rare ? ' ★' : ''), got ? got.best + 'cm' : '', !got); })),
      el('h3', { textContent: '★ 희귀 어종 보너스 (낚으면 영구 적용)' }), el('ul', {}, ...b.fish.filter(f => f.bonus).map(f => { const got = b.log[f.id]; return row(f.id, got ? f.name : '???', (got ? '✔ ' : '') + f.bonus, !got); })),
      el('p', { textContent: '★ 희귀 어종을 처음 낚으면 [강태공] 칭호와 최대 HP +20 도 받아요' }));
    if (!dialog.open) dialog.showModal();
  }
  async function openCook() {
    const b = await loadBoard();
    if (!b) return;
    const own = b.fish.filter(f => b.bag[f.id]).sort((x, y) => x.gold - y.gold), count = own.reduce((sum, f) => sum + b.bag[f.id], 0);
    const cook = ([item, name, effect]) => row('skewer', name + ' · ' + effect, el('button', { type: 'button', textContent: '굽기', disabled: !count, onclick: async () => {
      const r = await fishApi({ action: 'cook', food: item });
      toast(r?.ok ? r.name + '를 구웠어요. 가방에서 드세요!' : FISH_WHY[r?.reason] ?? '구울 수 없어요'); sync(); openCook();
    } }));
    dialog.replaceChildren(header('🔥 모닥불 생선 구이'),
      el('p', { textContent: count ? '물고기 ' + count + '마리 · 값싼 것부터 한 마리를 씁니다 (다음: ' + own[0].name + ')' : '구울 물고기가 없어요. 데크에서 낚아 오세요!' }),
      el('ul', {}, ...COOK.map(cook)), el('p', { textContent: '음식 효과는 한 번에 하나만 적용돼요 (여관 음식과 덮어쓰기).' }));
    if (!dialog.open) dialog.showModal();
  }

  // 월드에 놓이는 것들: 맵을 다시 그리면 사라지므로 매번 확인해서 붙인다
  const prop = (cls, src, [x, y], label, run) => {
    const b = at(el('button', { type: 'button', className: 'shore-prop ' + cls, ariaLabel: label }, el('img', { src: art(src), alt: '' })), x, y);
    b.style.zIndex = Math.round(y / 2.7 * 10); b.onclick = () => { b.blur(); run(); };
    return b;
  };
  const angler = prop('shore-npc', 'angler_front', ANGLER, '낚시꾼 꼬꼬', () => openBook());
  const chef = prop('shore-npc', 'chef_front', CHEF, '모닥불 요리사 곰', () => openCook());
  const sign = at(el('button', { type: 'button', className: 'fish-sign' }), ...SIGN);
  sign.onclick = () => { sign.blur(); openBook(); };
  function paintSign() {
    sign.replaceChildren(el('b', { textContent: '🏆 주간 낚시왕' }), ...(board?.top.length ? board.top.map(r => el('span', { textContent: r.rank + '. ' + r.name + ' ' + r.cm + 'cm' })) : [el('span', { textContent: '첫 월척을 기다려요' })]));
  }
  paintSign();
  const chests = new Map(), bobbers = new Map(), rods = new Map(), glints = new Map();
  function paintGlint(id, on, bx, by, z) {
    let node = glints.get(id);
    if (!on) { node?.remove(); glints.delete(id); return; }
    if (!node) {
      glints.set(id, node = el('div', { className: 'gold-glint' }));
      [['8%', '55%'], ['28%', '10%'], ['52%', '72%'], ['72%', '18%'], ['90%', '50%']].forEach(([x, y], i) => {
        const dot = el('i'); dot.style.setProperty('--x', x); dot.style.setProperty('--y', y); dot.style.setProperty('--d', -i * .33 + 's'); node.append(dot);
      });
    }
    at(node, bx, by).style.zIndex = z;
    if (!node.isConnected) world.append(node);
  }
  // 낚싯대(손)와 낚싯줄(대 끝 → 찌). 좌표는 월드 480x270 단위
  const ROD = 30, GRIP = [8 / 64, 54 / 64], TIP = [58 / 64, 3 / 64];
  const svg = (tag, attrs = {}) => { const node = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v); return node; };
  function paintRod(id, px, py, bx, by, bite) {
    let node = rods.get(id);
    if (!node) {
      node = svg('svg', { class: 'fishrig', viewBox: '0 0 480 270', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
      node.append(svg('path'), svg('image', { href: art('rod_hold'), width: ROD, height: ROD }));
      rods.set(id, node);
    }
    const [line, rod] = node.children, x = px + 4 - ROD * GRIP[0], y = py - 9 - ROD * GRIP[1];
    const tx = x + ROD * TIP[0], ty = y + ROD * TIP[1];
    rod.setAttribute('x', x); rod.setAttribute('y', y);
    // 평소에는 줄이 살짝 늘어지고, 입질하면 팽팽해진다
    line.setAttribute('d', 'M' + tx + ' ' + ty + ' Q' + (tx + bx) / 2 + ' ' + ((ty + by) / 2 + (bite ? 0 : 7)) + ' ' + bx + ' ' + by);
    node.classList.toggle('bite', bite);
    node.style.zIndex = Math.round(py / 2.7 * 10) + 1;
    if (!node.isConnected) world.append(node);
  }
  function sparks(n) {
    const count = lite() ? 2 : n;
    for (let i = 0; i < count; i++) {
      const angle = Math.PI * 2 * (i / count) + Math.random() * .4, ring = SHORE.ring;
      const node = at(el('img', { className: 'spark', alt: '', src: art('firework_' + ['red', 'blue', 'green', 'rainbow'][i % 4]) }), ring.x + Math.cos(angle) * (ring.rx + 26), ring.y + Math.sin(angle) * (ring.ry + 18));
      node.style.animationDelay = (lite() ? 0 : i * 90) + 'ms';
      world.append(node); setTimeout(() => node.remove(), 2400);
    }
  }
  // 모닥불 3단계(인원 1 · 2~3 · 4명 이상). 저사양은 한 장으로 고정한다
  let stage = 1, frame = 0;
  setInterval(() => {
    const img = world.querySelector('.campfire img');
    if (!img || document.hidden) return;
    frame = lite() ? 0 : (frame + 1) % 6;
    const src = '/map/flame_' + frame + '.png';   // 인원이 많을수록 크게(CSS)
    img.parentElement.dataset.stage = stage;
    if (img.getAttribute('src') !== src) img.src = src;
  }, 130);

  function mark(actor, cls, src, on) {
    let node = actor.querySelector(':scope > .' + cls);
    // 이름표는 늘 마지막 자식이어야 한다(이름표를 lastElementChild 로 찾는다)
    if (on && !node) actor.insertBefore(el('img', { className: cls, src: art(src), alt: '' }), actor.querySelector(':scope > .nameplate'));
    else if (!on && node) node.remove();
  }
  // 의자·돗자리 곁의 E 는 생선 굽기보다 앉기·휴식이 먼저다
  const atSpot = () => Object.values(CAMPPROPS.spots).some(p => Math.hypot(near.x - p.x, near.y - p.y) <= p.range);
  addEventListener('keydown', e => {
    if (e.code !== 'KeyE' || !me || dialog.open || document.querySelector('dialog[open]') || e.target.closest?.('input, select, textarea')) return;
    const run = near.box ? () => openBox(near.box.id) : near.dock ? fishAction : near.fire && !cookButton.hidden && !atSpot() ? openCook : null;
    if (!run) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat) run();
  }, true);
  // 입질 중에는 화면 아무 데나 눌러도 챔질
  world.addEventListener('pointerdown', () => { if (bite && me) { bite = false; fishAction(); } });

  return {
    sync(next) {
      state = next;
      const here = state.zone === 'shore' && state.shore;
      me = here ? state.players.find(p => p.id === state.self) : null;
      for (const actor of world.querySelectorAll('.actor[data-player]')) {
        const p = here && state.players.find(p => p.id === actor.dataset.player);
        mark(actor, 'crown-mark', 'crown', Boolean(p?.crown));
        mark(actor, 'bite-mark', 'bite', Boolean(here && p && p.id === state.self && state.shore.fishing.bite));
      }
      if (!me) {
        bar.hidden = true; timer.hidden = true; bite = false; near = {};
        for (const node of [angler, chef, sign, ...chests.values(), ...bobbers.values(), ...rods.values(), ...glints.values()]) node.remove();
        chests.clear(); bobbers.clear(); rods.clear(); glints.clear();
        if (dialog.open) dialog.close();
        return;
      }
      for (const node of [angler, chef, sign]) if (!node.isConnected) world.append(node);
      if (Date.now() - boardAt > 15000) loadBoard();
      const shore = state.shore, x = me.x * 4.8, y = me.y * 2.7, fishing = shore.fishing;
      stage = shore.crowd >= 4 ? 3 : shore.crowd >= 2 ? 2 : 1;
      world.classList.toggle('feast', stage === 3);

      const boxes = shore.chests?.boxes ?? [];
      for (const [id, node] of chests) if (!boxes.some(b => b.id === id)) { node.remove(); chests.delete(id); }
      for (const b of boxes) {
        let node = chests.get(b.id);
        if (!node) chests.set(b.id, node = prop('shore-chest', 'chest', [b.x, b.y], '보물상자', () => openBox(b.id)));
        if (!node.isConnected) world.append(node);
      }
      timer.hidden = !shore.chests;
      if (shore.chests) timer.textContent = '🎁 남은 상자 ' + boxes.length + '개 · ' + Math.ceil(shore.chests.left / 1000) + '초';

      // 찌: 낚시 중인 사람마다 물 위에 하나
      const anglers = state.players.filter(p => p.fishing);
      for (const [id, node] of bobbers) if (!anglers.some(p => p.id === id)) { node.remove(); bobbers.delete(id); rods.get(id)?.remove(); rods.delete(id); paintGlint(id, false); }
      for (const p of anglers) {
        let node = bobbers.get(p.id);
        if (!node) bobbers.set(p.id, node = el('img', { className: 'bobber', alt: '' }));
        const gold = p.id === state.self ? fishing.rod === 'golden' : Boolean(p.rodGold);
        const src = fishArt(gold ? 'bobber_golden' : p.id === state.self && fishing.bite ? 'bobber_bite' : 'bobber_idle');
        node.classList.toggle('golden', gold); node.classList.toggle('bite', gold && p.id === state.self && Boolean(fishing.bite));
        if (node.getAttribute('src') !== src) node.src = src;
        const px = p.x * 4.8, py = p.y * 2.7, bx = Math.max(DOCK.x + DOCK.w + 10, px + 46), by = py - 4;
        at(node, bx, by).style.zIndex = Math.round(p.y * 10) - 1;
        if (!node.isConnected) world.append(node);
        paintRod(p.id, px, py, bx, by - 6, p.id === state.self && fishing.bite);
        rods.get(p.id).classList.toggle('golden', gold);
        paintGlint(p.id, gold, bx, by, Math.round(p.y * 10));
      }
      if (fishing.missed && fishing.missed.seq !== seenMissed) { seenMissed = fishing.missed.seq; toast(FISH_WHY[fishing.missed.why] ?? '놓쳤어요'); }
      // 입질 순간: 물소리 + 머리 위 느낌표
      if (fishing.bite && !bite) { play('water'); onBite(); }
      bite = Boolean(fishing.bite);

      const d = 34;
      near = {
        dock: x >= DOCK.x - 30 && x <= DOCK.x + DOCK.w + 10 && y >= DOCK.y - d && y <= DOCK.y + DOCK.h + 20,
        fire: Math.hypot(x - SHORE.fire.x, y - SHORE.fire.y) <= CAMP_RADIUS,
        box: boxes.find(b => Math.hypot(x - b.x, y - b.y) <= 46),
      };
      fishButton.hidden = !near.dock; bookButton.hidden = !(near.dock || fishing.prize);
      fishButton.classList.toggle('bite', bite);
      const icon = fishArt(fishing.rod === 'golden' ? 'fishing_golden_rod' : 'fishing_rod'), image = fishButton.querySelector('img');
      if (image.getAttribute('src') !== icon) image.src = icon;
      fishButton.caption.textContent = !fishing.seq ? '낚시하기' : bite ? '❗ 챔질!' : '기다리는 중…';
      cookButton.hidden = !near.fire || !fishing.fish;
      boxButton.hidden = !near.box;
      cheerButton.hidden = !(shore.bout && !shore.bout.mine);
      bar.hidden = [fishButton, bookButton, cookButton, boxButton, cheerButton].every(b => b.hidden);
      if (shore.cheer && shore.cheer.seq !== seenCheer) { seenCheer = shore.cheer.seq; sparks(8); }
    },
  };
}

export function createShore({ world, token, toast, sync, play = () => {}, onBite = () => {} }) {
  const fun = createFun({ world, token, toast, sync, play, onBite });
  document.head.append(el('style', { textContent: CSS }));
  async function send(action, target) {
    try {
      const res = await fetch('/duel', { method: 'POST', body: JSON.stringify({ id: token(), action, target }) });
      const result = await res.json().catch(() => ({ ok: res.ok }));
      if (action === 'request') toast(result.ok ? '결투를 신청했어요' : WHY[result.reason] ?? '결투를 신청할 수 없어요');
      else if (!result.ok) toast(WHY[result.reason] ?? '결투를 시작할 수 없어요');
      sync();
    } catch { toast('연결을 확인하세요'); }
  }
  const chip = el('button', { type: 'button', id: 'me-camp', hidden: true });
  chip.onclick = () => { chip.blur(); toast(chip.title); };
  document.querySelector('#me').append(chip);

  const askName = el('b'), yes = el('button', { type: 'button', textContent: '수락' }), no = el('button', { type: 'button', textContent: '거절' });
  no.dataset.no = '';
  const askBox = el('div', { id: 'duel-ask', hidden: true }, askName, el('div', {}, yes, no));
  yes.onclick = () => { askBox.hidden = true; send('accept'); };
  no.onclick = () => { askBox.hidden = true; send('decline'); };
  const side = () => { const name = el('b'), fill = el('i'); return { name, fill, box: el('div', {}, name, el('span', {}, fill)) }; };
  const left = side(), right = side(), clock = el('strong');
  const bar = el('div', { id: 'duel-bar', hidden: true }, el('div', { className: 'row' }, left.box, clock, right.box));
  const count = el('div', { id: 'duel-count', hidden: true });
  document.body.append(askBox, bar, count);

  let seenResult = 0, countTimer = 0;
  const text = (node, value) => { if (node.textContent !== value) node.textContent = value; };
  function flash(value, ms) {
    clearTimeout(countTimer); text(count, value); count.hidden = false;
    if (ms) countTimer = setTimeout(() => { count.hidden = true; }, ms);
  }
  let wasCounting = false, counted = '', fought = false;
  return {
    send,
    sync(state) {
      const here = state.zone === 'shore', shore = here ? state.shore : null, bout = shore?.bout ?? null;
      fun.sync(state);
      const buff = state.campBuff ?? 0, warming = Boolean(shore?.warm) && !buff, feast = (shore?.festival ?? 0) > 0;
      chip.hidden = !buff && !warming;
      if (!chip.hidden) {
        text(chip, buff ? (feast ? '🎉 ' : '🔥 ') + Math.ceil(buff / 60000) + '분' : '🔥 쬐는 중');
        chip.title = buff ? (feast ? '[축제의 온기] 사냥 경험치·골드 +15% · ' : '[캠핑의 온기] 사냥 경험치·골드 +10% · ') + Math.floor(buff / 60000) + '분 ' + Math.floor(buff / 1000) % 60 + '초 남음' : '모닥불 곁에 20초 머물면 [캠핑의 온기]를 얻어요';
        chip.setAttribute('aria-label', chip.title);
      }
      world.classList.toggle('cheer', Boolean(bout));   // 결투가 열리면 관중이 환호한다
      world.classList.toggle('cozy', here && (shore?.crowd ?? 0) >= 2);
      if (here) document.body.classList.toggle('safe', !(bout?.mine && bout.phase === 'fight'));
      let record = world.querySelector('#duel-record');
      if (here && !record) world.append(record = el('div', { id: 'duel-record' }));
      if (record && shore) text(record, '내 친선전 ' + shore.record.wins + '승 ' + shore.record.losses + '패 ' + shore.record.draws + '무');
      const ask = shore?.request;
      askBox.hidden = !ask || Boolean(bout);
      if (!askBox.hidden) text(askName, '⚔️ ' + ask.name + '님의 결투 신청 (' + Math.ceil(ask.left / 1000) + '초)');
      bar.hidden = !bout;
      document.body.classList.toggle('dueling', Boolean(bout));
      document.body.classList.toggle('fighting', Boolean(bout?.mine));
      if (bout) {
        const fighters = bout.fighters;
        [left, right].forEach((s, i) => { text(s.name, fighters[i].name); s.fill.style.width = Math.max(0, fighters[i].hp / fighters[i].maxHp * 100) + '%'; });
        text(clock, String(Math.ceil((bout.phase === 'countdown' ? 90000 : bout.left) / 1000)));
      }
      if (bout) fought = bout.mine;   // 끝난 뒤 내가 싸웠는지 기억한다
      if (bout?.phase === 'countdown') { const n = String(Math.ceil(bout.left / 1000)); if (n !== counted) play('countdown'); counted = n; flash(n); wasCounting = true; }
      else if (wasCounting) { wasCounting = false; counted = ''; if (bout) { flash('시작!', 700); play('fight'); } else count.hidden = true; }
      const result = shore?.result;
      if (result && result.seq !== seenResult) {
        seenResult = result.seq;
        if (result.winner !== null && (result.winner === state.self || !fought)) play('win');
        fought = false;
        flash(result.winner === null ? '무승부' : result.winner === state.self ? '승리!' : shore.bout ? '' : '결투 종료', 1800);
      }
      if (!here) { count.hidden = true; }
    },
    // 결투 상대: 화살·마법이 화면에서도 상대에게 멈추게 한다
    targets(state) {
      const bout = state.zone === 'shore' && state.shore?.bout;
      if (!bout || !bout.mine || bout.phase !== 'fight') return [];
      return state.players.filter(p => p.id !== state.self && bout.fighters.some(f => f.id === p.id)).map(p => ({ id: 'duel:' + p.id, x: p.x * 4.8, y: p.y * 2.7 }));
    },
  };
}

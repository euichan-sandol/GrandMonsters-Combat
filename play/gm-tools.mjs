// 운영자 툴바·상태 배지·디버그 오버레이. isAdmin 인 내 캐릭터가 있을 때만 만든다. 명령 권한은 서버가 다시 확인한다.
const GROUPS = [
  ['상태', [['god', '무적'], ['hide', '투명'], ['ko', '피격/KO 테스트'], ['overlay', '디버그 표시'], ['skills', 'GM 스킬 모드']]],
  ['마을·사냥터', [['warp village', '마을'], ['warp inn', '여관'], ['warp shore', '남쪽 쉼터'], ['warp field', '초원'], ['warp dark', '어두운 숲'], ['warp volcano', '화산 유적'], ['warp snow', '설원']]],
  ['사막', [['warp desert', '사막'], ['warp oasis', '오아시스'], ['warp canyon', '협곡'], ['warp sphinx', '스핑크스']]],
  ['심해', [['warp abyss', '심해 신전']]],
  ['보스방', [['warp boss1', '1단계'], ['warp boss2', '2단계'], ['warp boss3', '3단계'], ['warp boss4', '4단계'], ['warp boss5', '5단계'], ['warp boss6', '6단계'], ['warp boss7', '7단계']]],
  ['테스트', [['boss', '보스 소환'], ['goblin', '황금 고블린'], ['chest', '보물상자 살포'], ['rare', '희귀 장비 드랍'], ['give skin_ticket 1', '스킨 교환권 +1'], ['cold', '한기 3단계'], ['healall', '전원 회복'], ['dps start', 'DPS 시작'], ['dps start boss', 'DPS 보스전'], ['dps stop', 'DPS 종료'], ['dps report', 'DPS 보고'], ['sorry', '백기'], ['bonk', '뿅망치']]],
];
const CSS = `
#gm-tools{position:fixed;left:calc(8px + env(safe-area-inset-left,0px));top:calc(112px + env(safe-area-inset-top,0px));z-index:30;font:bold 12px sans-serif;user-select:none}
#gm-tools .gm-head{display:flex;gap:6px;align-items:center}
#gm-tools button{font:inherit;border:2px solid #5a3510;border-radius:8px;background:#fff7df;color:#3a2410;padding:6px 8px;cursor:pointer;touch-action:manipulation}
#gm-tools .gm-crown{font-size:18px;line-height:1;width:36px;height:36px;padding:0}
#gm-tools button[aria-pressed=true]{background:#ffd76a}
#gm-tools .gm-state{background:#5a3510;color:#ffd76a;border-radius:8px;padding:4px 7px}
#gm-tools .gm-panel{margin-top:6px;width:232px;max-height:calc(100dvh - 170px);overflow:auto;background:rgba(58,36,16,.92);border-radius:10px;padding:8px;color:#ffe9b0}
#gm-tools .gm-row{display:flex;flex-wrap:wrap;gap:4px;margin:3px 0 7px}
#gm-tools:has(.gm-panel:not([hidden])){z-index:4960}
#gm-tools .gm-notice{display:flex;flex-direction:column;gap:4px;margin:3px 0 8px;padding-bottom:8px;border-bottom:1px solid rgba(255,215,106,.35)}
#gm-tools .gm-notice .gm-row{margin:0}
#gm-tools .gm-notice input{box-sizing:border-box;min-width:0;font:inherit;border:2px solid #5a3510;border-radius:8px;padding:6px 8px;background:#fff;color:#3a2410;user-select:text}
#gm-tools .gm-notice .gm-sec{width:76px}
#gm-tools .gm-notice button{padding:5px 7px}
#gm-debug{position:fixed;left:50%;translate:-50% 0;bottom:6px;z-index:29;font:11px monospace;color:#e8ffe8;background:rgba(0,0,0,.7);border-radius:6px;padding:4px 8px;white-space:pre;pointer-events:none;max-width:96vw;overflow:hidden}
@media(orientation:portrait){#gm-debug{bottom:245px}}
@media(orientation:landscape){#gm-tools .gm-panel{width:430px}}
`;

export function createGmTools({ send, world, toast, skills }) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const root = document.createElement('div'); root.id = 'gm-tools';
  // 누를 때 초점을 가져가지 않아 이동 키가 그대로 듣는다
  root.addEventListener('mousedown', e => { if (!e.target.closest('input')) e.preventDefault(); });
  const head = document.createElement('div'); head.className = 'gm-head';
  const button = (label, onclick) => { const b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1; b.textContent = label; b.onclick = onclick; return b; };
  const panel = document.createElement('div'); panel.className = 'gm-panel'; panel.hidden = true;
  const crown = button('👑', () => { panel.hidden = !panel.hidden; crown.setAttribute('aria-expanded', String(!panel.hidden)); });
  crown.className = 'gm-crown'; crown.setAttribute('aria-label', 'GM 툴바'); crown.setAttribute('aria-expanded', 'false');
  const badge = document.createElement('span'); badge.className = 'gm-state'; badge.hidden = true;
  head.append(crown, badge); root.append(head, panel);
  const debug = document.createElement('div'); debug.id = 'gm-debug'; debug.hidden = true;
  const buttons = new Map();
  let state = null, ping = 0, picked = null, fps = 0, frames = 0, since = 0, looping = false;

  panel.append(noticeSection());
  for (const [title, list] of GROUPS) {
    const name = document.createElement('div'); name.textContent = title;
    const row = document.createElement('div'); row.className = 'gm-row';
    for (const [command, label] of list) {
      const b = button(label, async () => {
        if (command === 'overlay') { setOverlay(debug.hidden); return; }
        if (command === 'skills') { skills.set(!skills.on()); b.setAttribute('aria-pressed', String(skills.on())); toast(skills.on() ? 'GM 스킬 모드 켜짐 (Q·E·R)' : 'GM 스킬 모드 꺼짐'); return; }
        const [cmd, ...rest] = command.split(' ');
        const done = await send(cmd, rest.join(' '));
        toast(done?.text ?? 'GM 명령이 거절됐어요');
      });
      b.dataset.gm = command; buttons.set(command, b); row.append(b);
    }
    panel.append(name, row);
  }
  document.body.append(root, debug);
  buttons.get('skills')?.setAttribute('aria-pressed', String(Boolean(skills?.on())));

  // 공지·점검 배너: 채팅의 /gm notice 와 같은 서버 명령을 부른다
  function noticeSection() {
    const box = document.createElement('div'); box.className = 'gm-notice';
    const row = (...nodes) => { const r = document.createElement('div'); r.className = 'gm-row'; r.append(...nodes); return r; };
    const name = document.createElement('div'); name.textContent = '공지·점검 배너';
    const message = document.createElement('input'); message.type = 'text'; message.maxLength = 100; message.placeholder = '공지 문구'; message.setAttribute('aria-label', '공지 문구');
    const seconds = document.createElement('input'); seconds.type = 'number'; seconds.min = '0'; seconds.max = '86400'; seconds.inputMode = 'numeric'; seconds.className = 'gm-sec'; seconds.placeholder = '직접(초)'; seconds.setAttribute('aria-label', '카운트다운 초');
    const presets = [0, 60, 180, 300, 600].map(value => {
      const b = button(value ? value + '초' : '없음', () => { seconds.value = value ? String(value) : ''; mark(); });
      b.dataset.sec = String(value); return b;
    });
    const mark = () => { for (const b of presets) b.setAttribute('aria-pressed', String(Number(b.dataset.sec) === Number(seconds.value || 0))); };
    seconds.addEventListener('input', mark); mark();
    const run = async arg => {
      message.blur(); seconds.blur();
      const done = await send('notice', arg);
      toast(done?.text ?? 'GM 명령이 거절됐어요');
    };
    const post = () => {
      const text = message.value.trim(), time = Number(seconds.value || 0);
      if (!text && !time) { toast('공지 문구를 입력하거나 시간을 골라 주세요'); return; }
      run('--sec ' + time + ' ' + text);
    };
    message.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); post(); } });
    const submit = button('공지 송출', post); submit.dataset.gm = 'notice-send';
    const off = button('배너 해제', () => run('clear')); off.dataset.gm = 'notice-clear';
    box.append(name, message, row(...presets), row(seconds, submit, off));
    return box;
  }

  function setOverlay(on) {
    debug.hidden = !on; buttons.get('overlay').setAttribute('aria-pressed', String(on));
    if (on && !looping) { looping = true; since = performance.now(); frames = 0; requestAnimationFrame(tick); }
    paint();
  }
  function tick(now) {
    if (debug.hidden) { looping = false; return; }
    frames++;
    if (now - since >= 500) { fps = Math.round(frames * 1000 / (now - since)); frames = 0; since = now; paint(); }
    requestAnimationFrame(tick);
  }
  // 화면을 눌러 가까운 유저·몬스터를 고른다(빈 곳을 누르면 내 캐릭터)
  addEventListener('pointerdown', e => {
    if (!state || debug.hidden || e.target.closest?.('#gm-tools, button, dialog, input')) return;
    const box = world.getBoundingClientRect();
    if (!box.width) return;
    const x = (e.clientX - box.left) / box.width * 100, y = (e.clientY - box.top) / box.height * 100;
    let best = 34, hit = null;
    for (const [list, kind] of [[state.players, 'player'], [state.monsters ?? [], 'mob']]) for (const o of list) {
      const gap = Math.hypot((o.x - x) * 4.8, (o.y - y) * 2.7 - 10);
      if (gap < best && !(o.hp <= 0)) { best = gap; hit = { kind, id: o.id }; }
    }
    picked = hit; paint();
  }, true);

  function line(o, kind) {
    const life = kind === 'mob' ? o : o.life;
    const cold = o.dbg ? ' 한기' + o.dbg.cold + (o.dbg.frozen ? ' 빙결' : '') : '';
    return (kind === 'mob' ? o.type ?? '몬스터' : o.name) + ' (' + o.x.toFixed(1) + ', ' + o.y.toFixed(1) + ') HP ' + Math.round(life?.hp ?? 0) + '/' + Math.round(life?.maxHp ?? 0) + cold;
  }
  function paint() {
    if (debug.hidden || !state) return;
    const me = state.players.find(p => p.id === state.self);
    const target = picked && (picked.kind === 'mob' ? state.monsters ?? [] : state.players).find(o => o.id === picked.id);
    const text = state.zone + '  ping ' + ping + 'ms  fps ' + fps + (me ? '\n' + line(me, 'player') : '') + (target && target !== me ? '\n▶ ' + line(target, picked.kind) : '');
    if (debug.textContent !== text) debug.textContent = text;
  }
  return {
    update(next, ms) {
      state = next; ping = Math.round(ms);
      const me = next.players.find(p => p.id === next.self);
      const on = [me?.god && '무적', me?.hidden && '투명'].filter(Boolean).join(' · ');
      badge.hidden = !on; badge.textContent = on;
      buttons.get('god').setAttribute('aria-pressed', String(Boolean(me?.god)));
      buttons.get('hide').setAttribute('aria-pressed', String(Boolean(me?.hidden)));
      paint();
    },
    remove() { root.remove(); debug.remove(); },
  };
}

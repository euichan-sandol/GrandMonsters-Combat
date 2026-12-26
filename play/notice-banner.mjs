// 상단 고정 공지 배너. 서버가 /move 마다 보내는 siteNotice 를 그대로 따른다.
export const DONE_TEXT = '잠시 후 서버 점검/재시작이 진행됩니다.';
export const clockText = ms => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
};
const CSS = `
#site-notice{--inset:env(safe-area-inset-top,0px);position:fixed;left:50%;translate:-50% 0;top:calc(env(safe-area-inset-top,0px) + 8px);z-index:4950;box-sizing:border-box;width:max-content;max-width:min(92vw,460px);padding:4px 12px;border:2px solid #ffb02e;border-radius:10px;background:rgba(14,12,20,.82);color:#fff3cc;font:bold 13px/1.35 Jua,system-ui,sans-serif;text-align:center;pointer-events:none;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;word-break:keep-all;overflow-wrap:anywhere}
#site-notice[hidden]{display:none}
@media(orientation:portrait) and (max-width:600px){#site-notice{max-width:calc(100vw - 144px);-webkit-line-clamp:3}}
@media(orientation:landscape) and (max-height:500px){#site-notice{max-width:min(calc(100vw - 520px),460px);min-width:240px;-webkit-line-clamp:3}}
#site-notice b{color:#ffd23f;font-variant-numeric:tabular-nums;margin-right:6px;font-size:14px}
`;
// 배너가 비켜야 하는 상단 HUD
const AVOID = '#me,#menu button,#minimap,#quest-track,#party-cards .pcard,#party-open,#emote-open,#gm-tools .gm-head,.boss-bar,#raid-timer,#event-banner,#goal-bar:not(.faded),#dex-open,#recall-open,#gm-skillbar button,#summon-use,#abyss-hud,#abyss-alarm,#follow-button:not([hidden]),#desert-hud,#status';

// 화면 위에서부터, 가로로 겹치는 HUD 가 없는 첫 자리
export function freeTop(width, height, rects, start, gap = 4) {
  const left = (width.view - width.box) / 2, right = left + width.box;
  let top = start;
  for (const r of [...rects].sort((a, b) => a.top - b.top)) {
    if (r.right <= left || r.left >= right) continue;
    if (r.bottom + gap <= top || r.top >= top + height + gap) continue;
    top = r.bottom + gap;
  }
  return top;
}

// 받침에 따라 이/가
export const subject = name => { const c = name.charCodeAt(name.length - 1) - 0xAC00; return name + (c >= 0 && c % 28 ? '이' : '가'); };
export const bossText = n => '[보스 재등장] ' + subject(n.name) + ' ' + n.area + '에 다시 나타났습니다.';

// 보스 재등장 토스트: 상단 공지(와 다른 상단 HUD) 바로 아래에 잠깐 떴다가 사라진다. 터치를 막지 않는다.
export function createBossToast(config) {
  const style = document.createElement('style');
  style.textContent = `
#boss-toast{--inset:env(safe-area-inset-top,0px);position:fixed;left:50%;translate:-50% 0;top:calc(env(safe-area-inset-top,0px) + 8px);z-index:4940;box-sizing:border-box;width:max-content;max-width:min(88vw,440px);padding:5px 14px;border:2px solid #ff7a59;border-radius:12px;background:rgba(36,14,20,.9);color:#ffe9df;font:bold 13px/1.35 Jua,system-ui,sans-serif;text-align:center;pointer-events:none;word-break:keep-all;opacity:0;transition:opacity ${config.fadeMs}ms ease}
#boss-toast.show{opacity:1}
#boss-toast[hidden]{display:none}
@media(orientation:portrait) and (max-width:600px){#boss-toast{max-width:calc(100vw - 144px)}}
@media(orientation:landscape) and (max-height:500px){#boss-toast{max-width:min(calc(100vw - 520px),440px);min-width:240px}}
`;
  document.head.append(style);
  const box = document.createElement('div'); box.id = 'boss-toast'; box.setAttribute('role', 'status'); box.hidden = true;
  document.body.append(box);
  let lastSeq = 0, waiting = [], timers = [];

  function place() {
    const rects = [...document.querySelectorAll('#site-notice,' + AVOID)].map(n => n.getBoundingClientRect())
      .filter(r => r.width && r.height && r.top < innerHeight * .6);
    const inset = parseFloat(getComputedStyle(box).getPropertyValue('--inset')) || 0;
    box.style.top = freeTop({ view: innerWidth, box: box.offsetWidth }, box.offsetHeight, rects, 8 + inset) + 'px';
  }
  function next() {
    const notice = waiting.shift();
    if (!notice) return;
    box.textContent = notice.icon + ' ' + bossText(notice);
    box.hidden = false; place(); void box.offsetWidth; box.classList.add('show');
    timers = [
      setTimeout(() => box.classList.remove('show'), config.fadeMs + config.holdMs),
      setTimeout(() => { box.hidden = true; timers = []; next(); }, config.fadeMs * 2 + config.holdMs),
    ];
  }
  return {
    push(list) {
      for (const n of list ?? []) if (n.seq > lastSeq) { lastSeq = n.seq; waiting.push(n); }
      // 연달아 오면 기다리는 것은 최신 것만 남긴다
      if (!timers.length && waiting.length) { waiting = waiting.slice(-(config.queue + 1)); next(); }
      else waiting = waiting.slice(-config.queue);
    },
    reset() { timers.forEach(clearTimeout); timers = []; waiting = []; box.classList.remove('show'); box.hidden = true; },
  };
}

export function createNoticeBanner() {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const box = document.createElement('div'); box.id = 'site-notice'; box.setAttribute('role', 'status'); box.hidden = true;
  const clock = document.createElement('b'), words = document.createElement('span');
  box.append(clock, words); document.body.append(box);
  let current = null, deadline = null, timer = 0;

  function place() {
    const rects = [...document.querySelectorAll(AVOID)].map(n => n.getBoundingClientRect())
      .filter(r => r.width && r.height && r.top < innerHeight * .6);
    const inset = parseFloat(getComputedStyle(box).getPropertyValue('--inset')) || 0;
    box.style.top = freeTop({ view: innerWidth, box: box.offsetWidth }, box.offsetHeight, rects, 8 + inset) + 'px';
  }
  function paint() {
    if (!current) return;
    const left = deadline === null ? null : deadline - performance.now();
    const done = left !== null && left <= 0;
    const time = left === null || done ? '' : clockText(left);
    const text = done ? DONE_TEXT : current.message;
    if (clock.textContent !== time) clock.textContent = time;
    clock.hidden = !time;
    if (words.textContent !== text) words.textContent = text;
    place();
  }
  return {
    sync(next) {
      if (!next) {
        if (current) { current = null; box.hidden = true; clearInterval(timer); timer = 0; }
        return;
      }
      const fresh = !current || current.startedAt !== next.startedAt;
      current = next;
      // 응답이 늦게 와서 시간이 늘어나 보이지 않게, 더 이른 마감만 받아들인다
      const until = next.left === null ? null : performance.now() + next.left;
      deadline = fresh || until === null || deadline === null ? until : Math.min(deadline, until);
      box.hidden = false;
      if (!timer) timer = setInterval(paint, 250);
      if (fresh) paint();
    },
  };
}

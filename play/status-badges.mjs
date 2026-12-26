// 머리 위 상태이상 배지(화면 전용): 픽셀 아이콘 + 남은 시간 아크, 끝나기 직전엔 깜빡임. 상태는 서버가 알려 준다.
export const MAX_BADGES = 4;
export const ENDING_MS = 1200;
// 앞에 있을수록 먼저 보인다. [이름, 바탕색, 7x7 도트]
export const KINDS = {
  stun: ['기절', '#c9950a', ['...#...', '..###..', '#######', '.#####.', '..###..', '.##.##.', '.#...#.']],
  frozen: ['빙결', '#2585c9', ['...#...', '.#.#.#.', '..###..', '#######', '..###..', '.#.#.#.', '...#...']],
  burn: ['화상', '#d4481c', ['...#...', '..##...', '..###..', '.####..', '.##.##.', '.#...#.', '..###..']],
  poison: ['중독', '#4f9a2a', ['..###..', '.#####.', '.#.#.#.', '.#####.', '..###..', '..#.#..', '.......']],
  curse: ['저주', '#7b36b8', ['.......', '..###..', '.#...#.', '#..#..#', '.#...#.', '..###..', '.......']],
  slow: ['감속', '#3f6fa8', ['#..#...', '.#..#..', '..#..#.', '...#..#', '..#..#.', '.#..#..', '#..#...']],
  shield: ['보호막', '#8a8f9c', ['#######', '#.....#', '#.###.#', '#.###.#', '.#.#.#.', '..#.#..', '...#...']],
};
const icon = rows => 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 7 7" shape-rendering="crispEdges" fill="#fff">'
  + rows.flatMap((r, y) => [...r].map((c, x) => c === '#' ? '<rect x="' + x + '" y="' + y + '" width="1" height="1"/>' : '')).join('') + '</svg>') + '")';

// { 이름: 남은 ms(0 = 시간 없음) } → 보여 줄 목록
export const badgeList = status => Object.keys(KINDS).filter(k => status && status[k] !== undefined && status[k] !== false).slice(0, MAX_BADGES)
  .map(kind => ({ kind, left: Math.max(0, Number(status[kind]) || 0) }));

let styled = false;
function style() {
  if (styled) return; styled = true;
  const css = `
#world .st-row{position:absolute;left:50%;bottom:calc(100% + 4px);transform:translateX(-50%);display:flex;gap:2px;z-index:6;pointer-events:none}
#world .st-row i{position:relative;display:block;width:15px;height:15px;border:1.5px solid #1d1208;border-radius:4px;background:var(--c);overflow:hidden}
#world .st-row i::before{content:'';position:absolute;inset:1px;background:var(--icon) center/contain no-repeat;image-rendering:pixelated}
#world .st-row i::after{content:'';position:absolute;inset:-3px;background:conic-gradient(rgba(0,0,0,.55) var(--gone,0deg),transparent 0)}
#world .st-row i.ending{animation:st-blink .3s steps(1) infinite}
@keyframes st-blink{50%{opacity:.35}}
/* 캐릭터는 이름표 위에, 말풍선·이모티콘은 배지 위로 */
#world .actor .st-row{bottom:calc(100% + 24px)}
#world .actor:has(> .st-row) > .bubble,#world .actor:has(> .st-row) > .emote-hold{bottom:calc(100% + 44px)!important}
body.lite #world .st-row i.ending{animation:none}
@media(prefers-reduced-motion:reduce){#world .st-row i.ending{animation:none}}`
    + Object.entries(KINDS).map(([k, [, color, rows]]) => '#world .st-row i.st-' + k + "{--c:" + color + ';--icon:' + icon(rows) + '}').join('');
  document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
}

export function paintStatus(marker, status) {
  const list = badgeList(status);
  let row = marker.stRow;
  if (!list.length) { if (row) { row.remove(); marker.stRow = null; } return; }
  style();
  if (!row?.isConnected) { row = marker.stRow = document.createElement('span'); row.className = 'st-row'; marker.insertBefore(row, marker.lastElementChild); }
  const key = list.map(b => b.kind).join();
  if (row.dataset.key !== key) {
    const old = new Map([...row.children].map(n => [n.dataset.kind, n]));
    row.replaceChildren(...list.map(b => old.get(b.kind) ?? Object.assign(document.createElement('i'), { className: 'st-' + b.kind, title: KINDS[b.kind][0] })));
    [...row.children].forEach((n, i) => { n.dataset.kind = list[i].kind; });
    row.dataset.key = key;
  }
  list.forEach((b, i) => {
    const n = row.children[i];
    if (b.left > (n.most ?? 0)) n.most = b.left;                 // 가장 컸던 남은 시간 = 전체
    const gone = b.left && n.most ? Math.round((1 - b.left / n.most) * 24) * 15 : 0;
    if (n.gone !== gone) { n.gone = gone; n.style.setProperty('--gone', gone + 'deg'); }
    n.classList.toggle('ending', b.left > 0 && b.left < ENDING_MS);
  });
}

// 말풍선 이모티콘(assets/emotes-v1): 머리 위 팝, 상황별 자동 출력. 수치는 balance.mjs 의 EMOTE.
import { fishSrc } from '/fish-art.mjs';
import { EMOTE } from '/balance.mjs';
import { SHORE } from '/shore-layout.mjs';

export const emoteId = kind => Object.hasOwn(EMOTE.legacy, kind) ? EMOTE.legacy[kind] : EMOTE.list.some(([id]) => id === kind) ? kind : null;
export const emoteSrc = id => '/emotes/' + id + '.png';

const CSS = `
#world .actor .bubble.emote,#world .emote-float{position:absolute;left:50%;margin-left:-20px;width:40px;height:40px;min-width:0;padding:0;border:0;background:none;pointer-events:none;image-rendering:pixelated;transform-origin:50% 100%;animation:emote-pop var(--ms) linear var(--age,0ms) both}
#world .actor .bubble.emote::after{display:none}
#world .actor .bubble.emote img,#world .emote-float img{width:100%;height:100%}
#world .actor .emote-hold{position:absolute;left:50%;margin-left:-17px;bottom:calc(100% + 24px);width:34px;height:34px;z-index:5;pointer-events:none;image-rendering:pixelated;animation:emote-bob 1.6s ease-in-out infinite}
#world .actor:has(> .bubble.emote) > .emote-hold,#world .actor:has(> .bubble) .zzz{visibility:hidden}
#world .emote-float{margin-left:-20px;margin-top:-40px;z-index:6500;animation:emote-bob 1.2s ease-in-out infinite}
/* 캐릭터 안의 img 는 몸 그림용 규칙(숨김·좌우 반전·걷기 흔들림)을 받으므로 되돌린다 */
#world .actor .bubble.emote img,#world .actor img.emote-hold,#world .actor img.lounge-emote,#world .actor .zzz img{display:block!important;max-width:none;max-height:none;transform:none;object-position:center;filter:none}
#world .actor .bubble.emote img,#world .actor .zzz img{animation:none}
@keyframes emote-pop{0%{scale:.2;opacity:0}7%{scale:1.25;opacity:1}12%{scale:.9}17%{scale:1.07}22%{scale:1;opacity:1}82%{scale:1;opacity:1;translate:0 0}100%{scale:1;opacity:0;translate:0 -8px}}
@keyframes emote-bob{50%{translate:0 -4px}}
body.lite #world .emote-hold,body.lite #world .emote-float{animation:none}
@media(prefers-reduced-motion:reduce){#world .actor .bubble.emote,#world .actor .emote-hold,#world .emote-float{animation:none}}
`;
document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));

const picture = id => Object.assign(document.createElement('img'), { src: emoteSrc(id), alt: '' });

// 머리 위에 ms 동안 튀어나왔다 사라진다. age 는 이미 지난 시간
export function popEmote(marker, id, ms = EMOTE.showMs, age = 0) {
  if (age >= ms) return;
  marker.querySelector(':scope > .bubble')?.remove();
  const bubble = document.createElement('span'); bubble.className = 'bubble emote'; bubble.dataset.emote = id;
  bubble.style.setProperty('--ms', ms + 'ms'); bubble.style.setProperty('--age', -age + 'ms');
  // 동료 체력 막대·칭호가 있는 머리 위
  bubble.style.bottom = 'calc(100% + 22px)';
  bubble.append(picture(id));
  marker.insertBefore(bubble, marker.lastElementChild);
  setTimeout(() => bubble.remove(), ms - age);
}
// 낚은 것: 머리 위(이모티콘 말풍선보다 위)에 그림과 '이름 크기'가 떠오르며 옅어진다. age 는 이미 지난 시간
export function popCatch(marker, { icon, label, grade, gold, age = 0 }, ms) {
  if (age >= ms) return;
  marker.querySelector(':scope > .catch-pop')?.remove();
  marker.querySelector(':scope > .bubble[data-emote="emote_exclaim"]')?.remove();   // 입질 느낌표는 낚는 순간 치운다
  const node = document.createElement('span'); node.className = 'catch-pop ' + grade + (gold ? ' gold' : '');
  node.style.setProperty('--ms', ms + 'ms'); node.style.setProperty('--age', -age + 'ms');
  if (icon) node.append(Object.assign(document.createElement('img'), { src: fishSrc(icon), alt: '' }));
  node.append(label);
  marker.insertBefore(node, marker.lastElementChild);
  setTimeout(() => node.remove(), ms - age);
}
// 상태가 이어지는 동안 떠 있는 이모티콘(빈사 등). id 가 없으면 치운다
function hold(marker, id) {
  let node = marker.querySelector(':scope > .emote-hold');
  if (!id) { node?.remove(); return; }
  if (!node) { node = picture(id); node.className = 'emote-hold'; marker.insertBefore(node, marker.lastElementChild); }
}

const inRing = p => ((p.x * 4.8 - SHORE.ring.x) / SHORE.ring.rx) ** 2 + ((p.y * 2.7 - SHORE.ring.y) / SHORE.ring.ry) ** 2 <= 1;
let boutKey = '', resultSeq = 0, bossNode = null;

// 서버 상태를 읽어 상황 이모티콘을 띄운다(판정에는 관여하지 않는다)
export function autoEmotes(state, actors, world) {
  const shore = state.shore, bout = shore?.bout;
  const key = bout ? bout.fighters.map(f => f.id).join() : '';
  if (key && key !== boutKey) for (const f of bout.fighters) { const m = actors.get(f.id); if (m) popEmote(m, 'emote_duel', EMOTE.autoMs); }
  boutKey = key;
  if (shore?.result && shore.result.seq !== resultSeq) {
    resultSeq = shore.result.seq;
    const winner = actors.get(shore.result.winner);
    if (winner) popEmote(winner, 'emote_crown', EMOTE.autoMs);
  }
  for (const p of state.players) {
    const marker = actors.get(p.id);
    if (!marker) continue;
    // 대기: 결투장에 새로 들어온 사람
    const ring = state.zone === 'shore' && !bout && inRing(p);
    if (ring && !marker.inRing && !p.down) popEmote(marker, 'emote_duel', EMOTE.autoMs);
    marker.inRing = state.zone === 'shore' && inRing(p);
    // 빈사: 체력이 낮아진 순간 한 번, 쓰러져 있는 동안은 계속
    const low = !p.down && p.life && p.life.hp / p.life.maxHp <= EMOTE.lowHp;
    if (low && !marker.lowHp) popEmote(marker, 'emote_dizzy', EMOTE.autoMs);
    marker.lowHp = Boolean(low);
    hold(marker, p.down ? 'emote_dizzy' : null);
  }
  // 보스 기절: 보스 머리 위
  const groggy = state.boss?.state === 'groggy' && state.boss.hp > 0;
  if (!groggy) { bossNode?.remove(); bossNode = null; return; }
  if (!bossNode?.isConnected) { bossNode = document.createElement('span'); bossNode.className = 'emote-float'; bossNode.append(picture('emote_dizzy')); world.append(bossNode); }
  bossNode.style.left = state.boss.x + '%'; bossNode.style.top = (state.boss.y - EMOTE.bossLift / 2.7) + '%';
}

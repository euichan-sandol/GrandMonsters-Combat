// 쉼터 소품 상호작용의 화면 연출: 앉기(마시멜로 굽기), 돗자리 휴식(zZz), 단상 포즈(만세·금빛 별), 어항 말풍선
const CSS = `
#world .actor.lounge-sit canvas:not(.mount):not(.wear){translate:0 -16%;scale:1 .84;transform-origin:50% 100%;animation:none}
#world .actor.lounge-rest canvas:not(.mount):not(.wear){translate:0 4%;scale:1.02 .82;transform-origin:50% 100%;animation:rest-breathe 3s ease-in-out infinite}
@keyframes rest-breathe{50%{scale:1.03 .85}}
#world .actor.lounge-pose canvas:not(.mount){transform-origin:50% 100%;animation:pose-cheer .8s ease-in-out infinite}
@keyframes pose-cheer{0%,100%{translate:0 0;scale:1.04 .96}45%{translate:0 -14%;scale:.95 1.07}}
#world .actor .lounge-fx{position:absolute;inset:0;pointer-events:none;font-style:normal}
#world .actor .lounge-mark{position:absolute;left:50%;bottom:calc(100% + 18px);translate:-50% 0;font:16px/1 system-ui;animation:mark-bob 1.6s ease-in-out infinite}
@keyframes mark-bob{50%{translate:-50% -4px}}
#world .actor .lounge-stick{position:absolute;left:56%;bottom:30%;width:46%;height:3px;border-radius:2px;background:#8a5a32;box-shadow:0 0 0 1px #2a1a18;transform-origin:0 50%;rotate:12deg;animation:roast 2.4s ease-in-out infinite}
#world .actor .lounge-stick::after{content:'';position:absolute;right:-5px;top:-4px;width:9px;height:11px;border-radius:4px;background:#fff6e2;box-shadow:0 0 0 1px #2a1a18;animation:toast-mallow 7s linear infinite}
#world .actor .lounge-stick.left{left:auto;right:56%;transform-origin:100% 50%;rotate:-12deg}
#world .actor .lounge-stick.left::after{right:auto;left:-5px}
@keyframes roast{50%{translate:0 -3px}}
@keyframes toast-mallow{0%,20%{background:#fff6e2}70%,100%{background:#d89a52}}
#world .actor .lounge-star{position:absolute;left:var(--x);bottom:var(--y);color:#ffe27a;font:700 14px/1 system-ui;text-shadow:0 0 4px #ff9d1c,0 1px 0 #6b3f10;animation:twinkle 1.1s ease-in-out var(--d) infinite}
@keyframes twinkle{0%,100%{opacity:0;scale:.3;translate:0 4px}50%{opacity:1;scale:1.25;translate:0 -8px}}
#world .actor .lounge-emote{position:absolute;left:50%;translate:-50% 0;bottom:calc(100% + 18px);width:34px;height:34px;image-rendering:pixelated;animation:mark-bob 1.6s ease-in-out infinite}
#world .actor:has(> .bubble) .lounge-emote{visibility:hidden}
#world .actor .bubble.lounge-say::after{display:none}
#world .actor:has(> .lounge-say){z-index:6000!important}
body.lite #world .actor .lounge-star:nth-child(n+4){display:none}
@media(prefers-reduced-motion:reduce){#world .actor.lounge-rest canvas,#world .actor.lounge-pose canvas,#world .actor .lounge-emote,#world .actor .lounge-mark,#world .actor .lounge-stick,#world .actor .lounge-star{animation:none}}
`;
let styled = false;
const face = id => { const img = document.createElement('img'); img.className = 'lounge-emote'; img.src = '/emotes/' + id + '.png'; img.alt = ''; return img; };
const node = (tag, className, text) => { const n = document.createElement(tag); n.className = className; if (text) n.textContent = text; return n; };

// marker 는 캐릭터 DOM, kind 는 'sit'|'rest'|'pose'|undefined. left 는 왼쪽을 보고 있는지
export function dressLounge(marker, kind, left) {
  if (!styled) { styled = true; document.head.append(Object.assign(document.createElement('style'), { textContent: CSS })); }
  const key = kind ? kind + (left ? 'L' : 'R') : '';
  if ((marker.lounge ?? '') === key) return;
  marker.lounge = key;
  marker.querySelector(':scope > .lounge-fx')?.remove();
  if (!kind) return;
  const fx = node('i', 'lounge-fx'); fx.setAttribute('aria-hidden', 'true');
  if (kind === 'sit') fx.append(face('emote_fire'), node('span', 'lounge-stick' + (left ? ' left' : '')));
  if (kind === 'rest') fx.append(face('emote_zzz'));
  if (kind === 'pose') {
    fx.append(node('span', 'lounge-mark', '🙌'));
    [[-4, 62], [88, 70], [8, 20], [80, 26], [44, 104], [24, 90]].forEach(([x, y], i) => {
      const star = node('span', 'lounge-star', '✦'); star.style.setProperty('--x', x + '%'); star.style.setProperty('--y', y + '%'); star.style.setProperty('--d', -i * .19 + 's'); fx.append(star);
    });
  }
  marker.insertBefore(fx, marker.lastElementChild);
}

// 어항을 들여다본 내 캐릭터의 혼잣말(3초)
export function sayLounge(marker, text) {
  marker.querySelector(':scope > .lounge-say')?.remove();
  const bubble = node('span', 'bubble talk lounge-say', text);
  bubble.style.cssText = 'left:50%;translate:-50% 0;width:max-content;max-width:150px;white-space:normal;word-break:keep-all;top:calc(100% + 4px);bottom:auto';
  marker.insertBefore(bubble, marker.lastElementChild);
  setTimeout(() => bubble.remove(), 3200);
}

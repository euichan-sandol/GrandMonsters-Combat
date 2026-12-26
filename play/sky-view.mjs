// 천공 성채 화면: 바닥·구름 난간·대리석 기둥, 수호자와 예고 표시, 데스 카운트 HUD, 입장·깃털 교환 창. 판정은 하지 않는다.
import { drawTelegraph, circle, rect } from '/telegraph.mjs';
import * as AREA from '/sky-terrain.mjs';
import { lite } from '/lite.mjs';
import { GUARDIAN_MS, guardianFrame } from '/sky-frames.mjs';
export { expandSky } from '/sky-frames.mjs';

// 그림: tools/build_sky_citadel.py 가 만든 assets/sky-citadel/(서버 경로 /sky-art/)
const VERSION = 'sc2';
export const skyArt = path => '/sky-art/' + path + (path.includes('.') ? '' : '.png') + '?v=' + VERSION;
export const SKY_ART = { guardian: frame => skyArt('boss/' + frame) };
const cache = new Map();
const art = src => { let img = cache.get(src); if (!img) { img = new Image(); img.src = src; cache.set(src, img); } return img; };
const ready = img => img.complete && img.naturalWidth > 0;
const load = path => { const img = art(skyArt(path)); return ready(img) ? Promise.resolve(img) : img.decode().then(() => img, () => null); };
const WIND = { east: [1, 0], west: [-1, 0], south: [0, 1], north: [0, -1] };
const oval = (g, x, y, rx, ry) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); };

// 맵: 바깥은 비워 두어 #world 의 운해 배경(원경)이 보인다. 충돌(난간·기둥)은 sky-terrain.mjs 그대로
export async function paintSky(g) {
  const { W, H, LAIR, PILLARS, EXIT } = AREA;
  const names = ['marble', 'cracked', 'ornate', 'sun', 'cloud', 'column', 'capital', 'balustrade', 'clouds', 'isle', 'statue', 'obelisk', 'brazier', 'rod', 'beacon', 'portal', 'rune_north', 'rune_south', 'rune_east', 'rune_west'];
  const t = Object.fromEntries(await Promise.all(names.map(async n => [n, await load('tiles/' + n)])));
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, W, H);
  const stand = (name, x, y, w) => { const img = t[name]; if (img) g.drawImage(img, Math.round(x - w / 2), Math.round(y - w * img.height / img.width), w, Math.round(w * img.height / img.width)); };
  // 섬 밖에 떠 있는 조각
  stand('isle', 46, 78, 84); stand('isle', 676, 394, 72); stand('clouds', 668, 70, 96); stand('clouds', 52, 396, 96);
  g.fillStyle = '#7d7f9e'; oval(g, LAIR.x, LAIR.y + 14, LAIR.rx + 8, LAIR.ry + 6); g.fill();
  g.save(); oval(g, LAIR.x, LAIR.y, LAIR.rx + 6, LAIR.ry + 6); g.clip();
  g.fillStyle = '#e9e6f2'; g.fillRect(0, 0, W, H);
  const TILE = 40;
  for (let row = 0; row * TILE < H; row++) for (let col = 0; col * TILE < W; col++) {
    const x = col * TILE, y = row * TILE, seed = (col * 7 + row * 13) % 23;
    const ring = Math.hypot((x + TILE / 2 - LAIR.x) / LAIR.rx, (y + TILE / 2 - LAIR.y) / LAIR.ry);
    const img = ring > .5 && ring < .7 ? t.ornate : seed === 0 ? t.cracked : t.marble;
    if (img) g.drawImage(img, 5, 5, img.width - 10, img.height - 10, x, y, TILE, TILE);   // 타일의 비스듬한 테두리는 잘라 낸다
  }
  g.globalAlpha = .28; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.globalAlpha = 1;   // 예고 표시가 잘 보이게 바닥을 옅게
  if (t.sun) g.drawImage(t.sun, LAIR.x - 56, LAIR.y - 40, 112, 80);
  g.restore();
  g.strokeStyle = '#d8b45a'; g.lineWidth = 3; oval(g, LAIR.x, LAIR.y, LAIR.rx + 4, LAIR.ry + 4); g.stroke();
  // 구름 난간: 이 밖으로 밀려나면 낙사
  for (let i = 0; i < 34; i++) { const a = (i + .5) / 34 * Math.PI * 2; stand('balustrade', LAIR.x + Math.cos(a) * (LAIR.rx + 8), LAIR.y + Math.sin(a) * (LAIR.ry + 4) + 18, 40); }
  // 4방위 룬 기둥과 장식(난간 바깥쪽)
  stand('rune_north', LAIR.x, 56, 30); stand('rune_south', LAIR.x, 404, 30); stand('rune_east', 684, 224, 30); stand('rune_west', 30, 224, 30);
  stand('statue', 196, 62, 40); stand('statue', 524, 62, 40); stand('rod', 118, 122, 22); stand('rod', 602, 122, 22);
  stand('brazier', 120, 332, 30); stand('brazier', 600, 332, 30); stand('beacon', 196, 388, 28); stand('beacon', 524, 388, 28);
  stand('portal', EXIT.x, EXIT.y + 14, 44);
  // 엄폐 기둥
  for (const p of PILLARS) {
    g.fillStyle = 'rgba(70,60,110,.28)'; oval(g, p.x + 6, p.y + 4, 26, 12); g.fill();
    stand('column', p.x, p.y + 10, 28); stand('capital', p.x, p.y - 48, 36);
  }
}

export function createGuardianView(world, calm) {
  const floor = document.createElement('canvas');
  floor.className = 'boss-floor'; floor.setAttribute('aria-hidden', 'true');
  floor.width = AREA.W; floor.height = AREA.H; floor.style.width = AREA.W / 4.8 + '%'; floor.style.height = AREA.H / 2.7 + '%';
  const body = document.createElement('img');
  body.className = 'anubis-body warden-body'; body.alt = '보스 천공의 수호자'; body.dataset.monster = '691'; body.style.width = 132 / 4.8 + '%'; body.style.imageRendering = 'pixelated';
  const bar = document.createElement('div');
  bar.className = 'boss-bar abyssal';
  const name = document.createElement('b'), meter = document.createElement('progress'), label = document.createElement('small');
  bar.append(name, meter, label);
  world.append(floor, body, bar);
  for (const row of ['idle', 'strike', 'sneeze', 'shield', 'down']) for (let i = 0; i < 4; i++) art(skyArt('boss/' + row + i));
  const vfx = Object.fromEntries(['bolt', 'swoosh', 'bubble', 'spear'].map(n => [n, art(skyArt('boss/vfx_' + n))]));
  const icon = Object.fromEntries(['spread', 'stack', 'gust', 'break'].map(n => [n, art(skyArt('ui/' + n))]));
  const g = floor.getContext('2d');
  const TURN = { east: 0, south: Math.PI / 2, west: Math.PI, north: -Math.PI / 2 };
  let latest = null, drawnAt = 0, seenAt = 0, hitAt = -1e9, frameId = 0, alive = true, shown = '';
  let attackAt = -1e9, attack = 'strike', deadAt = null, shieldAt = null, burst = [];
  const pic = (img, x, y, w, turn = 0, alpha = 1) => {
    if (!ready(img)) return;
    const h = w * img.naturalHeight / img.naturalWidth;
    g.save(); g.globalAlpha = alpha; g.translate(x, y); g.rotate(turn); g.drawImage(img, -w / 2, -h / 2, w, h); g.restore();
  };
  function draw(now) {
    g.clearRect(0, 0, floor.width, floor.height);
    g.imageSmoothingEnabled = false;
    const still = calm.matches, low = lite.on, bx = latest.x * 4.8, by = latest.y * 2.7;
    if (latest.shield > 0) {
      pic(vfx.bubble, bx, by - 52, 150 + (still || low ? 0 : Math.sin(now / 130) * 6), 0, .6);
      pic(icon.break, bx, by - 138, 40);
    }
    for (const m of latest.marks) {
      const left = Math.max(0, m.left - (now - seenAt)), k = m.left > 0 ? Math.min(1, 1 - left * (1 - m.p) / m.left) : 1;
      if (m.kind === 'gust') {   // 바람 방향 화살표와, 기둥 뒤의 안전한 자리
        const [ux, uy] = WIND[m.dir];
        g.fillStyle = 'rgba(80,255,170,.35)';
        for (const p of AREA.PILLARS) g.fillRect(Math.min(p.x, p.x + ux * 80) - (uy ? 30 : 0), Math.min(p.y, p.y + uy * 80) - (ux ? 30 : 0), ux ? 80 : 60, uy ? 80 : 60);
        const slide = still || low ? 0 : (now / 6) % 90;
        for (let x = 80; x < AREA.W - 40; x += 130) for (let y = 70; y < AREA.H - 30; y += 100) pic(icon.gust, x + ux * slide, y + uy * slide, 36, TURN[m.dir], .35 + .55 * k);
        if (!low) pic(vfx.swoosh, bx + ux * 90, by - 40 + uy * 70, 90, TURN[m.dir], k);
        continue;
      }
      const color = m.kind === 'stack' ? '60,150,255' : m.kind === 'spread' ? '255,50,50' : m.kind === 'rod' ? '255,225,60' : '255,120,90';
      drawTelegraph(g, circle(m.x, m.y, m.r), { k, left, rgb: color, now, still });
      if (m.kind === 'stack' || m.kind === 'spread') pic(icon[m.kind], m.x, m.y - 62, 34);
      g.font = '900 16px sans-serif'; g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = '#1a1430'; g.fillStyle = '#fff';
      const text = { stack: '모여!', spread: '흩어져!', rod: '⚡ 낙뢰' }[m.kind];
      if (text) { g.strokeText(text, m.x, m.y - 36); g.fillText(text, m.x, m.y - 36); }
    }
    burst = burst.filter(f => now - f.at < 220);
    for (const f of burst) {
      if (low && f.kind !== 'rod') continue;
      const a = 1 - (now - f.at) / 260;
      if (f.kind === 'rod') pic(vfx.bolt, f.x, f.y - 30, 110, Math.PI / 2, a);
      else if (f.kind === 'slash') pic(vfx.spear, f.x, f.y - 20, 80, Math.PI / 4, a);
      else pic(vfx.bolt, f.x, f.y - 20, 60, 0, a);
    }
  }
  function frame(now) {
    if (!alive || !body.isConnected) return;
    if (latest) {
      // 예고가 끝나기 직전에 공격 동작을 시작하고, 착탄 이펙트를 남긴다
      const next = latest.marks.find(m => m.left - (now - seenAt) <= GUARDIAN_MS.windup);
      if (next && now - attackAt > 500) {
        attackAt = now; attack = next.kind === 'gust' || next.kind === 'stack' || next.kind === 'spread' ? 'sneeze' : 'strike';
        burst = latest.marks.filter(m => m.kind !== 'gust').map(m => ({ kind: m.kind, x: m.x, y: m.y, at: now + GUARDIAN_MS.windup }));
      }
      deadAt = latest.state === 'dead' ? deadAt ?? now : null;
      shieldAt = latest.state === 'shield' ? shieldAt ?? now : null;
      const pose = guardianFrame(latest, { now, attackAt, attack, deadAt, shieldAt, marks: latest.marks });
      if (pose !== shown) { shown = pose; body.src = SKY_ART.guardian(pose); }
      const hurt = now - hitAt, shake = hurt < GUARDIAN_MS.hit && !calm.matches ? (Math.floor(hurt / 30) % 2 ? .35 : -.35) : 0;
      body.style.left = latest.x + shake + '%'; body.style.top = latest.y + '%'; body.style.zIndex = String(Math.round(latest.y * 10));
      body.style.filter = hurt < 60 ? 'brightness(2.4)' : hurt < GUARDIAN_MS.hit ? 'sepia(1) saturate(5) hue-rotate(-40deg)' : '';
      if (!lite.on || now - drawnAt >= 32) { drawnAt = now; draw(now); }   // 저사양은 초당 30번만 다시 그린다
    }
    frameId = requestAnimationFrame(frame);
  }
  frameId = requestAnimationFrame(frame);
  return {
    sync(boss) {
      if (!boss) return;
      latest = boss; seenAt = performance.now();
      name.textContent = boss.name + (boss.invincible ? ' 🛡' : '');
      meter.max = boss.invincible ? boss.shieldMax : boss.maxHp; meter.value = boss.invincible ? boss.shield : boss.hp; meter.setAttribute('aria-label', boss.name + (boss.invincible ? ' 보호막' : ' 체력'));
      label.textContent = boss.invincible ? '보호막 ' + boss.shield + ' · ' + Math.ceil(boss.shieldLeft / 1000) + '초' : boss.hp + ' / ' + boss.maxHp + (boss.state === 'groggy' ? ' · 그로기' : '');
      bar.dataset.state = boss.state;
    },
    hit: () => { hitAt = performance.now(); },
    hold: () => {},
    el: body,
    position: () => ({ x: latest?.x ?? 50, y: latest?.y ?? 50 }),
    destroy() { alive = false; cancelAnimationFrame(frameId); floor.remove(); body.remove(); bar.remove(); },
  };
}

// 입장 로딩 배너: 성채에 들어온 순간 잠깐 덮는다(조작은 막지 않는다)
function showBanner() {
  const root = document.createElement('div');
  root.id = 'sky-banner';
  root.style.cssText = 'position:fixed;inset:0;z-index:61;pointer-events:none;display:flex;align-items:center;justify-content:center;background:rgba(14,18,44,.92);transition:opacity .4s';
  const img = art(skyArt('banner.webp'));   // 성채에 들어올 때에만 받는다(입장 창에서 이미 받았으면 캐시)
  img.alt = '천공 성채 입장';
  img.style.cssText = 'width:100%;height:100%;object-fit:contain;image-rendering:pixelated';
  root.append(img);
  document.body.append(root);
  const close = () => { setTimeout(() => { root.style.opacity = '0'; }, 1600); setTimeout(() => root.remove(), 2100); };
  img.decode().then(close, () => root.remove());
}

const make = (tag, props = {}, ...children) => { const el = Object.assign(document.createElement(tag), props); el.append(...children); return el; };
let hud = null, noticeSeq = 0;
// data: 서버의 sky 상태(성채 밖이면 undefined). post: /sky 요청
export function syncSky(data, { down, post, toast, world, self }) {
  if (!data) { hud?.root.remove(); hud = null; if (world?.style.backgroundPosition) world.style.backgroundPosition = ''; return; }
  // 원경 패럴랙스: 캐릭터가 움직이는 반대쪽으로 배경이 천천히 밀린다
  if (lite.on) { if (world?.style.backgroundPosition) world.style.backgroundPosition = ''; }   // 저사양: 운해를 움직이지 않는다
  else if (world && self) world.style.backgroundPosition = (parseFloat(self.style.left) || 50) * .6 + 20 + '% ' + ((parseFloat(self.style.top) || 50) * .6 + 20) + '%';
  if (!hud) {
    showBanner();
    const text = make('b'), rise = make('button', { type: 'button', textContent: '✨ 일어나기' }), scroll = make('button', { type: 'button', textContent: '부활 스크롤' });
    const paper = make('img', { src: skyArt('ui/scroll'), alt: '' }); paper.style.cssText = 'width:18px;height:18px;vertical-align:-4px;margin-right:4px;image-rendering:pixelated'; scroll.prepend(paper);
    const root = make('div', { id: 'sky-hud' }, text, rise, scroll);
    root.style.cssText = 'position:fixed;left:50%;translate:-50% 0;top:calc(124px + env(safe-area-inset-top));z-index:12;display:flex;gap:8px;align-items:center;padding:6px 12px;border-radius:999px;background:rgba(20,24,56,.86);color:#fff;font-size:13px;white-space:nowrap';
    const act = action => async () => { try { const r = await post({ action }); if (!r.ok && r.text) toast(r.text); } catch { toast('연결을 확인하세요'); } };
    rise.onclick = act('rise'); scroll.onclick = act('scroll');
    for (const b of [rise, scroll]) b.style.cssText = 'padding:2px 10px;min-height:28px;font-size:12px';
    document.body.append(root);
    hud = { root, text, rise, scroll };
  }
  hud.text.textContent = '💀 데스 카운트 ' + data.deaths + ' · 📜 ' + data.scrolls;
  hud.rise.hidden = !down || data.deaths <= 0;
  hud.scroll.hidden = !data.down || data.scrolls <= 0 || !data.myScrolls;
  if (data.notice && data.notice.seq !== noticeSeq) { noticeSeq = data.notice.seq; if (data.notice.age < 3000) toast(data.notice.text); }
}

let dialog = null;
export async function openSky({ post, moved, toast }) {
  if (dialog?.open) return;
  const info = await post({ action: 'info' });
  if (!info.ok) return toast(info.text ?? '열 수 없어요');
  if (!dialog) { dialog = make('dialog', { id: 'sky-dialog' }); dialog.style.cssText = 'width:min(92vw,460px);max-height:86vh;overflow:auto;border:2px solid #7c86d8;border-radius:14px;padding:14px;background:#171b3c;color:#fff'; document.body.append(dialog); }
  const message = make('p'), list = make('ul');
  list.style.cssText = 'list-style:none;padding:0;margin:0';
  const enter = make('button', { type: 'button', textContent: '4인 파티 입장', disabled: info.left <= 0 }), close = make('button', { type: 'button', textContent: '닫기' });
  const summary = make('p'), feathers = make('b');
  const paint = data => {
    summary.textContent = '오늘 남은 입장 ' + data.left + '/' + data.daily + ' · 파티 ' + data.party + '/' + data.size + '명';
    feathers.textContent = '천공의 깃털 ' + data.feathers + '개 (' + data.price + '개로 1종 교환)';
    const quill = make('img', { src: skyArt('ui/feather'), alt: '' }); quill.style.cssText = 'width:22px;height:22px;vertical-align:-6px;margin-right:4px;image-rendering:pixelated'; feathers.prepend(quill);
    list.replaceChildren(...data.shop.map(item => {
      const get = make('button', { type: 'button', textContent: item.owned ? '보유 중' : '교환', disabled: item.owned || data.feathers < data.price });
      get.onclick = async () => {
        get.disabled = true;
        const r = await post({ action: 'exchange', prize: item.id });
        if (r.ok) { paint(r); message.textContent = r.name + '을(를) 받았어요!'; } else message.textContent = r.text ?? '교환할 수 없어요';
      };
      const row = make('li', {}, make('span', { textContent: '[' + item.kind + '] ' + item.name }), get);
      row.style.cssText = 'display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-top:1px solid #333a70';
      return row;
    }));
  };
  enter.onclick = async () => {
    enter.disabled = true;
    try { const r = await post({ action: 'enter' }); if (r.ok) { dialog.close(); moved(); return; } message.textContent = r.text ?? '들어갈 수 없어요'; } catch { message.textContent = '연결을 확인하세요'; }
    enter.disabled = false;
  };
  close.onclick = () => dialog.close();
  const banner = make('img', { src: skyArt('banner.webp'), alt: '' });
  banner.style.cssText = 'width:100%;height:min(150px,30vh);object-fit:cover;flex:none;border-radius:8px;image-rendering:pixelated';
  const mini = name => { const img = make('img', { src: skyArt('ui/' + name), alt: '' }); img.style.cssText = 'width:20px;height:20px;vertical-align:-5px;margin-right:4px;image-rendering:pixelated'; return img; };
  summary.style.margin = '8px 0';
  dialog.replaceChildren(banner, make('h2', { textContent: '☁ 7단계 · 천공 성채', style: 'color:#fff;margin:0' }), make('div', {}, mini('ticket'), mini('portal'), mini('chest')), summary,
    make('p', { textContent: 'Lv.99 · 2차 각성 · 4명이 입구에 모여야 해요. 입장하면 바로 1회 차감돼요. 강풍은 기둥 뒤나 백스텝, 붉은 표식은 흩어지기, 푸른 표식은 모이기.' }),
    make('p', {}, enter, ' ', close), message, make('p', {}, feathers), list);
  paint(info);
  dialog.showModal();
  dialog.scrollTop = 0;   // 첫 단추로 스크롤돼 배너가 가려지지 않게
}

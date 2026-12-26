// 치장 소품 그리기: 캐릭터 캔버스와 같은 크기의 캔버스를 뒤와 앞에 겹치고, 캐릭터의 위치·흔들림·기울기를 그대로 따라간다.
// 발자국은 바닥에 잠깐 남기는 그림이다. 위치·크기는 balance.mjs COSMETICS 를 서버가 /wear-config.mjs 로 내려 준 값을 쓴다.
import CONFIG from '/wear-config.mjs';

const CX = 80;   // 160x144 캔버스의 가운데
const NAME_Y = 46;   // 이름표 아랫변의 캔버스 y. 이보다 위로 올라온 장식은 이름표에 가려진다
export const frameAt = now => Math.floor(now / CONFIG.frameMs) % 4;
// 해당 직업 리그의 정수리 높이(캔버스 px)
export const headTop = kind => CONFIG.headTop[kind] ?? CONFIG.headTop.human;

// 그릴 조각 목록. front: 캐릭터 앞에 그리는가. 위를 볼 때는 등이 보이므로 등 장식이 앞으로 온다
export function pieces(wear, { kind, flip, dir, frame, now = 0, still = false }) {
  const top = headTop(kind), out = [];
  for (const slot of ['back', 'head']) {
    const item = CONFIG.items[wear?.[slot]];
    if (!item) continue;
    for (const base of item.parts) {
      // upView·sideView: 뒷모습·옆모습에서만 다르게 두는 값
      const view = dir === 'up' ? base.upView : dir === 'left' || dir === 'right' ? base.sideView : null;
      const p = view ? { ...base, ...view } : base;
      // side: 바라보는 반대쪽(등 뒤)으로 옮기는 거리. flip 은 왼쪽을 볼 때 참
      // turn: 옆을 볼 때만 뒤로 옮기는 조각(날개처럼 정면·뒷면에서는 가운데)
      const side = p.turn && (dir === 'down' || dir === 'up') ? 0 : p.side ?? 0;
      // half: 옆모습에서는 그림의 한쪽만(날개 한 장, 뿔 하나) 등 뒤쪽에 그린다. edge 면 잘린 안쪽 끝이 x 에 붙는다
      const half = view?.half ? (flip ? 'right' : 'left') : null;
      const x = CX + p.dx + (half ? view.x : side) * (flip ? 1 : -1);
      // 미세 움직임: motionStepMs 단위로 끊어 다시 그리는 횟수를 줄인다. 동작 줄이기에서는 멈춘다
      const m = still ? null : p.motion, step = CONFIG.motionStepMs;
      const wave = m ? Math.sin(Math.floor(now / step) * step / m.ms * Math.PI * 2) : 0;
      const front = p.layer === 'front' || (slot === 'back' && dir === 'up');
      out.push({ src: '/cosmetics/' + wear[slot] + (p.suffix ?? '') + '_' + frame + '.png', x,
        y: top + p.dy + Math.round(wave * (m?.bob ?? 0)), scale: p.scale ?? 1, front,
        baseY: top + p.dy - (p.motion?.bob ?? 0), stretch: 1 + wave * (m?.flap ?? 0), tilt: wave * (m?.sway ?? 0), half, edge: Boolean(view?.edge),
        glow: slot === 'back' && front ? undefined : p.motion?.glow });   // 등에 덮이는 그림은 빛이 몸을 뿌옇게 한다
    }
  }
  return out;
}

export function createWearView(load) {
  const art = new Map();
  function image(src) {
    let entry = art.get(src);
    if (!entry) { art.set(src, entry = { img: null }); load(src).then(img => { entry.img = img; }, () => {}); }
    return entry.img;
  }
  function remove(r) {
    r.wearBack?.remove(); r.wearFront?.remove();
    r.wearMarker?.style.removeProperty('--crest');
    r.wearBack = r.wearFront = r.wearKey = r.wearPose = r.wearMarker = r.wearCrest = null;
  }
  function layer(r, name, view) {
    const c = r.canvas.ownerDocument.createElement('canvas');
    c.className = 'wear ' + name; c.width = view.w; c.height = view.h;
    c.setAttribute('aria-hidden', 'true');
    return c;
  }
  return {
    remove,
    // wear: { back, head } 또는 없음. r.canvas 가 캐릭터 캔버스. 탈것을 그린 다음에 불러야 자세를 따라간다
    draw(marker, r, wear, { kind, flip, dir, still = false, hidden = false, lite = false, now, view }) {
      if (hidden || !(wear?.back || wear?.head)) { remove(r); return; }
      if (!r.wearBack?.isConnected) { r.wearBack = layer(r, 'back', view); r.wearFront = layer(r, 'front', view); r.wearKey = r.wearPose = null; }
      // 탈것 캔버스가 나중에 생겨도 뒤 장식은 탈것 위·캐릭터 뒤에 둔다
      if (r.wearBack.nextSibling !== r.canvas) marker.insertBefore(r.wearBack, r.canvas);
      if (r.canvas.nextSibling !== r.wearFront) marker.insertBefore(r.wearFront, r.canvas.nextSibling);
      const list = pieces(wear, { kind, flip, dir, frame: still ? 0 : frameAt(now), now, still });
      const images = list.map(p => image(p.src));
      const key = list.map((p, i) => p.src + p.x + p.y + p.half + p.scale + p.front + p.stretch.toFixed(3) + p.tilt.toFixed(3) + Boolean(images[i])).join() + flip + lite;
      if (r.wearKey !== key) {
        r.wearKey = key;
        const back = r.wearBack.getContext('2d'), front = r.wearFront.getContext('2d');
        for (const g of [back, front]) { g.imageSmoothingEnabled = false; g.clearRect(0, 0, view.w, view.h); }
        list.forEach((p, i) => {
          const img = images[i];
          if (!img) return;
          const sw = p.half ? img.width / 2 : img.width, sx = p.half === 'right' ? sw : 0;
          const w = Math.round(sw * p.scale), h = Math.round(img.height * p.scale);
          const g = p.front ? front : back;
          g.save();
          g.translate(Math.round(p.x), Math.round(p.y));
          g.rotate(p.tilt);
          // 번지는 빛은 저사양 모드에서 끈다
          if (p.glow && !lite) { g.shadowColor = p.glow; g.shadowBlur = CONFIG.glowBlur; }
          const fw = Math.round(w * p.stretch);
          const ox = p.half && p.edge ? (p.half === 'left' ? -fw : 0) : -Math.round(fw / 2);
          g.drawImage(img, sx, 0, sw, img.height, ox, -Math.round(h / 2), fw, h);
          g.restore();
        });
        // 머리 위로 올라온 장식만큼 이름표를 올린다(캔버스 48px = 캐릭터 칸 높이)
        const over = Math.max(0, ...list.map((p, i) => images[i] ? NAME_Y - (p.baseY - images[i].height * p.scale / 2) : 0));
        const crest = (over / 48 * 100).toFixed(0) + '%';
        if (r.wearCrest !== crest) { r.wearCrest = crest; r.wearMarker = marker; marker.style.setProperty('--crest', crest); }
      }
      const { left, translate, rotate } = r.canvas.style, pose = left + '|' + translate + '|' + rotate;
      if (r.wearPose !== pose) {
        r.wearPose = pose;
        for (const c of [r.wearBack, r.wearFront]) Object.assign(c.style, { left, translate, rotate });
      }
    },
  };
}

// 발자국: 일정 거리를 걸을 때마다 바닥에 하나씩. scene 은 480x270 좌표의 바닥 컨테이너
export function createTrails(scene) {
  const { spacing, size, ms, max, jump } = CONFIG.trail;
  const live = [], others = [];   // 남의 발자국은 따로 세어 내 것이 밀려나지 않게
  let othersMax = () => max;
  return {
    limit(fn) { othersMax = fn; },
    // x, y: 발 위치(480x270 px, 화면에는 비율로 놓는다). 순간이동·구역 이동은 건너뛴다
    step(r, item, x, y, zone, depth = 'auto', mine = true) {
      if (!CONFIG.items[item]) { r.trailAt = null; return; }
      const at = r.trailAt;
      if (!at || at.zone !== zone) { r.trailAt = { x, y, zone, side: 1 }; return; }
      const dist = Math.hypot(x - at.x, y - at.y);
      if (dist > jump) { r.trailAt = { x, y, zone, side: 1 }; return; }
      if (dist < spacing) return;
      at.side = -at.side;
      // 진행 방향의 좌우로 번갈아 조금씩 벌린다
      const ox = -(y - at.y) / dist * 2 * at.side, oy = (x - at.x) / dist * 2 * at.side;
      const img = scene.ownerDocument.createElement('img');
      img.className = 'trail'; img.alt = ''; img.src = '/cosmetics/' + item + '.png';
      img.style.cssText = `left:${(x + ox) / 4.8}%;top:${(y + oy) / 2.7}%;width:${size / 4.8}%;animation-duration:${ms}ms;z-index:${depth}`;
      img.addEventListener('animationend', () => img.remove());
      // 캐릭터보다 아래에 깔리도록 첫 캐릭터 앞에 넣는다
      scene.insertBefore(img, scene.querySelector(':scope>.actor'));
      const list = mine ? live : others, cap = mine ? max : othersMax();
      list.push(img);
      while (list.length > cap) list.shift().remove();
      r.trailAt = { x, y, zone, side: at.side };
    },
  };
}

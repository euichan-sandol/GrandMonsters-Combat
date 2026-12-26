// 탈것 그리기: 캐릭터 캔버스와 같은 크기의 캔버스를 뒤(탈것·그림자)와 앞(다리를 감싸는 부분)에 겹친다.
// 캐릭터는 안장에 앉힌 높이로 옮기고 다리를 잘라 앉은 모습을 만든다. 셋을 같은 값으로 흔들고 기울여 한 몸처럼 움직인다.
// 그림을 아직 못 받았거나 없으면 캐릭터만 보인다. 저사양 모드에서도 그린다.
export const FRAME = { w: 72, h: 52, ground: 50 };
export const FRAMES = ['idle0', 'idle1', 'move0', 'move1'];
// 탈것별 안장 위치(그림은 왼쪽을 본다). 여기 한곳에서만 고친다.
// seatX: 가운데에서 꼬리 쪽으로, seatY: 접지선에서 안장까지(프레임 px), scale: 탈것 표시 배율,
// front: 안장선 아래 몇 px 부터 탈것을 캐릭터 앞에 덧그릴지(다리를 감싼다)
export const SEATS = {
  mount_slime: { seatX: 6, seatY: 23, scale: 1, front: 5 },
  mount_cat: { seatX: 6, seatY: 23, scale: 1, front: 5 },
  mount_anubis: { seatX: 13, seatY: 17, scale: 1.15, front: 2 },
  mount_abyssal: { seatX: 6, seatY: 24, scale: 1, front: 5 },
  // 구름 보드는 서서 탄다(다리를 자르지 않음). dirs: 방향별 그림이 따로 있다
  mount_cloud_board: { seatX: 0, seatY: 11, scale: 1.1, front: 3, stand: true, dirs: true },
};
export const BOB = { idle: 1.5, move: 2.5 };   // 위아래 흔들림(캔버스 px)
export const TILT = 2.5;                       // 달릴 때 앞으로 기우는 각도
const HIP = 87;            // 160x144 캔버스에서 캐릭터 엉덩이 높이(발은 94)
export const LEG_CUT = HIP + 3;   // 이 아래(다리)는 그리지 않는다
const HEAD_ROOM = 8;       // 이름표가 앉은 머리를 가리지 않게 더 올리는 높이
const FOOT = 94;           // 캐릭터 발 높이(서서 타는 탈것)
const DIR_ART = { down: 'down', up: 'up', 'down-right': 'down-right', 'down-left': 'down-right', 'up-right': 'up-right', 'up-left': 'up-right' };
const MOUNT_GROUND = 96;   // 160x144 캔버스에서 탈것 접지선
const FRONT_HALF = 11;     // 앞에 덧그리는 폭의 절반(프레임 px)
// 마커(28.8x27) 너비에 대한 %: 캔버스 높이는 마커의 3배
const PCT = 3 * 27 / 28.8 / 144 * 100;

export const mountFrame = (moving, now) => (moving ? 'move' + (Math.floor(now / 180) % 2) : 'idle' + (Math.floor(now / 520) % 2));
export const bobOf = frame => (frame.endsWith('1') ? -(frame.startsWith('move') ? BOB.move : BOB.idle) : 0);
// 옆이나 대각선으로 달릴 때만 진행 방향으로 기운다. flip 은 왼쪽을 볼 때 참
export const tiltOf = (moving, flip, dir) => (moving && dir !== 'up' && dir !== 'down' ? (flip ? -TILT : TILT) : 0);
// 캐릭터를 옮길 거리(캔버스 px). 오른쪽을 보면 탈것과 안장 위치를 뒤집는다
export function seatOffset(mount, flip) {
  const s = SEATS[mount];
  return s ? { x: (flip ? 1 : -1) * Math.round(s.seatX * s.scale), y: Math.round(MOUNT_GROUND - s.seatY * s.scale - (s.stand ? FOOT : HIP)) } : null;
}

export function createMountView(load) {
  const art = new Map();
  function images(mount) {
    let entry = art.get(mount);
    if (!entry) {
      art.set(mount, entry = {});
      for (const frame of [...FRAMES, ...(SEATS[mount].dirs ? new Set(Object.values(DIR_ART)) : [])]) load('/mounts/' + mount + '_' + frame + '.png').then(img => { entry[frame] = img; }, () => {});
    }
    return FRAMES.every(f => entry[f]) ? entry : null;
  }
  function remove(marker, r) {
    if (!r.mountCanvas) return;
    r.mountCanvas.remove(); r.mountFront.remove(); r.mountCanvas = r.mountFront = r.mountKey = r.poseKey = null;
    Object.assign(r.canvas.style, { translate: '', rotate: '', left: '', clipPath: '' });
    marker.classList.remove('mounted');
    marker.style.removeProperty('--lift');
  }
  function layer(marker, r, name, before, view) {
    const c = marker.ownerDocument.createElement('canvas');
    c.className = name; c.width = view.w; c.height = view.h;
    c.setAttribute('aria-hidden', 'true');
    marker.insertBefore(c, before);
    return c;
  }
  function shadow(g, x, y, rx, ry, alpha) {
    g.fillStyle = 'rgba(20,14,28,' + alpha + ')';
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
  }
  // 뒤: 바닥 그림자 → 탈것 → 안장 그림자. 앞: 안장선 아래의 탈것 일부
  function paint(r, img, mount, flip, view) {
    const s = SEATS[mount], at = seatOffset(mount, flip), cx = view.w / 2;
    const seatRow = MOUNT_GROUND - s.seatY * s.scale;
    const place = g => { g.save(); g.translate(cx, MOUNT_GROUND); g.scale(flip ? s.scale : -s.scale, s.scale); };
    const back = r.mountCanvas.getContext('2d'), front = r.mountFront.getContext('2d');
    for (const g of [back, front]) { g.imageSmoothingEnabled = false; g.clearRect(0, 0, view.w, view.h); }
    shadow(back, cx, MOUNT_GROUND - 1, 24 * s.scale, 4, .22);
    place(back); back.drawImage(img, -FRAME.w / 2, -FRAME.ground); back.restore();
    if (!s.stand) shadow(back, cx + at.x, seatRow + 1, 9, 3, .3);
    const sy = Math.round(FRAME.ground - s.seatY + s.front), half = s.stand ? FRAME.w / 2 : FRONT_HALF, sx = FRAME.w / 2 + s.seatX - half;
    place(front); front.drawImage(img, sx, sy, half * 2, FRAME.h - sy, sx - FRAME.w / 2, sy - FRAME.ground, half * 2, FRAME.h - sy); front.restore();
  }
  return {
    remove,
    // mount: 지금 타고 있는 탈것 id 또는 null(내려 있음). r.canvas 가 캐릭터 캔버스
    draw(marker, r, mount, { moving, flip, dir, still = false, now, view }) {
      const set = mount && SEATS[mount] ? images(mount) : null;
      if (!set) { remove(marker, r); return false; }
      if (!r.mountCanvas?.isConnected) {
        r.mountCanvas = layer(marker, r, 'mount', r.canvas, view);
        r.mountFront = layer(marker, r, 'mount front', r.canvas.nextSibling, view);
        marker.classList.add('mounted');
        r.mountKey = r.poseKey = null;
      }
      const frame = mountFrame(moving, now), facing = SEATS[mount].dirs && set[DIR_ART[dir]] ? DIR_ART[dir] : null, key = mount + (facing ?? frame) + flip;
      if (r.mountKey !== key) { r.mountKey = key; paint(r, set[facing ?? frame], mount, flip, view); }
      const bob = still ? 0 : bobOf(frame), tilt = still ? 0 : tiltOf(moving, flip, dir);
      const pose = mount + flip + bob + tilt;
      if (r.poseKey !== pose) {
        r.poseKey = pose;
        const at = seatOffset(mount, flip);
        for (const c of [r.mountCanvas, r.canvas, r.mountFront]) c.style.rotate = tilt + 'deg';
        for (const c of [r.mountCanvas, r.mountFront]) c.style.translate = `0 ${bob / view.h * 100}%`;
        // 좌우는 left 로 옮긴다. translate 에 넣으면 방향을 바꿀 때 캐릭터만 미끄러진다
        r.canvas.style.left = `calc(50% + ${(at.x * PCT).toFixed(1)}%)`;
        r.canvas.style.translate = `0 ${(at.y + bob) / view.h * 100}%`;
        r.canvas.style.clipPath = SEATS[mount].stand ? '' : `inset(0 0 ${((view.h - LEG_CUT) / view.h * 100).toFixed(1)}% 0)`;
        marker.style.setProperty('--lift', ((HEAD_ROOM - at.y) * PCT).toFixed(1) + '%');
      }
      return true;
    },
  };
}

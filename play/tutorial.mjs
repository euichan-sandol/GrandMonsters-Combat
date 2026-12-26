// 첫 튜토리얼: 눌러야 할 곳만 밝게 남기고 화살표로 가리킨다. 실제 행동이 확인되면 다음 단계.
// target: 화면 버튼(선택자). world: 마을의 월드 좌표(%) — 게시판과 사냥터 동쪽 관문.
export const TUTORIAL_STEPS = [
  { id: 'move', target: '#joy', label: '이동', keyLabel: '이동 WASD' },
  { id: 'attack', target: '#attack', label: '공격' },
  { id: 'skill', target: '#skill', label: 'Q 스킬' },
  { id: 'dash', target: '#dash', label: '회피' },
  { id: 'board', world: { x: 158 / 4.8, y: 166 / 2.7 }, size: 46, label: '게시판' },
  { id: 'field', world: { x: 468 / 4.8, y: 151 / 2.7 }, size: 46, label: '사냥터로!' },
];
export const MOVE_GOAL = 40;   // 월드 px

// 화면과 무관한 진행 상태. update 에는 내 캐릭터의 {zone, x, y, act, dash, boardOpen} 를 넣는다.
export function createTutorial({ onStep = () => {}, onDone = () => {} } = {}) {
  let index = 0, base = null, done = false;
  const passed = {
    move: s => s.zone === base.zone && Math.hypot(s.x - base.x, s.y - base.y) >= MOVE_GOAL,
    attack: s => s.act?.type === 'attack' && s.act.seq > base.act,
    skill: s => s.act?.type === 'skill' && s.act.seq > base.act,
    dash: s => (s.dash?.seq ?? 0) > base.dash,
    board: s => Boolean(s.boardOpen),
    field: s => s.zone === 'field',
  };
  const mark = s => ({ zone: s.zone, x: s.x, y: s.y, act: s.act?.seq ?? 0, dash: s.dash?.seq ?? 0 });
  const finish = skipped => { if (done) return; done = true; onDone({ skipped }); };
  return {
    get step() { return done ? null : TUTORIAL_STEPS[index]; },
    get done() { return done; },
    update(s) {
      if (done) return;
      base ??= mark(s);
      if (!passed[TUTORIAL_STEPS[index].id](s)) return;
      base = mark(s);
      if (++index >= TUTORIAL_STEPS.length) finish(false);
      else onStep(TUTORIAL_STEPS[index]);
    },
    skip() { finish(true); },
  };
}

// 밝게 남길 영역(화면 px). 화면 밖의 월드 목표는 가장자리에 붙이고 그쪽을 가리킨다.
export function spotOf(step, { rectOf, worldRect, width, height }) {
  if (step.world) {
    if (!worldRect) return null;
    const x = worldRect.left + step.world.x / 100 * worldRect.width, y = worldRect.top + step.world.y / 100 * worldRect.height;
    const size = step.size * worldRect.width / 480;
    const edge = 44, cx = Math.min(width - edge, Math.max(edge, x)), cy = Math.min(height - edge, Math.max(edge, y));
    const off = x < 0 || x > width || y < 0 || y > height;
    return { x: cx - size / 2, y: cy - size / 2, w: size, h: size, round: true, off, angle: off ? Math.atan2(y - cy || y - height / 2, x - cx || x - width / 2) : Math.PI / 2 };
  }
  const r = rectOf(step.target);
  if (!r || !r.width) return step.id === 'move' ? { x: 24, y: height - 134, w: 110, h: 110, round: true, off: false, angle: Math.PI / 2 } : null;
  const pad = 7;
  return { x: r.left - pad, y: r.top - pad, w: r.width + pad * 2, h: r.height + pad * 2, round: Math.abs(r.width - r.height) < 12, off: false, angle: Math.PI / 2 };
}

export function createTutorialView(root, { world, onDone }) {
  const hole = root.querySelector('.hole'), pointer = root.querySelector('.pointer'), arrow = pointer.querySelector('svg'), chip = pointer.querySelector('b');
  let flow = null, frame = 0;
  const hide = on => { root.classList.toggle('away', on); };
  function track() {
    if (!flow || flow.done) return;
    frame = requestAnimationFrame(track);
    const step = flow.step;
    const inVillage = document.body.dataset.zone === 'village';
    const blocked = document.querySelector('dialog[open]') || document.body.classList.contains('summoning') || (step.world && !inVillage);
    const spot = blocked ? null : spotOf(step, { rectOf: s => document.querySelector(s)?.getBoundingClientRect(), worldRect: world.getBoundingClientRect(), width: innerWidth, height: innerHeight });
    hide(!spot);
    if (!spot) return;
    // 건너뛰기 버튼이 밝은 영역에 걸치면 아래로 비켜, 버튼을 가리키는 것처럼 보이지 않게
    const skip = root.querySelector('[data-skip]');
    skip.style.top = '';
    const k = skip.getBoundingClientRect();
    if (k.right > spot.x && k.left < spot.x + spot.w && k.bottom > spot.y - 50 && k.top < spot.y + spot.h) skip.style.top = spot.y + spot.h + 12 + 'px';
    Object.assign(hole.style, { left: spot.x + 'px', top: spot.y + 'px', width: spot.w + 'px', height: spot.h + 'px', borderRadius: spot.round ? '50%' : '16px' });
    chip.textContent = step.keyLabel && matchMedia('(pointer:fine)').matches ? step.keyLabel : step.label;
    // 화살표는 목표를 향한다. 보통은 위에서 아래로, 위쪽 여백이 없으면 아래에서 위로.
    const angle = !spot.off && spot.y < 70 ? -Math.PI / 2 : spot.angle;
    const cx = spot.x + spot.w / 2, cy = spot.y + spot.h / 2, reach = Math.max(spot.w, spot.h) / 2 + 26;
    pointer.style.left = cx - Math.cos(angle) * reach + 'px';
    pointer.style.top = cy - Math.sin(angle) * reach + 'px';
    arrow.style.rotate = angle - Math.PI / 2 + 'rad';
    pointer.style.setProperty('--bx', Math.cos(angle) * 8 + 'px');
    pointer.style.setProperty('--by', Math.sin(angle) * 8 + 'px');
    chip.style.translate = '-50% ' + (angle < 0 ? '22px' : '-46px');
    // 화면 끝에서 글자가 잘리지 않게
    const half = chip.offsetWidth / 2, left = parseFloat(pointer.style.left);
    chip.style.marginLeft = Math.max(0, half + 4 - left) - Math.max(0, left + half + 4 - innerWidth) + 'px';
  }
  function stop() { flow = null; cancelAnimationFrame(frame); root.hidden = true; }
  root.querySelector('[data-skip]').addEventListener('click', () => flow?.skip());
  return {
    get active() { return Boolean(flow); },
    get stepId() { return flow?.step?.id ?? null; },
    start() {
      stop();
      flow = createTutorial({ onDone: result => { stop(); onDone(result); } });
      root.hidden = false;
      track();
    },
    update(snapshot) { flow?.update(snapshot); },
    stop,
  };
}

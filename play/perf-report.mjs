// [성능/버그 제보]에 실을 값 모으기: 최근 프레임 시간과 최근 에러. 평소에는 배열에 숫자만 넣는다.
export function createSampler({ size = 600, gapMs = 1000, errors = 3 } = {}) {
  const frames = [], logged = [];
  let last = null;
  return {
    frame(t) {
      // 탭을 숨겼다 돌아온 긴 공백은 프레임이 아니다
      if (last !== null && t > last && t - last < gapMs) { frames.push(t - last); if (frames.length > size) frames.shift(); }
      last = t;
    },
    error(message) {
      // 주소의 ? 뒤(토큰 등)는 남기지 않는다
      const clean = String(message ?? '').replace(/\?[^\s:)]*/g, '').slice(0, 160);
      if (clean) { logged.push(clean); if (logged.length > errors) logged.shift(); }
    },
    summary() {
      const ms = frames.length ? frames.reduce((a, b) => a + b, 0) / frames.length : 0;
      return { fps: ms ? Math.round(1000 / ms * 10) / 10 : 0, ms: Math.round(ms * 10) / 10, worst: frames.length ? Math.round(Math.max(...frames)) : 0, errors: [...logged] };
    },
  };
}
export function startSampler(win = window) {
  const sampler = createSampler();
  win.addEventListener('error', e => sampler.error(e.message + (e.filename ? ' @' + e.filename.split('/').pop() + ':' + e.lineno : '')));
  win.addEventListener('unhandledrejection', e => sampler.error('promise: ' + (e.reason?.message ?? e.reason)));
  const loop = t => { sampler.frame(t); win.requestAnimationFrame(loop); };
  win.requestAnimationFrame(loop);
  return sampler;
}

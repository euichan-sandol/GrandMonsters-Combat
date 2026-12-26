// 프레임 예산 계측기. 주소 끝에 ?perf=1 을 붙였을 때만 켜진다(평소에는 불러오지 않는다).
export const BUDGET_MS = 16.7;
const CALLS = ['drawImage', 'fillText', 'strokeText', 'save', 'restore'];

export function createMeter(proto) {
  const now = Object.fromEntries(CALLS.map(k => [k, 0])), sum = { ...now };
  let frames = 0, total = 0, max = 0, slow = 0, last = null;
  for (const name of CALLS) {
    const original = proto[name];
    proto[name] = function (...args) { now[name]++; return original.apply(this, args); };
  }
  return {
    // rAF 마다 한 번. 직전 프레임부터 쌓인 호출 수를 더한다.
    frame(t) {
      if (last !== null) {
        const ms = t - last;
        frames++; total += ms; if (ms > max) max = ms; if (ms > BUDGET_MS * 2) slow++;
        for (const k of CALLS) sum[k] += now[k];
      }
      last = t;
      for (const k of CALLS) now[k] = 0;
    },
    reset() { frames = total = max = slow = 0; last = null; for (const k of CALLS) sum[k] = now[k] = 0; },
    report() {
      const per = v => frames ? +(v / frames).toFixed(2) : 0;
      return { frames, avgMs: per(total), maxMs: +max.toFixed(1), slow, ...Object.fromEntries(CALLS.map(k => [k, per(sum[k])])) };
    },
  };
}

export function startMeter(win = window) {
  const meter = createMeter(win.CanvasRenderingContext2D.prototype);
  const box = win.document.createElement('pre');
  box.style.cssText = 'position:fixed;left:50%;bottom:4px;translate:-50% 0;z-index:9999;margin:0;padding:3px 8px;background:#000c;color:#7f7;font:11px/14px monospace;pointer-events:none';
  win.document.body.append(box);
  let shownAt = 0;
  const loop = t => {
    meter.frame(t);
    if (t - shownAt > 1000) {   // 1초마다 표시하고 새로 센다
      const r = meter.report();
      if (shownAt) box.textContent = `평균 ${r.avgMs}ms 최대 ${r.maxMs}ms 느린 프레임 ${r.slow}/${r.frames}\ndrawImage ${r.drawImage} 글자 ${r.fillText + r.strokeText} save ${r.save} restore ${r.restore}`;
      shownAt = t;
      if (!win.__perfHold) meter.reset();
    }
    win.requestAnimationFrame(loop);
  };
  win.requestAnimationFrame(loop);
  win.__perf = meter;
  return meter;
}

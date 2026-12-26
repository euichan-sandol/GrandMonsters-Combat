// 보스의 프레임 선택과 스쿼시·떨림 계산(순수 함수). 그리기는 boss-view.mjs, 검사는 boss-juice.test.mjs.
// 거리 px(480x270), 시간 ms. 반환: { frame:[행, 칸], sx, sy, ox, oy }  sx·sy 는 발밑 기준 배율.
export const BREATH_MS = 1300;
export const STEP_MS = 280;          // 발 한 번 딛는 시간
export const FLASH_MS = 100;
export const JELLY_MS = 320;

const still = frame => ({ frame, sx: 1, sy: 1, ox: 0, oy: 0 });

// 돌진 준비 중 뒷발 긁기: 330ms 마다 0→1→0, 세 번
export const SCRAPE_MS = 330;
export const scrape = t => t >= 0 && t < SCRAPE_MS * 3 ? Math.sin(Math.PI * (t % SCRAPE_MS) / SCRAPE_MS) : 0;

export function pose(state, t, { plan = null, duration = 0, calm = false } = {}) {
  t = Math.max(0, t);
  const pick = (row, n, ms) => [row, Math.floor(t / ms) % n];
  if (state === 'walk') {
    const p = still(pick('walk', 4, STEP_MS / 2));
    if (calm) return p;
    const lift = Math.abs(Math.sin(Math.PI * t / STEP_MS));   // 0 = 발 디딤
    return { ...p, sy: 0.95 + 0.08 * lift, sx: 1.05 - 0.08 * lift, oy: -4 * lift };
  }
  if (state === 'charge_windup') {
    const p = still(['charge', Math.floor(t / 160) % 2]);
    if (calm) return p;
    const s = scrape(t);                                  // 뒷발 긁기 세 번: 긁을 때마다 몸이 눌린다
    return { ...p, ox: Math.sin(t / 14) * 1.6, sx: 1 + 0.05 * s, sy: 1 - 0.07 * s };
  }
  if (state === 'charge') return still(['charge', 2]);
  if (state === 'groggy') return still(t < 260 ? ['charge', 3] : ['down', 1]);
  if (state === 'roar') {
    // 힘 모으기: 웅크렸다가 몸을 부풀리며 부들부들
    const p = still(['charge', Math.floor(t / 120) % 2]);
    if (calm) return p;
    const k = Math.min(1, t / 450);
    return { ...p, sx: 1.12 - 0.2 * k + 0.16 * k * k, sy: 0.86 + 0.3 * k, ox: Math.sin(t / 12) * 2.4 };
  }
  if (state === 'flop_windup' || state === 'leap_windup') {
    const crouch = plan?.crouchMs ?? 500;
    if (t < crouch) {
      if (calm) return still(['flop', 0]);
      const k = t / crouch;
      if (state === 'leap_windup') {                      // 엉덩이를 씰룩인다
        const d = Math.sin(Math.PI / 2 * k);
        return { ...still(['flop', 0]), sx: 1 + 0.15 * d + 0.05 * Math.sin(t / 30), sy: 1 - 0.18 * d, ox: Math.sin(t / 30) * 3 };
      }
      if (k < 0.4) { const up = Math.sin(Math.PI / 2 * k / 0.4); return { ...still(['flop', 0]), sx: 1 - 0.05 * up, sy: 1 + 0.08 * up }; }   // 부풀었다가
      const down = Math.sin(Math.PI / 2 * (k - 0.4) / 0.6);
      return { ...still(['flop', 0]), sx: 0.95 + 0.2 * down, sy: 1.08 - 0.26 * down };      // 웅크린다
    }
    // 도약: 착지점까지 포물선. ox·oy 는 출발점에서의 이동량.
    const k = Math.min(1, (t - crouch) / Math.max(1, duration - crouch));
    const dx = plan ? plan.toX - plan.fromX : 0, dy = plan ? plan.toY - plan.fromY : 0;
    return { ...still(['flop', 1]), ox: dx * k, oy: dy * k - Math.sin(Math.PI * k) * 60 };
  }
  if (state === 'flop_impact' || state === 'leap_impact') {
    const k = calm ? 0 : Math.max(0, 1 - t / 300);
    return { ...still(['flop', 2]), sx: 1 + 0.22 * k, sy: 1 - 0.26 * k };
  }
  if (state === 'spikes_windup') {
    const p = still(['charge', Math.floor(t / 110) % 2]);
    return calm ? p : { ...p, sx: 1.08, sy: 0.9, ox: Math.sin(t / 12) * 1.8 };
  }
  if (state === 'spikes_impact') return calm ? still(['flop', 2]) : { ...still(['flop', 2]), sx: 1.1, sy: 0.9 };
  if (state === 'recover') return still(['flop', 3]);
  if (state === 'dead') return still(['down', t < 500 ? 2 : 3]);
  // idle: 숨쉬기 ±2.5%
  const p = still(pick('idle', 4, 325));
  if (calm) return p;
  const b = 0.025 * Math.sin(2 * Math.PI * t / BREATH_MS);
  return { ...p, sx: 1 - b, sy: 1 + b };
}

// 피격 반동(젤리) 배율. since 는 맞은 뒤 지난 시간.
export function jelly(since, calm = false) {
  if (calm || since < 0 || since >= JELLY_MS) return { sx: 1, sy: 1 };
  const k = 0.14 * Math.exp(-since / 90) * Math.cos(since / 28);
  return { sx: 1 + k, sy: 1 - k };
}
// 그로기: 머리 위를 도는 별. 돌진 예고: 마지막 ALERT 구간은 진하게 깜빡인다.
export const STARS = { count: 3, rx: 24, ry: 8, periodMs: 900 };
export const CHARGE_ALERT_MS = 500;
export function stars(t, calm = false) {
  return Array.from({ length: STARS.count }, (_, i) => {
    const a = (calm ? 0 : t / STARS.periodMs * Math.PI * 2) + i / STARS.count * Math.PI * 2;
    return { x: Math.cos(a) * STARS.rx, y: Math.sin(a) * STARS.ry };
  });
}
// 0 = 평소, 1 = 경고 밝음, 2 = 경고 어두움(깜빡임)
export function chargeAlert(t, duration, calm = false) {
  if (t < duration - CHARGE_ALERT_MS) return 0;
  return calm || Math.floor(t / 100) % 2 === 0 ? 1 : 2;
}
// 보스는 넉백 면역: 맞으면 제자리에서 아주 살짝 떤다(px).
export const tremble = (since, calm = false) => calm || since < 0 || since >= FLASH_MS ? 0 : Math.sin(since / 9) * 1.2;
export const flashing = since => since >= 0 && since < FLASH_MS;

// 상태가 바뀔 때의 화면 흔들림 세기(px). 0 이면 흔들지 않는다.
export function shakeFor(state, calm = false) {
  if (calm) return 0;
  if (state === 'roar' || state === 'leap_impact') return 6;
  if (state === 'spikes_impact') return 4;
  return state === 'flop_impact' || state === 'groggy' ? 4 : state === 'charge' ? 3 : 0;
}

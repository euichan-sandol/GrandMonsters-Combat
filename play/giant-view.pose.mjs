// 상태 → 프레임 이름. 걷기는 방향과 상관없이 2행만 쓰고 좌우는 flip 으로 뒤집는다
export function giantPose(state, t, duration = 1) {
  const k = Math.min(1, t / Math.max(1, duration));
  if (state === 'walk') return 'walk_' + (Math.floor(t / 190) % 4);
  if (state === 'charge_windup') return 'charge_0';
  if (state === 'charge') return Math.floor(t / 110) % 2 ? 'charge_1' : 'charge_2';
  if (state === 'charge_impact') return 'charge_3';
  if (state === 'groggy') return 'down_1';
  if (state === 'slam_windup') return k < 0.55 ? 'slam_0' : 'slam_1';
  if (state === 'slam_impact') return k < 0.45 ? 'slam_2' : 'slam_3';
  if (state === 'prison_windup') return k < 0.6 ? 'slam_0' : 'idle_2';
  if (state === 'blizzard_windup' || state === 'blizzard') return 'idle_1';
  if (state === 'dead') return t < 350 ? 'down_2' : 'down_3';
  return 'idle_' + (Math.floor(t / 300) % 4 === 1 ? 2 : [0, 0, 2, 3][Math.floor(t / 300) % 4]);
}

// 전투 밸런스 한곳 모음. 값을 바꾼 뒤에는 서버를 다시 시작한다.
// 거리는 480x270 논리 픽셀, 시간은 ms, 투사체 속도는 px/ms.

export const ATTACK_INTERVAL_MS = 450;          // 평타·스킬 공통 최소 간격

export const SPECIES = {
  human: {
    species: 0, style: 'melee', baseAttack: 10,
    range: 75, halfAngle: 65,
    skill: { multiplier: 2, cooldownMs: 3000 },
  },
  elf: {
    species: 10, style: 'bow', baseAttack: 10,
    range: 150, projectileSpeed: 0.36,
    skill: { multiplier: 1, cooldownMs: 3000, range: 150, spread: [-18, 0, 18] },  // multiplier 는 화살 1발당
    weapon: { attack: 2 },
  },
  skeleton: {
    species: 4, style: 'staff', baseAttack: 10,
    range: 130, projectileSpeed: 0.24,
    skill: { multiplier: 2, cooldownMs: 3000, range: 95, blastRadius: 42 },
    weapon: { attack: 2 },
  },
};
// 기타 종족은 인간 수치를 쓴다.
export const statsFor = species => Object.values(SPECIES).find(s => s.species === species) ?? SPECIES.human;

export const MONSTER = {
  hp: 30,
  respawnMs: 10000,
  hitRadius: 13,
  spawns: [[27, 35], [40, 29], [63, 42], [73, 65], [45, 60]],   // 화면 %
  // 추적·복귀 (거리 px, 속도 px/ms. 플레이어는 가로 0.036, 세로 0.02)
  aggroRange: 72,          // 이 안에 들어오면 쫓아온다
  deaggroRange: 120,       // 이보다 멀어지면 포기
  leashRange: 160,         // 스폰에서 이보다 멀어지면 돌아간다
  provokeMs: 5000,         // 맞으면 이 시간 동안은 멀리 있어도 때린 사람을 쫓는다
  speed: 0.014,
  stopRange: 18,           // 이만큼 붙으면 멈추고 때린다
  targetTimeoutMs: 3000,   // 이 시간 넘게 응답 없는 접속자는 노리지 않는다
  // 몬스터의 반격
  attack: { enabled: true, damage: 6, range: 24, intervalMs: 1500 },
};

export const PLAYER = {
  hp: 100,
  hpPerLevel: 10,
  respawnMs: 5000,
  respawnAt: { x: 50, y: 89 },                  // 초원 입구(%)
};

export const PROGRESSION = {
  killXp: 12,
  attackPerLevel: 1,
  needFor: level => 50 * level + 50,            // 레벨 L → L+1 필요 경험치
};

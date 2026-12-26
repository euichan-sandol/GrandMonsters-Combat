// 타격 지점에 어떤 도트 이펙트를 띄울지(화면 전용). 판정·피해와는 무관하다.
export const BLADE = /sword|training-weapon|weapon_/;
// kind: 리그 종류, feel: attack|heavy|skill|finish
export function pickVfx({ kind = '', feel, ranged, ult, zone }) {
  if (ult) return { name: 'vfx_lightning', scale: 0.75 };
  const strong = feel === 'skill' || feel === 'finish', scale = strong ? 0.52 : 0.3;
  if (zone === 'volcano' && strong) return { name: 'vfx_fire', scale };
  if (kind.startsWith('dragon_kin')) return { name: 'vfx_fire', scale };
  if (kind === 'goblin') return strong ? { name: 'vfx_fire', scale } : null;
  if (kind === 'human') return strong ? { name: 'vfx_slash', scale: 0.55 } : null;
  if (kind === 'skeleton' || kind === 'slime_nun') {
    if (feel === 'finish') return { name: 'vfx_lightning', scale };
    if (kind === 'skeleton' && feel === 'skill' && ranged) return { name: 'vfx_fire', scale };   // 폭발 마법
    return ranged || strong ? { name: 'vfx_water', scale } : null;
  }
  return null;
}
// 화면 흔들림 단계: 평타 attack(1px) · 스킬·치명타 skill·crit(3px) · 궁극기·브레스 big(6px)
export function shakeTier({ kind = '', feel, crit, ult }) {
  if (ult || kind === 'dragon_kin_dragon' && (feel === 'skill' || feel === 'finish')) return 'big';
  if (crit) return 'crit';
  return feel === 'skill' || feel === 'finish' ? feel : 'attack';
}

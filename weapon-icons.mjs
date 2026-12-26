// 서버 시작 때 무기 그림이 빠진 곳을 로그로 알려 준다. 빠져도 화면은 무기군 그림·엠블럼으로 채운다.
import { existsSync } from 'node:fs';
import { CATALOG } from './equipment.mjs';
import { SKINS, GEAR_ICONS, WEAPON_SHEETS, WEAPON_GROUPS, ABYSS_ICON, BASIC_ICONS, iconChain } from './weapon-skins.mjs';

const root = new URL('.', import.meta.url);
const exists = path => existsSync(new URL(path, root));
export function iconFile(id) {
  if (SKINS[id]?.dir === 'bard') return 'assets/elf-bard-v2.3/icons/' + id + '.png';
  if (GEAR_ICONS.includes(id) || SKINS[id]?.dir) return 'assets/crafted-v1/' + id + '.png';
  if (BASIC_ICONS.includes(id)) return 'assets/top5-v1/weapons/' + id + '.png';
  return 'assets/weapons-t2t3/' + id + '.png';
}
export function weaponIconReport(catalog = CATALOG, has = exists) {
  const missing = [];
  for (const item of Object.values(catalog)) {
    if (item.affix || (item.slot !== 'mainhand' && item.slot !== 'offhand')) continue;
    const first = iconChain(item.id, { art: item.art })[0];
    const file = Object.hasOwn(ABYSS_ICON, item.id) ? 'assets/abyssal-weapons-v1/' + ABYSS_ICON[item.id] + '.png' : first.step === 'item' && first.type === 'png' ? iconFile([item.id, item.art].find(n => n && (SKINS[n] || GEAR_ICONS.includes(n) || BASIC_ICONS.includes(n)))) : null;
    if (first.step !== 'item' || (file && !has(file))) missing.push({ id: item.id, name: item.name, file });
  }
  return { missing, sheets: WEAPON_SHEETS.filter(path => !has(path)), groups: Object.keys(WEAPON_GROUPS) };
}
export function logWeaponIcons(log = console.log) {
  const { missing, sheets } = weaponIconReport();
  log('[아이콘] 전용 그림이 없는 무기·방패 ' + missing.length + '종' + (missing.length ? ': ' + missing.map(m => m.id + (m.file ? '(' + m.file + ')' : '')).join(', ') + ' → 무기군 기본 그림으로 표시' : ''));
  if (sheets.length) log('[아이콘] 없는 원본 시트: ' + sheets.join(', '));
}

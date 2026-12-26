// 직업별 핵심 특성: 선택은 SQLite 에 남는다. 바꾸기는 마을에서만.
import { TRAITS } from './balance.mjs';

const BY_ID = Object.fromEntries(Object.values(TRAITS).flat().map(t => [t.id, t]));
export const TRAIT_ZONES = ['village', 'inn'];

export function createTraits(db) {
  db.exec('CREATE TABLE IF NOT EXISTS character_trait (character_id TEXT PRIMARY KEY, trait TEXT NOT NULL)');
  const find = db.prepare('SELECT trait FROM character_trait WHERE character_id=?');
  const put = db.prepare('INSERT INTO character_trait (character_id,trait) VALUES (?,?) ON CONFLICT(character_id) DO UPDATE SET trait=excluded.trait');
  const cache = new Map();   // 이 모듈만 쓰는 표라 캐시해도 안전하다
  const active = id => { if (!cache.has(id)) cache.set(id, find.get(id)?.trait ?? null); return cache.get(id); };
  const view = player => ({ options: (TRAITS[player.species] ?? []).map(({ id, name, text }) => ({ id, name, text })), active: active(player.id), canChange: TRAIT_ZONES.includes(player.zone) });
  return {
    active, view,
    value: (id, key) => BY_ID[active(id)]?.[key] ?? 0,
    choose(player, trait) {
      const fail = reason => ({ ok: false, reason, ...view(player) });
      if (!(TRAITS[player.species] ?? []).some(t => t.id === trait)) return fail('invalid');
      if (!TRAIT_ZONES.includes(player.zone)) return fail('far');
      put.run(player.id, trait); cache.set(player.id, trait);
      return { ok: true, ...view(player) };
    },
  };
}

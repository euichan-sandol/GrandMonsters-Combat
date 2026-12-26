// 이펙트 변형 무기: 소유와 켬/끔. 캐릭터 DB 안이라 6시간 백업·이어하기 코드에 함께 들어간다.
import { VARIANTS } from './balance.mjs';
import { STORAGE_TABLE } from './equipment.mjs';

// 직업마다 한 종류
export const variantFor = species => Object.keys(VARIANTS).find(id => VARIANTS[id].species === species) ?? null;

export function createVariants(db) {
  db.exec('CREATE TABLE IF NOT EXISTS weapon_variants (character_id TEXT NOT NULL, variant TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (character_id,variant))');
  const give = db.prepare('INSERT OR IGNORE INTO weapon_variants (character_id,variant) VALUES (?,?)');
  const find = db.prepare('SELECT enabled FROM weapon_variants WHERE character_id=? AND variant=?');
  const put = db.prepare('UPDATE weapon_variants SET enabled=? WHERE character_id=? AND variant=?');
  db.exec(STORAGE_TABLE);
  const kept = db.prepare("SELECT 1 FROM inn_storage WHERE character_id=? AND kind='variant' AND item_id=?");
  const api = {
    owns: (id, variant) => Boolean(find.get(id, variant)),
    grant: (id, variant) => !kept.get(id, variant) && give.run(id, variant).changes === 1,
    // 지금 적용 중인 변형 id (없거나 껐으면 null)
    active(id, species) {
      const variant = variantFor(species);
      return variant && find.get(id, variant)?.enabled ? variant : null;
    },
    setOn(id, species, on) {
      const variant = variantFor(species);
      if (!variant || !api.owns(id, variant)) return { ok: false, reason: 'owner' };
      put.run(on ? 1 : 0, id, variant);
      return { ok: true };
    },
    // 장비창 표시용
    view(id, species) {
      const variant = variantFor(species);
      if (!variant) return null;
      const { name, bossName } = VARIANTS[variant], row = find.get(id, variant);
      return { id: variant, name, bossName, owned: Boolean(row), on: Boolean(row?.enabled), ...(kept.get(id, variant) && { stored: true }) };
    },
  };
  return api;
}

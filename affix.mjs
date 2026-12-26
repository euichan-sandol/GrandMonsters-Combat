// 희귀 랜덤 옵션 장비. 굴림은 서버에서만 하고, 한 점마다 개별 인스턴스로 SQLite 에 남긴다.
// 인스턴스는 CATALOG 에 등록하므로 장착·강화·창고·정리는 기존 장비 규칙을 그대로 쓴다.
import { randomUUID } from 'node:crypto';
import { transaction } from './db-guard.mjs';
import { AFFIX, baseOf } from './balance.mjs';
import { CATALOG, STARTER_ITEMS, statsOfItem, statText, artOf } from './equipment.mjs';
import { SKINS } from './weapon-skins.mjs';
import { styleOf } from './combat.mjs';

// 이 직업이 주울 수 있는 바탕 장비(상점 고정 장비 중에서)
export function basesFor(species, tier) {
  const style = styleOf(species), mine = style === 'melee' ? undefined : style;
  return Object.values(CATALOG).filter(c => c.price && !c.affix && !STARTER_ITEMS.includes(c.id) && (c.tier ?? 1) === tier &&
    ((c.slot === 'mainhand' && c.style === mine) || ['head', 'body', 'boots'].includes(c.slot)));
}

export function createAffix(db, { equipment, random = Math.random }) {
  db.exec('CREATE TABLE IF NOT EXISTS affix_items (item_id TEXT PRIMARY KEY, base_id TEXT NOT NULL, prefix TEXT NOT NULL, attack INTEGER NOT NULL, hp INTEGER NOT NULL, crit REAL NOT NULL, created_at INTEGER NOT NULL)');
  const insert = db.prepare('INSERT INTO affix_items (item_id,base_id,prefix,attack,hp,crit,created_at) VALUES (?,?,?,?,?,?,?)');
  const int = (min, max) => min + Math.floor(random() * (max - min + 1));

  function register(row) {
    const base = CATALOG[row.base_id];
    if (!base) return null;
    const bonus = [row.attack && '공격력 +' + row.attack, row.hp && '최대 체력 +' + row.hp, row.crit && '치명타 +' + Math.round(row.crit * 100) + '%'].filter(Boolean).join(' · ');
    const item = {
      ...base, id: row.item_id, affix: { base: base.id, attack: row.attack, hp: row.hp, crit: row.crit },
      name: '[' + row.prefix + '] ' + base.name, art: artOf(base.id),
      attack: (base.attack ?? 0) + row.attack, hp: (base.hp ?? 0) + row.hp, crit: (base.crit ?? 0) + row.crit,
      // 강화 누적치는 바탕 장비의 것을 그대로 쓴다
      rarity: row.crit > 0 ? 'legend' : 'rare', price: undefined,
    };
    item.trait = '추가 옵션: ' + bonus;
    item.description = '[희귀 옵션] ' + statText(statsOfItem(item)) + ' (추가 ' + bonus + ')';
    return CATALOG[item.id] = item;
  }
  db.prepare('SELECT * FROM affix_items').all().forEach(register);

  // chance 를 통과하면 한 점을 만들어 지급한다. tier: 바탕 장비 단계
  function roll(characterId, { species, tier, zone, chance }) {
    if (!(random() < chance)) return null;
    const bases = basesFor(species, tier);
    if (!bases.length) return null;
    const base = bases[Math.floor(random() * bases.length)], weapon = base.slot === 'mainhand', range = weapon ? AFFIX.weapon : AFFIX.armor;
    const row = {
      item_id: 'aff.' + base.id + '.' + randomUUID().slice(0, 12), base_id: base.id, prefix: AFFIX.prefix[zone] ?? AFFIX.prefix.other,
      attack: weapon ? int(...range.attack) : 0, hp: weapon ? 0 : int(...range.hp),
      crit: random() < AFFIX.critChance ? int(...range.crit) / 100 : 0, created_at: Date.now(),
    };
    equipment.ensure(characterId);
    const item = transaction(db, () => {
      insert.run(row.item_id, row.base_id, row.prefix, row.attack, row.hp, row.crit, row.created_at);
      equipment.grant(characterId, row.item_id);
      return register(row);
    });
    return { item: item.id, name: item.name, rarity: item.rarity, duplicate: false, shards: 0 };
  }
  return { roll, register };
}
// 화면에 그릴 그림: 상위 무기 스킨이 있으면 그것, 없으면 바탕 그림
export const viewArt = id => SKINS[baseOf(id)] ? baseOf(id) : artOf(id);

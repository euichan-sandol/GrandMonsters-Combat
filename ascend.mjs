// Lv.99 이후: 2차 각성(직업 패시브 2택 1)과 선택형 환생(최대 3회). 수치는 balance.mjs, 판정은 서버.
import { LEVEL_CAP, AWAKEN, REBIRTH } from './balance.mjs';

const BY_ID = Object.fromEntries(Object.values(AWAKEN.options).flat().map(o => [o.id, o]));
export const awakeningName = code => BY_ID[code]?.name ?? null;

export function createAscend(db, { rewards, stats }) {
  const columns = db.prepare('PRAGMA table_info(characters)').all().map(c => c.name);
  if (!columns.includes('awakening_type')) db.exec('ALTER TABLE characters ADD COLUMN awakening_type TEXT');
  if (!columns.includes('rebirth_count')) db.exec('ALTER TABLE characters ADD COLUMN rebirth_count INTEGER NOT NULL DEFAULT 0');
  const find = db.prepare('SELECT awakening_type AS type, rebirth_count AS count FROM characters WHERE id=?');
  const findName = db.prepare('SELECT awakening_type AS type, rebirth_count AS count FROM characters WHERE name=?');
  const putType = db.prepare('UPDATE characters SET awakening_type=? WHERE id=?');
  const addRebirth = db.prepare('UPDATE characters SET rebirth_count=rebirth_count+1 WHERE id=? AND rebirth_count<?');
  const cache = new Map();   // 두 열은 이 모듈만 쓴다
  const get = id => {
    if (!cache.has(id)) { const row = find.get(id); if (!row) return { type: null, count: 0 }; cache.set(id, { type: row.type ?? null, count: row.count ?? 0 }); }
    return cache.get(id);
  };
  const count = id => get(id).count;
  const statBonus = id => REBIRTH.statPerRebirth * count(id);
  const xpBonus = id => count(id) ? REBIRTH.xpBonus[count(id) - 1] : 0;
  // 환생 보너스·레벨 유지는 보상 계산이 물어본다
  rewards.setRebirth({ count, xpBonus });

  function view(player) {
    const { type, count: n } = get(player.id), { level, gold } = rewards.progress(player.id);
    return {
      level, gold, cap: LEVEL_CAP, here: player.zone === AWAKEN.zone,
      awakening: type, changeCost: AWAKEN.changeCost,
      options: (AWAKEN.options[player.species] ?? []).map(({ id, name, text }) => ({ id, name, text })),
      rebirth: n, max: REBIRTH.max, statPct: Math.round(REBIRTH.statPerRebirth * 100),
      xpPct: REBIRTH.xpBonus.map(v => Math.round(v * 100)),
    };
  }
  const fail = (player, reason) => ({ ok: false, reason, ...view(player) });
  // 첫 각성은 Lv.99 + 쉼터에서 무료, 그 뒤 변경은 골드를 내면 어디서나
  function choose(player, code) {
    if (!(AWAKEN.options[player.species] ?? []).some(o => o.id === code)) return fail(player, 'invalid');
    const { type } = get(player.id);
    if (type === code) return fail(player, 'same');
    if (!type) {
      if (rewards.progress(player.id).level < AWAKEN.level) return fail(player, 'level');
      if (player.zone !== AWAKEN.zone) return fail(player, 'far');
    }
    const paid = rewards.transact(() => {
      if (type && !rewards.spendGold(player.id, AWAKEN.changeCost)) return false;
      putType.run(code, player.id);
      return true;
    });
    if (!paid) return fail(player, 'gold');
    cache.delete(player.id);
    return { ok: true, ...view(player) };
  }
  function rebirth(player, confirm) {
    if (count(player.id) >= REBIRTH.max) return fail(player, 'max');
    if (rewards.progress(player.id).level < REBIRTH.level) return fail(player, 'level');
    if (player.zone !== AWAKEN.zone) return fail(player, 'far');
    if (confirm !== true) return fail(player, 'confirm');
    const done = rewards.transact(() => {
      if (addRebirth.run(player.id, REBIRTH.max).changes !== 1) return false;
      rewards.resetXp(player.id);
      stats.reset(player.id);   // 찍은 스탯과 남은 포인트도 Lv.1 상태로
      return true;
    });
    cache.delete(player.id);
    return done ? { ok: true, ...view(player) } : fail(player, 'max');
  }
  return {
    count, statBonus, xpBonus, view, choose, rebirth,
    type: id => get(id).type,
    value: (id, key) => BY_ID[get(id).type]?.[key] ?? 0,
    // 남에게 보이는 표시. 없으면 아무 필드도 싣지 않는다
    look: id => { const { type, count: n } = get(id); return { ...(n && { rb: n }), ...(type && { aw: type }) }; },
    // 명예의 전당: 지금의 각성·환생 표시를 이름으로 찾는다
    markOf: name => { const row = findName.get(name); return row && (row.type || row.count) ? { rb: row.count, aw: awakeningName(row.type) } : null; },
  };
}

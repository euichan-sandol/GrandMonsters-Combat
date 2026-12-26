// 몬스터 도감·칭호·업적. 처치 횟수와 수령 상태를 캐릭터별로 저장한다(같은 SQLite 라 보관 코드·백업에 포함).
import { DEX, TITLES, ACHIEVEMENTS, FISHING } from './balance.mjs';

const KIND = { armedGoblin: 'goblin', boss: 'kkurtan' };
const STAT = { hp: '최대 HP', mp: '최대 MP', attack: '공격력', crit: '치명타' };
export const statText = (stat, value) => STAT[stat] + ' +' + (stat === 'crit' ? Math.round(value * 100) + '%' : value);

export function createDex(db, rewards, { maxed = () => false, caught = () => false } = {}) {
  db.exec('CREATE TABLE IF NOT EXISTS dex_kills (character_id TEXT NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (character_id,kind))');
  db.exec('CREATE TABLE IF NOT EXISTS dex_marks (character_id TEXT NOT NULL, mark TEXT NOT NULL, PRIMARY KEY (character_id,mark))');   // 'flag:…', 'claim:…'
  db.exec('CREATE TABLE IF NOT EXISTS dex_title (character_id TEXT PRIMARY KEY, title TEXT NOT NULL)');
  const rows = db.prepare('SELECT kind,n FROM dex_kills WHERE character_id=?');
  const add = db.prepare('INSERT INTO dex_kills (character_id,kind,n) VALUES (?,?,1) ON CONFLICT(character_id,kind) DO UPDATE SET n=n+1');
  const marked = db.prepare('SELECT 1 FROM dex_marks WHERE character_id=? AND mark=?');
  const mark = db.prepare('INSERT OR IGNORE INTO dex_marks (character_id,mark) VALUES (?,?)');
  const worn = db.prepare('SELECT title FROM dex_title WHERE character_id=?');
  const wear = db.prepare('INSERT INTO dex_title (character_id,title) VALUES (?,?) ON CONFLICT(character_id) DO UPDATE SET title=excluded.title');
  const unwear = db.prepare('DELETE FROM dex_title WHERE character_id=?');
  const cache = new Map(), revs = new Map(), news = new Map();

  // 캐릭터별 요약(매 틱 조회하므로 바뀔 때만 다시 만든다)
  function data(id) {
    let d = cache.get(id);
    if (d) return d;
    const kills = Object.fromEntries(rows.all(id).map(r => [r.kind, r.n]));
    const bonus = { hp: 0, mp: 0, attack: 0 };
    for (const [kind, entry] of Object.entries(DEX)) for (const goal of entry.goals) if ((kills[kind] ?? 0) >= goal.need) bonus[goal.stat] += goal.value;
    if (!marked.get(id, 'flag:plus5') && maxed(id)) mark.run(id, 'flag:plus5');
    if (marked.get(id, 'flag:angler')) bonus.hp += FISHING.title.hp;   // [강태공] 영구 보너스
    // 희귀 어종별 영구 보너스(예전에 낚은 것도 낚시 기록으로 인정한다)
    for (const [fish, stats] of Object.entries(FISHING.speciesBonus)) if (marked.get(id, 'flag:fish_' + fish) || caught(id, fish))
      for (const [stat, value] of Object.entries(stats)) bonus[stat] = (bonus[stat] ?? 0) + value;
    d = { kills, bonus, plus5: Boolean(marked.get(id, 'flag:plus5')), partyboss: Boolean(marked.get(id, 'flag:partyboss')), title: worn.get(id)?.title ?? null };
    // 챌린지 칭호처럼 그 밖의 표시 조건도 읽어 둔다
    for (const { need } of TITLES) if (need.flag) d[need.flag] ??= Boolean(marked.get(id, 'flag:' + need.flag));
    cache.set(id, d);
    return d;
  }
  const have = (d, need) => need.flag ? Number(d[need.flag])
    : (need.kinds ?? Object.keys(d.kills)).reduce((sum, kind) => sum + (d.kills[kind] ?? 0), 0);
  const met = (d, need) => have(d, need) >= (need.count ?? 1);
  const open = id => TITLES.filter(t => met(data(id), t.need)).map(t => t.id);
  const ready = id => ACHIEVEMENTS.filter(a => met(data(id), a.need) && !marked.get(id, 'claim:' + a.id));

  // 값을 바꾸고, 새로 달성한 것이 있으면 알림을 남긴다
  function change(id, fn) {
    const before = { titles: open(id), bonus: { ...data(id).bonus } };
    fn();
    cache.delete(id);
    revs.set(id, (revs.get(id) ?? 0) + 1);
    const lines = [];
    for (const key of Object.keys(STAT)) { const up = (data(id).bonus[key] ?? 0) - (before.bonus[key] ?? 0); if (up > 0) lines.push('도감 달성! ' + statText(key, up)); }
    for (const title of open(id)) if (!before.titles.includes(title)) lines.push('새 칭호 [' + TITLES.find(t => t.id === title).name + ']');
    if (!lines.length) return;
    // 한 번의 처치로 잇달아 달성하면 한 줄로 합친다
    const prev = news.get(id), now = Date.now();
    if (prev && now - prev.at < 1000) lines.unshift(prev.text);
    news.set(id, { seq: now * 100 + revs.get(id) % 100, text: lines.join(' · '), at: now });
  }

  return {
    record(id, type) { const kind = KIND[type] ?? type; if (DEX[kind]) change(id, () => add.run(id, kind)); },
    flag(id, name) { if (!data(id)[name]) change(id, () => mark.run(id, 'flag:' + name)); },
    // 장비를 강화한 뒤: +5 달성 여부를 다시 본다
    refresh(id) { if (!data(id).plus5 && maxed(id)) change(id, () => mark.run(id, 'flag:plus5')); },
    bonus: id => data(id).bonus,
    count: (id, kind) => data(id).kills[kind] ?? 0,
    flagged: (id, flag) => Boolean(marked.get(id, 'flag:' + flag)),
    title(id) { const t = TITLES.find(t => t.id === data(id).title); return t ? { name: t.name, color: t.color } : null; },
    equip(id, titleId) {
      if (titleId == null) unwear.run(id);
      else if (open(id).includes(titleId)) wear.run(id, titleId);
      else return { ok: false, reason: 'locked' };
      cache.delete(id); revs.set(id, (revs.get(id) ?? 0) + 1);
      return { ok: true };
    },
    claim(id, achievementId) {
      const a = ACHIEVEMENTS.find(a => a.id === achievementId);
      if (!a) return { ok: false, reason: 'unknown' };
      if (!met(data(id), a.need)) return { ok: false, reason: 'unfinished' };
      const paid = rewards.transact(() => {
        if (mark.run(id, 'claim:' + a.id).changes !== 1) return false;
        rewards.grant({ characterId: id, xp: 0, gold: a.gold, shards: a.shards });
        return true;
      });
      if (paid) revs.set(id, (revs.get(id) ?? 0) + 1);
      return paid ? { ok: true, gold: a.gold, shards: a.shards } : { ok: false, reason: 'claimed' };
    },
    summary(id, now = Date.now()) {
      const n = news.get(id);
      return { rev: revs.get(id) ?? 0, claimable: ready(id).length, news: n && now - n.at < 6000 ? { seq: n.seq, text: n.text } : null };
    },
    view(id) {
      const d = data(id), unlocked = open(id);
      return {
        bonus: d.bonus,
        entries: Object.entries(DEX).map(([kind, e]) => ({ kind, name: e.name, boss: Boolean(e.boss), count: d.kills[kind] ?? 0,
          goals: e.goals.map(g => ({ need: g.need, done: (d.kills[kind] ?? 0) >= g.need, text: STAT[g.stat] + ' +' + g.value })) })),
        titles: TITLES.map(t => ({ id: t.id, name: t.name, color: t.color, hint: t.hint, unlocked: unlocked.includes(t.id), equipped: d.title === t.id,
          have: Math.min(have(d, t.need), t.need.count ?? 1), need: t.need.count ?? 1 })),
        achievements: ACHIEVEMENTS.map(a => ({ id: a.id, name: a.name, gold: a.gold, shards: a.shards, have: Math.min(have(d, a.need), a.need.count ?? 1), need: a.need.count ?? 1,
          state: marked.get(id, 'claim:' + a.id) ? 'claimed' : met(d, a.need) ? 'ready' : 'locked' })),
      };
    },
  };
}

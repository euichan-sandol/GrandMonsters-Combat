// 호숫가 원터치 낚시·생선 굽기·주간 낚시왕. 판정·추첨은 모두 서버에서 한다. 진행 중인 낚시만 메모리, 나머지는 SQLite.
import { FISHING, SKEWERS } from './balance.mjs';
import { statText } from './dex.mjs';
import { SHORE } from './shore-layout.mjs';
import { nearFire } from './camp.mjs';

const KST = 9 * 3600000, DAY = 86400000, WEEK = 7 * DAY;
// 한국 시간 월요일 0시에 바뀌는 주 이름(그 주 월요일 날짜)
export function weekKey(now) {
  const t = now + KST, day = Math.floor(t / DAY);
  return new Date((day - (day + 3) % 7) * DAY).toISOString().slice(0, 10);
}
export function atDock(p) {
  if (p.zone !== 'shore') return false;
  const d = SHORE.deck, m = FISHING.dock, x = p.x * 4.8, y = p.y * 2.7;
  return x >= d.x - m.left && x <= d.x + d.w + m.right && y >= d.y - m.top && y <= d.y + d.h + m.bottom;
}
const bonusText = id => Object.entries(FISHING.speciesBonus[id] ?? {}).map(([stat, value]) => statText(stat, value)).join(' · ');
const COMMON = Object.keys(FISHING.fish).filter(id => !FISHING.fish[id].rare && !FISHING.fish[id].legacy);

export function createFishing(db, { rewards, shop, flag = () => {}, say = () => {}, random = Math.random }) {
  db.exec('CREATE TABLE IF NOT EXISTS fishing_log (character_id TEXT NOT NULL, fish TEXT NOT NULL, n INTEGER NOT NULL, best_cm REAL NOT NULL, PRIMARY KEY (character_id,fish))');
  db.exec('CREATE TABLE IF NOT EXISTS fish_bag (character_id TEXT NOT NULL, fish TEXT NOT NULL, qty INTEGER NOT NULL, PRIMARY KEY (character_id,fish))');
  db.exec('CREATE TABLE IF NOT EXISTS fishing_records (id INTEGER PRIMARY KEY AUTOINCREMENT, week TEXT NOT NULL, character_id TEXT NOT NULL, name TEXT NOT NULL, fish TEXT NOT NULL, cm REAL NOT NULL, at INTEGER NOT NULL)');
  db.exec('CREATE INDEX IF NOT EXISTS fishing_records_week ON fishing_records (week, cm)');
  db.exec('CREATE TABLE IF NOT EXISTS fishing_claims (week TEXT NOT NULL, character_id TEXT NOT NULL, PRIMARY KEY (week,character_id))');
  // 어종 도감: 마릿수·최대 크기·처음 얻은 때(ms, 0 = 이전 기록에서 옮김). 보물상자는 'chest'
  db.exec('CREATE TABLE IF NOT EXISTS fishing_collection (character_id TEXT NOT NULL, fish TEXT NOT NULL, n INTEGER NOT NULL, max_cm REAL NOT NULL, first_at INTEGER NOT NULL, PRIMARY KEY (character_id,fish))');
  db.exec('INSERT OR IGNORE INTO fishing_collection (character_id,fish,n,max_cm,first_at) SELECT character_id,fish,n,best_cm,0 FROM fishing_log');
  db.exec('CREATE TABLE IF NOT EXISTS owned_rods (character_id TEXT NOT NULL, rod TEXT NOT NULL, bought_at INTEGER NOT NULL, PRIMARY KEY (character_id,rod))');
  db.exec('CREATE TABLE IF NOT EXISTS equipped_rod (character_id TEXT PRIMARY KEY, rod TEXT NOT NULL)');
  const rodOwned = db.prepare('SELECT 1 FROM owned_rods WHERE character_id=? AND rod=?');
  const rodBuy = db.prepare('INSERT INTO owned_rods (character_id,rod,bought_at) VALUES (?,?,?)');
  const rodWear = db.prepare('INSERT INTO equipped_rod (character_id,rod) VALUES (?,?) ON CONFLICT(character_id) DO UPDATE SET rod=excluded.rod');
  const rodWorn = db.prepare('SELECT rod FROM equipped_rod WHERE character_id=?');
  const worn = new Map();   // 캐릭터 id → 장착한 낚싯대(화면 동기화 때마다 DB 를 읽지 않게)
  const rodOf = id => {
    let rod = worn.get(id);
    if (!rod) { const saved = rodWorn.get(id)?.rod; worn.set(id, rod = Object.hasOwn(FISHING.RODS, saved ?? '') ? saved : 'basic'); }
    return rod;
  };
  const owns = (id, rod) => rod === 'basic' || Boolean(rodOwned.get(id, rod));
  const logRows = db.prepare('SELECT fish,n,max_cm AS best_cm,first_at FROM fishing_collection WHERE character_id=?');
  const logAdd = db.prepare('INSERT INTO fishing_collection (character_id,fish,n,max_cm,first_at) VALUES (?,?,1,?,?) ON CONFLICT(character_id,fish) DO UPDATE SET n=n+1, max_cm=max(max_cm,excluded.max_cm)');
  const bagRows = db.prepare('SELECT fish,qty FROM fish_bag WHERE character_id=? AND qty>0');
  const bagAdd = db.prepare('INSERT INTO fish_bag (character_id,fish,qty) VALUES (?,?,1) ON CONFLICT(character_id,fish) DO UPDATE SET qty=qty+1');
  const bagTake = db.prepare('UPDATE fish_bag SET qty=qty-1 WHERE character_id=? AND fish=? AND qty>0');
  const bagClear = db.prepare('DELETE FROM fish_bag WHERE character_id=?');
  const record = db.prepare('INSERT INTO fishing_records (week,character_id,name,fish,cm,at) VALUES (?,?,?,?,?,?)');
  const prune = db.prepare('DELETE FROM fishing_records WHERE week<?');
  // 한 사람당 가장 큰 한 마리. 같은 크기면 먼저 낚은 사람이 앞선다
  const ranked = db.prepare('SELECT character_id,name,fish,cm,at FROM fishing_records r WHERE week=? AND id=(SELECT id FROM fishing_records WHERE week=r.week AND character_id=r.character_id ORDER BY cm DESC,at,id LIMIT 1) ORDER BY cm DESC,at,id LIMIT ?');
  const claimed = db.prepare('SELECT 1 FROM fishing_claims WHERE week=? AND character_id=?');
  const claimPut = db.prepare('INSERT OR IGNORE INTO fishing_claims (week,character_id) VALUES (?,?)');
  const serverBest = db.prepare('SELECT max(max_cm) AS cm FROM fishing_collection WHERE fish=?');
  const casts = new Map();   // 캐릭터 id → { x, y, biteAt, at }
  let seq = 0;
  // 머리 위 어획 표시: 둘레 사람에게 player.caught 로 잠깐 보낸다(채팅에는 올리지 않는다)
  const show = (player, now, icon, label, grade, gold) => { player.caught = { seq: Math.max(now, (player.caught?.seq ?? 0) + 1), at: now, ...(icon && { icon }), label, grade, ...(gold && { gold: true }) }; };

  const top = week => ranked.all(week, FISHING.weekly.top).map((r, i) => ({ rank: i + 1, id: r.character_id, name: r.name, fish: r.fish, fishName: FISHING.fish[r.fish]?.name ?? r.fish, cm: r.cm }));
  const between = ([lo, hi]) => lo + Math.floor(random() * (hi - lo + 1));
  const bag = id => Object.fromEntries(bagRows.all(id).map(r => [r.fish, r.qty]));
  function prize(id, now) {
    const week = weekKey(now - WEEK), row = top(week).find(r => r.id === id);
    if (!row || claimed.get(week, id)) return null;
    return { week, rank: row.rank, shards: FISHING.weekly.shards[row.rank - 1] ?? 0, gold: FISHING.weekly.gold[row.rank - 1] ?? 0 };
  }
  // 희귀 어종·보물상자 비중을 rareBonus %p 만큼 올리고 나머지를 그만큼 줄인다
  function odds(rod) {
    const table = [...Object.entries(FISHING.fish).map(([id, f]) => [id, f.weight]), ['junk', FISHING.junk.weight], ['pouch', FISHING.pouch.weight]];
    const bonus = FISHING.RODS[rod].rareBonus;
    if (!bonus) return table;
    const special = id => id === 'pouch' || Boolean(FISHING.fish[id]?.rare);
    const total = table.reduce((sum, [, w]) => sum + w, 0), good = table.reduce((sum, [id, w]) => sum + (special(id) ? w : 0), 0);
    const share = Math.min(1, good / total + bonus);
    return table.map(([id, w]) => [id, w * (special(id) ? share * total / good : (1 - share) * total / (total - good))]);
  }
  function roll(rod) {
    const table = odds(rod);
    let pick = random() * table.reduce((sum, [, w]) => sum + w, 0);
    for (const [id, w] of table) if ((pick -= w) < 0) return id;
    return table[0][0];
  }
  function land(player, now, rod) {
    const kind = roll(rod), gold = rod === 'golden';
    if (kind === 'junk') {
      const ids = Object.keys(FISHING.junk.items), item = ids[Math.floor(random() * ids.length)];
      rewards.transact(() => rewards.grant({ characterId: player.id, xp: 0, gold: FISHING.junk.gold }));
      show(player, now, null, FISHING.junk.items[item], 'junk', gold);
      return { type: 'junk', item, name: FISHING.junk.items[item], gold: FISHING.junk.gold, ...(gold && { rod }) };
    }
    if (kind === 'pouch') {
      const p = FISHING.pouch, got = { gold: between(p.gold), shards: between(p.shards), metal: between(p.metal) };
      const first = !logRows.all(player.id).some(r => r.fish === 'chest');
      rewards.transact(() => { rewards.grant({ characterId: player.id, xp: 0, gold: got.gold, shards: got.shards }); rewards.addMaterial(player.id, 'metal', got.metal); logAdd.run(player.id, 'chest', 0, now); });
      show(player, now, 'chest', p.name, 'chest', gold);
      return { type: 'pouch', name: p.name, ...got, first, ...(gold && { rod }) };
    }
    const f = FISHING.fish[kind], [low, high] = FISHING.RODS[rod].sizeBonus;
    const base = f.cm[0] + random() * (f.cm[1] - f.cm[0]), grow = high ? low + random() * (high - low) : 0;
    const cm = Math.round(base * (1 + grow) * 10) / 10;
    const before = new Set(logRows.all(player.id).map(r => r.fish)), week = weekKey(now);
    // 신기록: 서버 전체의 이 어종 최대 크기를 넘었을 때(아무도 낚은 적 없는 어종의 첫 마리는 아니다)
    const best = serverBest.get(kind).cm, newRecord = best !== null && cm > best;
    rewards.transact(() => {
      logAdd.run(player.id, kind, cm, now); bagAdd.run(player.id, kind);
      record.run(week, player.id, player.name, kind, cm, now);
    });
    prune.run(weekKey(now - FISHING.weekly.keepWeeks * WEEK));
    // 희귀 어종을 처음 낚았거나 일반 어종 도감을 다 채우면 [강태공]
    const full = COMMON.every(id => id === kind || before.has(id));
    if (f.rare || full) flag(player.id, 'angler');
    if (FISHING.speciesBonus[kind] && !before.has(kind)) flag(player.id, 'fish_' + kind);
    if (newRecord) say('🏆 [신기록] ' + player.name + '님이 ' + f.name + '(' + cm + 'cm)를 낚았습니다!', now);
    show(player, now, kind, f.name + ' ' + cm + 'cm', newRecord ? 'record' : f.rare ? 'rare' : 'common', gold);
    return { type: 'fish', fish: kind, name: f.name, cm, gold: f.gold, rare: Boolean(f.rare), first: !before.has(kind), ...(newRecord && { record: true }), ...(gold && { rod }) };
  }

  const api = {
    casting: id => casts.has(id),
    hasCaught: (id, fish) => logRows.all(id).some(r => r.fish === fish),
    castRod: id => casts.get(id)?.rod,
    rodOf, odds,
    // 구매하면 바로 장착한다. 값은 골드가 모자라거나 이미 가진 경우 빠지지 않는다
    buyRod(player, rod, now) {
      if (player.zone !== 'shore') return { ok: false, reason: 'far' };
      if (!Object.hasOwn(FISHING.RODS, rod ?? '') || !FISHING.RODS[rod].price) return { ok: false, reason: 'invalid' };
      if (casts.has(player.id)) return { ok: false, reason: 'busy' };
      if (owns(player.id, rod)) return { ok: false, reason: 'owned' };
      const paid = rewards.transact(() => {
        if (!rewards.spendGold(player.id, FISHING.RODS[rod].price)) return false;
        rodBuy.run(player.id, rod, now); rodWear.run(player.id, rod);
        return true;
      });
      if (!paid) return { ok: false, reason: 'gold' };
      worn.set(player.id, rod);
      return { ok: true, rod };
    },
    equipRod(player, rod) {
      if (!Object.hasOwn(FISHING.RODS, rod ?? '')) return { ok: false, reason: 'invalid' };
      if (casts.has(player.id)) return { ok: false, reason: 'busy' };
      if (!owns(player.id, rod)) return { ok: false, reason: 'missing' };
      rodWear.run(player.id, rod); worn.set(player.id, rod);
      return { ok: true, rod };
    },
    bag,
    cast(player, now) {
      if (!atDock(player)) return { ok: false, reason: 'far' };
      if (casts.has(player.id)) return { ok: false, reason: 'busy' };
      const rod = rodOf(player.id), spec = FISHING.RODS[rod];
      const wait = spec.biteMin + random() * (spec.biteMax - spec.biteMin);
      casts.set(player.id, { x: player.x, y: player.y, at: now, biteAt: now + wait, seq: ++seq, rod });
      return { ok: true, seq };
    },
    cancel(player) { return { ok: casts.delete(player.id) }; },
    // 챔질. 입질 전에 당기면 놓치고, 입질 뒤 windowMs(+지연 보정) 안이어야 낚인다
    hook(player, now) {
      const c = casts.get(player.id);
      if (!c) return { ok: false, reason: 'idle' };
      casts.delete(player.id);
      if (!atDock(player) || Math.hypot((player.x - c.x) * 4.8, (player.y - c.y) * 2.7) > FISHING.moveCancel) return { ok: false, reason: 'moved' };
      if (now < c.biteAt) return { ok: false, reason: 'early' };
      if (now - c.biteAt > FISHING.RODS[c.rod].windowMs + FISHING.graceMs) return { ok: false, reason: 'late' };
      return { ok: true, catch: land(player, now, c.rod) };
    },
    // 매 틱: 자리를 떠났거나 입질을 놓친 낚시를 걷는다
    step(now, players) {
      for (const [id, c] of casts) {
        const p = players.find(p => p.id === id);
        const gone = !p || !atDock(p) || Math.hypot((p.x - c.x) * 4.8, (p.y - c.y) * 2.7) > FISHING.moveCancel;
        if (gone || now - c.biteAt > FISHING.RODS[c.rod].windowMs + FISHING.graceMs) { casts.delete(id); if (p) p.fishMissed = { seq: c.seq, why: gone ? 'moved' : 'late', at: now }; }
      }
    },
    sell(player) {
      const own = bag(player.id), gold = Object.entries(own).reduce((sum, [fish, n]) => sum + (FISHING.fish[fish]?.gold ?? 0) * n, 0);
      if (!gold) return { ok: false, reason: 'empty' };
      rewards.transact(() => { bagClear.run(player.id); rewards.grant({ characterId: player.id, xp: 0, gold }); });
      return { ok: true, gold, count: Object.values(own).reduce((a, b) => a + b, 0) };
    },
    // 모닥불 곁에서 한 마리를 꼬치로. 고르지 않으면 가장 싼 물고기를 쓴다
    cook(player, item, fish) {
      if (!nearFire(player)) return { ok: false, reason: 'far' };
      if (!Object.hasOwn(SKEWERS, item ?? '')) return { ok: false, reason: 'invalid' };
      const own = bag(player.id);
      const use = fish ?? Object.keys(own).sort((a, b) => FISHING.fish[a].gold - FISHING.fish[b].gold)[0];
      if (!use) return { ok: false, reason: 'empty' };
      const done = rewards.transact(() => {
        if (!(own[use] > 0) || !shop.give(player.id, item, 1)) return false;
        bagTake.run(player.id, use);
        return true;
      });
      return done ? { ok: true, item, name: SKEWERS[item].name, fish: use } : { ok: false, reason: 'empty' };
    },
    top,
    board(player, now) {
      const week = weekKey(now), log = Object.fromEntries(logRows.all(player.id).map(r => [r.fish, { n: r.n, best: r.best_cm, firstAt: r.first_at }]));
      return { week, top: top(week), lastTop: top(weekKey(now - WEEK)), prize: prize(player.id, now), bag: bag(player.id), log,
        fish: Object.entries(FISHING.fish).map(([id, f]) => ({ id, name: f.name, gold: f.gold, rare: Boolean(f.rare), legacy: Boolean(f.legacy), ...(FISHING.speciesBonus[id] && { bonus: bonusText(id) }) })),
        rewards: FISHING.weekly.shards, goldRewards: FISHING.weekly.gold, gold: rewards.progress(player.id).gold,
        rods: Object.entries(FISHING.RODS).map(([id, r]) => ({ id, name: r.name, price: r.price, text: r.text, owned: owns(player.id, id), equipped: rodOf(player.id) === id })) };
    },
    claim(player, now) {
      const got = prize(player.id, now);
      if (!got) return { ok: false, reason: 'none' };
      const paid = rewards.transact(() => {
        if (claimPut.run(got.week, player.id).changes !== 1) return false;
        rewards.grant({ characterId: player.id, xp: 0, gold: got.gold, shards: got.shards });
        return true;
      });
      return paid ? { ok: true, ...got } : { ok: false, reason: 'none' };
    },
    // 화면용: 내 낚시 상태
    view(player, now) {
      const c = casts.get(player.id), missed = player.fishMissed && now - player.fishMissed.at < 3000 ? player.fishMissed : null;
      return { rod: rodOf(player.id), phase: c ? (now >= c.biteAt ? 'bite' : 'waiting') : missed ? 'missed' : 'idle', ...(c && { seq: c.seq, bite: now >= c.biteAt, biteAge: Math.max(0, now - c.biteAt) }), ...(missed && { missed: { seq: missed.seq, why: missed.why } }),
        fish: Object.values(bag(player.id)).reduce((a, b) => a + b, 0), prize: Boolean(prize(player.id, now)) };
    },
  };
  return api;
}

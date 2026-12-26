// 1:1 친선 콜로세움. 신청·진행은 서버 메모리, 전적만 SQLite 에 남는다.
// 상대는 평소의 '공격 대상'처럼 보이게 만들어(proxies) 평타·스킬·투사체 판정을 그대로 쓴다.
import { DUEL, ARENA_CHEER } from './balance.mjs';
import { SHORE } from './shore-layout.mjs';

const R = SHORE.ring;
// 링 타원 안쪽 정도(1 이면 경계). grow 만큼 키우거나 줄인 타원 기준
const depth = (p, grow = 0) => ((p.x * 4.8 - R.x) / (R.rx + grow)) ** 2 + ((p.y * 2.7 - R.y) / (R.ry + grow)) ** 2;
export const inDuelRing = p => p.zone === 'shore' && depth(p) <= 1;

export function createDuel(db, { battle, say = () => {} }) {
  db.exec('CREATE TABLE IF NOT EXISTS duel_stats (character_id TEXT PRIMARY KEY, wins INTEGER NOT NULL DEFAULT 0, losses INTEGER NOT NULL DEFAULT 0, draws INTEGER NOT NULL DEFAULT 0)');
  const find = db.prepare('SELECT wins,losses,draws FROM duel_stats WHERE character_id=?');
  const add = db.prepare('INSERT INTO duel_stats (character_id,wins,losses,draws) VALUES (?,?,?,?) ON CONFLICT(character_id) DO UPDATE SET wins=wins+excluded.wins, losses=losses+excluded.losses, draws=draws+excluded.draws');
  const record = id => ({ ...(find.get(id) ?? { wins: 0, losses: 0, draws: 0 }) });
  const requests = new Map();   // 받는 사람 id → { from(player), at }
  const proxies = [];           // 투사체 판정이 같은 배열을 계속 본다
  const inside = new Map();     // 링 자동 매칭: id → 새로 들어왔는가
  let bout = null, last = null, seq = 0, cheers = null;
  const streak = new Map(), cheered = new Map();   // 연승(서버를 켠 동안), 응원 간격

  const involved = id => Boolean(bout?.players.some(p => p.id === id));
  const fighting = id => bout?.phase === 'fight' && involved(id);
  const holding = id => bout?.phase === 'countdown' && involved(id);
  const proxy = p => ({ id: 'duel:' + p.id, duelist: p.id, target: p, zone: 'shore', get x() { return p.x; }, get y() { return p.y; }, get hp() { return battle.hpNow(p.id); }, maxHp: 1 });

  // 결투 중에는 선수는 링 안에, 구경꾼은 링 밖에 머문다
  function confine(p) {
    if (!bout || p.zone !== 'shore') return false;
    const mine = involved(p.id), grow = mine ? -R.margin : R.out, d = depth(p, grow);
    if (mine ? d <= 1 : d >= 1) return false;
    const k = 1 / Math.sqrt(d || 1e-6) * (mine ? 0.999 : 1.001);
    let dx = (p.x * 4.8 - R.x) * k, dy = (p.y * 2.7 - R.y) * k;
    if (!d) { dx = R.rx + grow; dy = 0; }
    p.x = (R.x + dx) / 4.8; p.y = (R.y + dy) / 2.7; p.slide = null;
    return true;
  }
  function start(a, b, now) {
    bout = { players: [a, b], phase: 'countdown', startsAt: now + DUEL.countdownMs, endsAt: now + DUEL.countdownMs + DUEL.limitMs };
    requests.clear();
    [a, b].forEach((p, i) => {
      const [x, y] = SHORE.starts[i];
      Object.assign(p, { x: x / 4.8, y: y / 2.7, dir: 'right', flip: i === 1, facing: i ? -1 : 1, moving: false, charge: null, slide: null, act: null, dueling: true,
        lastAttackAt: undefined, lastSkillAt: undefined, lastSkill2At: undefined, blessUntil: 0, furyUntil: 0, guardUntil: 0, invulnUntil: 0 });
      battle.restore(p.id);
    });
    proxies.splice(0, proxies.length, proxy(a), proxy(b));
  }
  function finish(winner, now) {
    if (!bout) return;
    const [a, b] = bout.players, fought = bout.phase === 'fight';
    for (const p of bout.players) { p.dueling = false; p.charge = null; battle.restore(p.id); inside.set(p.id, false); }
    proxies.length = 0; bout = null;
    if (!fought) return;   // 카운트다운 중 취소는 전적에 남기지 않는다
    if (!winner) { add.run(a.id, 0, 0, 1); add.run(b.id, 0, 0, 1); }
    else for (const p of [a, b]) add.run(p.id, p.id === winner ? 1 : 0, p.id === winner ? 0 : 1, 0);
    if (winner) for (const p of [a, b]) streak.set(p.id, p.id === winner ? (streak.get(p.id) ?? 0) + 1 : 0);
    const won = winner && (winner === a.id ? a : b), lost = won && (won === a ? b : a);
    const text = won ? '⚔️ [콜로세움] ' + won.name + '님이 ' + lost.name + '님과의 친선전에서 승리했습니다!'
      : '⚔️ [콜로세움] ' + a.name + '님과 ' + b.name + '님의 친선전은 무승부입니다!';
    last = { seq: seq = Math.max(seq + 1, now), winner: won ? won.id : null, at: now };
    say(text, now);
    if (won && streak.get(won.id) === ARENA_CHEER.crownStreak) say('👑 [콜로세움] ' + won.name + '님이 ' + ARENA_CHEER.crownStreak + '연승! 황금 왕관을 썼어요.', now);
  }
  const ratio = p => battle.hpNow(p.id) / battle.view(p.id, Date.now()).maxHp;
  const other = id => bout?.players.find(p => p.id !== id);
  const forfeit = (id, now) => { if (!involved(id)) return false; finish(other(id).id, now); return true; };

  return {
    proxies, record, involved, fighting, holding, confine, forfeit,
    streak: id => streak.get(id) ?? 0,
    crowned: id => (streak.get(id) ?? 0) >= ARENA_CHEER.crownStreak,
    // 관전 응원: 결투 중에 링 밖 사람만
    cheer(player, now) {
      if (!bout || player.zone !== 'shore' || involved(player.id)) return { ok: false, reason: bout && involved(player.id) ? 'fighter' : 'none' };
      if (now - (cheered.get(player.id) ?? -Infinity) < ARENA_CHEER.cooldownMs) return { ok: false, reason: 'wait' };
      cheered.set(player.id, now);
      cheers = { seq: Math.max((cheers?.seq ?? 0) + 1, now), at: now, name: player.name };
      return { ok: true };
    },
    active: (by, id) => fighting(by) && fighting(id) && by !== id,
    foes: id => fighting(id) ? proxies.filter(m => m.duelist !== id) : [],
    // 상대에게는 치유·축복이 가지 않는다
    hostile: (by, id) => by !== id && (involved(by) || involved(id)),
    ko(loser, now) { if (fighting(loser)) finish(other(loser).id, now); },
    request(player, target, now) {
      const fail = reason => ({ ok: false, reason });
      if (bout) return fail('busy');
      if (!target) return fail('offline');
      if (target.id === player.id) return fail('self');
      if (player.zone !== 'shore' || target.zone !== 'shore') return fail('zone');
      if (battle.isDown(player.id) || battle.isDown(target.id)) return fail('down');
      requests.set(target.id, { from: player, at: now });
      return { ok: true };
    },
    accept(player, now) {
      const fail = reason => ({ ok: false, reason }), ask = requests.get(player.id);
      if (bout) return fail('busy');
      if (!ask || now - ask.at > DUEL.requestMs) return fail('expired');
      if (player.zone !== 'shore' || ask.from.zone !== 'shore') return fail('zone');
      if (battle.isDown(player.id) || battle.isDown(ask.from.id)) return fail('down');
      start(ask.from, player, now);
      return { ok: true };
    },
    decline(player) { return { ok: requests.delete(player.id) }; },
    drop(id, now) { if (involved(id)) finish(bout.phase === 'fight' ? other(id).id : null, now); requests.delete(id); inside.delete(id); },
    // players: 지금 접속해 있는 사람들
    step(now, players) {
      for (const [id, r] of requests) if (now - r.at > DUEL.requestMs || !players.includes(r.from)) requests.delete(id);
      if (bout) {
        const gone = bout.players.find(p => p.zone !== 'shore' || !players.includes(p));
        if (gone) finish(bout.phase === 'fight' ? other(gone.id).id : null, now);
        else {
          if (bout.phase === 'countdown' && now >= bout.startsAt) bout.phase = 'fight';
          if (bout.phase === 'fight' && now >= bout.endsAt) {
            const [a, b] = bout.players, ra = ratio(a), rb = ratio(b);
            finish(Math.abs(ra - rb) < 0.001 ? null : ra > rb ? a.id : b.id, now);
          }
        }
      }
      if (bout) { for (const p of players) confine(p); return; }
      // 링에 두 사람이 새로 들어오면 시작. 한 판이 끝난 뒤에는 나갔다가 다시 들어와야 한다.
      const ringed = players.filter(p => inDuelRing(p) && !battle.isDown(p.id));
      for (const id of inside.keys()) if (!ringed.some(p => p.id === id)) inside.delete(id);
      for (const p of ringed) if (!inside.has(p.id)) inside.set(p.id, true);
      if (ringed.length === 2 && ringed.every(p => inside.get(p.id))) start(ringed[0], ringed[1], now);
    },
    view(player, now) {
      const ask = requests.get(player.id);
      return {
        record: record(player.id),
        ...(ask && { request: { from: ask.from.id, name: ask.from.name, left: Math.max(0, DUEL.requestMs - (now - ask.at)) } }),
        ...(bout && { bout: { phase: bout.phase, mine: involved(player.id),
          left: Math.max(0, (bout.phase === 'countdown' ? bout.startsAt : bout.endsAt) - now),
          fighters: bout.players.map(p => { const v = battle.view(p.id, now); return { id: p.id, name: p.name, hp: v.hp, maxHp: v.maxHp }; }) } }),
        ...(last && now - last.at < 4000 && { result: { seq: last.seq, winner: last.winner } }),
        ...(cheers && now - cheers.at < ARENA_CHEER.showMs && { cheer: { seq: cheers.seq, name: cheers.name } }),
      };
    },
  };
}

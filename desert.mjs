// 사막의 진행 상태(눈물·유물·스핑크스)·저주·모래폭풍·퀴즈. 판정은 모두 서버가 한다.
import { DESERT, ANUBIS } from './balance.mjs';
import { DESERT_AREAS, DESERT_ZONES, DESERT_NEED_TEXT } from './desert-terrain.mjs';
import { baseZone } from './maps.mjs';
import { SPHINX_QUIZ } from './sphinx-quiz.mjs';

export const inDesert = zone => DESERT_ZONES.includes(zone);
export const FLAGS = [['tear', '오아시스의 눈물'], ['relic', '고대의 유물'], ['quiz', '스핑크스의 시험']];
export const curseEffect = n => ({ stacks: n, hp: n * DESERT.curse.hp, move: n * DESERT.curse.move, damage: n * DESERT.curse.damage, crit: n * DESERT.curse.crit });
export function stormAt(now) {
  const s = DESERT.storm, t = now % s.periodMs, start = s.periodMs - s.stormMs;
  return t >= start ? { phase: 'storm', left: s.periodMs - t } : t >= start - s.warnMs ? { phase: 'warn', left: start - t } : { phase: 'calm', left: start - s.warnMs - t };
}

export function createDesert({ db, party, players, cleared = () => false, isDown = () => false, isAdmin = () => false, damage = () => {}, maxHp = () => 100, golems = () => [], notify = () => {}, random = Math.random }) {
  db.exec('CREATE TABLE IF NOT EXISTS desert_state (character_id TEXT PRIMARY KEY, tear INTEGER NOT NULL DEFAULT 0, relic INTEGER NOT NULL DEFAULT 0, quiz INTEGER NOT NULL DEFAULT 0, kills INTEGER NOT NULL DEFAULT 0, curse INTEGER NOT NULL DEFAULT 0)');
  const load = db.prepare('SELECT tear,relic,quiz,kills,curse FROM desert_state WHERE character_id=?');
  const save = db.prepare('INSERT INTO desert_state (character_id,tear,relic,quiz,kills,curse) VALUES (?,?,?,?,?,?) ON CONFLICT(character_id) DO UPDATE SET tear=excluded.tear,relic=excluded.relic,quiz=excluded.quiz,kills=excluded.kills,curse=excluded.curse');
  const cache = new Map(), sessions = new Map(), tickAt = new Map(), answeredAt = new Map();
  let seq = 0;
  const state = id => { let s = cache.get(id); if (!s) cache.set(id, s = { ...(load.get(id) ?? { tear: 0, relic: 0, quiz: 0, kills: 0, curse: 0 }) }); return s; };
  const write = id => { const s = state(id); save.run(id, s.tear, s.relic, s.quiz, s.kills, s.curse); };
  const set = (id, patch) => { Object.assign(state(id), patch); write(id); };
  const group = id => party.members(id).length ? party.members(id) : [id];
  const online = id => players().find(p => p.id === id);
  // 지금 사막에 함께 있는 파티원
  const here = id => group(id).map(online).filter(p => p && inDesert(baseZone(p.zone)));
  const ready = id => FLAGS.every(([key]) => state(id)[key]);

  function grant(id, key) {
    const label = FLAGS.find(f => f[0] === key)[1];
    for (const p of here(id)) {
      if (state(p.id)[key]) continue;
      set(p.id, { [key]: 1 });
      notify(p, ready(p.id) ? '☀ ' + label + ' 완료! 사막 가운데 봉인문이 열렸어요.' : '✨ ' + label + ' 완료!');
    }
  }
  // 그 구역에 들어갈 수 없는 까닭(들어갈 수 있으면 null). from: 직전 구역
  function barred(p, from) {
    const zone = baseZone(p.zone), was = baseZone(from);
    if (!inDesert(zone) || isAdmin(p.id)) return null;
    if (!inDesert(was) && (!cleared(p.id) || party.members(p.id).length < DESERT.partyMin)) return DESERT_NEED_TEXT;
    if (zone === 'anubis' && was !== 'anubis') {
      if (party.members(p.id).length < DESERT.partyMin) return '아누비스의 신전은 2명 이상의 파티만 들어갈 수 있어요.';
      if (!ready(p.id)) return '봉인: ' + FLAGS.map(([key, name]) => name + (state(p.id)[key] ? ' ✓' : ' ✗')).join(' · ');
    }
    return null;
  }
  function guardKill(by) {
    for (const p of here(by)) {
      if (p.zone !== 'oasis' || state(p.id).tear) continue;
      set(p.id, { kills: Math.min(DESERT.guardKills, state(p.id).kills + 1) });
    }
    if (state(by).kills >= DESERT.guardKills && !state(by).tear) grant(by, 'tear');
  }
  const covered = (p, zoneGolems) => {
    const x = p.x * 4.8, y = p.y * 2.7, r = DESERT.storm.cover;
    return DESERT_AREAS.canyon.STORM_ROCKS.some(([a, b]) => Math.hypot(x - a, y - (b - 8)) <= r)
      || zoneGolems.some(g => Math.hypot(x - g.x * 4.8, y - g.y * 2.7) <= r);
  };
  const curse = id => state(id).curse;
  // 저주는 보스를 잡을 때까지 남는다. 능력치 감소와 표시는 사막 안에서만 적용한다.
  const active = id => { const p = online(id); return p && !inDesert(baseZone(p.zone)) ? 0 : curse(id); };
  function lift(id) { if (state(id).curse) { set(id, { curse: 0 }); const p = online(id); if (p) notify(p, '스핑크스의 저주가 풀렸어요.'); } }
  function addCurse(id) {
    for (const member of group(id)) {
      set(member, { curse: Math.min(DESERT.curse.max, state(member).curse + 1) });
      const p = online(member);
      if (p) notify(p, '😾 스핑크스의 저주 ' + state(member).curse + '단계! (최대 HP·속도·피해·치명타 감소)');
    }
  }
  // 보스 처치: 파티 전원의 저주를 풀고, 다음 판을 위해 봉인을 다시 건다
  function bossDown(id) {
    for (const member of group(id)) { lift(member); }
    set(id, { tear: 0, relic: 0, quiz: 0, kills: 0 });
  }

  // ── 퀴즈 ──
  const key = id => party.leader(id) ?? id;
  const nearStatue = p => p.zone === 'sphinx' && Math.hypot(p.x * 4.8 - DESERT_AREAS.sphinx.STATUE.x, p.y * 2.7 - DESERT_AREAS.sphinx.STATUE.y) <= DESERT.quiz.range;
  function ask(session) {
    const rest = SPHINX_QUIZ.map((_, i) => i).filter(i => !session.used.has(i));
    if (!rest.length) session.used.clear();
    const pool = rest.length ? rest : SPHINX_QUIZ.map((_, i) => i);
    const index = pool[Math.floor(random() * pool.length)];
    session.used.add(index);
    const order = [0, 1, 2, 3];
    for (let i = 3; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    session.index = index; session.order = order; session.seq = ++seq;
  }
  function start(p) {
    if (!nearStatue(p) || isDown(p.id)) return { ok: false, reason: 'far' };
    if (state(p.id).quiz) return { ok: false, reason: 'done' };
    let s = sessions.get(key(p.id));
    if (!s) { sessions.set(key(p.id), s = { used: new Set(), step: 0, last: null }); ask(s); }
    return { ok: true };
  }
  function answer(p, choice, question, now) {
    const s = sessions.get(key(p.id));
    if (!s || question !== s.seq) return { ok: false, reason: 'stale' };
    if (!nearStatue(p) || isDown(p.id)) return { ok: false, reason: 'far' };
    if (!Number.isInteger(choice) || choice < 0 || choice > 3) return { ok: false, reason: 'invalid' };
    if (now - (answeredAt.get(p.id) ?? -Infinity) < DESERT.quiz.cooldownMs) return { ok: false, reason: 'wait' };
    answeredAt.set(p.id, now);
    const correct = s.order[choice] === 0;
    s.last = { correct, by: p.name, seq: ++seq, at: now };
    if (correct) s.step++; else addCurse(p.id);
    if (s.step >= DESERT.quiz.count) { sessions.delete(key(p.id)); grant(p.id, 'quiz'); return { ok: true, correct, done: true }; }
    ask(s);
    return { ok: true, correct };
  }
  function quizView(p, now) {
    const s = nearStatue(p) && sessions.get(key(p.id));
    if (!s) return null;
    const [text, choices] = SPHINX_QUIZ[s.index];
    return { seq: s.seq, text, choices: s.order.map(i => choices[i]), step: s.step, of: DESERT.quiz.count, last: s.last && now - s.last.at < 4000 ? { correct: s.last.correct, by: s.last.by, seq: s.last.seq } : null };
  }

  function step(now) {
    const storm = stormAt(now).phase === 'storm', zoneGolems = storm ? golems() : [];
    for (const p of players()) {
      const s = state(p.id);
      if (p.zone !== 'canyon' || isDown(p.id)) { p.storm = false; continue; }
      if (!s.relic) {
        const relic = DESERT_AREAS.canyon.objects.find(o => o.sprite === 'relic');
        if (Math.hypot(p.x * 4.8 - relic.x, p.y * 2.7 - relic.y) <= DESERT.relicRange) grant(p.id, 'relic');
      }
      p.storm = storm && !covered(p, zoneGolems);
      if (p.storm && !isAdmin(p.id) && now - (tickAt.get(p.id) ?? 0) >= DESERT.storm.tickMs) { tickAt.set(p.id, now); damage(p, Math.ceil(maxHp(p.id) * DESERT.storm.ratio), now); }
    }
  }
  function view(p, now) {
    const s = state(p.id);
    return { tear: Boolean(s.tear), relic: Boolean(s.relic), quiz: Boolean(s.quiz), kills: s.kills, need: DESERT.guardKills, open: ready(p.id),
      curse: active(p.id) ? curseEffect(s.curse) : null, ...(p.zone === 'canyon' && { storm: { ...stormAt(now), hit: Boolean(p.storm) } }),
      ...(p.zone === 'sphinx' && { nearStatue: nearStatue(p), question: quizView(p, now) }) };
  }
  return { state, set, ready, barred, grant, guardKill, curse, active, addCurse, lift, bossDown, start, answer, step, view };
}

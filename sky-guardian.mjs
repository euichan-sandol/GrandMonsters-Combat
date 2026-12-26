// 7단계 4인 레이드 보스 '천공의 수호자'. raid.mjs 가 다루는 '보스' 모양을 따른다. 판정·상태는 모두 서버.
// 패턴: 천공 베기, 강풍(기둥 뒤·백스텝으로 피한다. 난간 밖은 낙사), 연쇄 번개(흩어지기)+폭풍 표식(모이기),
// 낙뢰 유도(가장 먼 사람), 체력 30% 바람 보호막(15초 안에 못 깨면 전멸). 부활은 파티 데스 카운트와 공용 스크롤만.
import { SKY } from './balance.mjs';
import * as AREA from './sky-terrain.mjs';

export const GUARDIAN_ID = 691;
export const GUARDIAN_NAME = '천공의 수호자';
export const DIRS = { east: [1, 0], west: [-1, 0], south: [0, 1], north: [0, -1] };
const DIR_NAME = { east: '동쪽', west: '서쪽', south: '남쪽', north: '북쪽' };
const px = p => [p.x * 4.8, p.y * 2.7];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const safe = (p, now) => now < (p.invulnUntil ?? 0) || now < (p.coopUntil ?? 0);
// 기둥이 바람을 막아 주는 자리: 바람이 불어가는 쪽으로 shelter, 옆으로 lateral 안
export const sheltered = (x, y, [ux, uy], cfg = SKY.boss.gust) => AREA.PILLARS.some(o => {
  const dx = x - o.x, dy = y - o.y, along = dx * ux + dy * uy;
  return along > 0 && along <= cfg.shelter && Math.abs(dx * uy - dy * ux) <= cfg.lateral;
});

export function createSkyGuardian({ battle, zone, config = SKY, random = Math.random, onClear = () => {}, onEvict = () => {}, holdsScroll = () => false }) {
  const B = config.boss;
  const mob = { id: GUARDIAN_ID, boss: true, zone, gold: 0, radius: B.radius, type: 'sky_guardian' };
  const mobs = [mob], damagers = new Map();
  let state, since, seq = 0, patternAt, turn, marks, nextMark = 1, engaged, shieldUsed, shield, shieldUntil, deaths, scrolls, deadAt, haltUntil, clear = null, notice = { seq: 0, text: '' };
  const enter = (next, now) => { state = next; since = now; seq++; };
  const say = (text, now) => { notice = { seq: Math.max(now, notice.seq + 1), text }; };
  function reset(now = 0) {
    Object.assign(mob, { x: AREA.LAIR.x / 4.8, y: AREA.LAIR.y / 2.7, hp: B.hp, maxHp: B.hp, downAt: 0, slowUntil: 0, tauntUntil: 0, groggyUntil: 0 });
    damagers.clear(); marks = []; engaged = false; shieldUsed = false; shield = 0; shieldUntil = 0; deaths = config.deaths; scrolls = config.scroll.perRaid;
    deadAt = 0; haltUntil = 0; turn = 0; patternAt = now + B.firstDelayMs; enter('idle', now);
  }
  reset();

  mob.stasis = (until, now) => { if (state === 'dead' || state === 'shield') return; marks = []; enter('idle', now); haltUntil = Math.max(haltUntil, until); patternAt = haltUntil + B.patternDelayMs; };
  mob.stagger = (ms, now) => mob.stasis(now + ms, now);
  mob.receive = ({ by, amount, now }) => {
    if (state === 'dead' || mob.hp <= 0) return { damage: 0, killed: false };
    let damage = Math.max(0, Math.round(amount * (state === 'groggy' ? B.groggyTaken : 1)));
    if (!(damage > 0)) return { damage: 0, killed: false };
    engaged = true;
    if (shield > 0) {   // 보호막이 있는 동안은 보호막만 깎인다
      damage = Math.min(damage, shield);
      shield -= damage; damagers.set(by, (damagers.get(by) ?? 0) + damage);
      if (!shield) { say('💨 바람의 보호막이 깨졌어요! 지금 몰아치세요', now); enter('groggy', now); }
      return { damage, killed: false };
    }
    const floor = shieldUsed ? 0 : Math.ceil(mob.maxHp * B.shieldAt);   // 전멸기를 건너뛰지 못한다
    damage = Math.min(damage, mob.hp - floor);
    mob.hp -= damage;
    damagers.set(by, (damagers.get(by) ?? 0) + damage);
    if (floor && mob.hp <= floor) {
      shieldUsed = true; shield = B.shieldHp; shieldUntil = now + B.shieldMs; marks = []; enter('shield', now);
      say('🛡 바람의 보호막! ' + B.shieldMs / 1000 + '초 안에 깨뜨리세요', now);
    }
    if (mob.hp === 0) {
      mob.downAt = now; deadAt = now; marks = []; enter('dead', now);
      clear = { at: now, damage: new Map(damagers), total: [...damagers.values()].reduce((a, b) => a + b, 0), reward: config.reward };
      onClear(now);
    }
    return { damage, killed: mob.hp === 0 };
  };

  const hurt = (p, ratio, now) => battle.damagePlayer(p, Math.ceil(battle.view(p.id, now).maxHp * ratio), now, mob.id);
  // 낙사·전멸기는 구르기 무적으로도 피할 수 없다
  const slay = (p, now) => { p.invulnUntil = 0; battle.damagePlayer(p, battle.view(p.id, now).maxHp * B.wipe, now, mob.id); };
  const mark = (now, windupMs, extra) => marks.push({ id: nextMark++, at: now, hitAt: now + windupMs, ...extra });
  const shuffle = list => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  function start(name, alive, now) {
    if (name === 'slash') mark(now, B.slash.windupMs, { kind: 'slash', x: AREA.LAIR.x, y: AREA.LAIR.y, r: B.slash.radius });
    else if (name === 'gust') {
      const dir = Object.keys(DIRS)[Math.floor(random() * 4)];
      mark(now, B.gust.windupMs, { kind: 'gust', dir });
      say('🌪 ' + DIR_NAME[dir] + '으로 강풍! 기둥 뒤에 숨거나 백스텝하세요', now);
    } else if (name === 'storm') {
      const order = shuffle(alive), reds = order.length > 1 ? order.slice(0, 2) : [], blue = order[2] ?? (order.length === 1 ? order[0] : null);
      for (const p of reds) mark(now, B.storm.windupMs, { kind: 'spread', target: p.id, x: px(p)[0], y: px(p)[1], r: B.storm.spreadRange });
      if (blue) mark(now, B.storm.windupMs, { kind: 'stack', target: blue.id, x: px(blue)[0], y: px(blue)[1], r: B.storm.stackRange });
      say('⚡ 붉은 표식은 흩어지고, 푸른 표식에는 모이세요', now);
    } else {
      let far = alive[0];
      for (const p of alive) if (dist(px(p), px(mob)) > dist(px(far), px(mob))) far = p;
      mark(now, B.rod.followMs + B.rod.lockMs, { kind: 'rod', target: far.id, x: px(far)[0], y: px(far)[1], r: B.rod.radius });
    }
    enter(name, now);
  }
  function gust(m, alive, now, moved) {
    const [ux, uy] = DIRS[m.dir];
    for (const p of alive) {
      const [x, y] = px(p);
      if (safe(p, now)) { battle.dodged(p, now); continue; }
      if (sheltered(x, y, [ux, uy], B.gust)) continue;
      let gx = x, gy = y, fell = false;
      for (let gone = 0; gone < B.gust.push; gone += 4) {
        const nx = gx + ux * 4, ny = gy + uy * 4;
        if (!AREA.inLair(nx, ny)) { fell = true; break; }
        if (AREA.isBlocked(nx, ny)) break;   // 기둥에 걸리면 멈춘다
        gx = nx; gy = ny;
      }
      Object.assign(p, { x: gx / 4.8, y: gy / 2.7 }); moved.add(p);
      if (fell) { slay(p, now); say('☁ 난간 밖으로 떨어졌어요!', now); }
    }
  }
  function resolve(alive, now, moved) {
    // 따라다니는 표식은 대상 위치를 옮긴다(낙뢰는 마지막 lockMs 동안 고정)
    for (const m of marks) if (m.target) {
      const p = alive.find(a => a.id === m.target);
      if (p && !(m.kind === 'rod' && now >= m.hitAt - B.rod.lockMs)) [m.x, m.y] = px(p);
    }
    const due = marks.filter(m => now >= m.hitAt);
    if (!due.length) return;
    marks = marks.filter(m => now < m.hitAt);
    for (const m of due) {
      if (m.kind === 'gust') { gust(m, alive, now, moved); continue; }
      const up = alive.filter(p => !battle.isDown(p.id)), around = up.filter(p => dist(px(p), [m.x, m.y]) <= m.r);
      if (m.kind === 'slash' || m.kind === 'rod') {
        for (const p of around) if (safe(p, now)) battle.dodged(p, now); else hurt(p, B[m.kind].ratio, now);
        continue;
      }
      const owner = up.find(p => p.id === m.target);
      if (!owner) continue;
      if (m.kind === 'spread') {
        if (around.some(p => p.id !== owner.id)) for (const p of around) hurt(p, B.storm.blast, now);
        else hurt(owner, B.storm.strike, now);
      } else for (const p of around) hurt(p, B.storm.stack / around.length, now);
    }
  }
  function step(now, players = []) {
    const moved = new Set();
    const here = players.filter(p => p.zone === zone && (p.seen === undefined || now - p.seen <= 3000));
    const alive = here.filter(p => !battle.isDown(p.id));
    if (state === 'dead' || !here.length) return [];
    if (!alive.length) {
      marks = [];
      // 모두 쓰러지고 되살릴 방법이 없으면 실패: 마을로 돌려보낸다
      if (engaged && deaths <= 0 && !(scrolls > 0 && here.some(p => holdsScroll(p.id)))) { for (const p of here) onEvict(p, now); }
      patternAt = Math.max(patternAt, now + B.patternDelayMs);
      return [];
    }
    if (state === 'shield') {   // 보호막 동안은 다른 패턴이 멈춘다
      if (now >= shieldUntil) {
        for (const p of alive) slay(p, now);
        shield = 0; deaths = 0; scrolls = 0; say('🌪 천공의 심판! 보호막을 깨지 못했어요', now); enter('idle', now); patternAt = now + B.patternDelayMs;
      }
      return [];
    }
    if (state === 'groggy') { if (now - since >= B.groggyMs) { enter('idle', now); patternAt = now + B.patternDelayMs; } return []; }
    if (now < haltUntil) return [];
    resolve(alive, now, moved);
    if (state === 'idle') { if (now >= patternAt) { engaged = true; start(B.order[turn++ % B.order.length], alive, now); } }
    else if (!marks.length) { enter('idle', now); patternAt = now + B.patternDelayMs; }
    return [...moved];
  }

  // 부활: 데스 카운트 또는 공용 스크롤. 쓰러진 사람만
  function rise(target, now) {
    if (state === 'dead' || deaths <= 0 || !battle.raise(target, now, true)) return false;
    deaths--; say('✨ ' + (target.name ?? '') + '님이 다시 일어났어요 (데스 카운트 ' + deaths + ')', now);
    return true;
  }
  function useScroll(target, now, spend) {
    if (state === 'dead' || scrolls <= 0 || !battle.isDown(target.id) || !spend()) return false;
    battle.raise(target, now, true); scrolls--; say('📜 부활 스크롤! ' + (target.name ?? '') + '님이 일어났어요', now);
    return true;
  }
  const view = now => ({
    kind: 'sky', id: GUARDIAN_ID, name: GUARDIAN_NAME, x: mob.x, y: mob.y, hp: mob.hp, maxHp: mob.maxHp, state, seq, t: now - since, engaged,
    invincible: shield > 0, shield, shieldMax: B.shieldHp, shieldLeft: shield > 0 ? Math.max(0, shieldUntil - now) : 0,
    marks: marks.map(m => ({ id: m.id, kind: m.kind, x: Math.round(m.x ?? 0), y: Math.round(m.y ?? 0), r: m.r, dir: m.dir, target: m.target, p: Math.min(1, (now - m.at) / (m.hitAt - m.at)), left: Math.max(0, m.hitAt - now) })),
  });
  // 새 화면(pv 3)용: 매 틱 바뀌는 값(live)과 바뀔 때만 보내는 값(cue). 시각은 서버 절대 시각이라 cue 가 틱마다 달라지지 않는다.
  // 화면은 sky-frames.mjs 의 expandSky 로 view() 와 같은 모양을 되살린다.
  function wire(now) {
    const at = marks.filter(m => m.target).map(m => [m.id, Math.round(m.x), Math.round(m.y)]);
    return {
      live: { kind: 'sky', state, t: now - since, now, hp: mob.hp, shield, ...(at.length && { at }) },
      cue: { id: GUARDIAN_ID, name: GUARDIAN_NAME, x: mob.x, y: mob.y, maxHp: mob.maxHp, seq, engaged, shieldMax: B.shieldHp, shieldUntil: shield > 0 ? shieldUntil : 0,
        marks: marks.map(m => ({ id: m.id, kind: m.kind, r: m.r, dir: m.dir, target: m.target, at: m.at, hitAt: m.hitAt, ...(!m.target && { x: Math.round(m.x ?? 0), y: Math.round(m.y ?? 0) }) })) },
    };
  }
  const clearFor = (id, now) => clear && now - clear.at < 6000 && clear.damage.has(id)
    ? { seq: clear.at, name: GUARDIAN_NAME, count: clear.damage.size, share: Math.max(1, Math.round(100 * clear.damage.get(id) / clear.total)), ...clear.reward } : null;
  return {
    mob, mobs, step, view, wire, reset, clearFor, rise, useScroll, lastClear: () => clear, summonable: () => false, sleep() {},
    status: () => ({ deaths, scrolls }), notice: now => now - notice.seq < 5000 ? notice : null, warden: { state: () => state },
    setMode() {},   // 난이도는 하나뿐. 이게 있으면 챌린지·광폭화 처리를 건너뛴다
    respawnAt: () => state === 'dead' ? deadAt + 1e12 : 0,   // 한 판에 한 번. 다시 나타나지 않는다
  };
}

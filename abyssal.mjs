// 심해 신전 한 판. part 'field' 는 신전(필드 몬스터·3중 봉인·북쪽 문), 'lair' 는 감시자만 있는 보스방이다.
// 해류·수압은 두 곳 모두 돈다. 판정과 상태는 모두 서버가 가진다.
// raid.mjs 가 다루는 '보스' 모양(mob·mobs·step·view·reset·respawnAt·clearFor·lastClear)을 그대로 따른다.
import { ABYSSAL as A } from './balance.mjs';
import * as AREA from './abyssal-terrain.mjs';
import { abyss_lair } from './rooms.mjs';
import { createAbyssalMobs, safe } from './abyssal-mobs.mjs';
import { createWarden, WARDEN_NAME } from './abyssal-warden.mjs';

const px = o => [o.x * 4.8, o.y * 2.7];
const near = (p, [x, y], r) => Math.hypot(p.x * 4.8 - x, p.y * 2.7 - y) <= r;

export const DOOR_OPEN_TEXT = '북쪽 심연의 문이 열렸습니다!';

export function createAbyssal({ battle, rewards, part = 'field', zone = part === 'lair' ? A.lair : A.zone, eligible = () => true, onClear = () => {}, onKill = () => {}, random = Math.random }) {
  const lair = part === 'lair', area = lair ? abyss_lair : AREA;
  let modeKey = 'normal', last = null, clear = null, emptySince = null, deadAt = 0;
  const mode = () => A.modes[modeKey];
  const reward = () => mode().reward;
  const killReward = (by, m, mult) => rewards.transact(() => {
    rewards.grant({ characterId: by, xp: Math.round(A.mobReward.xp * mult), gold: Math.round(A.mobReward.gold * mult), shards: Math.round(A.mobReward.shards * mult), hunt: true });
    onKill(by, m);
  });
  const field = createAbyssalMobs({ battle, rewards, zone, mode, onKill: killReward, ...(lair && { spawns: [] }) });
  const mobs = field.list;
  const warden = createWarden({ battle, zone, mode, mobs, area, addCore: field.addCore, cores: field.cores, clearCores: field.clearCores,
    onDeath(damagers, now) {
      deadAt = now;
      for (const id of [...damagers.keys()]) if (!eligible(id)) damagers.delete(id);
      for (const id of damagers.keys()) rewards.transact(() => { rewards.grant({ characterId: id, ...reward(), hunt: true }); onClear(id); });
      clear = { at: now, damage: new Map(damagers), total: [...damagers.values()].reduce((a, b) => a + b, 0), reward: reward() };
    } });
  const carried = new Map();   // 수압: id → 누적치
  let seals, lamps, frags, got, vortexes, tablet, igniteUntil, stale, current, currentSeq = 0, notice = { seq: 0, text: '' }, started = false;
  const say = (text, now) => { notice = { seq: now, text }; };

  function resetSeals(now) {
    seals = { eye: false, chalice: false, tablet: false };
    lamps = AREA.LAMPS.map(() => 0);          // 켜진 시각(0 = 꺼짐)
    stale = AREA.LAMPS.map(() => false);      // 시간이 지나 꺼진 등불은 한 번 내려섰다가 다시 밟아야 켜진다
    igniteUntil = 0;                          // 첫 점화부터 센 마감 시각(0 = 안 세는 중)
    frags = []; got = 0;
    vortexes = new Map();                     // 사람별 마지막 피격 시각
    tablet = { at: now + A.tablet.cycleMs, held: 0 };
    started = false;
    current = { at: now + mode().currentMs, dir: 1, pushing: 0 };
    spawnFragments();
  }
  function spawnFragments() {
    const free = AREA.FRAGMENTS.map((_, i) => i).filter(i => !frags.some(f => f.i === i));
    while (frags.length < 3 && free.length) { const i = free.splice(Math.floor(random() * free.length), 1)[0]; frags.push({ i, from: 0 }); }
  }
  const vortexAt = (i, now) => {
    const a = now / A.chalice.orbitMs * Math.PI * 2 + i * Math.PI * 2 / mode().vortexCount, r = A.chalice.orbitRadius * (i % 2 ? 0.62 : 1);
    return [AREA.ALTAR[0] + Math.cos(a) * r, AREA.ALTAR[1] + Math.sin(a) * r * 0.72];
  };
  function setMode(challenge) { modeKey = challenge ? 'challenge' : 'normal'; reset(last ?? 0); }
  function reset(now) { warden.dormant(now); field.spawnField(); resetSeals(now); carried.clear(); deadAt = 0; emptySince = null; }
  resetSeals(0);

  const done = () => seals.eye && seals.chalice && seals.tablet;
  function solve(key, text, now) {
    seals[key] = true;
    say(done() ? (key === 'eye' ? '동시 점화 성공! ' : '') + '🔱 ' + DOOR_OPEN_TEXT : text, now);
  }
  function push(p, ux, uy, d, moved) { Object.assign(p, area.move(p.x, p.y, ux * d / 4.8, uy * d / 2.7)); moved.add(p); }

  function eyeSeal(alive, now) {
    const on = AREA.LAMPS.map(spot => alive.some(p => near(p, spot, A.lamp.range)));
    if (igniteUntil && now >= igniteUntil) {
      stale = lamps.map((at, i) => Boolean(at) && on[i]);
      lamps = lamps.map(() => 0); igniteUntil = 0;
      say('동시 점화 시간이 지났습니다. 다시 켜주세요.', now);
    }
    on.forEach((stood, i) => {
      if (!stood) { stale[i] = false; return; }
      if (lamps[i] || stale[i]) return;
      lamps[i] = now;
      if (!igniteUntil) { igniteUntil = now + mode().igniteWindowMs; say('동시 점화까지 ' + mode().igniteWindowMs / 1000 + '초 남았습니다!', now); }
    });
    if (lamps.filter(Boolean).length >= A.lamp.need) { igniteUntil = 0; solve('eye', '동시 점화 성공! 👁 조류의 눈동자가 열렸다', now); }
  }
  function chaliceSeal(alive, now, moved) {
    for (let i = 0; i < mode().vortexCount; i++) {
      const [vx, vy] = vortexAt(i, now);
      for (const p of alive) {
        if (!near(p, [vx, vy], A.chalice.vortexRadius) || now - (vortexes.get(p.id) ?? -1e9) < A.chalice.vortexHitMs) continue;
        if (safe(p, now)) { battle.dodged(p, now); continue; }
        vortexes.set(p.id, now);
        const [lo, hi] = mode().chaliceLoss, lost = Math.min(got, lo + Math.floor(random() * (hi - lo + 1)));
        got -= lost;
        if (lost) say('🌀 소용돌이에 파편을 ' + lost + '개 잃었다', now);
        const d = Math.hypot(p.x * 4.8 - vx, p.y * 2.7 - vy) || 1;
        push(p, (p.x * 4.8 - vx) / d || 1, (p.y * 2.7 - vy) / d, A.chalice.knockback, moved);
      }
    }
    for (let i = frags.length - 1; i >= 0; i--) {
      if (now < frags[i].from || !alive.some(p => near(p, AREA.FRAGMENTS[frags[i].i], A.chalice.range))) continue;
      frags.splice(i, 1); got++;
      spawnFragments();
      if (frags.length) frags.at(-1).from = now + A.chalice.respawnMs;
    }
    if (got >= mode().chaliceGoal) { got = mode().chaliceGoal; solve('chalice', '🏺 심연의 성배가 가득 찼다', now); }
  }
  // 발판: 서로 다른 발판에 선 서로 다른 사람
  function standing(alive) {
    const used = new Set();
    for (const [, x, y] of AREA.PLATES) { const p = alive.find(a => !used.has(a.id) && near(a, [x, y], A.tablet.radius)); if (p) used.add(p.id); }
    return used;
  }
  function tabletSeal(alive, now) {
    const on = standing(alive), need = Math.min(A.tablet.needMax, alive.length);
    tablet.held = on.size;
    if (now < tablet.at) return;
    tablet.at = now + A.tablet.cycleMs;
    if (!on.size) return;   // 아무도 도전하지 않는 파도는 지나간다
    if (on.size >= need) { solve('tablet', '🗿 해저 석판이 공명했다', now); return; }
    for (const p of alive) {
      if (!on.has(p.id)) continue;
      if (safe(p, now)) { battle.dodged(p, now); continue; }
      battle.damagePlayer(p, Math.ceil(battle.view(p.id, now).maxHp * A.tablet.hitRatio), now);
    }
    say('🌊 공명 실패 — 서로 다른 발판에 ' + need + '명이 서야 한다', now);
  }
  function tide(alive, now, dt, moved) {
    if (current.pushing) {
      if (now >= current.pushing) { current.pushing = 0; current.at = now + mode().currentMs; current.dir *= -1; return; }
      const d = mode().currentPush * dt / A.current.pushMs;
      for (const p of alive) if (!safe(p, now)) push(p, current.dir, 0, d, moved);
    } else if (now >= current.at) { current.pushing = now + A.current.pushMs; currentSeq++; }
  }
  const sheltered = p => area.BUBBLES.some(b => near(p, b, A.pressure.clearRange)) || !lair && AREA.LAMPS.some(b => near(p, b, A.pressure.clearRange));
  function pressure(alive, now, dt) {
    for (const p of alive) {
      let v = sheltered(p) ? 0 : (carried.get(p.id) ?? 0) + mode().pressurePerSec * dt / 1000;
      if (v >= A.pressure.max) {
        v = 0;
        battle.damagePlayer(p, Math.ceil(battle.view(p.id, now).maxHp * mode().pressureDamage), now);
        p.crushedUntil = now + A.pressure.slowMs;
      }
      carried.set(p.id, v);
    }
  }

  function step(now, players = []) {
    const moved = new Set();
    // 해류·석판 파도의 시계는 방에 처음 사람이 선 때부터 센다
    if (!started) { started = true; current.at = now + mode().currentMs; tablet.at = now + A.tablet.cycleMs; }
    const dt = last === null ? 0 : Math.min(100, Math.max(0, now - last));
    last = now;
    const here = players.filter(p => p.zone === zone && (p.seen === undefined || now - p.seen <= 3000));
    const alive = here.filter(p => !battle.isDown(p.id));
    for (const p of here) p.abyssSlow = 1;
    if (!alive.length) {
      emptySince ??= now;
      // 모두 떠나거나 쓰러진 채 오래되면 싸우던 감시자는 다시 잠든다(봉인은 처음부터)
      if (warden.state() !== 'dormant' && warden.state() !== 'dead' && now - emptySince >= A.resetMs) reset(now);
      return [];
    }
    emptySince = null;
    for (const p of here) if (battle.isDown(p.id)) carried.set(p.id, 0);
    if (warden.state() === 'dead' && now - deadAt >= A.respawnMs) reset(now);
    if (lair && warden.state() === 'dormant') warden.spawn(now);   // 들어서면 감시자가 깨어나 잠시 뒤 덤빈다
    if (warden.state() !== 'dead') { tide(alive, now, dt, moved); pressure(alive, now, dt); }
    if (!lair) {
      if (!seals.eye) eyeSeal(alive, now);
      if (!seals.chalice) chaliceSeal(alive, now, moved);
      if (!seals.tablet) tabletSeal(alive, now);
    }
    field.step(now, alive, dt);
    warden.step(now, alive, moved);
    for (const p of here) p.abyssSlow = (now < (p.crushedUntil ?? 0) ? A.pressure.slow : 1) * (field.slowAt(p) ? A.jellyField.slow : 1);
    return [...moved];
  }
  const view = now => warden.view(now);
  // 정화: 수압 게이지와 압착 감속을 없앤다
  const cure = id => { carried.delete(id); };
  // 감시자가 쓰러졌거나 아무도 서 있지 않아 멈춘 조류는 예고·넉백을 띄우지 않는다
  function tideView(now) {
    const running = warden.state() !== 'dead', fx = A.current.fx, dir = current.dir;
    if (running && current.pushing && now < current.pushing) return { pushing: true, dir, left: current.pushing - now, fx };
    const left = current.at - now, warn = running && left <= A.current.warnMs && left > -500;
    return { in: Math.max(0, left), dir, warn, ...(warn && { fx }) };
  }
  // 화면에 보내는 필드 상태
  function scene(now, id) {
    const open = !lair;
    return {
      part, open: !lair && done(), mode: modeKey, modeName: mode().name, seals: lair ? { eye: true, chalice: true, tablet: true } : { ...seals }, awake: lair, defeated: warden.state() === 'dead', pressure: Math.round(carried.get(id) ?? 0),
      lamps: lamps.map(at => at ? Math.max(0, igniteUntil - now) : 0), lampWindow: mode().igniteWindowMs,
      igniteUntil, igniteLeftSec: Math.max(0, Math.ceil((igniteUntil - now) / 1000)), igniteUrgentSec: A.igniteUrgentSec,
      chalice: { got, goal: mode().chaliceGoal, shards: open && !seals.chalice ? frags.filter(f => now >= f.from).map(f => AREA.FRAGMENTS[f.i]) : [] },
      vortexes: open && !seals.chalice ? Array.from({ length: mode().vortexCount }, (_, i) => vortexAt(i, now).map(Math.round)) : [],
      tablet: { in: Math.max(0, tablet.at - now), warn: A.tablet.warnMs, held: tablet.held },
      current: tideView(now),
      slows: field.fields().map(f => [Math.round(f.x), Math.round(f.y), f.r]),
      // 회피 잔상: 몬스터 id, 잔상 자리, 지난 시간
      ghosts: mobs.filter(m => m.dodgeAt && m.hp > 0 && now - m.dodgeAt < A.dodge.afterimageMs).map(m => ({ id: m.id, type: m.type, x: m.after.x, y: m.after.y, age: now - m.dodgeAt, facing: m.facing })),
      notice: notice.seq && now - notice.seq < 5000 ? { ...notice, age: now - notice.seq } : null,
    };
  }
  // 남은 봉인을 모두 풀어 북쪽 문을 연다(신전 전용)
  function unseal() { for (const key of Object.keys(seals)) seals[key] = true; igniteUntil = 0; }
  const opened = () => !lair && done();
  // 소환석: 신전에서는 봉인을 건너뛰어 문을 열고, 보스방에서는 잠들었거나 쓰러진 감시자를 바로 불러낸다
  const summonable = () => lair ? warden.state() === 'dormant' || warden.state() === 'dead' : !done();
  function forceSpawn(now) {
    if (!summonable()) return false;
    if (!lair) { unseal(); say('🔮 소환석의 힘으로 ' + DOOR_OPEN_TEXT, now); return true; }
    deadAt = 0; warden.spawn(now); say('🔮 소환석이 심해 감시자를 끌어냈다', now);
    return true;
  }
  const clearFor = (id, now) => clear && now - clear.at < 6000 && clear.damage.has(id)
    ? { seq: clear.at, name: WARDEN_NAME, count: clear.damage.size, share: Math.max(1, Math.round(100 * clear.damage.get(id) / clear.total)), ...clear.reward } : null;
  return { part, cure, unseal, opened, mob: warden.mob, mobs, step, view, scene, reset, setMode, mode: () => modeKey, reward, summonable, forceSpawn, clearFor, lastClear: () => clear, gemChance: () => mode().gemChance,
    respawnAt: () => warden.state() === 'dead' ? deadAt + A.respawnMs : 0, sleep() {}, field, warden };
}

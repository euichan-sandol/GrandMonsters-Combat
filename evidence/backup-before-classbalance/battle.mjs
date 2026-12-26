// 몬스터·플레이어의 피해, 처치 보상, 쓰러짐과 부활. 서버와 단위 테스트가 함께 쓴다.
import { randomUUID } from 'node:crypto';
import { MONSTER, PLAYER, PROGRESSION, STATS, DODGE, statsFor } from './balance.mjs';
import { moveMob, resetMob, canReach, gap, inStrike } from './monster-ai.mjs';
import { DUMMY, DUMMIES } from './maps.mjs';
import { HIT, createHitCombo } from './combo.mjs';
import { MOB_BOUNDS, isBlocked, tierAt } from './field-terrain.mjs';

export function createBattle({ rewards, monster = MONSTER, player = PLAYER, newId = randomUUID, hpBonus = () => 0, statsOf = () => ({ str: 0, dex: 0, int: 0, vit: 0, luk: 0 }), random = Math.random, onKill = () => {}, combo = createHitCombo() }) {
  // 스폰은 [x%, y%, 골드] (공통 수치) 또는 { type, x, y } (monster.types 의 티어별 수치)
  const mobs = monster.spawns.map((spawn, id) => {
    const listed = Array.isArray(spawn), type = listed ? null : spawn.type;
    const own = listed ? { gold: spawn[2] ?? monster.gold } : monster.types[type];
    const [x, y] = listed ? spawn : [spawn.x, spawn.y];
    const hp = own.hp ?? monster.hp;
    const bounds = listed ? null : MOB_BOUNDS[own.tier - 1];
    return { id, type: type ?? 'acorn', tier: own.tier ?? 1, gold: own.gold, xp: own.xp, damage: own.damage, speed: own.speed, respawnMs: own.respawnMs, windupMs: own.windupMs ?? 0, shape: own.shape ?? 'circle',
      ...(bounds && { minX: bounds[0], maxX: bounds[1] }), spawnX: x, spawnY: y, homeX: x, homeY: y, facing: 1, hp, maxHp: hp, downAt: 0, spawnId: newId() };
  });
  // 다시 나올 자리: 처음 자리 둘레에서 장애물·티어 밖·플레이어 근처를 피한다.
  function respawnPoint(m, players) {
    if (m.minX === undefined) return [m.spawnX, m.spawnY];
    for (let i = 0; i < 12; i++) {
      const px = m.spawnX * 4.8 + (random() - 0.5) * 70, py = m.spawnY * 2.7 + (random() - 0.5) * 50;
      const free = [[0, 0], [8, 0], [-8, 0], [0, 6], [0, -6]].every(([dx, dy]) => !isBlocked(px + dx, py + dy));
      const crowded = players.some(p => p.zone === 'field' && Math.hypot(p.x * 4.8 - px, p.y * 2.7 - py) < monster.aggroRange);
      if (free && !crowded && px >= m.minX && px <= m.maxX && tierAt(px).id === m.tier) return [px / 4.8, py / 2.7];
    }
    return [m.spawnX, m.spawnY];
  }
  mobs.forEach(resetMob);
  // 훈련장 허수아비: 죽지 않고, 보상·추적·반격이 없다.
  const dummies = DUMMIES.map((at, i) => ({ id: 100 + i, dummy: true, zone: 'village', x: at.x, y: at.y, hp: DUMMY.hp, maxHp: DUMMY.hp, downAt: 0, hitAt: 0, state: 'idle' }));
  let movedAt = null;
  const hits = [], hurts = [];
  // 캐릭터 id 별 체력. 나갔다 들어와도 쓰러진 상태가 유지된다.
  const lives = new Map();
  let nextHit = 1, nextHurt = 1;

  const progress = character => {
    const p = rewards.progress(character.id);
    const spec = statsFor(character.species);
    const stats = statsOf(character.id);
    // 전투 방식에 맞는 스탯만 공격력에 더해진다(근접 STR, 활 DEX, 지팡이 INT).
    const bonus = ['str', 'dex', 'int'].reduce((sum, key) => sum + (STATS[key].style === spec.style ? stats[key] * STATS[key].damage : 0), 0);
    return { ...p, attack: spec.baseAttack + (p.level - 1) * PROGRESSION.attackPerLevel + bonus };
  };
  const maxHp = id => player.hp + (rewards.progress(id).level - 1) * player.hpPerLevel + hpBonus(id) + statsOf(id).vit * STATS.vit.hp;
  function life(id) {
    let l = lives.get(id);
    if (!l) lives.set(id, l = { hp: maxHp(id), downAt: 0 });
    return l;
  }
  const isDown = id => life(id).downAt !== 0;

  // crit: { chance, multiplier, sure }. 판정은 서버에서 한 번만 하고 타격 기록에 실어 모두에게 보낸다.
  function damageMob(mob, { by, name, type, seq, amount, heavy, ranged, dx, dy, now, crit, finisher }) {
    if (mob.hp <= 0) return false;
    const bonus = combo.bonus(by, now);
    if (bonus.damage !== 1) amount = Math.round(amount * bonus.damage);
    const critical = Boolean(crit) && (crit.sure || random() < crit.chance + bonus.crit);
    if (critical) amount = Math.round(amount * crit.multiplier);
    const mark = { ...(critical && { crit: true }), ...(finisher && { finisher: true }) };
    const counted = () => { if (combo.add(by, now) >= HIT.flashAt) mark.hot = true; };
    if (mob.boss) {
      const { damage, killed } = mob.receive({ by, amount, now });
      if (damage) counted();
      if (damage) hits.push({ id: nextHit++, zone: 'boss', seq, type, mob: mob.id, by, damage, heavy, ranged, dx, dy, hp: mob.hp, at: now, ...mark });
      return killed;
    }
    let hp = Math.max(0, mob.hp - amount);
    const damage = mob.dummy ? amount : mob.hp - hp;
    if (mob.dummy) { if (hp === 0) hp = mob.maxHp; mob.hitAt = now; }
    counted();
    hits.push({ id: nextHit++, zone: mob.zone ?? 'field', seq, type, mob: mob.id, by, damage, heavy, ranged, dx, dy, hp, at: now, ...mark });
    if (mob.dummy) { mob.hp = hp; return false; }
    if (hp === 0) {
      rewards.recordKill({ killId: mob.spawnId, characterId: by, name, x: mob.x, y: mob.y, gold: mob.gold, xp: mob.xp });
      onKill(by, mob);
      mob.downAt = now; mob.slowUntil = 0;
      // 쓰러진 자리에 두었다가(드롭 위치) 다시 나올 때 스폰으로 돌린다
      Object.assign(mob, { state: 'idle', targetId: null, path: null });
    }
    mob.hp = hp;
    // 맞으면 때린 사람을 쫓는다. 너무 끌려나와 돌아가는 중에는 무시한다.
    if (hp > 0 && !mob.leashed) Object.assign(mob, { targetId: by, provokedUntil: now + monster.provokeMs });
    return hp === 0;
  }
  function damagePlayer(target, amount, now, mob = null) {
    const l = life(target.id);
    if (l.downAt || now < (target.invulnUntil ?? 0)) return false;   // 구르기 무적
    l.hp = Math.min(l.hp, maxHp(target.id));
    combo.reset(target.id);
    hurts.push({ id: nextHurt++, ...(target.zone === 'boss' && { zone: 'boss' }), player: target.id, mob, damage: Math.min(l.hp, amount), at: now });
    l.hp = Math.max(0, l.hp - amount);
    if (l.hp === 0) l.downAt = now;
    return l.hp === 0;
  }
  // 완벽 회피 기록: 다음 평타 확정 치명타 + 모두에게 보일 DODGE 표시
  function dodged(target, now) {
    target.sureCritUntil = now + DODGE.critMs;
    combo.refresh(target.id, now);
    if (!target.dodge || now - target.dodge.at > DODGE.windowMs) target.dodge = { seq: now, at: now };
  }
  // 회복한 양을 돌려준다. 쓰러졌거나 가득 차 있으면 0.
  function heal(id, amount) {
    const l = life(id);
    if (l.downAt) return 0;
    const max = maxHp(id), before = Math.min(l.hp, max);
    l.hp = Math.min(max, before + amount);
    return l.hp - before;
  }
  // 시간 경과 처리. 이번에 부활한 플레이어 목록을 돌려준다(위치가 바뀌어 저장이 필요하다).
  function step(now, players = []) {
    for (const m of mobs) {
      if (m.downAt && now - m.downAt >= (m.respawnMs ?? monster.respawnMs)) {
        [m.homeX, m.homeY] = respawnPoint(m, players);
        resetMob(m);
        Object.assign(m, { hp: m.maxHp, downAt: 0, spawnId: newId() });
      }
    }
    for (const d of dummies) if (d.hp < d.maxHp && now - d.hitAt >= DUMMY.recoverMs) d.hp = d.maxHp;
    const revived = [];
    for (const p of players) {
      const l = life(p.id);
      if (l.downAt && now - l.downAt >= player.respawnMs) {
        l.hp = maxHp(p.id); l.downAt = 0;
        Object.assign(p, player.respawnAt, { moving: false });
        revived.push(p);
      }
    }
    const targets = players.filter(p => p.zone === 'field' && !isDown(p.id) && (p.seen === undefined || now - p.seen <= monster.targetTimeoutMs));
    // 서버가 멈췄다 깨어나도 순간이동하지 않게 한 번에 100ms 까지만
    const dt = movedAt === null ? 0 : Math.min(100, Math.max(0, now - movedAt));
    movedAt = Math.max(movedAt ?? now, now);
    for (const m of mobs) {
      if (m.hp <= 0) { m.windup = null; continue; }
      // 예고 중에는 제자리에 서고, 시간이 다 되면 장판 안의 사람을 때린다
      if (m.windup) {
        if (now - m.windup.at >= m.windup.duration) strike(m, targets, now);
        continue;
      }
      moveMob(m, targets, monster, now < (m.slowUntil ?? 0) ? dt * m.slow : dt, now);
      if (!monster.attack.enabled || now - m.attackedAt < monster.attack.intervalMs) continue;
      let target = null, best = monster.attack.range;
      for (const p of targets) {
        if (!isDown(p.id) && gap(m, p) <= best && canReach(m, p, monster.attack.range)) { target = p; best = gap(m, p); }
      }
      if (target) {
        m.attackedAt = now;
        if (Math.abs(target.x - m.x) > 0.2) m.facing = target.x > m.x ? 1 : -1;
        if (!m.windupMs) { land(m, [target], now); continue; }     // 예고 없는 몬스터는 바로 때린다
        const dx = (target.x - m.x) * 4.8, dy = (target.y - m.y) * 2.7, len = Math.hypot(dx, dy);
        const area = monster.telegraph[m.shape];
        m.windup = { at: now, duration: m.windupMs, shape: m.shape, ...area, ux: len < 1 ? m.facing : dx / len, uy: len < 1 ? 0 : dy / len };
      }
    }
    return revived;
  }
  function strike(m, targets, now) {
    const area = m.windup;
    m.windup = null;
    const caught = p => !isDown(p.id) && inStrike(m, p, area) && canReach(m, p, area.radius);
    const inside = targets.filter(caught);
    for (const p of inside) if (now < (p.invulnUntil ?? 0)) dodged(p, now);     // 구르기 무적으로 흘림
    // 예고 뒤에 이동기로 장판을 직전에 빠져나감
    for (const p of targets) {
      const from = p.dash?.from;
      if (from && !inside.includes(p) && !isDown(p.id) && p.dash.at >= area.at && now - p.dash.at <= DODGE.windowMs && inStrike(m, { ...p, ...from }, area)) dodged(p, now);
    }
    land(m, inside, now);
  }
  // 빗나가도 공격 동작은 보인다
  function land(m, targets, now) {
    m.attackSeq = (m.attackSeq ?? 0) + 1; m.struckAt = now;
    for (const p of targets) damagePlayer(p, m.damage ?? monster.attack.damage, now, m.id);
  }
  const view = (id, now) => {
    const l = life(id);
    return { hp: Math.min(l.hp, maxHp(id)), maxHp: maxHp(id), respawnIn: l.downAt ? Math.max(0, player.respawnMs - (now - l.downAt)) : 0 };
  };
  return { combo, mobs, dummies, hits, hurts, progress, damageMob, damagePlayer, dodged, heal, isDown, step, view };
}

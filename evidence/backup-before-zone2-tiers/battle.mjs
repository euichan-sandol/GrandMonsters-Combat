// 몬스터·플레이어의 피해, 처치 보상, 쓰러짐과 부활. 서버와 단위 테스트가 함께 쓴다.
import { randomUUID } from 'node:crypto';
import { MONSTER, PLAYER, PROGRESSION, STATS, statsFor } from './balance.mjs';
import { moveMob, resetMob, canReach, gap } from './monster-ai.mjs';
import { DUMMY, DUMMIES } from './maps.mjs';

export function createBattle({ rewards, monster = MONSTER, player = PLAYER, newId = randomUUID, hpBonus = () => 0, statsOf = () => ({ str: 0, dex: 0, int: 0, vit: 0 }) }) {
  const mobs = monster.spawns.map(([x, y, gold = monster.gold], id) => ({ id, gold, homeX: x, homeY: y, hp: monster.hp, maxHp: monster.hp, downAt: 0, spawnId: newId() }));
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

  function damageMob(mob, { by, name, type, seq, amount, heavy, ranged, dx, dy, now }) {
    if (mob.hp <= 0) return false;
    if (mob.boss) {
      const { damage, killed } = mob.receive({ by, amount, now });
      if (damage) hits.push({ id: nextHit++, zone: 'boss', seq, type, mob: mob.id, by, damage, heavy, ranged, dx, dy, hp: mob.hp, at: now });
      return killed;
    }
    let hp = Math.max(0, mob.hp - amount);
    const damage = mob.dummy ? amount : mob.hp - hp;
    if (mob.dummy) { if (hp === 0) hp = mob.maxHp; mob.hitAt = now; }
    hits.push({ id: nextHit++, zone: mob.zone ?? 'field', seq, type, mob: mob.id, by, damage, heavy, ranged, dx, dy, hp, at: now });
    if (mob.dummy) { mob.hp = hp; return false; }
    if (hp === 0) {
      rewards.recordKill({ killId: mob.spawnId, characterId: by, name, x: mob.x, y: mob.y, gold: mob.gold });
      mob.downAt = now;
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
    hurts.push({ id: nextHurt++, ...(target.zone === 'boss' && { zone: 'boss' }), player: target.id, mob, damage: Math.min(l.hp, amount), at: now });
    l.hp = Math.max(0, l.hp - amount);
    if (l.hp === 0) l.downAt = now;
    return l.hp === 0;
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
      if (m.downAt && now - m.downAt >= monster.respawnMs) {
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
      if (m.hp <= 0) continue;
      moveMob(m, targets, monster, dt, now);
      if (!monster.attack.enabled || now - m.attackedAt < monster.attack.intervalMs) continue;
      let target = null, best = monster.attack.range;
      for (const p of targets) {
        if (!isDown(p.id) && gap(m, p) <= best && canReach(m, p, monster.attack.range)) { target = p; best = gap(m, p); }
      }
      if (target) { m.attackedAt = now; damagePlayer(target, monster.attack.damage, now, m.id); }
    }
    return revived;
  }
  const view = (id, now) => {
    const l = life(id);
    return { hp: Math.min(l.hp, maxHp(id)), maxHp: maxHp(id), respawnIn: l.downAt ? Math.max(0, player.respawnMs - (now - l.downAt)) : 0 };
  };
  return { mobs, dummies, hits, hurts, progress, damageMob, damagePlayer, heal, isDown, step, view };
}

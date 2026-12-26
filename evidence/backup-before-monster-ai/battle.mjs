// 몬스터·플레이어의 피해, 처치 보상, 쓰러짐과 부활. 서버와 단위 테스트가 함께 쓴다.
import { randomUUID } from 'node:crypto';
import { MONSTER, PLAYER, PROGRESSION, statsFor } from './balance.mjs';

export function createBattle({ rewards, monster = MONSTER, player = PLAYER, newId = randomUUID }) {
  const mobs = monster.spawns.map(([x, y], id) => ({ id, x, y, hp: monster.hp, maxHp: monster.hp, downAt: 0, spawnId: newId() }));
  const hits = [];
  // 캐릭터 id 별 체력. 나갔다 들어와도 쓰러진 상태가 유지된다.
  const lives = new Map();
  let nextHit = 1;

  const progress = character => {
    const p = rewards.progress(character.id);
    const spec = statsFor(character.species);
    return { ...p, attack: spec.baseAttack + (p.level - 1) * PROGRESSION.attackPerLevel };
  };
  const maxHp = id => player.hp + (rewards.progress(id).level - 1) * player.hpPerLevel;
  function life(id) {
    let l = lives.get(id);
    if (!l) lives.set(id, l = { hp: maxHp(id), downAt: 0 });
    return l;
  }
  const isDown = id => life(id).downAt !== 0;

  function damageMob(mob, { by, name, type, seq, amount, heavy, ranged, dx, dy, now }) {
    if (mob.hp <= 0) return false;
    const hp = Math.max(0, mob.hp - amount);
    hits.push({ id: nextHit++, seq, type, mob: mob.id, by, damage: mob.hp - hp, heavy, ranged, dx, dy, hp, at: now });
    if (hp === 0) {
      rewards.recordKill({ killId: mob.spawnId, characterId: by, name, x: mob.x, y: mob.y });
      mob.downAt = now;
    }
    mob.hp = hp;
    return hp === 0;
  }
  function damagePlayer(target, amount, now) {
    const l = life(target.id);
    if (l.downAt) return false;
    l.hp = Math.max(0, l.hp - amount);
    if (l.hp === 0) l.downAt = now;
    return l.hp === 0;
  }
  // 시간 경과 처리. 이번에 부활한 플레이어 목록을 돌려준다(위치가 바뀌어 저장이 필요하다).
  function step(now, players = []) {
    for (const m of mobs) {
      if (m.downAt && now - m.downAt >= monster.respawnMs) Object.assign(m, { hp: m.maxHp, downAt: 0, spawnId: newId() });
    }
    const revived = [];
    for (const p of players) {
      const l = life(p.id);
      if (l.downAt && now - l.downAt >= player.respawnMs) {
        l.hp = maxHp(p.id); l.downAt = 0;
        Object.assign(p, player.respawnAt, { zone: 'field', moving: false });
        revived.push(p);
      }
    }
    if (monster.attack.enabled) {
      for (const m of mobs) {
        if (m.hp <= 0 || now - (m.attackedAt ?? -Infinity) < monster.attack.intervalMs) continue;
        let target = null, best = monster.attack.range;
        for (const p of players) {
          const d = Math.hypot((p.x - m.x) * 4.8, (p.y - m.y) * 2.7);
          if (p.zone === 'field' && !isDown(p.id) && d <= best) { target = p; best = d; }
        }
        if (target) { m.attackedAt = now; damagePlayer(target, monster.attack.damage, now); }
      }
    }
    return revived;
  }
  const view = (id, now) => {
    const l = life(id);
    return { hp: l.hp, maxHp: maxHp(id), respawnIn: l.downAt ? Math.max(0, player.respawnMs - (now - l.downAt)) : 0 };
  };
  return { mobs, hits, progress, damageMob, damagePlayer, isDown, step, view };
}

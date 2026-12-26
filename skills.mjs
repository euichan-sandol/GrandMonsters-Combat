// R 스킬: 해금(Lv.5 또는 스킬북)과 시전. 시전 효과는 화면에 fx 로 보낸다. 좌표는 퍼센트, 거리는 480x270 px.
import { gearLevel } from './rewards.mjs';
import { once } from './pass.mjs';
import { RSKILL, SKILL_UNLOCK_LEVEL, DRAGON } from './balance.mjs';

export function createSkills(db, rewards) {
  db.exec('CREATE TABLE IF NOT EXISTS character_skills (character_id TEXT NOT NULL, skill TEXT NOT NULL, PRIMARY KEY (character_id,skill))');
  const find = db.prepare('SELECT skill FROM character_skills WHERE character_id=? ORDER BY skill');
  const add = db.prepare('INSERT OR IGNORE INTO character_skills VALUES (?,?)');
  const news = new Map();   // 캐릭터 id → { seq } (방금 배운 사람에게 축하)
  let seq = Date.now();
  const api = {
    unlocked: id => once(find, id, () => find.all(id).map(r => r.skill)),
    has: id => api.unlocked(id).includes('r'),
    learn(id) {
      if (add.run(id, 'r').changes !== 1) return false;
      news.set(id, { seq: ++seq });
      return true;
    },
    // 레벨 조건을 채웠으면 배운다
    sync(id) { if (!api.has(id) && gearLevel(rewards.progress(id)) >= SKILL_UNLOCK_LEVEL) api.learn(id); return api.has(id); },
    view: id => ({ unlocked: api.sync(id), level: SKILL_UNLOCK_LEVEL, news: news.get(id) ?? null }),
  };
  return api;
}

const dist = (a, b) => Math.hypot((a.x - b.x) * 4.8, (a.y - b.y) * 2.7);
export const rskillFor = species => species === DRAGON.species ? DRAGON.rskill : RSKILL[species] ?? RSKILL[0];

// 지연·연타 효과와 화면 연출 목록
export function createCasts({ keepMs = 1600 } = {}) {
  const queue = [], fx = [];
  let id = 1;
  return {
    // hit(area) 는 시간이 되면 불린다
    schedule(at, run) { queue.push({ at, run }); },
    show(zone, kind, x, y, r, now, extra) { fx.push({ id: id++, zone, kind, x, y, r, at: now, ...extra }); },
    step(now) {
      for (let i = 0; i < queue.length; i++) if (queue[i].at <= now) queue.splice(i--, 1)[0].run(now);
      while (fx.length && now - fx[0].at > keepMs) fx.shift();
    },
    view: (zone, now) => fx.filter(f => f.zone === zone).map(({ at, zone: _, ...f }) => ({ ...f, age: now - at })),
  };
}

// R 스킬 한 번. 돌려주는 값: 겨눈 곳. ctx: { foes, strike(targets, amount, opts), allies, heal, casts, facing, nearest }
export function castR(player, amount, now, ctx) {
  const spec = rskillFor(player.species), zone = player.zone;
  const [ux, uy] = ctx.facing;
  // 화면 연출용: R 스킬 표시, 쓴 사람, 변형 무기 색
  const tag = { ult: 1, by: player.id, ...(ctx.look && { v: ctx.look }) };
  const ahead = px => ({ x: player.x + ux * px / 4.8, y: player.y + uy * px / 2.7 });
  const around = (at, r) => ctx.foes().filter(m => m.hp > 0 && dist(m, at) <= r + (m.radius ?? 13));
  const aim = () => { const t = ctx.nearest(spec.range); return t ? { x: t.x, y: t.y } : ahead(spec.forward); };
  if (spec.id === 'iron') {
    player.guardUntil = now + spec.guardMs;
    ctx.casts.show(zone, 'iron', player.x, player.y, spec.radius, now, tag);
    ctx.strike(around(player, spec.radius), amount, { knockback: spec.knockback });
  } else if (spec.id === 'rain') {
    const at = aim();
    ctx.casts.show(zone, 'rain', at.x, at.y, spec.radius, now, tag);
    for (let i = 0; i < spec.waves; i++) ctx.casts.schedule(now + 250 + i * spec.everyMs, t => ctx.strike(around(at, spec.radius), amount, { at: t }));
  } else if (spec.id === 'meteor') {
    const at = aim();
    ctx.casts.show(zone, 'meteor', at.x, at.y, spec.radius, now, { ...tag, delay: spec.delayMs });
    ctx.casts.schedule(now + spec.delayMs, t => ctx.strike(around(at, spec.radius), amount, { at: t, knockback: spec.knockback, blast: true }));
  } else if (spec.id === 'quake') {
    const hit = new Set();
    spec.steps.forEach((px, i) => {
      const at = ahead(px);
      ctx.casts.show(zone, 'quake', at.x, at.y, spec.radius, now, { ...tag, delay: i * 120 });
      ctx.casts.schedule(now + i * 120, t => {
        const fresh = around(at, spec.radius).filter(m => !hit.has(m));
        fresh.forEach(m => hit.add(m));
        ctx.strike(fresh, amount, { at: t, stun: spec.stunMs, knockback: spec.knockback });
      });
    });
  } else if (spec.id === 'finale') {
    ctx.casts.show(zone, 'finale', player.x, player.y, spec.radius, now, tag);
    ctx.stage?.(spec);
  } else {
    for (const ally of ctx.allies()) {
      ctx.heal(ally, spec.heal);
      ctx.bless?.(ally, spec);
      ally.blessUntil = now + spec.buffMs;
      ctx.casts.show(zone, 'angel', ally.x, ally.y, 34, now, { ...tag, to: ally.id });
    }
  }
}

// 종족별 전투 규칙과 투사체 판정. 좌표는 480x270 논리 픽셀(퍼센트 x 4.8, y 2.7).
import { SPECIES, MONSTER, MELEE, meleeReach, WEAPON_SHOT, SKILL2, ENHANCE, GEMS } from './balance.mjs';
import { CATALOG, artOf } from './equipment.mjs';
import { CHAIN } from './combo.mjs';
import { createGrid } from './grid.mjs';
export const STYLES = { 0: 'melee', 3: 'dragon_fighter', 10: 'bow', 4: 'staff', 2: 'club', 11: 'holy', 12: 'bard' };
export const styleOf = species => STYLES[species] ?? 'melee';
export const IMPACT = { attack: 180, skill: 160, skill2: 160 };   // skin-rig.mjs 의 IMPACT_MS 와 같아야 한다
const { human, elf, skeleton, goblin, slime_nun, dragon_kin, elf_bard } = SPECIES;
export const MELEE_HALF_ANGLE = MELEE.halfAngle;
export const HIT_RADIUS = MONSTER.hitRadius, BLAST_RADIUS = skeleton.skill.blastRadius;
export const SHOTS = {
  bow:   { kind: 'arrow', speed: elf.projectileSpeed, range: elf.range, skillRange: elf.skill.range, spread: elf.skill.spread },
  staff: { kind: 'orb',   speed: skeleton.projectileSpeed, range: skeleton.range, skillRange: skeleton.skill.range },
  holy:  { kind: 'holy', speed: slime_nun.projectileSpeed, range: slime_nun.range, skillRange: slime_nun.range },
  bard:  { kind: 'note', speed: elf_bard.projectileSpeed, range: elf_bard.range, skillRange: elf_bard.range },
};
export const FIXED_WEAPONS = {
  bard:  { id: 'lute-t1', name: '나무 기타', slot: 'mainhand', attack: elf_bard.weapon.attack, trait: '소박한 음표', description: `소박한 음표. 공격력 +${elf_bard.weapon.attack}.` },
  holy:  { id: 'cross_wood', name: '나무 십자가', slot: 'mainhand', attack: slime_nun.weapon.attack, trait: '소박한 신성탄', description: `소박한 신성탄. 공격력 +${slime_nun.weapon.attack}.` },
  club:  { id: 'hammer_wood', name: '나무 망치', slot: 'mainhand', attack: goblin.weapon.attack, trait: '투박한 나무 충격파', description: `투박한 나무 충격파. 공격력 +${goblin.weapon.attack}.` },
  dragon_fighter: { id: 'claw-dragonkin', name: '용족 발톱 건틀렛', slot: 'mainhand', attack: dragon_kin.weapon.attack, trait: '용의 발톱 연타', description: `용의 발톱 연타. 공격력 +${dragon_kin.weapon.attack}.` },
  bow:   { id: 'elf-bow', name: '엘프 활', slot: 'mainhand', attack: elf.weapon.attack, trait: '기본 화살', description: `기본 화살. 공격력 +${elf.weapon.attack}.` },
  staff: { id: 'bone-staff', name: '뼈 마법 지팡이', slot: 'mainhand', attack: skeleton.weapon.attack, trait: '기본 마법구 · 작은 폭발', description: `기본 마법구 · 작은 폭발. 공격력 +${skeleton.weapon.attack}.` },
};

export const isHandSlot = slot => slot === 'mainhand' || slot === 'offhand';
// 각성석 슬롯을 셀 때 쓰는 손 장비: 기본 무기를 갖는 종족은 {base: 기본 무기, fits}, 다른 종족은 null
export function handsOf(species) {
  const style = styleOf(species), base = FIXED_WEAPONS[style];
  return base ? { base: { id: base.id, name: base.name }, fits: itemId => CATALOG[itemId]?.style === style } : null;
}
// 활·지팡이 종족은 기본 무기를 늘 갖고, 같은 계열의 상위 무기를 사면 바꿔 들 수 있다(해제하면 기본으로).
export function kit(species, equipment, id) {
  const style = styleOf(species), weapon = FIXED_WEAPONS[style];
  const mine = itemId => (CATALOG[itemId]?.species ?? species) === species;
  if (!weapon) return {
    fixed: false, allows: (slot, itemId) => mine(itemId), attackBonus: () => equipment.attackBonus(id), attackParts: () => equipment.attackParts(id), gear: () => equipment.gear(id),
    art: () => { const g = equipment.gear(id); return { main: g.main && artOf(g.main), off: g.off && artOf(g.off) }; },
    // 남의 직업 무기는 가방에는 있어도 장착 목록에는 올리지 않는다
    state: () => {
      const all = equipment.state(id);
      return { ...all, slots: all.slots.map(s => { const options = s.options.filter(o => mine(o.id)); return { ...s, options, available: s.item ? null : options[0] ?? null }; }) };
    },
    items: () => equipment.items(id),
  };
  const fits = itemId => CATALOG[itemId]?.style === style;
  const base = { id: weapon.id, name: weapon.name, attack: weapon.attack, hp: 0, trait: weapon.trait, description: weapon.description };
  // 손 장비만 다르고 방어구는 다른 종족처럼 바꿔 입는다.
  const state = () => {
    const slots = equipment.state(id).slots.map(s => {
      if (!isHandSlot(s.slot)) return s;
      const fixed = { slot: s.slot, label: s.label, fixed: true, item: null, available: null, options: [] };
      if (s.slot !== 'mainhand') return fixed;
      const worn = s.item && fits(s.item.id) ? s.item : null;
      const options = s.options.filter(o => fits(o.id));
      // 기본 무기의 강화 단계(상위 무기는 equipment 가 이미 반영)
      const level = equipment.plus(id, base.id);
      const mine = level ? { ...base, name: base.name + ' +' + level, attack: Math.round(base.attack * ENHANCE.rate[level]) } : { ...base };
      const stone = GEMS[equipment.gem?.(id, base.id)];
      if (stone) mine.gem = { short: stone.short, color: stone.color };
      if (!worn && !options.length) return { ...fixed, item: mine };
      return { slot: s.slot, label: s.label, base: !worn, item: worn ?? mine, available: null, options };
    });
    return { slots, attackBonus: slots.reduce((sum, s) => sum + (s.item?.attack ?? 0), 0) };
  };
  const main = () => { const worn = equipment.gear(id).main; return fits(worn) ? worn : weapon.id; };
  return {
    fixed: true, state, attackBonus: () => state().attackBonus, gear: () => ({ main: main(), off: null }),
    art: () => ({ main: artOf(main()), off: null }),
    attackParts: () => {
      const parts = equipment.attackParts(id);
      return main() === weapon.id ? { flat: parts.flat, weapon: weapon.attack * ENHANCE.rate[equipment.plus(id, weapon.id)] } : parts;
    },
    // 바꿀 수 있는 손 장비는 같은 계열의 주무기뿐. 해제는 기본 무기로 돌아간다.
    allows: (slot, itemId, unequip) => !isHandSlot(slot) || (slot === 'mainhand' && (unequip || fits(itemId))),
    items: () => [{ id: weapon.id, name: weapon.name, slot: weapon.slot, quantity: 1, description: weapon.description },
      // 선물·거래용으로 만든 다른 직업 무기는 가방에 보인다(장착은 allows 가 막는다)
      ...equipment.items(id).filter(i => !isHandSlot(i.slot) || fits(i.id) || CATALOG[i.id]?.crafted)],
  };
}

const ANGLE = { down: 90, 'down-right': 45, right: 0, 'up-right': -45, up: -90 };
export function facingVector(dir, flip) {
  const a = (ANGLE[dir] ?? 90) * Math.PI / 180;
  return [Math.cos(a) * (flip ? -1 : 1), Math.sin(a)];
}
const px = o => [o.x * 4.8, o.y * 2.7];
// 몸이 큰 대상(보스)은 그만큼 멀리서도 닿는다.
const reach = m => m.radius ? m.radius - HIT_RADIUS : 0;
export function nearest(mobs, from, range) {
  const [x, y] = px(from);
  let best = null, dist = range;
  for (const m of mobs) {
    const [mx, my] = px(m), d = Math.max(0, Math.hypot(mx - x, my - y) - reach(m));
    if (m.hp > 0 && d <= dist) { best = m; dist = d; }
  }
  return best;
}
// 원거리 조준: 바라보는 방향의 부채꼴 안에서 가장 가까운 대상. 몸집이 커서 조준선에 걸쳐도 맞는다.
export function aimed(mobs, from, range, half) {
  const [x, y] = px(from), [ux, uy] = facingVector(from.dir, from.flip), min = Math.cos(half * Math.PI / 180);
  return nearest(mobs.filter(m => {
    const [mx, my] = px(m), dx = mx - x, dy = my - y, d = Math.hypot(dx, dy), along = dx * ux + dy * uy;
    return d < 10 || (along > 0 && (along / d >= min || Math.abs(dx * uy - dy * ux) <= (m.radius ?? HIT_RADIUS)));
  }), from, range);
}
export function meleeTargets(mobs, from, dir, flip, range = meleeReach(), half = MELEE_HALF_ANGLE) {
  const [x, y] = px(from), [ux, uy] = facingVector(dir, flip), min = Math.cos(half * Math.PI / 180);
  return mobs.filter(m => {
    const [mx, my] = px(m), d = Math.hypot(mx - x, my - y);
    return m.hp > 0 && d - (m.radius ?? HIT_RADIUS) <= range && (d < 8 || ((mx - x) * ux + (my - y) * uy) / d >= min);
  });
}

// 발밑에서 radius 안의 모든 대상(회오리 베기)
export function aroundTargets(mobs, from, radius) {
  const [x, y] = px(from);
  return mobs.filter(m => { const [mx, my] = px(m); return m.hp > 0 && Math.hypot(mx - x, my - y) - (m.radius ?? HIT_RADIUS) <= radius; });
}

// hurt(mob, shot, dx, dy) 는 서버가 피해·보상·기록을 처리한다.
export function createProjectiles({ mobs, hurt, solid = () => false, widen = () => 0, keepMs = 700 }) {
  const shots = [], blasts = [], fields = [];
  let nextId = 1;
  // 장애물까지의 거리. 발사 때 알 수 있으므로 화면도 정확히 그 자리에서 멈춘다.
  // 바위 위에 서서 쏠 때처럼 처음부터 겹친 장애물은 빠져나갈 때까지 무시한다.
  function wallDistance(x, y, ux, uy, range) {
    let inside = solid(x, y);
    for (let d = 1; d <= range; d++) {
      const now = solid(x + ux * d, y + uy * d);
      if (!now) inside = false; else if (!inside) return d;
    }
    return null;
  }
  function fire({ style, type, seq, by, from, aim, damage, now, weapon, crit, finisher, spread: fixed, delay = 0, pierce = false, pierceMax = 0, extraRange = 0, grow = 0, gale = false }) {
    const spec = { ...SHOTS[style], ...WEAPON_SHOT[weapon] }, [x, y] = px(from), base = Math.atan2(aim[1], aim[0]);
    const fan = type === 'skill2';
    const spread = fixed ?? (fan ? SKILL2.elf.spread : type === 'skill' && spec.spread ? spec.spread : [0]);
    for (const deg of spread) {
      const a = base + deg * Math.PI / 180;
      const range = (type === 'skill' || fan ? spec.skillRange : spec.range) + extraRange;
      shots.push({
        wall: wallDistance(x, y, Math.cos(a), Math.sin(a), range), blocked: false,
        id: nextId++, seq, by, type, kind: spec.kind, w: weapon, blast: (spec.blast ?? BLAST_RADIUS) + grow, ...(gale && { gale: true }), ...(pierceMax && { max: pierceMax + 1 }), x, y, ux: Math.cos(a), uy: Math.sin(a), speed: spec.speed * (finisher && weapon === 'elf-longbow' ? 1.25 : 1),   // 에메랄드 롱보우 3타는 더 빠르다
        range, at: now, wind: (finisher ? CHAIN.finisherWindMs : IMPACT[type]) + delay, travelled: 0, end: null,
        explode: style === 'staff' && type === 'skill', damage, crit, ...((fan || pierce || pierceMax) && { pierce: true, struck: new Set() }),
        // 피니시: 지팡이는 착탄 때 작게 터진다
        ...(finisher && { finisher: true }), ...(finisher && style === 'staff' && { explode: true, blast: weapon === 'flame-staff' ? CHAIN.upgradedBlast : CHAIN.blast }),
        // 피니시 신성탄은 착탄 때 작은 빛 링으로 터진다
        ...(finisher && style === 'holy' && { explode: true, blast: slime_nun.finisherBlast }),
        // 바드의 3타는 굵은 화음 음표가 작은 음파로 터진다
        ...(finisher && style === 'bard' && { explode: true, blast: elf_bard.finisherBlast }),
      });
    }
  }
  // 날아가는 것이 있을 때만 대상의 그리드를 만든다. pad 는 가장 큰 몸집(보스)까지 닿게 하는 여유
  let grid = null, pad = HIT_RADIUS;
  function index() {
    const list = Array.isArray(mobs) ? mobs : [];
    grid = createGrid(list);
    pad = list.reduce((r, m) => Math.max(r, m.radius ?? HIT_RADIUS), HIT_RADIUS);
  }
  const nearby = (x, y, radius, by) => grid.near(x, y, radius + pad).filter(m => m.duelist === undefined || m.duelist !== by);   // 친선전: 쏜 사람 자신은 지나친다
  function explode(s, x, y, now) {
    const r = s.blast + widen(s, nearby(x, y, s.blast + 16, s.by?.id).filter(m => { const [mx, my] = px(m); return m.hp > 0 && Math.hypot(mx - x, my - y) - reach(m) <= s.blast + 8; }), now);
    blasts.push({ id: s.id, by: s.by?.id ?? s.by, x, y, r, w: s.w, at: now, ...(s.type === 'skill' && { fire: true }), ...(s.finisher && { finisher: true }) });   // fire: 폭발 스킬(Q)만 화염색
    for (const m of nearby(x, y, r, s.by?.id)) {
      const [mx, my] = px(m);
      if (m.hp > 0 && Math.hypot(mx - x, my - y) - reach(m) <= r) {
        const same = Math.hypot(mx - x, my - y) < 1;
        hurt(m, s, same ? s.ux : mx - x, same ? s.uy : my - y);
      }
    }
  }
  // 서리 장판: 정해진 간격으로 안의 대상에게 피해를 주고, 안에 있는 동안 느려진다.
  function frost({ seq, by, x, y, r, w, damage, crit, now, lasts = SKILL2.skeleton.durationMs }) {
    fields.push({ id: nextId++, seq, by, type: 'frost', x: x * 4.8, y: y * 2.7, r, w, damage, crit, at: now, ticks: 0, lasts });
  }
  function stepFields(now) {
    const { tickMs, slow } = SKILL2.skeleton;
    for (const f of fields) {
      const t = now - f.at - IMPACT.skill2, durationMs = f.lasts;
      if (t < 0) continue;
      const inside = () => nearby(f.x, f.y, f.r, f.by?.id).filter(m => { const [mx, my] = px(m); return m.hp > 0 && Math.hypot(mx - f.x, my - f.y) - reach(m) <= f.r; });
      if (t < durationMs) for (const m of inside()) { m.slowUntil = now + 300; m.slow = slow; }
      while (f.ticks * tickMs < durationMs && f.ticks * tickMs <= t) {
        f.ticks++;
        if (f.damage) for (const m of inside()) { const [mx, my] = px(m); hurt(m, f, mx - f.x || 1, my - f.y); }
      }
    }
    for (let i = fields.length - 1; i >= 0; i--) if (now - fields[i].at - IMPACT.skill2 >= fields[i].lasts) fields.splice(i, 1);
  }
  function step(now) {
    if (!fields.length && !shots.some(s => s.end === null)) grid = null; else index();
    if (grid) stepFields(now);
    for (const s of shots) {
      if (s.end !== null) continue;
      const limit = s.wall ?? s.range;
      const to = Math.min(limit, (now - s.at - s.wind) * s.speed);
      if (to <= s.travelled) continue;
      // 관통 화살: 지나가는 대상마다 한 번씩 때리고 계속 날아간다
      if (s.pierce) {
        // 가까운 것부터 때려야 관통 수 제한이 맞는다
        const found = [];
        for (const m of nearby(s.x + s.ux * (s.travelled + to) / 2, s.y + s.uy * (s.travelled + to) / 2, (to - s.travelled) / 2, s.by?.id)) {
          if (m.hp <= 0 || s.struck.has(m)) continue;
          const [mx, my] = px(m), radius = m.radius ?? HIT_RADIUS;
          const along = (mx - s.x) * s.ux + (my - s.y) * s.uy, off = Math.abs((mx - s.x) * s.uy - (my - s.y) * s.ux);
          if (off > radius) continue;
          const half = Math.sqrt(radius ** 2 - off ** 2), enter = Math.max(0, along - half);
          if (along + half < s.travelled || enter > to) continue;
          found.push({ m, enter });
        }
        let stopped = null;
        for (const { m, enter } of found.sort((a, b) => a.enter - b.enter)) {
          s.struck.add(m);
          hurt(m, s, s.ux, s.uy);
          if (s.max && s.struck.size >= s.max) { stopped = enter; break; }
        }
        if (stopped !== null) { s.travelled = s.end = stopped; continue; }
        s.travelled = to;
        if (to >= limit) { s.end = limit; s.blocked = s.wall !== null; }
        continue;
      }
      // 지난 위치에서 새 위치까지의 선분에 처음 닿는 대상
      let hit = null, first = Infinity;
      for (const m of nearby(s.x + s.ux * (s.travelled + to) / 2, s.y + s.uy * (s.travelled + to) / 2, (to - s.travelled) / 2, s.by?.id)) {
        if (m.hp <= 0) continue;
        const [mx, my] = px(m);
        const along = (mx - s.x) * s.ux + (my - s.y) * s.uy;
        const off = Math.abs((mx - s.x) * s.uy - (my - s.y) * s.ux);
        const radius = m.radius ?? HIT_RADIUS;
        if (off > radius) continue;
        const half = Math.sqrt(radius ** 2 - off ** 2), enter = Math.max(0, along - half);
        if (along + half >= s.travelled && enter <= to && enter < first) { hit = m; first = enter; }
      }
      s.travelled = to;
      if (hit) s.end = first; else if (to >= limit) { s.end = limit; s.blocked = s.wall !== null; } else continue;
      if (s.explode) explode(s, s.x + s.ux * s.end, s.y + s.uy * s.end, now);
      else if (hit) hurt(hit, s, s.ux, s.uy);
    }
    for (let i = shots.length - 1; i >= 0; i--) if (now - shots[i].at > keepMs + shots[i].wind) shots.splice(i, 1);
    while (blasts.length && now - blasts[0].at > keepMs) blasts.shift();
  }
  return {
    fire, frost, step,
    clear() { shots.length = 0; blasts.length = 0; fields.length = 0; },
    view(now) {
      return {
        shots: shots.map(({ at, damage, travelled, seq, crit, struck, ...s }) => ({ ...s, age: now - at })),
        fields: fields.map(({ at, damage, ticks, seq, crit, ...f }) => ({ ...f, by: f.by.id, age: now - at })),
        blasts: blasts.map(({ at, ...b }) => ({ ...b, age: now - at })),
      };
    },
  };
}

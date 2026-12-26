// 몬스터·플레이어의 피해, 처치 보상, 쓰러짐과 부활. 서버와 단위 테스트가 함께 쓴다.
import { once } from './pass.mjs';
import { randomUUID } from 'node:crypto';
import * as DARK from './dark-terrain.mjs';
import * as VOLCANO from './volcano-terrain.mjs';
import * as SNOW from './snow-terrain.mjs';
import { createSnowAttacks, SNOW_KINDS } from './snow-mobs.mjs';
import { createDesertAttacks, DESERT_KINDS } from './desert-mobs.mjs';
import { DESERT_AREAS, SPAWNS as DESERT_SPAWNS } from './desert-terrain.mjs';
import { DESERT_MOBS, DESERT_AGGRO, DESERT_ATTACKS } from './balance.mjs';
import { CAMPPROPS, MONSTER, DARK_MOBS, VOLCANO_MOBS, PLAYER, PROGRESSION, STATS, DODGE, JUST, statsFor, SKILL2, MP, mpFor, RSKILL, AGGRO, THREAT, FURY, REVIVE, RAGE, CHARGE, FOODS, SNOW_MOBS, SNOW_ATTACKS, GEM, DUEL, CAMP, DRAGON, GROWTH, soften, growthLevels } from './balance.mjs';
import { moveMob, resetMob, canReach, gap, inStrike, forcedTarget } from './monster-ai.mjs';
import { DUMMY, DUMMIES } from './maps.mjs';
import { createGrid } from './grid.mjs';
import { HIT, createHitCombo } from './combo.mjs';
import { finalAttack, bardStat, damageTaken } from './formulas.mjs';
import { MOB_BOUNDS, isBlocked, tierAt } from './field-terrain.mjs';

// 용족: STR·VIT 를 함께 올릴수록 크다
export const dragonStat = ({ str = 0, vit = 0 }) => str * DRAGON.scaling.str + vit * DRAGON.scaling.vit + Math.min(str, vit) * DRAGON.scaling.both;
export function createBattle({ mod = () => 0, rebirth = () => 0, rewards, aggro = AGGRO, monster = MONSTER, player = PLAYER, newId = randomUUID, hpBonus = () => 0, statsOf = () => ({ str: 0, dex: 0, int: 0, vit: 0, luk: 0 }), random = Math.random, onKill = () => {}, combo = createHitCombo(), speciesOf = () => undefined, defenseBonus = () => 0, mpBonus = () => 0, lookMs = 0, attackBonus = () => 0, canHit = () => true, gearGuard = () => null, mpRegen = () => 1, waiting = () => false, perk = () => undefined, variant = null, variantRoll = Math.random, onGolden = () => {}, form = () => null }) {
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
  // 어두운 숲 몬스터: 사냥터와 같은 규칙, 지형만 다르다
  const darkGround = { move: DARK.move, solid: DARK.isSolid, blocked: DARK.isBlocked };
  const darkMobs = DARK.SPAWNS.map(([type, px, py], i) => {
    const own = DARK_MOBS[type];
    return { id: 50 + i, type, zone: 'dark', ground: darkGround, gold: own.gold, xp: own.xp, damage: own.damage, speed: own.speed, respawnMs: own.respawnMs, windupMs: own.windupMs, intervalMs: own.intervalMs, shape: own.shape, shards: own.shards,
      // 범위 밖에 세운 길목 지킴이는 제 자리 둘레까지 움직일 수 있게 넓힌다(아니면 덤비다 말기를 매 틱 반복)
      minX: Math.min(DARK.MOB_BOUNDS[0], px - 100), maxX: Math.max(DARK.MOB_BOUNDS[1], px + 100), spawnX: px / 4.8, spawnY: py / 2.7, homeX: px / 4.8, homeY: py / 2.7, facing: 1, hp: own.hp, maxHp: own.hp, downAt: 0, spawnId: newId() };
  });
  // 화산 유적 몬스터
  const volcanoGround = { move: VOLCANO.move, solid: VOLCANO.isSolid, blocked: VOLCANO.isBlocked };
  const volcanoMobs = VOLCANO.SPAWNS.map(([type, px, py], i) => {
    const own = VOLCANO_MOBS[type];
    return { id: 70 + i, type, zone: 'volcano', ground: volcanoGround, gold: own.gold, xp: own.xp, damage: own.damage, speed: own.speed, respawnMs: own.respawnMs, windupMs: own.windupMs, intervalMs: own.intervalMs, shape: own.shape, shards: own.shards,
      minX: VOLCANO.MOB_BOUNDS[0], maxX: VOLCANO.MOB_BOUNDS[1], spawnX: px / 4.8, spawnY: py / 2.7, homeX: px / 4.8, homeY: py / 2.7, facing: 1, hp: own.hp, maxHp: own.hp, downAt: 0, spawnId: newId() };
  });
  // 설원 몬스터
  const snowGround = { move: SNOW.move, solid: SNOW.blocksProjectile, blocked: SNOW.isBlocked };
  const snowMobs = SNOW.SPAWNS.map(([type, px, py], i) => {
    const own = SNOW_MOBS[type];
    return { id: 90 + i, type, zone: 'snow', ground: snowGround, gold: own.gold, xp: own.xp, damage: own.damage, speed: own.speed, respawnMs: own.respawnMs, windupMs: own.windupMs, intervalMs: own.intervalMs, shards: own.shards, range: own.range,
      minX: SNOW.MOB_BOUNDS[0], maxX: SNOW.MOB_BOUNDS[1], spawnX: px / 4.8, spawnY: py / 2.7, homeX: px / 4.8, homeY: py / 2.7, facing: 1, hp: own.hp, maxHp: own.hp, downAt: 0, spawnId: newId() };
  });
  // 사막 서브맵(오아시스·협곡·제단) 몬스터. 번호는 130 부터
  let desertId = 130;
  const desertMobs = Object.entries(DESERT_SPAWNS).flatMap(([zone, list]) => {
    const area = DESERT_AREAS[zone], ground = { move: area.move, solid: area.blocksProjectile, blocked: area.isBlocked };
    return list.map(([type, px, py]) => {
      const own = DESERT_MOBS[type];
      return { id: desertId++, type, zone, ground, gold: own.gold, xp: own.xp, damage: own.damage, speed: own.speed, respawnMs: own.respawnMs, windupMs: own.windupMs, intervalMs: own.intervalMs, shards: own.shards, range: own.range,
        minX: 14, maxX: area.W - 8, spawnX: px / 4.8, spawnY: py / 2.7, homeX: px / 4.8, homeY: py / 2.7, facing: 1, hp: own.hp, maxHp: own.hp, downAt: 0, spawnId: newId() };
    });
  });
  // 목록은 길이가 바뀌지 않으므로 한 번만 합친다
  const allMobs = [...mobs, ...darkMobs, ...volcanoMobs, ...snowMobs, ...desertMobs];
  const everyMob = () => allMobs;
  // 야생 변이: 원래 수치를 기억해 두고, 다시 태어날 때마다 새로 굴린다
  for (const m of allMobs) m.base = { hp: m.maxHp, damage: m.damage, gold: m.gold, xp: m.xp };
  function setVariant(m, on) {
    const k = key => on ? variant[key] : 1, b = m.base;
    m.variant = on;
    m.maxHp = m.hp = Math.round(b.hp * k('hp'));
    m.damage = on ? Math.round((b.damage ?? monster.attack.damage) * variant.damage) : b.damage;
    m.gold = Math.round(b.gold * k('gold'));
    m.xp = b.xp === undefined ? undefined : Math.round(b.xp * k('xp'));
    if (on) m.radius = variant.radius; else delete m.radius;
  }
  // 다시 나올 자리: 처음 자리 둘레에서 장애물·티어 밖·플레이어 근처를 피한다.
  function respawnPoint(m, players) {
    if (m.zone) return [m.spawnX, m.spawnY];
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
  darkMobs.forEach(resetMob);
  volcanoMobs.forEach(resetMob);
  snowMobs.forEach(resetMob);
  desertMobs.forEach(resetMob);
  // 훈련장 허수아비: 죽지 않고, 보상·추적·반격이 없다.
  const dummies = DUMMIES.map((at, i) => ({ id: 100 + i, dummy: true, zone: 'village', x: at.x, y: at.y, hp: DUMMY.hp, maxHp: DUMMY.hp, downAt: 0, hitAt: 0, state: 'idle' }));
  let movedAt = null;
  const hits = [], hurts = [];
  // 캐릭터 id 별 체력. 나갔다 들어와도 쓰러진 상태가 유지된다.
  const lives = new Map();
  let nextHit = 1, nextHurt = 1;

  // parts: 착용 장비의 { weapon, flat } 공격력
  const attackInfo = (character, parts = {}, stats = statsOf(character.id)) => {
    const p = rewards.progress(character.id);
    const spec = statsFor(character.species);
    // 전투 방식에 맞는 스탯만 공격력에 더해진다(근접 STR, 활 DEX, 지팡이 INT).
    const style = spec.style === 'holy' ? 'staff' : spec.style;
    const statKey = spec.style === 'bard' ? 'int' : ['str', 'dex', 'int'].find(key => STATS[key].style === style) ?? 'str';
    return { base: spec.baseAttack + growthLevels(p.level) * PROGRESSION.attackPerLevel, weapon: parts.weapon ?? 0, flat: (parts.flat ?? 0) + attackBonus(character.id), stat: spec.style === 'dragon_fighter' ? dragonStat(stats) : spec.style === 'bard' ? bardStat(stats) : stats[statKey], statKey };
  };
  const progress = (character, parts) => ({ ...rewards.progress(character.id), attack: finalAttack(attackInfo(character, parts)) });
  // 능력치 창 미리보기: 각 스탯을 1 올렸을 때의 공격력·최대 체력. 현재 값과 같은 함수로 계산한다.
  const statPreview = (character, parts) => {
    const now = statsOf(character.id);
    return Object.fromEntries(Object.keys(now).filter(key => key !== 'statPoints').map(key => {
      const next = { ...now, [key]: now[key] + 1 };
      return [key, { attack: finalAttack(attackInfo(character, parts, next)), maxHp: hpOf(character.id, next.vit) }];
    }));
  };
  // 직업을 알면 직업별 체력, 모르면 공통 값
  const classOf = id => { const species = speciesOf(id); return species === undefined ? null : statsFor(species); };
  // 사망 후 약화: 공격력·최대 체력이 줄어든다. clock 은 마지막으로 본 서버 시각
  let clock = 0;
  const weakLeft = (id, now = clock) => Math.max(0, (rewards.weakUntil?.(id) ?? 0) - now);
  const weakness = (id, now) => weakLeft(id, now) > 0 ? 1 - PROGRESSION.death.weak : 1;
  // 음식 버프: 남은 시간이 있는 하나만
  function food(id, now = clock) {
    const f = rewards.foodOf?.(id);
    return f && f.until > now && FOODS[f.item]?.buff ? { id: f.item, left: f.until - now, buff: FOODS[f.item].buff } : null;
  }
  // perk(id, key): 착용한 장비의 고유 효과 값(balance.mjs GEAR_SKILLS)
  // 환생 전투 보너스: 콜로세움 선수는 제외
  const reborn = id => duel?.involved(id) ? 1 : 1 + rebirth(id);
  const power = (id, now) => reborn(id) * (1 + (form(id, now) ? mod(id, 'formAtk') : mod(id, 'humanAtk'))) * (1 + (form(id, now)?.attack ?? 0)) * weakness(id, now) * (mod(id, 'furyAtk') && (lives.get(id)?.fury ?? 0) >= mod(id, 'furyAt') ? 1 + mod(id, 'furyAtk') : 1) * (1 + (food(id, now)?.buff.attack ?? 0)) * (perk(id, 'frenzyAtk') && frenzy(id, now) ? 1 + perk(id, 'frenzyAtk') : 1) * (1 + anthem(id, now));
  const hpOf = (id, vit = statsOf(id).vit) => { const c = classOf(id) ?? player; return Math.round(reborn(id) * (1 + mod(id, 'hpPct')) * (c.hp + growthLevels(rewards.progress(id).level) * c.hpPerLevel + hpBonus(id) + soften(vit, GROWTH.statKnee, GROWTH.statK) * STATS.vit.hp) * weakness(id) * (1 + (food(id)?.buff.hp ?? 0)) * (1 + (perk(id, 'hpPct') ?? 0)) * (1 - (hex(id)?.hp ?? 0))); };
  // 응답 한 벌 안에서는 같은 사람의 최대 체력을 한 번만 계산한다(접속자 10명 × 응답 10개)
  const maxHp = id => once(hpOf, id, () => hpOf(id));
  // 방어력(점수): 직업 기본 + 장비
  const defense = id => (classOf(id)?.defense ?? 0) + defenseBonus(id);
  function life(id) {
    let l = lives.get(id);
    if (!l) lives.set(id, l = { hp: maxHp(id), downAt: 0 });
    // 레벨업(여러 단계 포함): 새 최대치로 HP·MP 를 가득 채운다. 쓰러져 있으면 살아나지 않는다.
    if (rewards.takeLevelUp?.(id) && !l.downAt) Object.assign(l, { hp: maxHp(id), mp: undefined, hpCarry: 0 });
    return l;
  }
  const isDown = id => life(id).downAt !== 0;
  // MP 는 HP 처럼 서버 메모리에만 둔다(mp 가 없으면 가득). 회복은 구역에 따라 regen 에서 더한다.
  const maxMp = id => { const m = mpFor(speciesOf(id)); return m.max + (rewards.progress(id).level - 1) * m.perLevel + mpBonus(id); };
  function mpNow(id, now) {
    const l = life(id), max = maxMp(id);
    return l.mp === undefined ? max : Math.min(max, l.mp);
  }
  function setMp(id, value) { life(id).mp = Math.max(0, Math.min(maxMp(id), value)); }
  const mpBoost = id => 1 + mod(id, 'mpBoost');   // 비전의 각성석
  // 공격·스킬·피격: 마을 밖에서는 잠시 회복이 멈춘다
  function engage(id, now) { life(id).combatAt = now; }
  // 마을: HP·MP 가 빠르게 찬다. 밖: 비전투일 때만 MP 가 천천히 찬다.
  function regen(id, zone, now) {
    clock = Math.max(clock, now);
    const l = life(id), dt = Math.min(1000, Math.max(0, now - (l.regenAt ?? now))) / 1000;
    l.regenAt = now;
    if (l.downAt || !dt) return;
    if (l.fury && now - (l.combatAt ?? -Infinity) >= FURY.restMs) l.fury = Math.max(0, l.fury - FURY.decayPerSec * dt);
    if (l.rage && !rageState(id, now).frenzyUntil && now - (l.combatAt ?? -Infinity) >= RAGE.restMs) l.rage = Math.max(0, l.rage - RAGE.decayPerSec * dt);
    const resting = zone === 'shore' && !duel?.involved(id);
    const home = zone === 'village' || zone === 'inn';
    // 모닥불 곁: 초당 최대치의 CAMP.regen 만큼 HP·MP
    if (resting && camp(id)) { if (l.mp !== undefined) setMp(id, l.mp + CAMP.regen * mpBoost(id) * maxMp(id) * dt); l.hpCarry = (l.hpCarry ?? 0) + CAMP.regen * maxHp(id) * dt; const whole = Math.floor(l.hpCarry); l.hp = Math.min(maxHp(id), l.hp + whole); l.hpCarry -= whole; return; }
    // 통나무 의자·돗자리에서 쉬는 동안: 조금 더 찬다
    if (resting && lounge(id)) { if (l.mp !== undefined) setMp(id, l.mp + CAMPPROPS.regen * mpBoost(id) * maxMp(id) * dt); l.restCarry = (l.restCarry ?? 0) + CAMPPROPS.regen * maxHp(id) * dt; const n = Math.floor(l.restCarry); l.hp = Math.min(maxHp(id), l.hp + n); l.restCarry -= n; }
    const rate = home ? MP.village : now - (l.combatAt ?? -Infinity) >= MP.restMs ? mpFor(speciesOf(id)).rest ?? MP.rest : 0;
    if (rate && l.mp !== undefined) setMp(id, l.mp + rate * mpRegen(id) * mpBoost(id) * maxMp(id) * dt);
    const max = maxHp(id);
    if (!home || l.hp >= max) { l.hpCarry = 0; return; }
    l.hpCarry = (l.hpCarry ?? 0) + MP.villageHp * max * dt;
    const whole = Math.floor(l.hpCarry);
    l.hp = Math.min(max, l.hp + whole); l.hpCarry -= whole;
  }
  // 1레벨 소모량을 레벨에 따른 최대치 비율로 늘린다(장비·도감의 MP 보너스는 여유분으로 남는다)
  function skillCost(id, slot) {
    const m = mpFor(speciesOf(id));
    if (slot === 'skill3' && RSKILL[speciesOf(id)]?.flatMp) return RSKILL[speciesOf(id)].mp;
    return Math.round((slot === 'skill3' ? (speciesOf(id) === DRAGON.species ? DRAGON.rskill : RSKILL[speciesOf(id)] ?? RSKILL[0]).mp : m[slot]) * (m.max + (rewards.progress(id).level - 1) * m.perLevel) / m.max * (1 - mod(id, 'mpCut')));
  }
  function spendMp(id, cost, now) {
    const mp = mpNow(id, now);
    if (mp < cost) return false;
    setMp(id, mp - cost);
    return true;
  }
  // 평타 값을 치른다(물리 직업은 0). false 면 MP 가 모자라 약한 탄이 나간다.
  function spendBasic(id, finisher, now) {
    const basic = mpFor(speciesOf(id)).basic;
    return !basic || spendMp(id, basic[finisher ? 1 : 0], now);
  }
  // 마법·신성 평타가 적에게 맞으면 MP 를 돌려받는다. 한 번 휘두르거나 쏜 것(seq)마다 한 번만.
  function feedMp(id, seq, finisher, now) {
    const back = mpFor(speciesOf(id)).onHit;
    if (!back) return;
    const l = life(id), fed = l.fed ??= [];
    if (fed.includes(seq)) return;
    fed.push(seq); if (fed.length > 12) fed.shift();
    gainMp(id, back[finisher ? 1 : 0] * mpBoost(id), now);
  }
  // 흡혈: 각성석은 최대 HP 비율(내부 대기), '광폭화 유지'는 광분 중 준 피해의 비율
  function leech(id, amount, now) {
    const vamp = mod(id, 'vamp'), drain = mod(id, 'frenzyLeech');
    if (vamp && now - (life(id).vampAt ?? -Infinity) >= GEM.vampCdMs) { life(id).vampAt = now; heal(id, Math.max(1, Math.round(maxHp(id) * vamp))); }
    const steal = mod(id, 'lifesteal');
    if (steal && amount > 0) heal(id, Math.max(1, Math.round(Math.min(amount * 0.05, maxHp(id) * steal))));
    if (drain && frenzy(id, now)) heal(id, Math.max(1, Math.round(amount * drain)));
  }
  // 돌려주는 값: 실제로 찬 양
  function gainMp(id, amount, now) { const before = mpNow(id, now); setMp(id, before + amount); return Math.round(mpNow(id, now) - before); }

  // crit: { chance, multiplier, sure }. 판정은 서버에서 한 번만 하고 타격 기록에 실어 모두에게 보낸다.
  let links = null, meter = null;   // meter: GM 의 DPS 계측(dps.mjs)
  const poisoned = new Map();   // 몬스터 → 독
  const useLinks = value => { links = value; };
  function damageMob(mob, { by, name, type, seq, amount, heavy, ranged, dx, dy, now, crit, finisher, blast, pierce }) {
    if (mob.hp <= 0 || mob.escaping || (mob.burrowed && !pierce)) return false;
    const fixed = amount;   // GM 고정 피해는 아래 배율을 모두 무시한다
    if (!canHit(mob, by)) return false;   // 다른 파티의 보스방
    const bonus = combo.bonus(by, now);
    if (bonus.damage !== 1) amount = Math.round(amount * bonus.damage);
    const venom = type === 'poison';   // 독 지속 피해는 연계·콤보·분노를 만들지 않는다
    const cursed = hex(by);   // 스핑크스의 저주
    if (cursed) { amount = Math.max(1, Math.round(amount * (1 - cursed.damage))); if (crit && !crit.sure) crit = { ...crit, chance: Math.max(0, crit.chance - cursed.crit) }; }
    if (now < (mob.guardUntil ?? 0)) amount = Math.max(1, Math.round(amount * DESERT_ATTACKS.sand_golem.guardTaken));
    if (!venom && mod(by, 'stunnedDmg') && now < (mob.stunUntil ?? 0)) amount = Math.round(amount * (1 + mod(by, 'stunnedDmg')));
    if (!venom) amount = Math.round(amount * (1 + mod(by, 'dealtDmg') + (finisher ? mod(by, 'finisherDmg') : 0) + (type === 'attack' ? 0 : mod(by, 'skillDmg'))));
    if ((type === 'attack' || type === 'skill2') && mod(by, 'strikeDmg')) amount = Math.round(amount * (1 + mod(by, 'strikeDmg')));
    if (!venom && perk(by, 'vsSlow') && now < (mob.slowUntil ?? 0)) amount = Math.round(amount * perk(by, 'vsSlow'));
    if (mob.duelist !== undefined) return duelHit(mob, { by, type, seq, amount, now, crit, finisher });
    const link = venom || pierce ? null : links?.strike(mob, { by, type, ranged, finisher, blast, amount, now });
    if (link) amount = link.amount;
    if (now < (mob.groggyUntil ?? 0)) amount = Math.round(amount * SNOW_ATTACKS.snow_charger.groggyDamage);   // 벽에 박은 눈사람
    const critical = Boolean(crit) && (crit.sure || random() < crit.chance + bonus.crit + (link?.crit ?? 0));
    if (critical) amount = Math.round(amount * crit.multiplier);
    if (pierce) amount = fixed;
    const mark = { ...(critical && { crit: true }), ...(finisher && { finisher: true }) };
    const counted = () => {
      if (venom) return;
      if (type === 'attack' && !mob.dummy) feedMp(by, seq, finisher, now);
      if (!mob.dummy) leech(by, amount, now);
      link?.done(critical); if (combo.add(by, now) >= HIT.flashAt) mark.hot = true; if (!mob.dummy && type !== 'bash') stoke(by, seq, now);
      const toxic = perk(by, 'toxic');
      if (toxic && !(poisoned.get(mob)?.until > now) && random() < toxic.chance)
        poisoned.set(mob, { by, name, spawnId: mob.spawnId, left: toxic.ticks, everyMs: toxic.everyMs, next: now + toxic.everyMs, until: now + toxic.ticks * toxic.everyMs, damage: Math.max(1, Math.round(amount * toxic.ratio)) });
    };
    // 전사가 때린 일반·소환 몹은 잠깐 전사를 계속 노린다
    if (!mob.boss && !mob.dummy && speciesOf(by) === 0) Object.assign(mob, { holdBy: by, holdUntil: now + FURY.holdMs });
    if (mob.boss || mob.receive) {   // 보스, 그리고 피해를 스스로 판정하는 심해 몬스터
      const { damage, killed } = mob.receive({ by, amount, now, pierce });
      if (damage) meter?.dealt(by, damage, mob, now, killed);
      if (damage) counted();
      if (damage) hits.push({ id: nextHit++, zone: mob.zone ?? 'boss', seq, type, mob: mob.id, by, damage, heavy, ranged, dx, dy, hp: mob.hp, at: now, ...mark });
      return killed;
    }
    let hp = Math.max(0, mob.hp - amount);
    const damage = mob.dummy ? amount : mob.hp - hp;
    if (mob.dummy) { if (hp === 0) hp = mob.maxHp; mob.hitAt = now; }
    if (damage) meter?.dealt(by, damage, mob, now, false);
    counted();
    hits.push({ id: nextHit++, zone: mob.zone ?? 'field', seq, type, mob: mob.id, by, damage, heavy, ranged, dx, dy, hp, at: now, ...mark });
    if (mob.dummy) { mob.hp = hp; return false; }
    // 황금 보물 고블린: 기여자를 적어 두고, 보상은 goblin.mjs 쪽에서. 쫓아오지 않는다.
    if (mob.golden) {
      (mob.fighters ??= new Map()).set(by, name ?? mob.fighters.get(by));
      mob.hp = hp;
      if (hp === 0) { mob.downAt = now; onGolden(mob, now); }
      return hp === 0;
    }
    if (hp === 0 && mob.add) {
      // 보스가 부른 잡몹: 바닥 드롭 없이 경험치·골드만. 치우는 것은 boss.mjs
      mob.killedBy = by;
      atomic(() => { rewards.rewardBoss({ characterId: by, xp: mob.xp, gold: mob.gold }); onKill(by, mob); });
      Object.assign(mob, { hp: 0, downAt: now, windup: null });
      return true;
    }
    if (hp === 0) {
      atomic(() => {
        rewards.recordKill({ killId: mob.spawnId, characterId: by, name, x: mob.x, y: mob.y, gold: mob.gold, xp: mob.xp, zone: mob.zone ?? 'field', shards: mob.shards ?? 1 });
        onKill(by, mob);
      });
      mob.downAt = now; mob.slowUntil = 0; mob.tauntUntil = mob.holdUntil = mob.markUntil = mob.stunUntil = 0;
      mob.markHits = null; mob.charge = null; mob.groggyUntil = 0;
      // 쓰러진 자리에 두었다가(드롭 위치) 다시 나올 때 스폰으로 돌린다
      Object.assign(mob, { state: 'idle', targetId: null, path: null });
    }
    mob.hp = hp;
    // 맞으면 때린 사람을 쫓는다. 너무 끌려나와 돌아가는 중에는 무시한다.
    if (hp > 0 && !mob.leashed) { const held = now < (mob.tauntUntil ?? 0) ? mob.tauntBy : now < (mob.holdUntil ?? 0) ? mob.holdBy : by; Object.assign(mob, { targetId: held, provokedUntil: now + monster.provokeMs }); }
    return hp === 0;
  }
  // 고블린 분노: 평타·스킬로 맞힌 적 하나마다 차고, 가득 차면 잠깐 광분. 광분이 끝나면 0
  function rageState(id, now) {
    const l = life(id);
    if (l.frenzyUntil && now >= l.frenzyUntil) Object.assign(l, { frenzyUntil: 0, rage: 0 });
    return l;
  }
  function addRage(id, value, now) {
    const l = rageState(id, now);
    if (l.frenzyUntil || l.downAt) return;
    l.rage = Math.min(RAGE.max, (l.rage ?? 0) + value);
    if (l.rage >= RAGE.max) l.frenzyUntil = now + RAGE.frenzyMs + (perk(id, 'frenzyMs') ?? 0) + mod(id, 'frenzyMs');
  }
  function stoke(by, seq, now) {
    if (speciesOf(by) !== RAGE.species) return;
    const l = life(by);
    if (l.rageSeq !== seq) Object.assign(l, { rageSeq: seq, rageGot: 0 });
    const gain = Math.min(RAGE.perHit, RAGE.perHitCap - l.rageGot);
    if (gain > 0) { l.rageGot += gain; l.combatAt = now; addRage(by, gain, now); }
  }
  const rage = (id, now) => Math.floor(rageState(id, now).rage ?? 0);
  const frenzy = (id, now) => Math.max(0, (rageState(id, now).frenzyUntil ?? 0) - now);
  let god = () => false;
  let anthem = () => 0;   // 앙코르의 공격력 버프
  const useAnthem = value => { anthem = value; };
  let hex = () => null;
  function damagePlayer(target, amount, now, mob = null) {
    clock = Math.max(clock, now);
    const l = life(target.id);
    if (god(target.id)) return false;   // GM 무적
    if (l.downAt || now < (target.invulnUntil ?? 0)) return false;   // 구르기 무적
    l.hp = Math.min(l.hp, maxHp(target.id));
    l.combatAt = now; l.hurtAt = now;
    combo.reset(target.id);
    const blessed = (now < (target.blessUntil ?? 0) ? SKILL2.slime_nun.defense : 0) + (now < (target.guardUntil ?? 0) ? RSKILL[0].guard : 0);   // 신성 파동 보호
    const guard = gearGuard(target.id), grit = guard && l.hp <= maxHp(target.id) * guard.hpBelow ? guard.defense : 0;
    // 점감 방어 뒤에 버프(%)를 곱한다. 버프 합은 60% 까지
    const shout = now < (target.furyUntil ?? 0) ? target.furyGuard : 0;   // 도발 함성
    amount = Math.max(1, Math.round(damageTaken(amount, defense(target.id)) * (1 - Math.min(0.6, blessed + grit + shout + mod(target.id, 'guard') + (form(target.id, now)?.guard ?? mod(target.id, 'humanGuard'))))));
    let soaked = 0;
    if (l.shield && now < l.shield.until) { soaked = Math.min(l.shield.left, amount); l.shield.left -= soaked; amount -= soaked; }
    hurts.push({ id: nextHurt++, ...(target.zone && target.zone !== 'field' && { zone: target.zone }), player: target.id, mob, damage: Math.min(l.hp, amount), at: now, ...(soaked && { shielded: soaked }) });
    if (speciesOf(target.id) === RAGE.species) addRage(target.id, Math.min(l.hp, amount) * RAGE.takenRate, now);
    if (target.charge) target.charge.at = now;   // 맞으면 충전이 1단부터 다시
    if (speciesOf(target.id) === 0) l.fury = Math.min(FURY.max, (l.fury ?? 0) + Math.min(l.hp, amount) * FURY.takenRate * (perk(target.id, 'furyRate') ?? 1));
    // 보호막: 남은 만큼 먼저 막고, 없으면 확률로 새로 친다(다음 타격부터 막는다)
    const barrier = perk(target.id, 'barrier');
    if (barrier && !(l.shield && now < l.shield.until && l.shield.left > 0) && random() < barrier.chance)
      l.shield = { until: now + barrier.ms, left: Math.round(maxHp(target.id) * barrier.ratio) };
    if (!target.dueling) meter?.taken(target.id, Math.min(l.hp, amount), l.hp <= amount, target.zone ?? 'field', now);
    l.hp = Math.max(0, l.hp - amount);
    if (l.hp === 0 && target.dueling) return true;   // 친선전: 쓰러짐·패널티 없이 결투만 끝난다
    if (l.hp === 0) rewards.clearFood?.(target.id);   // 음식 버프는 쓰러지면 사라진다
    // 사망 패널티는 여기서가 아니라 마을 귀환이 확정될 때 매긴다(기도로 일어나면 면제)
    if (l.hp === 0) Object.assign(l, { downAt: now, fury: 0, rage: 0, frenzyUntil: 0, wait: player.respawnMs, giveUp: false, owe: true });
    return l.hp === 0;
  }
  // 혈염 공명: 최대 체력의 ratio 만큼 가져간다. HP 가 skipBelow 비율 이하면 건드리지 않는다. 가져간 양을 돌려준다.
  function drain(id, ratio, skipBelow) {
    const l = life(id), max = maxHp(id);
    if (l.downAt || god(id)) return 0;
    l.hp = Math.min(l.hp, max);
    if (l.hp <= max * skipBelow) return 0;
    const take = Math.min(Math.round(max * ratio), l.hp - 1);
    if (take <= 0) return 0;
    l.hp -= take;
    return take;
  }
  const atomic = fn => rewards.transact ? rewards.transact(fn) : fn();
  // 친선전: 상대 플레이어를 때리면 방어·보호막·회피를 그대로 거치고 피해만 DUEL.DAMAGE_SCALE 배
  let duel = null, camp = () => false, lounge = () => false;
  function duelHit(mob, { by, type, seq, amount, now, crit, finisher }) {
    const target = mob.target;
    if (!duel?.active(by, target.id)) return false;
    if (now < (target.invulnUntil ?? 0)) { dodged(target, now); return false; }
    if (crit && (crit.sure || random() < crit.chance)) amount *= crit.multiplier;
    const before = life(target.id).hp;
    const ko = damagePlayer(target, Math.max(1, Math.round(amount * DUEL.DAMAGE_SCALE)), now);
    const dealt = before - life(target.id).hp;
    if (type === 'attack') feedMp(by, seq, finisher, now);
    leech(by, dealt, now); combo.add(by, now); if (type !== 'bash') stoke(by, seq, now);
    life(by).combatAt = now;
    if (ko) duel.ko(target.id, now);
    return ko;
  }
  // 결투 시작·끝: HP·MP 를 가득 채우고 버프성 상태를 비운다
  function restore(id) {
    Object.assign(life(id), { hp: maxHp(id), mp: maxMp(id), downAt: 0, giveUp: false, owe: false, shield: null, hpCarry: 0, fury: 0, rage: 0, frenzyUntil: 0 });
  }
  // 완벽 회피 기록: 다음 평타 확정 치명타 + 모두에게 보일 DODGE 표시
  function dodged(target, now) {
    if (now < (target.coopUntil ?? 0)) return;   // 협동 기술의 무적은 완벽 회피로 치지 않는다
    // 용족 백스텝의 무적 구간에서 흘렸거나 빠져나갔으면 2단계 타격이 강해진다(한 번만)
    if (target.backstep) links?.backstep?.(target, now);
    target.sureCritUntil = now + DODGE.critMs;
    if (now >= (target.justReadyAt ?? 0)) {
      target.justReadyAt = now + JUST.cooldownMs;
      target.hasteUntil = now + JUST.hasteMs;
      target.just = { seq: now, at: now };
    }
    combo.refresh(target.id, now);
    if (!target.dodge || now - target.dodge.at > DODGE.windowMs) { target.dodge = { seq: now, at: now }; links?.dodge(target, now); }
  }
  function penalize(target, now) {
    const l = life(target.id);
    if (!l.owe) return;
    l.owe = false;
    const lost = rewards.penalize?.(target.id, now);
    if (lost) target.penalty = { seq: now, ...lost };
  }
  // 기도로 그 자리에서 일어난다
  function raise(target, now, free = false) {
    const l = life(target.id);
    if (!l.downAt) return false;
    if (REVIVE.waivePenalty || free) l.owe = false; else penalize(target, now);
    Object.assign(l, { downAt: 0, giveUp: false, hp: Math.max(1, Math.round(maxHp(target.id) * REVIVE.hp)), mp: Math.round(maxMp(target.id) * REVIVE.mp) });
    return true;
  }
  // '바로 귀환'
  function giveUp(id) { const l = life(id); if (!l.downAt) return false; l.giveUp = true; return true; }
  const fury = id => Math.floor(life(id).fury ?? 0);
  const useFury = id => { life(id).fury = 0; };
  const threatOf = id => THREAT[speciesOf(id)] ?? 1;
  // 회복한 양을 돌려준다. 쓰러졌거나 가득 차 있으면 0.
  const shield = (id, now) => { const s = life(id).shield; return s && now < s.until && s.left > 0 ? s.until - now : 0; };
  // 맹독 반지: 걸린 몬스터에게 간격마다 피해. 쓰러졌거나 다시 태어났으면 지운다
  function venomStep(now) {
    for (const [mob, v] of poisoned) {
      if (mob.hp <= 0 || mob.spawnId !== v.spawnId) { poisoned.delete(mob); continue; }
      if (now < v.next) continue;
      v.next += v.everyMs;
      if (--v.left <= 0) poisoned.delete(mob);
      damageMob(mob, { by: v.by, name: v.name, type: 'poison', seq: 0, amount: v.damage, heavy: false, ranged: false, dx: 0, dy: 0, now });
    }
  }
  function heal(id, amount) {
    const l = life(id);
    if (l.downAt) return 0;
    const max = maxHp(id), before = Math.min(l.hp, max);
    l.hp = Math.min(max, before + amount);
    return l.hp - before;
  }
  // 시간 경과 처리. 이번에 부활한 플레이어 목록을 돌려준다(위치가 바뀌어 저장이 필요하다).
  function step(now, players = []) {
    venomStep(now);
    for (const m of everyMob()) {
      if (m.downAt && now - m.downAt >= (m.respawnMs ?? monster.respawnMs)) {
        [m.homeX, m.homeY] = respawnPoint(m, players);
        resetMob(m);
        if (variant) setVariant(m, variantRoll() < variant.chance);
        Object.assign(m, { stunUntil: 0, hp: m.maxHp, downAt: 0, spawnId: newId() });
      }
    }
    for (const d of dummies) if (d.hp < d.maxHp && now - d.hitAt >= DUMMY.recoverMs) d.hp = d.maxHp;
    const revived = [];
    clock = Math.max(clock, now);
    for (const p of players) {
      const l = life(p.id);
      if (!l.downAt) continue;
      const held = waiting(p);
      l.wait = held ? REVIVE.waitMs : player.respawnMs;
      if (held === 'praying') l.wait = Math.max(l.wait, now - l.downAt + 100);   // 기도 중에는 데려가지 않는다
      if (l.giveUp || now - l.downAt >= l.wait) {
        penalize(p, now);
        l.hp = maxHp(p.id); l.downAt = 0; l.mp = undefined; l.giveUp = false;
        Object.assign(p, player.respawnAt, { moving: false });
        revived.push(p);
      }
    }
    const awake = players.filter(p => !isDown(p.id) && (p.seen === undefined || now - p.seen <= monster.targetTimeoutMs));
    const inZone = Object.fromEntries(['field', 'dark', 'volcano', 'snow', 'oasis', 'canyon', 'sphinx'].map(z => [z, awake.filter(p => p.zone === z)]));
    // 서버가 멈췄다 깨어나도 순간이동하지 않게 한 번에 100ms 까지만
    const dt = movedAt === null ? 0 : Math.min(100, Math.max(0, now - movedAt));
    movedAt = Math.max(movedAt ?? now, now);
    // 구역별 플레이어를 그리드에 담아 몬스터는 근처 사람만 살핀다
    const grids = Object.fromEntries(Object.entries(inZone).map(([z, list]) => [z, createGrid(list)]));
    for (const m of everyMob()) {
      const zone = m.zone ?? 'field', targets = inZone[zone];
      // 빈 구역 절전: 사람이 없고 제자리에서 쉬는 몬스터는 계산하지 않는다(복귀 중이면 끝까지 돌아간다)
      if (!targets.length && m.state !== 'chase' && m.state !== 'return' && !m.leashed && !m.windup && !m.charge && !(now < (m.stunUntil ?? 0))) continue;
      const around = radius => targets.length ? grids[zone].near(m.x * 4.8, m.y * 2.7, radius) : targets;
      if (m.hp <= 0) { m.windup = null; if (m.burrowed || m.guardUntil) desertAttacks.calm(m); continue; }
      if (now < (m.stunUntil ?? 0)) { m.windup = null; m.charge = null; if (m.burrowed) desertAttacks.calm(m); continue; }     // 기절: 제자리, 공격 없음
      const special = SNOW_KINDS.has(m.type);
      if (special && snowAttacks.act(m, targets, now, dt)) continue;
      const sandy = DESERT_KINDS.has(m.type);
      if (sandy && desertAttacks.act(m, targets, now, dt)) continue;
      // 예고 중에는 제자리에 서고, 시간이 다 되면 장판 안의 사람을 때린다
      if (m.windup) {
        if (now - m.windup.at >= m.windup.duration) strike(m, targets, now);
        continue;
      }
      // 타임 슬라이싱: 새 상대 찾기만 lookMs 간격으로 나눠서 한다(이동·추적은 매번)
      const looks = !lookMs || now >= (m.lookAt ?? now);
      if (lookMs && looks) m.lookAt = now + (m.lookAt === undefined ? (1 + m.id % 5) * lookMs / 5 : lookMs);
      const forced = forcedTarget(m, targets, now);
      moveMob(m, targets, aggro[m.type] ? { ...monster, ...aggro[m.type] } : monster, now < (m.slowUntil ?? 0) ? dt * m.slow : dt, now, m.ground, looks ? around : () => []);
      if (!monster.attack.enabled || now - m.attackedAt < (m.intervalMs ?? monster.attack.intervalMs)) continue;
      const range = m.range ?? monster.attack.range;
      let target = null, best = range;
      for (const p of forced ? [forced] : around(range)) {
        if (!isDown(p.id) && gap(m, p) <= best && canReach(m, p, range, m.ground)) { target = p; best = gap(m, p); }
      }
      if (target) {
        m.attackedAt = now;
        if (Math.abs(target.x - m.x) > 0.2) m.facing = target.x > m.x ? 1 : -1;
        if (special) { snowAttacks.start(m, target, now); continue; }
        if (sandy) { desertAttacks.start(m, target, now); continue; }
        if (!m.windupMs) { land(m, [target], now); continue; }     // 예고 없는 몬스터는 바로 때린다
        const dx = (target.x - m.x) * 4.8, dy = (target.y - m.y) * 2.7, len = Math.hypot(dx, dy);
        const area = monster.telegraph[m.shape];
        m.windup = { at: now, duration: m.windupMs, shape: m.shape, ...area, ux: len < 1 ? m.facing : dx / len, uy: len < 1 ? 0 : dy / len };
      }
    }
    snowAttacks.step(inZone.snow, now, dt);
    desertAttacks.step([...inZone.oasis, ...inZone.canyon, ...inZone.sphinx], now, dt);
    return revived;
  }
  function strike(m, targets, now) {
    const area = m.windup;
    m.windup = null;
    const caught = p => !isDown(p.id) && inStrike(m, p, area) && canReach(m, p, area.radius, m.ground);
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
    clock = Math.max(clock, now);
    const l = life(id);
    return { hp: Math.min(l.hp, maxHp(id)), maxHp: maxHp(id), mp: Math.floor(mpNow(id, now)), maxMp: maxMp(id), respawnIn: l.downAt ? Math.max(0, (l.wait ?? player.respawnMs) - (now - l.downAt)) : 0, ...(speciesOf(id) === 0 && { fury: fury(id) }), ...(speciesOf(id) === RAGE.species && { rage: rage(id, now), frenzy: frenzy(id, now) }), ...(shield(id, now) && { shield: shield(id, now) }) };
  };
  const desertAttacks = createDesertAttacks({ damagePlayer, dodged, isDown });
  const snowAttacks = createSnowAttacks({ damagePlayer, dodged, isDown, chill: (id, n, now) => cold?.add(id, n, now) });
  let cold = null;
  const useCold = c => { cold = c; };
  const useGod = fn => { god = fn; };
  return { useMeter: value => { meter = value; }, restore, hpNow: id => life(id).hp, hurtAt: id => life(id).hurtAt, useDuel: rule => { duel = rule; }, shield: (id, ratio, ms, now) => { life(id).shield = { until: now + ms, left: Math.round(maxHp(id) * ratio) }; }, useCamp: warm => { camp = warm; }, useLounge: f => { lounge = f; }, setVariant: (m, on) => variant && setVariant(m, on), shield, useCold, useGod, snowMobs, snowShots: snowAttacks.view, snowAttacks, desertMobs, desertShots: desertAttacks.view, desertAttacks, useHex: f => { hex = f; }, useLinks, useAnthem, rage, frenzy, raise, giveUp, fury, useFury, threatOf, combo, mobs, darkMobs, volcanoMobs, dummies, hits, hurts, progress, attackInfo, statPreview, damageMob, damagePlayer, dodged, heal, drain, spendMp, spendBasic, gainMp, defense, weakLeft, power, food, maxMp, engage, regen, skillCost, isDown, step, view };
}

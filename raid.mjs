// 보스방 인스턴스. 보스방에 들어가면 혼자(또는 파티) 전용 방이 새로 생기고 그 안에 보스가 한 마리씩 있다.
// 방 안에 있는 사람의 zone 은 'boss#3' 처럼 번호가 붙는다. 화면·지형·DB 에는 baseZone() 으로 번호를 뗀 값을 쓴다.
// 재도전 대기는 보스를 처치한 캐릭터에게만 걸리고 게임 DB 에 저장한다(자동 백업에도 함께 담긴다).
import { SPAWN, DOORS, pct, mmss, baseZone } from './maps.mjs';
import { BOSS_PERSONAL_COOLDOWN } from './balance.mjs';

export const cooldownText = ms => '재도전 대기 ' + mmss(ms) + ' — 시간이 지나면 다시 도전할 수 있어요.';
export const FIGHTING_TEXT = '파티가 다른 난이도로 도전 중이에요.';
// out: 들어갈 수 없을 때 밀려날 자리
export const ROOMS = {
  boss: { out: { zone: 'village', ...SPAWN } },
  mushroom: { out: { zone: 'dark', ...pct(...DOORS.mushroom.back) } },
  altar: { out: { zone: 'volcano', ...pct(...DOORS.altar.back) } },
  anubis: { out: { zone: 'desert', ...pct(360, 262) } },
  throne: { out: { zone: 'snow', ...pct(...DOORS.throne.back) } },
  abyssal_sanctum: { out: { zone: 'desert', ...pct(540, 300) } },
  abyssal_lair: { out: { zone: 'desert', ...pct(540, 300) } },
  sky_citadel: { out: { zone: 'village', ...pct(...DOORS.sky_citadel.back) } },
};
export const isRoom = zone => Object.hasOwn(ROOMS, baseZone(zone));

/**
 * create(zone, key) → { boss, ... }: 그 방의 보스를 새로 만든다. setup(inst): 챌린지 방을 켠다. remove(inst): 빈 방을 치운다.
 * barred(zone, player, challenge) → 들어갈 수 없는 까닭 또는 null. exempt(id): 대기·제한을 받지 않는 사람(GM)
 */
export function createRaid({ db, party, create, setup = () => {}, remove = () => {}, barred = () => null, exempt = () => false, wanted = () => false }) {
  db.exec('CREATE TABLE IF NOT EXISTS boss_cooldown (character_id TEXT NOT NULL, boss TEXT NOT NULL, until INTEGER NOT NULL, PRIMARY KEY (character_id, boss))');
  const load = db.prepare('SELECT until FROM boss_cooldown WHERE character_id=? AND boss=?');
  const save = db.prepare('INSERT INTO boss_cooldown (character_id,boss,until) VALUES (?,?,?) ON CONFLICT(character_id,boss) DO UPDATE SET until=excluded.until');
  const sweep = db.prepare('DELETE FROM boss_cooldown WHERE until<=?');
  const instances = new Map();   // 'boss#3' → { key, zone, inside:Set, challenge, ... }
  let next = 1;

  const alive = (inst, now) => !(inst.boss.respawnAt() > now);
  // 이 사람이나 파티원이 안에 있고 보스가 살아 있는 방
  const shared = (zone, id, now) => {
    const mates = party.members(id);
    return [...instances.values()].find(i => i.zone === zone && alive(i, now) && (i.inside.has(id) || mates.some(m => m !== id && i.inside.has(m)))) ?? null;
  };
  const remaining = (zone, id, now) => exempt(id) ? 0 : Math.max(0, (load.get(id, zone)?.until ?? 0) - now);

  // 들어갈 수 있는지만 본다. challenge: true·false 는 난이도를 고른 입장, undefined 는 걸어 들어온 것
  function check(player, now, { challenge } = {}) {
    const zone = baseZone(player.zone), mine = shared(zone, player.id, now);
    const left = remaining(zone, player.id, now);
    // 처치 전에 안에 있던 사람이 다시 접속한 경우는 대기 중이 아니므로 따로 볼 것이 없다
    if (left > 0) return { ok: false, reason: 'cooldown', text: cooldownText(left) };
    if (mine && challenge !== undefined && mine.challenge !== challenge) return { ok: false, reason: 'fighting', text: FIGHTING_TEXT };
    const why = exempt(player.id) ? null : barred(zone, player, mine ? mine.challenge : Boolean(challenge));
    if (why) return { ok: false, reason: 'challenge-locked', text: why };
    return { ok: true, inst: mine };
  }
  function open(zone, challenge, now) {
    const key = zone + '#' + next++;
    const inst = { key, zone, inside: new Set(), challenge: false, ...create(zone, key) };
    instances.set(key, inst);
    if (challenge) setup(inst, now);
    return inst;
  }
  // 보스방 자리(번호 없는 zone)에 선 사람을 방에 넣는다. 못 들어가면 player 는 그대로 두고 까닭을 돌려준다
  function enter(player, now, options = {}) {
    const zone = baseZone(player.zone), found = check(player, now, options);
    if (!found.ok) return found;
    const inst = found.inst ?? open(zone, (options.challenge ?? wanted(zone, player)) === true, now);
    inst.inside.add(player.id);
    player.zone = inst.key;
    return { ok: true, key: inst.key };
  }
  // 못 들어간 사람을 방 밖 자리로 돌려놓는다
  const eject = player => Object.assign(player, ROOMS[baseZone(player.zone)].out, { moving: false });

  return {
    enter, check, remaining, eject,
    get: key => instances.get(key) ?? null,
    all: () => [...instances.values()],
    // 처치 보상·피해 판정: 그 방 안에 있는 사람
    holds: (key, id) => Boolean(instances.get(key)?.inside.has(id)),
    // 내(파티) 방의 보스와 싸우는 중인가(원정 포탈 표시)
    fighting: (zone, id, now) => { const inst = shared(zone, id, now); return Boolean(inst && inst.boss.view(now).engaged); },
    penalize(zone, id, now) { sweep.run(now); save.run(id, baseZone(zone), now + BOSS_PERSONAL_COOLDOWN[baseZone(zone)]); },
    // 매 틱: 방 자리에 온 사람을 넣고, 안에 있는 사람을 다시 세고, 빈 방을 치운다
    update(now, players) {
      const ejected = [];
      // 이미 방 번호가 있는 사람부터 센다(파티원이 같은 틱에 들어와도 같은 방으로)
      for (const inst of instances.values()) inst.inside = new Set(players.filter(p => p.zone === inst.key).map(p => p.id));
      for (const p of players) {
        if (!isRoom(p.zone) || instances.has(p.zone)) continue;
        p.zone = baseZone(p.zone);
        const done = enter(p, now);
        if (!done.ok) { eject(p); ejected.push({ player: p, text: done.text }); }
      }
      for (const inst of [...instances.values()]) if (!inst.inside.size) { instances.delete(inst.key); remove(inst); }
      return { ejected };
    },
  };
}

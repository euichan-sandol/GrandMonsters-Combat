// 파티: 구성은 DB 에 저장해 서버를 다시 켜도 남는다. 접속이 끊기면 3분 동안 '자리비움'으로 두었다가 뺀다. id 는 캐릭터 id.
import { PARTY, PARTY_AWAY_MS } from './balance.mjs';

export function createParty({ max = PARTY.max, inviteMs = PARTY.inviteMs, db = null, awayMs = PARTY_AWAY_MS, now: started = Date.now() } = {}) {
  const of = new Map();        // 캐릭터 id → { leader, members: [id, …] } (파티원이 같은 객체를 공유)
  const invites = new Map();   // 받는 사람 id → { from, at }
  const fail = reason => ({ ok: false, reason });
  const away = new Map();      // 캐릭터 id → 자리를 비운 시각
  db?.exec('CREATE TABLE IF NOT EXISTS party_members (character_id TEXT PRIMARY KEY, leader_id TEXT NOT NULL, seq INTEGER NOT NULL)');
  if (db) {
    const groups = new Map();
    for (const r of db.prepare('SELECT character_id AS id, leader_id AS leader FROM party_members ORDER BY leader_id, seq').all()) {
      if (!groups.has(r.leader)) groups.set(r.leader, { leader: r.leader, members: [] });
      groups.get(r.leader).members.push(r.id);
      of.set(r.id, groups.get(r.leader));
      away.set(r.id, started);
    }
  }
  function save() {
    if (!db) return;
    db.exec('DELETE FROM party_members');
    const put = db.prepare('INSERT INTO party_members (character_id,leader_id,seq) VALUES (?,?,?)');
    for (const party of new Set(of.values())) party.members.forEach((id, i) => put.run(id, party.leader, i));
  }
  const pending = (id, now) => {
    const invite = invites.get(id);
    if (invite && now - invite.at >= inviteMs) { invites.delete(id); return null; }
    return invite ?? null;
  };
  function leave(id) {
    const party = of.get(id);
    if (!party) return fail('none');
    party.members.splice(party.members.indexOf(id), 1);
    of.delete(id);
    away.delete(id);
    // 파티장이 나가면 가장 먼저 들어온 사람이 이어받고, 혼자 남으면 해산
    if (party.leader === id) party.leader = party.members[0];
    if (party.members.length < 2) for (const rest of party.members) { of.delete(rest); away.delete(rest); }
    save();
    return { ok: true };
  }
  return {
    invite(from, to, now) {
      if (from === to) return fail('self');
      const party = of.get(from);
      if (party && party.leader !== from) return fail('leader');
      if (party && party.members.length >= max) return fail('full');
      if (of.has(to)) return fail('busy');
      const other = pending(to, now);
      if (other && other.from !== from) return fail('pending');
      invites.set(to, { from, at: now });
      return { ok: true };
    },
    accept(id, now) {
      const invite = pending(id, now);
      if (!invite) return fail('expired');
      invites.delete(id);
      if (of.has(id)) return fail('busy');
      let party = of.get(invite.from);
      if (party && party.leader !== invite.from) return fail('expired');
      if (party && party.members.length >= max) return fail('full');
      if (!party) { party = { leader: invite.from, members: [invite.from] }; of.set(invite.from, party); invites.delete(invite.from); }
      party.members.push(id);
      of.set(id, party);
      save();
      return { ok: true };
    },
    decline(id) { return invites.delete(id) ? { ok: true } : fail('expired'); },
    leave,
    // 접속 종료: 파티에서 빠지고, 주고받은 초대도 지운다
    remove(id) {
      leave(id);
      invites.delete(id);
      for (const [to, invite] of invites) if (invite.from === id) invites.delete(to);
    },
    // 접속이 끊김: 초대만 지우고 파티 자리는 잠시 남긴다
    disconnect(id, now) {
      invites.delete(id);
      for (const [to, invite] of invites) if (invite.from === id) invites.delete(to);
      if (of.has(id)) away.set(id, now);
    },
    back(id) { away.delete(id); },
    isAway: id => away.has(id),
    sweep(now) { for (const [id, since] of away) if (now - since >= awayMs) leave(id); },
    members: id => of.get(id)?.members ?? [],
    leader: id => of.get(id)?.leader ?? null,
    invitation(id, now) {
      const invite = pending(id, now);
      return invite ? { from: invite.from, left: inviteMs - (now - invite.at) } : null;
    },
    // 몬스터 처치 경험치 분배. same(id): 처치한 사람과 같은 구역에 접속해 있는가.
    // 함께 있는 파티원이 있으면 처치자는 bonus 만큼 더 받고, 그 파티원들은 share 만큼 받는다.
    xpShare(killer, xp, same) {
      const mates = (of.get(killer)?.members ?? []).filter(id => id !== killer && same(id));
      if (!mates.length || !(xp > 0)) return [];
      return [{ id: killer, xp: Math.round(xp * PARTY.bonus) }, ...mates.map(id => ({ id, xp: Math.round(xp * PARTY.share) }))];
    },
  };
}

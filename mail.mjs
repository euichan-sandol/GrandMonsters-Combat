// 비동기 우편함: 접속하지 않은 사람에게도 보낸다. 7일 안에 안 찾으면 보낸 사람에게 반송(반송분은 찾을 때까지 보관).
import { MAIL } from './balance.mjs';
import { Refused } from './parcel.mjs';

export function createMail(db, { rewards, parcels }) {
  db.exec('CREATE TABLE IF NOT EXISTS mail (id INTEGER PRIMARY KEY AUTOINCREMENT, to_id TEXT NOT NULL, from_id TEXT, from_name TEXT NOT NULL, parts TEXT NOT NULL, note TEXT NOT NULL, sent_at INTEGER NOT NULL, expires_at INTEGER)');
  const byName = db.prepare('SELECT id,species FROM characters WHERE name=?');
  const insert = db.prepare('INSERT INTO mail (to_id,from_id,from_name,parts,note,sent_at,expires_at) VALUES (?,?,?,?,?,?,?)');
  const bounce = db.prepare("UPDATE mail SET to_id=from_id, from_id=NULL, note='반송: 7일 동안 찾아가지 않았어요', expires_at=NULL WHERE expires_at<=? AND from_id IS NOT NULL");
  const rows = db.prepare('SELECT id,from_name AS fromName,parts,note,sent_at AS sentAt,expires_at AS expiresAt FROM mail WHERE to_id=? ORDER BY id DESC');
  const row = db.prepare('SELECT parts FROM mail WHERE id=? AND to_id=?');
  const erase = db.prepare('DELETE FROM mail WHERE id=?');
  const count = db.prepare('SELECT COUNT(*) AS n FROM mail WHERE to_id=?');
  const sweep = now => bounce.run(now);

  return {
    sweep,
    count: id => count.get(id).n,
    view(player, now) {
      sweep(now);
      return { fee: MAIL.fee, items: rows.all(player.id).map(r => ({ ...r, parts: JSON.parse(r.parts) })), mine: parcels.list(player.id) };
    },
    send(player, { to, item }, now) {
      const found = typeof to === 'string' ? byName.all(to.trim()) : [];
      if (!found.length) return { ok: false, reason: 'noname' };
      if (found.length > 1) return { ok: false, reason: 'ambiguous' };
      if (found[0].id === player.id) return { ok: false, reason: 'self' };
      return parcels.attempt(() => {
        if (!rewards.spendGold(player.id, MAIL.fee)) throw new Refused('gold');
        const part = parcels.take(player, item);
        insert.run(found[0].id, player.id, player.name, JSON.stringify([part]), '', now, now + MAIL.ttlMs);
        return { name: part.name };
      });
    },
    // 게임이 보내는 우편(제작 완성품·환불). 만료가 없다. 트랜잭션 안에서 부른다.
    system(to, parts, note, now) { insert.run(to, null, '마을 우체국', JSON.stringify(parts), note, now, null); },
    claim(player, id, now) {
      sweep(now);
      return parcels.attempt(() => {
        const found = Number.isSafeInteger(id) && row.get(id, player.id);
        if (!found) throw new Refused('gone');
        erase.run(id);
        const parts = JSON.parse(found.parts);
        for (const part of parts) parcels.give(player, part);
        return { name: parts.map(p => p.name).join(', ') };
      });
    },
  };
}

import { randomBytes, randomUUID } from "node:crypto";

// In-memory parties exist only while someone is playing or joining. Tickets are
// private, single-use and bound to the character token. Codes only select a party.
const TTL = 15000;
export class RaidParties {
  #parties = new Map();

  prune(now = Date.now()) {
    for (const [id, p] of this.#parties) {
      for (const [ticket, r] of p.pending) if (now >= r.expires) p.pending.delete(ticket);
      if (!p.pending.size && !p.members.size) this.#parties.delete(id);
    }
  }
  exists(id, now = Date.now()) { this.prune(now); return this.#parties.has(id); }

  reserve(token, code, now = Date.now()) {
    if (typeof token !== "string" || !token) return null;
    this.prune(now);
    let p;
    if (code === undefined) {
      let publicCode;
      do { publicCode = randomBytes(5).toString("hex").toUpperCase(); }
      while ([...this.#parties.values()].some(v => v.code === publicCode));
      p = { id: randomUUID(), code: publicCode, pending: new Map(), members: new Map() };
      this.#parties.set(p.id, p);
    } else {
      if (typeof code !== "string" || !/^[0-9A-F]{10}$/.test(code)) return null;
      p = [...this.#parties.values()].find(v => v.code === code);
    }
    if (!p || p.pending.size + p.members.size >= 2 ||
        [...p.pending.values()].some(r => r.token === token) ||
        [...p.members.values()].includes(token)) return null;
    const ticket = randomUUID();
    p.pending.set(ticket, { token, expires: now + TTL, sid: null });
    return { partyId: p.id, ticket, code: p.code };
  }

  claim(partyId, ticket, token, sid, now = Date.now()) {
    this.prune(now);
    const r = this.#parties.get(partyId)?.pending.get(ticket);
    if (!r || r.token !== token || r.sid !== null) return false;
    r.sid = sid;
    return true;
  }
  join(partyId, ticket, sid, now = Date.now()) {
    this.prune(now);
    const p = this.#parties.get(partyId), r = p?.pending.get(ticket);
    if (!r || r.sid !== sid) return false;
    p.pending.delete(ticket);
    p.members.set(sid, r.token);
    return true;
  }
  code(partyId) { return this.#parties.get(partyId)?.code ?? ""; }
  cancel(partyId, ticket) {
    this.#parties.get(partyId)?.pending.delete(ticket);
    this.prune();
  }
  leave(partyId, sid) {
    this.#parties.get(partyId)?.members.delete(sid);
    this.prune();
  }
}

// 유저 간 거래와 파티원 선물. 신청·창 상태는 서버 메모리에만 두고, 물건 이동은 한 트랜잭션으로 한다.
// 확정 직전에 소유·수량·가방·직업을 모두 다시 확인하므로, 올려 둔 뒤 팔거나 옮겨도 복사되지 않는다.
import { gearLevel } from './rewards.mjs';
import { BAG_SIZE, POTION_MAX, MATERIALS, ITEMS, TRADE } from './balance.mjs';
import { CATALOG, STARTER_ITEMS } from './equipment.mjs';
import { styleOf, isHandSlot } from './combat.mjs';

const WALLET_NAMES = { shard: '마정석 조각', ...MATERIALS };
class Refused extends Error { constructor(reason, who) { super(reason); this.reason = reason; this.who = who; } }
const empty = () => ({ gold: 0, items: [] });

export function createTrade(db, { rewards, equipment, storage }) {
  const potionQty = db.prepare('SELECT qty FROM potions WHERE character_id=? AND item_id=?');
  const potionRows = db.prepare('SELECT item_id,qty FROM potions WHERE character_id=? AND qty>0');
  const addPotion = db.prepare('INSERT INTO potions (character_id,item_id,qty) VALUES (?,?,?) ON CONFLICT(character_id,item_id) DO UPDATE SET qty=qty+excluded.qty');
  const takePotion = db.prepare('UPDATE potions SET qty=qty-? WHERE character_id=? AND item_id=? AND qty>=?');
  const requests = new Map();   // 받는 사람 id → { from, at }
  const sessions = new Map();   // 참가자 id → session(두 사람이 같은 객체)
  const notes = new Map();      // id → { seq, text, at }
  let seq = 0;
  const note = (id, text, now) => notes.set(id, { seq: seq = Math.max(seq + 1, now), text, at: now });

  // 건넬 수 있는 것: 착용하지 않은 장비(연습 장비 제외), 물약·음식·책, 마정석 조각, 대장간 재료
  function tradable(id) {
    const wallet = rewards.progress(id);
    return [
      ...equipment.items(id).map(i => i.id).filter(i => !STARTER_ITEMS.includes(i) && !equipment.equipped(id, i)).map(i => {
        const plus = equipment.plus(id, i);
        const craft = equipment.craftView(id, i);
        return { kind: 'gear', id: i, name: CATALOG[i].name + (plus ? ' +' + plus : ''), qty: 1, ...craft };
      }),
      ...potionRows.all(id).filter(p => ITEMS[p.item_id]).map(p => ({ kind: 'potion', id: p.item_id, name: ITEMS[p.item_id].name, qty: p.qty })),
      ...(wallet.shards > 0 ? [{ kind: 'shard', id: 'shard', name: WALLET_NAMES.shard, qty: wallet.shards }] : []),
      ...Object.keys(MATERIALS).map(k => ({ kind: k, id: k, name: MATERIALS[k], qty: rewards.material(id, k) })).filter(m => m.qty > 0),
    ];
  }

  // 화면이 보낸 내용을 정리한다. 가진 것보다 많거나 모르는 항목이면 null
  function cleanOffer(id, offer) {
    const gold = offer?.gold ?? 0, items = offer?.items ?? [];
    if (!Number.isSafeInteger(gold) || gold < 0 || gold > rewards.progress(id).gold) return null;
    if (!Array.isArray(items) || items.length > TRADE.slots) return null;
    const have = new Map(tradable(id).map(e => [e.kind + ':' + e.id, e])), seen = new Set(), out = [];
    for (const item of items) {
      const key = item?.kind + ':' + item?.id, mine = have.get(key), qty = item?.qty ?? 1;
      if (!mine || seen.has(key) || !Number.isSafeInteger(qty) || qty < 1 || qty > mine.qty) return null;
      seen.add(key);
      out.push({ kind: mine.kind, id: mine.id, qty, name: mine.name, ...(mine.quality && { quality: mine.quality, ...(mine.engraving && { engraving: mine.engraving }) }) });
    }
    return { gold, items: out };
  }

  // 한 방향 이동. 트랜잭션 안에서만 부른다.
  function move(from, to, offer) {
    if (offer.gold) {
      if (!rewards.spendGold(from.id, offer.gold)) throw new Refused('gold', from.id);
      rewards.addGold(to.id, offer.gold);
    }
    for (const { kind, id, qty } of offer.items) {
      if (kind === 'gear') {
        const item = CATALOG[id];
        if (!item || STARTER_ITEMS.includes(id) || equipment.equipped(from.id, id)) throw new Refused('gone', from.id);
        if (equipment.owns(to.id, id)) throw new Refused('owned', to.id);
        if (isHandSlot(item.slot) && styleOf(to.species) !== (item.style ?? 'melee')) throw new Refused('species', to.id);
        if (item.level && gearLevel(rewards.progress(to.id)) < item.level) throw new Refused('level', to.id);
        const plus = equipment.plus(from.id, id), mark = equipment.mark(from.id, id);
        const gem = equipment.gem(from.id, id);
        equipment.setGem(from.id, id, null);   // 끼운 각성석은 장비와 함께 넘어간다
        if (!equipment.remove(from.id, id)) throw new Refused('gone', from.id);
        equipment.grant(to.id, id);
        equipment.setPlus(to.id, id, plus);
        equipment.setMark(to.id, id, mark);
        equipment.setGem(to.id, id, gem);
      } else if (kind === 'potion') {
        if (takePotion.run(qty, from.id, id, qty).changes !== 1) throw new Refused('gone', from.id);
        if ((potionQty.get(to.id, id)?.qty ?? 0) + qty > POTION_MAX) throw new Refused('stack', to.id);
        addPotion.run(to.id, id, qty);
      } else if (kind === 'shard') {
        if (!rewards.spendShards(from.id, qty)) throw new Refused('gone', from.id);
        rewards.grant({ characterId: to.id, xp: 0, gold: 0, shards: qty });
      } else {
        if (!Object.hasOwn(MATERIALS, kind) || !rewards.spendMaterial(from.id, kind, qty)) throw new Refused('gone', from.id);
        rewards.addMaterial(to.id, kind, qty);
      }
    }
  }
  // 양쪽 물건을 한 번에 바꾼다. 하나라도 안 되면 전부 되돌린다.
  function exchange(a, offerA, b, offerB) {
    equipment.ensure(a.id); equipment.ensure(b.id);
    try {
      rewards.transact(() => {
        const before = { a: storage.bag(a).used, b: storage.bag(b).used };
        move(a, b, offerA);
        move(b, a, offerB);
        for (const [side, who] of [['a', a], ['b', b]]) if (storage.bag(who).used > Math.max(BAG_SIZE, before[side])) throw new Refused('bag', who.id);
      });
      return { ok: true };
    } catch (error) {
      if (error instanceof Refused) return { ok: false, reason: error.reason, who: error.who };
      throw error;
    }
  }

  function cancel(id, why, now) {
    const s = sessions.get(id);
    if (!s) return false;
    for (const side of [s.a, s.b]) { sessions.delete(side.id); note(side.id, why, now); }
    return true;
  }
  const other = (s, id) => s.a.id === id ? s.b : s.a;

  return {
    tradable,
    exchange,
    cancel,
    busy: id => sessions.has(id),
    request(from, to, now) {
      if (from.id === to.id) return { ok: false, reason: 'self' };
      if (from.zone !== to.zone) return { ok: false, reason: 'far' };
      if (sessions.has(from.id) || sessions.has(to.id)) return { ok: false, reason: 'busy' };
      const pending = requests.get(to.id);
      if (pending && pending.from !== from.id && now - pending.at < TRADE.requestMs) return { ok: false, reason: 'busy' };
      requests.set(to.id, { from: from.id, name: from.name, at: now });
      return { ok: true };
    },
    accept(player, partner, now) {
      const request = requests.get(player.id);
      if (!request || now - request.at >= TRADE.requestMs || partner?.id !== request.from) return { ok: false, reason: 'expired' };
      requests.delete(player.id); requests.delete(partner.id);
      if (player.zone !== partner.zone) return { ok: false, reason: 'far' };
      if (sessions.has(player.id) || sessions.has(partner.id)) return { ok: false, reason: 'busy' };
      const side = p => ({ id: p.id, name: p.name, at: { x: p.x, y: p.y, zone: p.zone }, offer: empty(), ready: false, confirm: false });
      const s = { a: side(partner), b: side(player), version: 1, since: now };
      sessions.set(player.id, s); sessions.set(partner.id, s);
      return { ok: true };
    },
    requester: (id, now) => { const r = requests.get(id); return r && now - r.at < TRADE.requestMs ? r.from : null; },
    decline(id) { return requests.delete(id) ? { ok: true } : { ok: false, reason: 'expired' }; },
    // 올린 것이 바뀌면 양쪽의 준비·확정을 모두 푼다
    offer(player, offer) {
      const s = sessions.get(player.id);
      if (!s) return { ok: false, reason: 'none' };
      const clean = cleanOffer(player.id, offer);
      if (!clean) return { ok: false, reason: 'invalid' };
      (s.a.id === player.id ? s.a : s.b).offer = clean;
      for (const side of [s.a, s.b]) side.ready = side.confirm = false;
      s.version++;
      return { ok: true, version: s.version };
    },
    // version: 화면이 보고 있던 내용. 그 사이 상대가 바꿨으면 거절한다.
    ready(player, version) {
      const s = sessions.get(player.id);
      if (!s) return { ok: false, reason: 'none' };
      if (version !== s.version) return { ok: false, reason: 'changed' };
      (s.a.id === player.id ? s.a : s.b).ready = true;
      return { ok: true };
    },
    // a, b 는 지금 접속 중인 캐릭터(직업·구역 확인용)
    confirm(player, partner, version, now) {
      const s = sessions.get(player.id);
      if (!s) return { ok: false, reason: 'none' };
      if (version !== s.version) return { ok: false, reason: 'changed' };
      if (!s.a.ready || !s.b.ready) return { ok: false, reason: 'notready' };
      const mine = s.a.id === player.id ? s.a : s.b;
      mine.confirm = true;
      if (!s.a.confirm || !s.b.confirm) return { ok: true, waiting: true };
      if (!partner || partner.id !== other(s, player.id).id) { cancel(player.id, '상대가 나가 거래가 취소됐어요', now); return { ok: false, reason: 'offline' }; }
      const a = s.a.id === player.id ? player : partner, b = a === player ? partner : player;
      sessions.delete(s.a.id); sessions.delete(s.b.id);   // 먼저 닫아 두 번 처리되지 않게
      const done = exchange(a, s.a.offer, b, s.b.offer);
      for (const side of [s.a, s.b]) note(side.id, done.ok ? '거래가 끝났어요' : '거래 실패: ' + (TRADE.reasons[done.reason] ?? done.reason) + (done.who === side.id ? ' (내 쪽)' : ' (상대 쪽)'), now);
      return done.ok ? { ok: true, done: true } : done;
    },
    // 게임 진행마다: 움직이거나 맞거나 쓰러지거나 나가면 취소
    step(now, find, isDown, hurts = []) {
      for (const s of new Set(sessions.values())) {
        for (const side of [s.a, s.b]) {
          const p = find(side.id);
          const why = !p ? '상대가 나가 거래가 취소됐어요'
            : p.zone !== side.at.zone || Math.hypot((p.x - side.at.x) * 4.8, (p.y - side.at.y) * 2.7) > TRADE.moveTolerance ? '이동해서 거래가 취소됐어요'
            : isDown(side.id) || hurts.some(h => h.player === side.id && h.at > s.since) ? '공격받아 거래가 취소됐어요' : null;
          if (why) { cancel(side.id, why, now); break; }
        }
      }
    },
    remove(id, now) { cancel(id, '상대가 나가 거래가 취소됐어요', now); requests.delete(id); notes.delete(id); },
    view(id, now) {
      const s = sessions.get(id), request = requests.get(id), noted = notes.get(id);
      const out = {};
      if (request && now - request.at < TRADE.requestMs) out.request = { from: request.from, name: request.name };
      if (noted && now - noted.at < 5000) out.note = { seq: noted.seq, text: noted.text };
      if (s) {
        const mine = s.a.id === id ? s.a : s.b, theirs = other(s, id);
        const side = x => ({ name: x.name, ...x.offer, ready: x.ready, confirm: x.confirm });
        out.session = { version: s.version, mine: side(mine), theirs: side(theirs), tradable: tradable(id), gold: rewards.progress(id).gold };
      }
      return out.request || out.note || out.session ? out : null;
    },
    // 파티원에게 바로 선물(받는 쪽 승인 없이). 파티·구역 확인은 부르는 쪽에서 한다.
    gift(from, to, { kind, id, qty = 1 }, now) {
      const offer = cleanOffer(from.id, { gold: 0, items: [{ kind, id, qty }] });
      if (!offer) return { ok: false, reason: 'gone' };
      const done = exchange(from, offer, to, empty());
      if (done.ok) note(to.id, from.name + '님의 선물: ' + offer.items[0].name + (qty > 1 ? ' ×' + qty : ''), now);
      return done.ok ? { ok: true, name: offer.items[0].name } : done;
    },
  };
}

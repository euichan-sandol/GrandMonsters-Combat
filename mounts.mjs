// 탈것: 보유(owned_mounts)와 탑승 중인 것(equipped_mount). 가격·이속 보너스는 balance.mjs MOUNTS.
// 직업 제한 없이 캐릭터마다 따로 산다. 판정은 서버만 한다.
import { MOUNTS, ticketCostOf } from './balance.mjs';
import { payLook } from './skins.mjs';

const has = id => Object.prototype.propertyIsEnumerable.call(MOUNTS, id ?? '');
export const mountBonus = id => (has(id) ? MOUNTS[id].speedBonus : 0);
// 지금 실제로 타고 있는지. 장착(mount)은 그대로 두고, 쓰러졌거나 마지막 전투에서 얼마 안 지났으면 내려 있다
export const isRiding = ({ mount, down = false, lastCombatAt = -Infinity }, now) => has(mount) && !down && now - lastCombatAt >= MOUNTS.remountDelayMs;

export function createMounts(db, { rewards }) {
  db.exec('CREATE TABLE IF NOT EXISTS owned_mounts (character_id TEXT NOT NULL, mount TEXT NOT NULL, PRIMARY KEY (character_id,mount))');
  db.exec('CREATE TABLE IF NOT EXISTS equipped_mount (character_id TEXT PRIMARY KEY, mount TEXT NOT NULL)');
  const owned = db.prepare('SELECT 1 FROM owned_mounts WHERE character_id=? AND mount=?');
  const add = db.prepare('INSERT INTO owned_mounts (character_id,mount) VALUES (?,?)');
  const find = db.prepare('SELECT mount FROM equipped_mount WHERE character_id=?');
  const put = db.prepare('INSERT INTO equipped_mount (character_id,mount) VALUES (?,?) ON CONFLICT(character_id) DO UPDATE SET mount=excluded.mount');
  const clear = db.prepare('DELETE FROM equipped_mount WHERE character_id=?');
  const owns = (id, mount) => Boolean(owned.get(id, mount));
  const active = id => { const mount = find.get(id)?.mount; return has(mount) && owns(id, mount) ? mount : null; };
  return {
    owns, active,
    buy(id, mount, pay = 'gold') {
      if (!has(mount) || MOUNTS[mount].drop) return { ok: false, reason: 'invalid' };
      return rewards.transact(() => {
        if (owns(id, mount)) return { ok: false, reason: 'owned' };
        const short = payLook(rewards, id, pay, MOUNTS[mount].price, MOUNTS[mount]);
        if (short) return { ok: false, reason: short };
        add.run(id, mount);
        return { ok: true, name: MOUNTS[mount].name };
      });
    },
    // 레이드 드랍·교환 지급. 이미 있으면 false
    grant(id, mount) { if (!has(mount) || owns(id, mount)) return false; add.run(id, mount); return true; },
    // mount 가 null 이면 내린다
    set(id, mount) {
      return rewards.transact(() => {
        if (mount === null) { clear.run(id); return { ok: true }; }
        if (!has(mount)) return { ok: false, reason: 'invalid' };
        if (!owns(id, mount)) return { ok: false, reason: 'owner' };
        put.run(id, mount);
        return { ok: true };
      });
    },
    shop(id) {
      const on = active(id);
      return Object.entries(MOUNTS).filter(([mount, m]) => !m.drop || owns(id, mount)).map(([mount, m]) => ({ id: mount, name: m.name, note: m.note, price: m.price, tickets: ticketCostOf(m), speedBonus: m.speedBonus, owned: owns(id, mount), on: on === mount }));
    },
  };
}

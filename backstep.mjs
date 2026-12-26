// 용족 「백스텝 돌진」의 연계 상태. player.backstep(연계 창)과 player.power(저스트 회피 보상)만 다룬다.
import { BACKSTEP, DASH } from './balance.mjs';

export function createBackstep({ dragon }) {
  return {
    start(player, now) {
      player.backstep = { until: now + BACKSTEP.comboMs, guardUntil: now + DASH.dragon_kin.invulnMs, just: false };
      player.power = null;
    },
    // 백스텝 무적 구간에서 공격을 흘렸거나 빠져나갔다. 백스텝 한 번에 보상도 한 번.
    dodged(player, now) {
      const s = player.backstep;
      if (!s || s.just || now > s.guardUntil) return false;
      s.just = true;
      player.power = { until: now + BACKSTEP.just.keepMs };
      dragon.cut(player.id, BACKSTEP.just.transformCutMs, now);
      return true;
    },
    open: (player, now) => Boolean(player.backstep) && now <= player.backstep.until,
    // 2단계 발동: 창을 닫고 보상을 쓴다. 창이 지났으면 null(일반 평타)
    take(player, now) {
      if (!this.open(player, now)) return null;
      const powered = now < (player.power?.until ?? 0);
      player.backstep = player.power = null;
      return { powered, damage: powered ? BACKSTEP.just.damage : 1 };
    },
  };
}

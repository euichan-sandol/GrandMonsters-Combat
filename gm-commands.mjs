// 운영자 명령. 채팅(/gm …)과 툴바(POST /gm)가 같이 쓴다. 권한은 여기서 매번 다시 확인한다.
import { SPAWN, INN, pct, moveInZone } from './maps.mjs';
import { ROOM_ZONES } from './rooms.mjs';
import * as SNOW from './snow-terrain.mjs';
import { SKIN_TICKET } from './balance.mjs';

export const WARPS = {
  village: ['마을', { zone: 'village', ...SPAWN }],
  inn: ['여관', { zone: 'inn', ...INN.entry }],
  shore: ['남쪽 쉼터', { zone: 'shore', ...pct(600, 60) }],
  field: ['도토리 초원', { zone: 'field', ...pct(80, 160) }],
  dark: ['어두운 숲', { zone: 'dark', ...pct(120, 340) }],
  volcano: ['화산 고대 유적', { zone: 'volcano', ...pct(96, 210) }],
  snow: ['설원', { zone: 'snow', ...pct(SNOW.ENTRY.x, SNOW.ENTRY.y) }],
  boss1: ['1단계 보스방', { zone: 'boss', ...pct(240, 204) }],
  boss2: ['2단계 보스방', { zone: 'mushroom', ...pct(ROOM_ZONES.mushroom.ENTRY.x, ROOM_ZONES.mushroom.ENTRY.y) }],
  boss3: ['3단계 보스방', { zone: 'altar', ...pct(ROOM_ZONES.altar.ENTRY.x, ROOM_ZONES.altar.ENTRY.y) }],
  desert: ['사막', { zone: 'desert', ...pct(640, 222) }],
  oasis: ['오아시스', { zone: 'oasis', ...pct(360, 340) }],
  canyon: ['모래바람의 협곡', { zone: 'canyon', ...pct(90, 120) }],
  sphinx: ['스핑크스의 제단', { zone: 'sphinx', ...pct(620, 222) }],
  boss5: ['5단계 보스방', { zone: 'anubis', ...pct(124, 208) }],
  abyss: ['6단계 심해 신전', { zone: 'abyssal_sanctum', ...pct(ROOM_ZONES.abyssal_sanctum.ENTRY.x, ROOM_ZONES.abyssal_sanctum.ENTRY.y) }],
  boss6: ['6단계 심연의 방', { zone: 'abyssal_lair', ...pct(ROOM_ZONES.abyssal_lair.ENTRY.x, ROOM_ZONES.abyssal_lair.ENTRY.y) }],
  boss7: ['7단계 천공 성채', { zone: 'sky_citadel', ...pct(160, 208) }],
  boss4: ['4단계 보스방', { zone: 'throne', ...pct(ROOM_ZONES.throne.ENTRY.x, ROOM_ZONES.throne.ENTRY.y) }],
};
export const BONK = { radius: 44, push: 24, ms: 1000, cooldownMs: 1500 };
const HELP = 'GM 명령: hide, god, ko, sorry, bonk, healall, bring <닉네임>, watch <닉네임>, warp <장소>, boss, rare, cold, goblin [field|dark|volcano|snow], give skin_ticket [수량] [닉네임], chest, dps [start [초|boss]|stop|report], notice [초] 메시지|clear';

// d: { notice: createSiteNotice(), gm, players: () => [...], battle, cold, cures: [fn(id)], boss(zone): 그 방의 보스, rare(p), notify(p,text,now), save(p), record(row) }
export function createGmCommands(d) {
  const px = o => [o.x * 4.8, o.y * 2.7];
  const place = (p, to) => { Object.assign(p, { zone: to.zone, x: to.x, y: to.y, slide: null, dash: null, gmPush: null, moving: false }); d.save(p); };
  const find = name => d.players().find(p => p.name.toLowerCase() === String(name ?? '').normalize('NFKC').toLowerCase());
  const pose = (p, kind, now) => { p.gmPose = { kind, seq: now, at: now }; };

  function act(p, what, arg, now) {
    switch (what) {
      case 'hide': { const on = d.gm.set(p.id, 'hide'); if (!on) p.gmWatch = null; return 'GM 투명 ' + (on ? 'ON' : 'OFF'); }
      case 'god': return 'GM 무적 ' + (d.gm.set(p.id, 'god') ? 'ON' : 'OFF');
      case 'ko':   // 그림만 보는 시험: 실제 피해·사망 패널티는 없다
        if (p.gmPose?.kind === 'ko') { p.gmPose = null; return '피격/KO 테스트 끝'; }
        pose(p, 'ko', now); return '피격/KO 테스트 (피해 없음, 움직이면 끝)';
      case 'sorry': pose(p, 'sorry', now); return '백기 항복';
      case 'bonk': {
        if (now - (p.bonkAt ?? 0) < BONK.cooldownMs) return '뿅망치 쿨타임';
        p.bonkAt = now; pose(p, 'bonk', now);
        const [mx, my] = px(p);
        let count = 0;
        for (const o of d.players()) {
          if (o === p || o.zone !== p.zone || d.battle.isDown(o.id) || d.gm.hidden(o.id)) continue;
          const [ox, oy] = px(o), gap = Math.hypot(ox - mx, oy - my);
          if (gap > BONK.radius) continue;
          const ux = gap > 0.5 ? (ox - mx) / gap : p.facing, uy = gap > 0.5 ? (oy - my) / gap : 0;
          o.gmPush = { ux, uy, gone: 0, at: now };
          count++;
        }
        return '뿅! ' + count + '명 (피해 0)';
      }
      case 'healall': {
        let count = 0;
        for (const o of d.players()) {
          if (o.zone !== p.zone) continue;
          d.battle.raise(o, now);
          d.battle.heal(o.id, 1e9); d.battle.gainMp(o.id, 1e9, now);
          o.frozenUntil = 0; o.slide = null; o.gmPush = null;
          d.cold.clear(o.id);
          for (const cure of d.cures) cure(o.id);
          count++;
        }
        return '전원 회복 ' + count + '명';
      }
      case 'bring': case 'watch': {
        const o = find(arg);
        if (!o) return '접속 중인 "' + (arg ?? '') + '" 님이 없어요';
        if (o === p) return '자기 자신은 안 돼요';
        if (what === 'bring') {
          place(o, p); d.notify(o, '운영자가 불렀어요', now);
          return o.name + ' 님을 불렀어요';
        }
        d.gm.set(p.id, 'hide', true); p.gmWatch = o.id; place(p, o);
        return o.name + ' 님 관전 (움직이면 따라가기 끝)';
      }
      case 'warp': {
        if (!Object.hasOwn(WARPS, arg)) return '장소: ' + Object.keys(WARPS).join(', ');
        const [label, to] = WARPS[arg];
        p.gmWatch = null; place(p, to);
        return label + ' 이동';
      }
      case 'boss': {
        const boss = d.boss(p.zone);
        if (!boss) return '보스 구역에서 눌러 주세요';
        if (!(boss.respawnAt() > now)) return '보스가 이미 있어요';
        boss.reset(now); return '보스를 소환했어요';
      }
      case 'chest': {
        const done = d.chest(now);
        return done.ok ? '남쪽 쉼터에 보물상자 ' + done.count + '개를 뿌렸어요 (60초)' : '보물상자 이벤트가 이미 진행 중이에요';
      }
      case 'goblin': {   // 장소를 안 주면 지금 있는 사냥터, 사냥터가 아니면 무작위
        const where = d.goblin?.(arg || p.zone, now);
        return where ? '황금 보물 고블린 소환: ' + where : '고블린이 이미 나타나 있어요';
      }
      case 'dps': {
        const [sub = 'report', option = ''] = String(arg ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
        if (sub === 'start') { const how = d.meter.start(option, now); return how ? 'DPS 계측 시작 · ' + how : '시간은 1~3600초 또는 boss'; }
        if (sub === 'stop') return d.meter.stop(now) ? d.meter.report(now) : '계측 중이 아니에요';
        if (sub === 'report') return d.meter.report(now);
        return 'dps start [초|boss] · dps stop · dps report';
      }
      case 'give': {   // give skin_ticket [수량] [닉네임]. 닉네임을 안 주면 나에게
        const [item = '', count = '1', ...name] = String(arg ?? '').trim().split(/\s+/);
        const qty = Number(count), who = name.join(' '), to = who ? find(who) : p;
        if (item !== SKIN_TICKET.id || !Number.isInteger(qty) || qty < 1 || qty > SKIN_TICKET.grantMax) return 'give skin_ticket [1~' + SKIN_TICKET.grantMax + '] [닉네임]';
        if (!to) return '접속 중인 "' + who + '" 님이 없어요';
        const have = d.ticket(to, qty);
        if (to !== p) d.notify(to, SKIN_TICKET.name + ' ' + qty + '장을 받았어요', now);
        return to.name + ' 님에게 ' + SKIN_TICKET.name + ' ' + qty + '장 (보유 ' + have + '장)';
      }
      case 'notice': return d.notice.command(arg, now);
      case 'rare': return d.rare(p) ?? '지급할 장비가 없어요';
      case 'cold': return d.cold.add(p.id, 9, now) ? '한기 3단계' + (d.gm.god(p.id) ? ' (무적 ON 이면 바로 풀려요)' : '') : '한기 면역 중';
      default: return HELP;
    }
  }
  function run(player, what, arg, now) {
    if (!d.gm.isAdmin(player.id)) return { ok: false };
    const text = act(player, what, arg, now);
    d.record({ at: now, who: player.name, command: (what + (arg ? ' ' + arg : '')).slice(0, 80), result: text.slice(0, 600) });
    return { ok: true, text };
  }
  // 매 틱: 뿅망치 밀림과 관전 따라가기
  function step(now) {
    for (const p of d.players()) {
      const push = p.gmPush;
      if (push) {
        const dt = Math.max(0, Math.min(100, now - push.at)); push.at = now;
        const move = Math.min(BONK.push - push.gone, BONK.push * dt / BONK.ms);
        if (move > 0 && !d.battle.isDown(p.id)) Object.assign(p, (({ x, y }) => ({ x, y }))(moveInZone(p.zone, p.x, p.y, push.ux * move / 4.8, push.uy * move / 2.7)));
        push.gone += move;
        if (push.gone >= BONK.push - 1e-6) { p.gmPush = null; d.save(p); }
      }
      if (p.gmWatch) {
        const o = d.players().find(o => o.id === p.gmWatch);
        if (!o || !d.gm.hidden(p.id)) p.gmWatch = null;
        else { p.zone = o.zone; p.x = o.x; p.y = o.y; p.slide = null; }
      }
    }
  }
  return { run, step };
}

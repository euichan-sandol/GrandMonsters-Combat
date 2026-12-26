// 사막·심해 신전 안내 표지판. 조건 설명과 그 사람의 진행도(✓/✗)를 서버가 만든다.
import { ABYSSAL, ANUBIS, DESERT } from './balance.mjs';
import { GUIDE_PLACES, near, baseZone } from './maps.mjs';

const sec = ms => Math.round(ms / 100) / 10 + '초';
const line = (text, done = null) => ({ text, done });

export function createGuide({ desert, party, cleared, abyss }) {
  function desertGuide(p, now) {
    const s = desert.view({ ...p, zone: 'desert' }, now), size = party.members(p.id).length;
    return { title: '☀ 태양신 아누비스 소환 안내', blocks: [
      { head: '3종 봉인 (모두 ✓ 여야 신전이 열려요)', lines: [
        line('오아시스의 눈물 — 오아시스에서 모래골렘 ' + DESERT.guardKills + '마리 (' + (s.tear ? DESERT.guardKills : s.kills) + '/' + DESERT.guardKills + ')', s.tear),
        line('고대의 유물 — 모래바람의 협곡 끝에서 유물에 다가가기', s.relic),
        line('스핑크스의 시험 — 제단 석상에서 ' + DESERT.quiz.count + '문제 맞히기', s.quiz),
      ] },
      { head: '입장 조건', lines: [line('파티 ' + DESERT.partyMin + '명 이상 (지금 ' + size + '명)', size >= DESERT.partyMin)] },
      { head: '주의', lines: [
        line('🌪 모래폭풍: 바위나 모래골렘 뒤에 숨어야 피해를 안 받아요'),
        line('🗿 신전의 폭풍은 기둥 뒤에서 피하세요'),
        line('☠ 퀴즈를 틀리면 저주가 쌓여요 (최대 ' + DESERT.curse.max + '중첩, 보스를 잡아야 해제)' + (s.curse ? ' · 지금 저주 중' : '')),
        line('🛡 아누비스 체력 ' + ANUBIS.barrierAt.map(v => Math.round(v * 100) + '%').join('·') + ' 에서 무적: 발판 ' + ANUBIS.plateNeed + '곳을 함께 밟기'),
      ] },
    ] };
  }
  function abyssGuide(p, now) {
    const scene = abyss(p.zone)?.scene(now, p.id), mode = ABYSSAL.modes[scene?.mode ?? 'normal'], N = ABYSSAL.modes.normal, C = ABYSSAL.modes.challenge;
    const open = Boolean(scene?.open), seal = key => Boolean(scene?.seals?.[key]);
    return { title: '🔱 심해 감시자 소환 안내' + ' · 지금 ' + mode.name, blocks: [
      { head: '난이도', lines: [
        line('일반 — 아누비스 1회 처치 후 입장', cleared(p.id, ABYSSAL.need)),
        line('도전 — 감시자를 일반으로 1회 처치하면 열려요', cleared(p.id, 'abyssal_warden')),
        line('도전은 감시자 체력·공격이 훨씬 높고(체력 ' + N.wardenHp / 1e4 + '만→' + C.wardenHp / 1e4 + '만) 보상이 커요'),
      ] },
      { head: '3중 봉인 (이 방)' + (open ? ' — 북쪽 문이 열렸어요' : ''), lines: [
        line('👁 조류의 눈동자 — 등불 ' + ABYSSAL.lamp.need + '개를 ' + sec(mode.igniteWindowMs) + ' 안에 모두 밝히기(첫 점화부터)', seal('eye')),
        line('🏺 심연의 성배 — 파편 ' + mode.chaliceGoal + '개 회수 (소용돌이에 맞으면 잃어요)', seal('chalice')),
        line('🗿 해저 석판 — 서로 다른 발판에 ' + ABYSSAL.tablet.needMax + '명이 서서 공명 (혼자면 1명)', seal('tablet')),
      ] },
      { head: '심연의 방', lines: [
        line('🔱 세 봉인을 풀면 북쪽 문이 열려요 — 감시자는 문 너머에 있어요', open),
      ] },
      { head: '주의', lines: [
        line('🫧 수압이 차면 피해: 버블 존이나 등불 곁에서 0 으로'),
        line('🛡 2페이즈(체력 ' + ABYSSAL.warden.phase2At * 100 + '%): 보호막 — 촉수 코어 ' + mode.cores + '개를 부수면 그로기'),
      ] },
    ] };
  }
  const builds = { desert: desertGuide, abyss: abyssGuide };
  function read(player, id, now) {
    const place = Object.hasOwn(builds, id) && GUIDE_PLACES[id === 'desert' ? 'guideDesert' : 'guideAbyss'];
    if (!place) return { ok: false, reason: 'unknown' };
    if (!near({ ...player, zone: baseZone(player.zone) }, place)) return { ok: false, reason: 'far' };
    return { ok: true, ...builds[id](player, now) };
  }
  return { read };
}

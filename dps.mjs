// GM 전용 DPS 계측: /gm dps start [초|boss] · stop · report. 서버가 실제로 깎인 HP 를 직업별로 모은다.
// boss 모드는 보스·소환 몹과의 주고받은 것만 세고, 보스가 처음 쓰러지면 저절로 끝난다.
import { SPECIES } from './balance.mjs';

const BOSS_ZONES = new Set(['boss', 'mushroom', 'altar', 'throne', 'anubis']);
const IDLE_MS = 5000, MIN_ACTIVE_MS = 1000, MAX_SECONDS = 3600;
const JOBS = { human: '인간 전사', elf: '엘프 궁수', skeleton: '스켈레톤 마법사', goblin: '고블린 분쇄자', slime_nun: '슬라임 수녀', dragon_kin: '용족 격투가', elf_bard: '엘프 바드' };
const jobName = species => { const key = Object.keys(SPECIES).find(k => SPECIES[k].species === species); return JOBS[key] ?? key ?? '?'; };

export function createDpsMeter({ speciesOf }) {
  let run = null;   // { from, to, until, boss, rows: Map(id → 집계) }
  const live = now => Boolean(run) && run.to === null && now < run.until;
  const bossSide = mob => Boolean(mob && (mob.boss || mob.add));
  const row = id => {
    if (!run.rows.has(id)) run.rows.set(id, { species: speciesOf(id), damage: 0, active: 0, last: null, hits: 0, taken: 0, deaths: 0 });
    return run.rows.get(id);
  };
  return {
    live,
    start(option, now) {
      const boss = option === 'boss', seconds = Number(option);
      if (option && !boss && !(Number.isInteger(seconds) && seconds > 0 && seconds <= MAX_SECONDS)) return null;
      run = { from: now, to: null, until: seconds ? now + seconds * 1000 : Infinity, boss, rows: new Map() };
      return boss ? '보스전 (보스 처치 시 종료)' : seconds ? seconds + '초' : 'stop 까지';
    },
    stop(now) {
      if (!live(now)) return false;
      run.to = now;
      return true;
    },
    dealt(id, amount, mob, now, killed) {
      if (!live(now) || (run.boss && !bossSide(mob))) return;
      const r = row(id);
      r.damage += amount;
      if (r.last !== null) r.active += Math.min(IDLE_MS, now - r.last);
      r.last = now;
      if (run.boss && killed && mob.boss) run.to = now;
    },
    // boss 모드의 피격은 맞은 자리가 보스방인지로 거른다
    taken(id, amount, down, zone, now) {
      if (!live(now) || (run.boss && !BOSS_ZONES.has(zone.split('#')[0]))) return;
      const r = row(id);
      r.hits++; r.taken += amount;
      if (down) r.deaths++;
    },
    report(now) {
      if (!run) return 'DPS 계측 기록이 없어요. /gm dps start [초|boss]';
      const end = run.to ?? Math.min(now, run.until), seconds = Math.round((end - run.from) / 1000);
      const jobs = new Map();
      for (const r of run.rows.values()) {
        const j = jobs.get(r.species) ?? { n: 0, damage: 0, active: 0, hits: 0, taken: 0, alive: 0 };
        j.n++; j.damage += r.damage; j.hits += r.hits; j.taken += r.taken;
        if (r.damage) j.active += Math.max(MIN_ACTIVE_MS, r.active);
        if (!r.deaths) j.alive++;
        jobs.set(r.species, j);
      }
      const lines = [...jobs].sort((a, b) => b[1].damage - a[1].damage).map(([species, j]) =>
        jobName(species) + ' ' + j.n + '명 · DPS ' + (j.active ? Math.round(j.damage / (j.active / 1000)) : 0) + ' · 총 피해 ' + j.damage +
        ' · 피격 ' + j.hits + '회(' + j.taken + ') · 생존율 ' + Math.round(j.alive / j.n * 100) + '%');
      return 'DPS 계측 ' + (live(now) ? '중' : '결과') + ' (' + seconds + '초' + (run.boss ? ', 보스전' : '') + ')\n' + (lines.join('\n') || '아직 기록된 전투가 없어요');
    },
  };
}

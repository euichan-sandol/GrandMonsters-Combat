// 가상 접속자 부하 테스트.   node tools/stress_test.mjs [--bots 30] [--seconds 30] [--moving 0.6] [--root 서버폴더]
// 임시 저장 파일로 서버를 따로 띄우므로 실제 게임 DB 는 건드리지 않는다.
// 배치: 마을 40% · 남쪽 쉼터 30% · 사냥터 30%. 모두 초당 10번 동기화, 기본 60%는 걷고, 3~6초마다 이모티콘, 사냥조는 공격.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i < 0 ? fallback : process.argv[i + 1]; };
const BOTS = Number(arg('bots', 30)), SECONDS = Number(arg('seconds', 30)), PORT = Number(arg('port', 18899)), MOVING = Number(arg('moving', 0.6));
const ROOT = resolve(arg('root', fileURLToPath(new URL('..', import.meta.url))));
const probe = pathToFileURL(fileURLToPath(new URL('./stress_probe.mjs', import.meta.url))).href;
const dir = mkdtempSync(join(tmpdir(), 'gm-stress-')), db = join(dir, 's.sqlite');
const server = spawn(process.execPath, ['--import', probe, 'server.mjs'], {
  cwd: ROOT, env: { ...process.env, GM_PORT: String(PORT), GM_DB: db, GM_BACKUP_DIR: join(dir, 'b') }, stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
let errors = '';
server.stderr.on('data', d => { errors = (errors + d).slice(-4000); });
const samples = [];
let measuring = false;
server.on('message', m => { if (measuring) samples.push(m); });

const agent = new http.Agent({ keepAlive: true, maxSockets: BOTS * 3 });
const count = { req: 0, inBytes: 0, outBytes: 0, fail: 0, skipped: 0, latency: [] };
const post = (path, body) => new Promise(done => {
  const data = Buffer.from(JSON.stringify(body)), began = performance.now();
  const req = http.request({ host: '127.0.0.1', port: PORT, path, method: 'POST', agent, headers: { 'Content-Length': data.length, 'Accept-Encoding': 'gzip' } }, res => {
    const chunks = [];
    res.on('data', c => chunks.push(c));
    res.on('end', () => {
      const raw = Buffer.concat(chunks);
      if (measuring) { count.req++; count.inBytes += data.length; count.outBytes += raw.length; if (path === '/move') count.latency.push(performance.now() - began); }
      let json = null;
      if (raw.length && String(res.headers['content-type']).includes('json')) json = JSON.parse(res.headers['content-encoding'] === 'gzip' ? gunzipSync(raw) : raw);
      done({ status: res.statusCode, json });
    });
  });
  req.on('error', () => { if (measuring) count.fail++; done({ status: 0, json: null }); });
  req.end(data);
});
const wait = ms => new Promise(r => setTimeout(r, ms));
const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const EMOTES = ['wave', 'like', 'heart', 'warn'];

// 브라우저와 같은 방식으로 받는다: 큰 필드는 버전(have), 안 바뀐 다른 사람은 지문(pk)만 주고받는다
function absorb(bot, state) {
  for (const [k, v] of Object.entries(state.v ?? {})) if (k in state) bot.have[k] = v;
  const known = new Map();
  for (const p of state.players) {
    if (p.same) known.set(p.id, bot.known.get(p.id));
    else if (p.k) known.set(p.id, p.k);
  }
  bot.known = known;
  bot.state = state;
}
function step(bot) {
  const now = performance.now();
  if (now > bot.turnAt) { bot.turnAt = now + rand(600, 2500); const moving = Math.random() < MOVING, a = rand(0, Math.PI * 2); bot.dx = moving ? Math.cos(a) : 0; bot.dy = moving ? Math.sin(a) : 0; }
  const due = now >= bot.nextAt;
  if (due) bot.nextAt = now + (bot.state?.syncMs ?? 100) - 8;
  if (!due) { /* 서버가 간격을 늘렸다 */ } else if (bot.inflight < 2) {
    bot.inflight++;
    post('/move', { id: bot.token, dx: bot.dx, dy: bot.dy, have: bot.have, pk: [...bot.known.values()] })
      .then(r => { if (r.json?.players) absorb(bot, r.json); else if (measuring && r.status) count.fail++; })
      .finally(() => { bot.inflight--; });
  } else if (measuring) count.skipped++;
  if (now > bot.emoteAt) { bot.emoteAt = now + rand(3000, 6000); post('/emote', { id: bot.token, emote: EMOTES[Math.floor(Math.random() * EMOTES.length)] }); }
  if (bot.hunter && now > bot.attackAt) { bot.attackAt = now + 700; post('/attack', { id: bot.token }); }
}

try {
  for (let i = 0; ; i++) {
    try { await fetch('http://127.0.0.1:' + PORT); break; } catch { if (i > 200) throw new Error('서버가 켜지지 않았어요: ' + errors); await wait(50); }
  }
  const bots = [];
  for (let i = 0; i < BOTS; i++) {
    const r = await post('/join', { nickname: 'Bot' + i, species: [0, 4, 10][i % 3] });
    if (r.status !== 200) throw new Error((i + 1) + '번째 접속 거절(' + r.status + '): 정원이 모자라요');
    bots.push({ token: r.json.token, have: {}, known: new Map(), dx: 0, dy: 0, turnAt: 0, emoteAt: performance.now() + rand(500, 5000), attackAt: 0, inflight: 0, nextAt: 0,
      zone: i % 10 < 4 ? 'village' : i % 10 < 7 ? 'shore' : 'field' });
  }
  // 자리 옮기기: 나갔다가 저장 위치를 바꾸고 다시 들어온다
  for (const b of bots) await post('/leave', { id: b.token });
  const save = new DatabaseSync(db);
  save.exec('PRAGMA busy_timeout=5000');
  const put = save.prepare('UPDATE characters SET zone=?,x=?,y=? WHERE token=?');
  for (const b of bots) {
    const [x, y] = b.zone === 'village' ? [rand(195, 285), rand(195, 225)] : b.zone === 'shore' ? [rand(520, 700), rand(330, 400)] : [rand(80, 520), rand(120, 220)];
    put.run(b.zone, x / 4.8, y / 2.7, b.token);
    b.hunter = b.zone === 'field';
  }
  save.close();
  for (const b of bots) { const r = await post('/join', { id: b.token }); if (r.status !== 200) throw new Error('다시 접속 실패 ' + r.status); absorb(b, r.json); }

  const timers = bots.map((b, i) => new Promise(r => setTimeout(() => r(setInterval(step, 25, b)), i * 100 / BOTS)));
  const handles = await Promise.all(timers);
  await wait(5000);                       // 준비 운동
  measuring = true;
  const began = performance.now();
  await wait(SECONDS * 1000);
  measuring = false;
  const span = (performance.now() - began) / 1000;
  handles.forEach(clearInterval);

  const sorted = count.latency.sort((a, b) => a - b), pct = p => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;
  const ticks = samples.reduce((a, s) => a + s.n, 0), round = v => Math.round(v * 10) / 10;
  const seen = bots.map(b => b.state.players.length);
  console.log(JSON.stringify({
    bots: BOTS, moving: MOVING, seconds: round(span),
    tickDelayAvgMs: round(samples.reduce((a, s) => a + s.avg * s.n, 0) / Math.max(1, ticks)), tickDelayMaxMs: round(Math.max(...samples.map(s => s.max))),
    ticksPerSec: round(ticks / span),
    rssMB: round(Math.max(...samples.map(s => s.rss)) / 1048576), serverCpu: Math.round(samples.reduce((a, s) => a + s.cpu, 0) / Math.max(1, samples.length) * 100) + '%',
    requestsPerSec: Math.round(count.req / span), packetsPerSec: Math.round(count.req * 2 / span),
    moveMs: { p50: round(pct(.5)), p95: round(pct(.95)), max: round(sorted.at(-1) ?? 0) },
    syncPerBotPerSec: round(sorted.length / span / BOTS),
    downKBps: Math.round(count.outBytes / span / 1024), upKBps: Math.round(count.inBytes / span / 1024),
    avgResponseBytes: Math.round(count.outBytes / Math.max(1, count.req)), playersInView: round(seen.reduce((a, b) => a + b, 0) / seen.length),
    failed: count.fail, skippedSyncs: count.skipped,
  }, null, 1));
} finally {
  server.kill(); await once(server, 'exit').catch(() => {});
  agent.destroy();
  rmSync(dir, { recursive: true, force: true });
}

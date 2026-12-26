// 천공 성채 4인 레이드 부하·전송량 측정.
//   node tools/stress_sky.mjs [--parties 7] [--seconds 30] [--phase pattern|shield] [--pv 3] [--root 서버폴더]
// 임시 DB·임시 포트로 서버를 따로 띄운다. 입장 조건과 피해량은 측정용으로만 풀어 둔다(봇이 쓰러지지 않게).
import http from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i < 0 ? fallback : process.argv[i + 1]; };
const PARTIES = Number(arg('parties', 7)), SECONDS = Number(arg('seconds', 30)), PORT = Number(arg('port', 18898));
const PHASE = arg('phase', 'pattern'), PV = Number(arg('pv', 3));
const ROOT = resolve(arg('root', fileURLToPath(new URL('..', import.meta.url))));
const url = name => pathToFileURL(join(ROOT, name)).href;
const dir = mkdtempSync(join(tmpdir(), 'gm-sky-stress-')), file = join(dir, 's.sqlite'), preload = join(dir, 'preload.mjs');
writeFileSync(preload, `import { SKY, AWAKEN } from '${url('balance.mjs')}';
import { PLACES, SPAWN } from '${url('maps.mjs')}';
Object.assign(SKY, { level: 1, gatherRange: 4000 });
Object.assign(AWAKEN, { level: 1, zone: 'village' });
Object.assign(PLACES.travel, { x: SPAWN.x, y: SPAWN.y });
const B = SKY.boss;
B.slash.ratio = 0; B.rod.ratio = 0; B.gust.push = 0; Object.assign(B.storm, { blast: 0, strike: 0, stack: 0 });
${PHASE === 'shield' ? 'Object.assign(B, { shieldAt: .999999, shieldHp: 1e9, shieldMs: 600000 });' : ''}
`);
const probe = pathToFileURL(fileURLToPath(new URL('./stress_probe.mjs', import.meta.url))).href;
const server = spawn(process.execPath, ['--import', probe, '--import', pathToFileURL(preload).href, 'server.mjs'], {
  cwd: ROOT, env: { ...process.env, GM_PORT: String(PORT), GM_DB: file, GM_BACKUP_DIR: join(dir, 'b') }, stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
let errors = '';
server.stderr.on('data', d => { errors = (errors + d).slice(-4000); });
const samples = [];
let measuring = false;
server.on('message', m => { if (measuring) samples.push(m); });

const agent = new http.Agent({ keepAlive: true, maxSockets: PARTIES * 12 });
const count = { moves: 0, wire: 0, json: 0, boss: 0, bossGz: 0, cueSent: 0, fail: 0, latency: [] };
const bytes = v => v === undefined ? 0 : Buffer.byteLength(JSON.stringify(v));
const post = (path, body) => new Promise(done => {
  const data = Buffer.from(JSON.stringify(body)), began = performance.now();
  const req = http.request({ host: '127.0.0.1', port: PORT, path, method: 'POST', agent, headers: { 'Content-Length': data.length, 'Accept-Encoding': 'gzip' } }, res => {
    const chunks = [];
    res.on('data', c => chunks.push(c));
    res.on('end', () => {
      const raw = Buffer.concat(chunks);
      let json = null, text = null;
      if (raw.length && String(res.headers['content-type']).includes('json')) { text = res.headers['content-encoding'] === 'gzip' ? gunzipSync(raw) : raw; json = JSON.parse(text); }
      if (measuring && path === '/move' && json) {
        count.moves++; count.wire += raw.length; count.json += text.length; count.latency.push(performance.now() - began);
        const part = { boss: json.boss, sky: json.sky, skyCue: json.skyCue };
        count.boss += bytes(json.boss) + bytes(json.sky) + bytes(json.skyCue); count.bossGz += gzipSync(JSON.stringify(part), { level: 1 }).length;
        if (json.skyCue !== undefined) count.cueSent++;
      }
      done({ status: res.statusCode, json });
    });
  });
  req.on('error', () => { if (measuring) count.fail++; done({ status: 0, json: null }); });
  req.end(data);
});
const wait = ms => new Promise(r => setTimeout(r, ms));
function absorb(bot, state) {
  for (const [k, v] of Object.entries(state.v ?? {})) if (k in state) bot.have[k] = v;
  const known = new Map();
  for (const p of state.players ?? []) { if (p.same) known.set(p.id, bot.known.get(p.id)); else if (p.k) known.set(p.id, p.k); }
  bot.known = known;
  if (state.boss) bot.boss = state.boss.x === undefined ? { ...state.boss, ...bot.cueAt } : state.boss;
  if (state.skyCue) { bot.cueAt = { x: state.skyCue.x, y: state.skyCue.y }; bot.boss = { ...bot.boss, ...bot.cueAt }; }
  bot.me = (state.players ?? []).find(p => p.id === bot.self) ?? bot.me;
}
const move = async (bot, dx = 0, dy = 0) => {
  const r = await post('/move', { id: bot.token, dx, dy, have: bot.have, pk: [...bot.known.values()], pv: PV, mid: 0 });
  if (r.json?.players) absorb(bot, r.json); else if (measuring && r.status) count.fail++;
  return r.json;
};
function step(bot) {
  const now = performance.now();
  if (bot.inflight < 2) {
    let dx = 0, dy = 0;
    if (PHASE === 'shield' && bot.boss && bot.me) {   // 보호막 단계를 열려면 보스 곁에서 때려야 한다
      const x = bot.boss.x - bot.me.x, y = bot.boss.y - bot.me.y, far = Math.hypot(x * 4.8, y * 2.7);
      if (far > 34) { dx = x * 4.8 / far; dy = y * 2.7 / far; }
    } else if (Math.floor(now / 900 + bot.seed) % 3) { dx = Math.cos(now / 700 + bot.seed); dy = Math.sin(now / 700 + bot.seed); }
    bot.inflight++;
    move(bot, dx, dy).finally(() => { bot.inflight--; });
  }
  if (PHASE === 'shield' && now > bot.attackAt) { bot.attackAt = now + 700; post('/attack', { id: bot.token }); }
}

try {
  for (let i = 0; ; i++) {
    try { await fetch('http://127.0.0.1:' + PORT); break; } catch { if (i > 200) throw new Error('서버가 켜지지 않았어요: ' + errors); await wait(50); }
  }
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout=5000');
  db.exec("CREATE TRIGGER cleared AFTER INSERT ON characters BEGIN INSERT INTO dex_kills (character_id,kind,n) VALUES (NEW.id,'abyssal_warden',1); END");
  const bots = [];
  for (let i = 0; i < PARTIES * 4; i++) {
    const r = await post('/join', { nickname: 'Sky' + i, species: 0 });
    if (r.status !== 200) throw new Error('접속 거절 ' + r.status);
    bots.push({ token: r.json.token, self: r.json.self, have: {}, known: new Map(), inflight: 0, attackAt: 0, seed: i });
  }
  db.close();
  for (const b of bots) { await post('/opening', { id: b.token }); await move(b); }
  await wait(2600);
  for (let p = 0; p < PARTIES; p++) {
    const party = bots.slice(p * 4, p * 4 + 4), [lead, ...rest] = party;
    for (const m of party) {
      await move(m);
      const list = await post('/ascend', { id: m.token, action: 'list' });
      await post('/ascend', { id: m.token, action: 'awaken', choice: list.json.options[0].id });
    }
    for (const m of rest) {
      await post('/party', { id: lead.token, action: 'invite', target: m.self });
      await post('/party', { id: m.token, action: 'accept' });
    }
    for (const m of party) await move(m);
    const entered = await post('/sky', { id: lead.token, action: 'enter' });
    if (!entered.json?.ok) throw new Error('입장 실패: ' + JSON.stringify(entered.json));
  }
  const handles = bots.map((b, i) => setTimeout(() => { b.timer = setInterval(step, 100, b); }, i * 100 / bots.length));
  await wait(PHASE === 'shield' ? 8000 : 5000);
  measuring = true;
  const began = performance.now();
  await wait(SECONDS * 1000);
  measuring = false;
  const span = (performance.now() - began) / 1000;
  handles.forEach(clearTimeout); bots.forEach(b => clearInterval(b.timer));

  const sorted = count.latency.sort((a, b) => a - b), pct = p => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;
  const ticks = samples.reduce((a, s) => a + s.n, 0), round = v => Math.round(v * 10) / 10, per = v => Math.round(v / Math.max(1, count.moves));
  console.log(JSON.stringify({
    phase: PHASE, pv: PV, bots: bots.length, parties: PARTIES, seconds: round(span),
    shieldSeen: bots.filter(b => b.boss?.state === 'shield').length,
    tickDelayAvgMs: round(samples.reduce((a, s) => a + s.avg * s.n, 0) / Math.max(1, ticks)), tickDelayMaxMs: round(Math.max(...samples.map(s => s.max))),
    serverCpu: Math.round(samples.reduce((a, s) => a + s.cpu, 0) / Math.max(1, samples.length) * 100) + '%',
    moveMs: { p50: round(pct(.5)), p95: round(pct(.95)), p99: round(pct(.99)) }, syncPerBotPerSec: round(count.moves / span / bots.length),
    perMove: { jsonBytes: per(count.json), wireBytes: per(count.wire), bossSkyBytes: per(count.boss), bossSkyGzipBytes: per(count.bossGz) },
    cueSentPct: round(100 * count.cueSent / Math.max(1, count.moves)), downKBps: Math.round(count.wire / span / 1024), failed: count.fail,
  }));
} finally {
  server.kill(); await once(server, 'exit').catch(() => {});
  agent.destroy();
  rmSync(dir, { recursive: true, force: true });
}

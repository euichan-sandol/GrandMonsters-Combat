// Captures the GM-09 visuals (goblin, HUD, smash, floors) from the local dev client into GM_VISUAL_OUT.
// Expects Vite on 127.0.0.1:5173 (npm run dev:client). Starts its own server on a throw-away database.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp } from "node:fs/promises";
import { connect } from "node:net";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright";

const out = process.env.GM_VISUAL_OUT; assert.ok(out, "GM_VISUAL_OUT required");
await mkdir(out, { recursive: true });
const db = join(await mkdtemp(join(tmpdir(), "gm-visual-")), "trial.sqlite");
const delay = ms => new Promise(r => setTimeout(r, ms));
const open = port => new Promise(r => { const s = connect(port, "127.0.0.1"); s.once("connect", () => { s.destroy(); r(true); }); s.once("error", () => r(false)); });
assert.ok(await open(5173), "start `npm run dev:client` first");
const own = !(await open(2567));
const server = own ? spawn(process.execPath, ["server/index.mjs"], { env: { ...process.env, GM_NEXT_DB: db }, stdio: "ignore" }) : null;
for (let i = 0; i < 100 && !(await open(2567)); i++) await delay(150);
const SPECIES = process.env.GM_VISUAL_SPECIES ?? "2"; // species id to enter with (default goblin)
const snap = p => p.evaluate(() => window.__GM_DEBUG__.snapshot());
async function walk(page, axis, target) {
  const s = (await snap(page)).self; if (!s) return; const d = target - (axis === "x" ? s.serverX : s.serverY);
  if (Math.abs(d) <= 4) return;
  const key = axis === "x" ? (d > 0 ? "KeyD" : "KeyA") : (d > 0 ? "KeyS" : "KeyW");
  await page.keyboard.down(key); await delay(Math.abs(d) / 140 * 1000 + 15); await page.keyboard.up(key);
  await page.waitForFunction(() => window.__GM_DEBUG__.snapshot().self?.moving !== true);
}
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe" });
  for (const [name, viewport] of process.env.GM_VISUAL_RAID_ONLY === "1" ? [] : [["desktop", { width: 1280, height: 720 }], ["mobile", { width: 844, height: 390 }]]) {
    const ctx = await browser.newContext({ viewport }), page = await ctx.newPage(), errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto("http://127.0.0.1:5173/?debug=1&auto=0" + (process.env.GM_VISUAL_QUERY ?? "")); await page.addStyleTag({ content: "#artDebug{display:none!important}" });
    await page.locator("#join:not([disabled])").waitFor();
    await page.screenshot({ path: join(out, name + "-0-entry.png") });
    await page.locator("#nickname").fill("Gob" + name);
    await page.locator("#species").selectOption(SPECIES);
    await page.locator("#join").click();
    await page.waitForFunction(sp => window.__GM_DEBUG__?.snapshot().self?.species === sp, Number(SPECIES));
    await delay(500);
    await page.screenshot({ path: join(out, name + "-1-village.png") });
    // field
    await walk(page, "x", 640); await walk(page, "y", 709);
    await page.waitForFunction(() => window.__GM_DEBUG__.snapshot().zone === "field");
    await page.locator("#autoToggle").click();
    await page.waitForFunction(() => window.__GM_DEBUG__.snapshot().self?.combatFrame?.action === "attack", undefined, { timeout: 20000 });
    await delay(120);
    await page.screenshot({ path: join(out, name + "-2-field-smash.png") });
    await page.locator("#autoToggle").click(); await delay(400);
    await page.screenshot({ path: join(out, name + "-3-field.png") });
    await page.locator("#travelBack").click().catch(() => {});
    if (name === "desktop") {
      await page.waitForFunction(() => window.__GM_DEBUG__.snapshot().zone === "village", undefined, { timeout: 8000 }).catch(() => {});
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  }
  // raid
  const [rw, rh] = (process.env.GM_VISUAL_RAID_SIZE ?? "1280x720").split("x").map(Number), rname = rw < 900 ? "mobile" : "desktop";
  const ctx = await browser.newContext({ viewport: { width: rw, height: rh } }), page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("http://127.0.0.1:5173/?debug=1&auto=0" + (process.env.GM_VISUAL_QUERY ?? "")); await page.addStyleTag({ content: "#artDebug{display:none!important}" });
  await page.locator("#join:not([disabled])").waitFor(); await page.locator("#nickname").fill("GobRaid"); await page.locator("#species").selectOption(SPECIES); await page.locator("#join").click();
  await page.waitForFunction(sp => window.__GM_DEBUG__?.snapshot().self?.species === sp, Number(SPECIES));
  await walk(page, "x", 580); await walk(page, "y", 318); await walk(page, "x", 640);
  await page.locator("#raidCreate").click();
  await page.waitForFunction(() => window.__GM_DEBUG__.snapshot().zone === "raid");
  await delay(1200);
  await page.screenshot({ path: join(out, rname + "-4-raid.png") });
  await page.locator("#raidSpin").click(); await delay(150);
  await page.screenshot({ path: join(out, rname + "-5-raid-skill.png") });
  await page.locator("#raidAttack").click(); await delay(100);
  await page.screenshot({ path: join(out, rname + "-6-raid-attack.png") });
  assert.deepEqual(errors, []);
  await ctx.close();
  console.log("captured to " + out);
} finally {
  await browser?.close();
  if (server && server.exitCode === null) server.kill();
}

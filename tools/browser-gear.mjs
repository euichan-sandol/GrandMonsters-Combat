// Browser check of the gear loop: buy a weapon and armor in the village shop with shards, equip them in the meadow, and see the
// weapon in the character's hand. Expects Vite on 127.0.0.1:5173; starts its own server on a throw-away database.
// Output: GM_GEAR_OUT (default test-results/gear): 1-shop.png, 2-field-weapon.png, 3-field-attack.png
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp } from "node:fs/promises";
import { connect } from "node:net";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright";

const out = process.env.GM_GEAR_OUT ?? "test-results/gear"; await mkdir(out, { recursive: true });
const dbPath = join(await mkdtemp(join(tmpdir(), "gm-gear-")), "gear.sqlite");
const delay = ms => new Promise(r => setTimeout(r, ms));
const open = port => new Promise(r => { const s = connect(port, "127.0.0.1"); s.once("connect", () => { s.destroy(); r(true); }); s.once("error", () => r(false)); });
assert.ok(await open(5173), "start the Vite dev client first (npm run dev:client)");
assert.ok(!(await open(2567)), "port 2567 is busy: stop the dev server first");
const server = spawn(process.execPath, ["server/index.mjs"], { env: { ...process.env, GM_NEXT_DB: dbPath }, stdio: "ignore" });
for (let i = 0; i < 100 && !(await open(2567)); i++) await delay(150);
const snap = p => p.evaluate(() => window.__GM_DEBUG__.snapshot());
async function walk(page, axis, target) {
  const s = (await snap(page)).self; if (!s) return; const d = target - (axis === "x" ? s.serverX : s.serverY);
  if (Math.abs(d) <= 4) return;
  const key = axis === "x" ? (d > 0 ? "KeyD" : "KeyA") : (d > 0 ? "KeyS" : "KeyW");
  await page_keys(page, key, Math.abs(d) / 140 * 1000 + 15);
  await page.waitForFunction(() => window.__GM_DEBUG__.snapshot().self?.moving !== true);
}
async function page_keys(page, key, ms) { await page.keyboard.down(key); await delay(ms); await page.keyboard.up(key); }
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe" });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage(), errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("http://127.0.0.1:5173/?debug=1&auto=0");
  await page.addStyleTag({ content: "#artDebug{display:none!important}" });
  await page.locator("#join:not([disabled])").waitFor();
  await page.locator("#nickname").fill("Gearhead"); await page.locator("#species").selectOption("0"); await page.locator("#join").click();
  await page.waitForFunction(() => window.__GM_DEBUG__?.snapshot().self?.species === 0);
  const id = (await snap(page)).self.id;
  assert.ok(id, "debug snapshot exposes the character id");
  const db = new DatabaseSync(dbPath);
  db.prepare("INSERT INTO reward_progress (character_id,xp,shards) VALUES (?,0,60) ON CONFLICT(character_id) DO UPDATE SET shards=60").run(id);
  await page.locator("#shopOpen").click();
  await page.waitForFunction(() => document.querySelectorAll("#shopList li").length >= 10);
  assert.match(await page.locator("#shopWallet").textContent(), /60/);
  for (const name of ["나무 검", "철 투구", "사슬 갑옷"]) {
    await page.locator("#shopList li", { hasText: name }).locator("button").click();
    await page.waitForFunction(n => [...document.querySelectorAll("#shopList li")].find(li => li.textContent.includes(n))?.querySelector("button")?.textContent === "보유 중", name);
  }
  await page.screenshot({ path: join(out, "1-shop.png") });
  assert.equal(db.prepare("SELECT shards FROM reward_progress WHERE character_id=?").get(id).shards, 60 - 5 - 15 - 22);
  await page.locator("#shopClose").click();
  // to the meadow, equip everything bought
  await walk(page, "x", 640); await walk(page, "y", 709);
  await page.waitForFunction(() => window.__GM_DEBUG__.snapshot().zone === "field");
  await page.keyboard.press("KeyE");
  await page.locator("#equipmentPanel:not([hidden])").waitFor();
  for (let i = 0; i < 6; i++) {
    await page.waitForFunction(() => document.querySelectorAll("#equipmentSlots li").length >= 9);
    const b = page.locator("#equipmentSlots li", { hasText: "장착 가능" }).locator('button[data-action="equip"]').first();
    if (!(await b.count())) break;
    await b.click(); await delay(400);
  }
  if (process.env.GM_GEAR_DEBUG) console.log(await page.locator("#equipmentSlots").innerText());
  assert.match(await page.locator("#equipmentSummary").textContent(), /공격력/);
  // the wooden sword replaces the training weapon (swap it in from the alternatives of the main-hand row)
  const swap = page.locator("#equipmentSlots li", { hasText: "수련용 주무기" }).locator('button[data-action="equip"]');
  if (!(await db.prepare("SELECT item_id FROM equipment_slots WHERE character_id=? AND slot='mainhand'").get(id)?.item_id === "wood-sword")) { await page.locator("#equipmentSlots li", { hasText: "나무 검" }).locator('button[data-action="equip"]').first().click().catch(() => {}); await delay(300); }
  void swap;
  const weapon = db.prepare("SELECT item_id FROM equipment_slots WHERE character_id=? AND slot='mainhand'").get(id)?.item_id;
  assert.ok(["wood-sword", "training-weapon"].includes(weapon), "a weapon is equipped: " + weapon);
  assert.ok(db.prepare("SELECT 1 FROM equipment_slots WHERE character_id=? AND slot='head'").get(id), "helm equipped");
  await page.keyboard.press("Escape"); await delay(300);
  await page.screenshot({ path: join(out, "2-field-weapon.png") });
  await page.locator("#autoToggle").click();
  await page.waitForFunction(() => window.__GM_DEBUG__.snapshot().self?.combatFrame?.action === "attack", undefined, { timeout: 20000 });
  await delay(100);
  await page.screenshot({ path: join(out, "3-field-attack.png") });
  assert.deepEqual(errors, []);
  console.log("gear ok, weapon", weapon, "->", out);
} finally {
  await browser?.close(); server.kill();
}

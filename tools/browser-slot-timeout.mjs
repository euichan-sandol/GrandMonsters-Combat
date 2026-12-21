// Checks the 2s external-art limit: stalls every /assets/external/* request and asserts the game still boots quickly
// on the built-in art, then checks the normal path uses the external sheet. Needs Vite on 127.0.0.1:5173 (npm run dev:client).
import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe" });
async function run(stall) {
  const ctx = await browser.newContext(), page = await ctx.newPage(), fetched = [], errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("request", r => { const p = new URL(r.url()).pathname; if (/actors\/goblin\.png|external\/goblin-sd\.png/.test(p)) fetched.push(p); });
  if (stall) await page.route("**/assets/external/**", () => new Promise(() => {})); // never answers
  const t0 = Date.now();
  await page.goto("http://127.0.0.1:5173/?debug=1&auto=0", { waitUntil: "commit" });
  await page.locator("#game canvas").waitFor({ timeout: 15000 });
  const ms = Date.now() - t0;
  await page.waitForTimeout(800);
  await ctx.close();
  assert.deepEqual(errors, []);
  return { ms, fetched: [...new Set(fetched)] };
}
const stalled = await run(true), normal = await run(false);
console.log("stalled:", JSON.stringify(stalled), "normal:", JSON.stringify(normal));
assert.ok(stalled.ms < 5000, "game boots within ~2s limit + load time");
assert.ok(stalled.fetched.includes("/assets/actors/goblin.png"), "built-in goblin sheet is the fallback");
assert.ok(normal.fetched.includes("/assets/external/goblin-sd.png"), "external sheet used when it is present");
await browser.close();
console.log("slot timeout + fallback OK");

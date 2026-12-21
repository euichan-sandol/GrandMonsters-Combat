import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright";

const out = process.env.GM_RACE_EVIDENCE;
assert.ok(out, "GM_RACE_EVIDENCE required");
await mkdir(out, { recursive: true });
const testDatabase = join(await mkdtemp(join(tmpdir(), "gm-race-combat-")), "trial.sqlite");

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function portOpen(port) {
  return new Promise(resolve => {
    const socket = connect(port, "127.0.0.1");
    socket.once("connect", () => { socket.destroy(); resolve(true); });
    socket.once("error", () => resolve(false));
  });
}

const children = [];
function run(args) {
  const child = spawn(process.execPath, args, {
    env: { ...process.env, GM_NEXT_DB: testDatabase },
    stdio: ["ignore", "pipe", "pipe"]
  });
  children.push(child);
  child.stdout.resume();
  child.stderr.resume();
  return child;
}

const speciesIds = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const directions = [
  [1, "east", "KeyD"], [-1, "west", "KeyA"], [2, "north", "KeyW"], [3, "south", "KeyS"]
];
const moves = [
  ["idle", 2, 760], ["walk", 4, 520], ["attack", 3, 285],
  ["hit", 2, 250], ["dodge", 3, 270], ["down", 2, 320]
];
const snapshot = page => page.evaluate(() => window.__GM_DEBUG__.snapshot());

async function enter(browser, id, viewport = { width: 844, height: 390 }, nickname = "RigCheck" + id) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("response", response => {
    if (response.status() >= 400 && new URL(response.url()).pathname.startsWith("/assets/")) {
      errors.push("Asset failed to load (" + response.status() + ")");
    }
  });
  await page.goto("http://127.0.0.1:5173/?debug=1&auto=0");
  await page.getByText("닉네임을 정하고 입장하세요.", { exact: true }).waitFor();
  await page.locator("#nickname").fill(nickname);
  await page.locator("#species").selectOption(String(id));
  await page.locator("#join").click();
  await page.waitForFunction(species => window.__GM_DEBUG__?.snapshot().self?.species === species, id);
  return { page, context, errors };
}

async function moveKey(page, key, ms) {
  await page.keyboard.down(key);
  try { await delay(ms); } finally { await page.keyboard.up(key); }
  await page.waitForFunction(() => window.__GM_DEBUG__.snapshot().self.moving === false);
}

async function inspectSpecies(browser, id) {
  const { context, page, errors } = await enter(browser, id);
  try {
    const checked = await page.evaluate(async ({ directions, moves, id }) => {
      const debug = window.__GM_DEBUG__;
      const results = [];
      for (const [code, direction] of directions) {
        for (const [action, frames, ms] of moves) {
          const seen = new Set();
          // Restart the same visual event if the renderer missed a short frame.
          for (let retry = 0; retry < 3 && seen.size < frames; retry++) {
            if (!debug.previewMotion(action, code)) throw new Error("Preview unavailable");
            const start = performance.now();
            while (performance.now() - start <= ms) {
              await new Promise(requestAnimationFrame);
              const actor = debug.snapshot().self;
              const frame = actor.combatFrame;
              if (frame?.styleId === "GM-08-PIXEL" && frame.direction === direction && frame.action === action &&
                  actor.texture === "combat-actor-" + id && actor.drawnFrame === frame.index) {
                seen.add(frame.offset);
              }
            }
          }
          if (seen.size !== frames) throw new Error(id + " " + direction + " " + action +
            " rendered " + seen.size + "/" + frames);
          results.push({ direction, action, drawnFrames: seen.size });
        }
      }
      debug.previewMotion("idle", 3);
      return results;
    }, { directions, moves, id });
    await page.waitForFunction(() => window.__GM_DEBUG__.snapshot().self?.combatFrame?.direction === "south");
    await page.screenshot({ path: join(out, "village-" + id + ".png") });
    // Exercise replicated facing through actual keyboard input, after preview expires.
    await delay(1000);
    for (const [code, direction, key] of directions) {
      await moveKey(page, key, 120);
      const actor = (await snapshot(page)).self;
      assert.equal(actor.facing, code, "server facing for " + id + " " + direction);
      assert.equal(actor.combatFrame.direction, direction);
    }
    assert.deepEqual(errors, []);
    return { species: id, previews: checked, actualInputDirections: 4 };
  } finally {
    await context.close();
  }
}

async function verifyRaid(browser) {
  const a = await enter(browser, 2, { width: 1280, height: 720 }, "RaidRigAlpha");
  const b = await enter(browser, 4, { width: 844, height: 390 }, "RaidRigBeta");
  const waitArea = (page, area) => page.waitForFunction(zone => window.__GM_DEBUG__.snapshot().zone === zone, area);
  async function axis(page, axisName, target) {
    const self = (await snapshot(page)).self;
    const delta = target - (axisName === "x" ? self.serverX : self.serverY);
    if (Math.abs(delta) > 4) {
      const key = axisName === "x" ? (delta > 0 ? "KeyD" : "KeyA") : (delta > 0 ? "KeyS" : "KeyW");
      await moveKey(page, key, Math.abs(delta) / 140 * 1000 + 15);
    }
  }
  async function gate(page) {
    await axis(page, "x", 580);
    await axis(page, "y", 318);
    await axis(page, "x", 640);
  }
  try {
    // Observe a real automatic field attack before exercising the raid controls.
    await axis(b.page, "x", 640);
    await axis(b.page, "y", 709);
    await waitArea(b.page, "field");
    await b.page.locator("#autoToggle").click();
    await b.page.waitForFunction(() => window.__GM_DEBUG__.snapshot().self?.combatFrame?.action === "attack");
    await b.page.screenshot({ path: join(out, "field-attack.png") });
    await b.page.locator("#autoToggle").click();

    await gate(a.page);
    await a.page.locator("#raidCreate").click();
    await waitArea(a.page, "raid");
    // Sample the real combat events after clicking the normal controls.
    for (const [button, action] of [["#raidDodge", "dodge"], ["#raidAttack", "attack"]]) {
      await a.page.locator(button).click();
      await a.page.waitForFunction(kind => window.__GM_DEBUG__.snapshot().self?.combatFrame?.action === kind, action);
      await a.page.screenshot({ path: join(out, "raid-" + action + ".png") });
      await delay(300);
    }
    if (process.env.GM_RACE_COMBAT_ONLY === "1") {
      // Stand in the boss lane and observe real damage and the persistent down pose.
      const firstHit = a.page.waitForFunction(() => {
        const state = window.__GM_DEBUG__.snapshot();
        return state.raid.selfHp < 100 && state.self.combatFrame?.action === "hit";
      }, undefined, { timeout: 15_000 });
      await axis(a.page, "y", 292);
      await firstHit;
      await a.page.screenshot({ path: join(out, "raid-hit.png") });
      await a.page.waitForFunction(() => {
        const state = window.__GM_DEBUG__.snapshot();
        return state.raid.selfDown && state.self.combatFrame?.action === "down" &&
          state.self.combatFrame.offset === 1;
      }, undefined, { timeout: 25_000 });
      await a.page.screenshot({ path: join(out, "raid-down.png") });
    }
    assert.equal((await snapshot(b.page)).zone, "field");
    assert.deepEqual(a.errors, []);
    assert.deepEqual(b.errors, []);
    return { actualFieldAttack: true, raidAttackAndDodge: true, raidHitAndDown: process.env.GM_RACE_COMBAT_ONLY === "1", desktopAndMobileViewport: true };
  } finally {
    await a.context.close();
    await b.context.close();
  }
}

assert.equal(await portOpen(2567), false);
assert.equal(await portOpen(5173), false);
let browser;
try {
  run(["server/index.mjs"]);
  run(["node_modules/vite/bin/vite.js", "--config", "vite.config.mjs"]);
  for (let i = 0; i < 100 && !((await portOpen(2567)) && (await portOpen(5173))); i++) await delay(150);
  assert.ok((await portOpen(2567)) && (await portOpen(5173)));
  browser = await chromium.launch({
    headless: true, executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    args: ["--disable-background-timer-throttling", "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows"]
  });
  const integration = await verifyRaid(browser);
  console.log("FIELD/RAID combat passed");
  const results = [];
  // Keep each animation timing check on an active tab.
  for (const id of process.env.GM_RACE_COMBAT_ONLY === "1" ? [] : speciesIds) {
    const result = await inspectSpecies(browser, id);
    results.push(result);
    console.log("SPECIES " + id + ": " + result.previews.length + " actions passed");
  }
  await writeFile(join(out, "browser-result.json"), JSON.stringify({ passed: true, results, integration }, null, 2));
} finally {
  if (browser) await browser.close();
  for (const child of children) {
    if (child.exitCode === null) {
      const exited = once(child, "exit");
      child.kill();
      await exited;
    }
  }
}

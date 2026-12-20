import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

const evidence = process.env.GM_TEN_EVIDENCE;
assert.ok(evidence, "GM_TEN_EVIDENCE is required");
await mkdir(evidence, { recursive: true });
const dbPath = join(await mkdtemp(join(tmpdir(), "gm-ten-races-")), "game.sqlite");
const viewport = { width: 844, height: 390 };
const url = "http://127.0.0.1:4173/?debug=1&auto=0";
const children = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const snap = page => page.evaluate(() => window.__GM_DEBUG__.snapshot());
const wait = (page, check, value, timeout = 20_000) => page.waitForFunction(check, value, { timeout });
const zone = (page, target) => wait(page, name => {
  const scene = window.__GM_DEBUG__?.snapshot();
  return scene?.connected && scene.zone === name && scene.self?.combatFrame;
}, target);

function portOpen(port) {
  return new Promise(resolve => {
    const socket = connect(port, "127.0.0.1");
    socket.once("connect", () => { socket.destroy(); resolve(true); });
    socket.once("error", () => resolve(false));
  });
}

function launch(args) {
  const child = spawn(process.execPath, args, {
    env: { ...process.env, GM_NEXT_DB: dbPath }, stdio: ["ignore", "pipe", "pipe"]
  });
  children.push(child);
  child.stdout.resume();
  child.stderr.resume();
}

async function key(page, code, ms) {
  await page.keyboard.down(code);
  try { await sleep(ms); } finally { await page.keyboard.up(code); }
  await sleep(180);
}

async function axis(page, dim, target) {
  const before = (await snap(page)).self;
  const d = target - (dim === "x" ? before.serverX : before.serverY);
  if (Math.abs(d) <= 4) return;
  const code = dim === "x" ? (d > 0 ? "KeyD" : "KeyA") : (d > 0 ? "KeyS" : "KeyW");
  await key(page, code, Math.abs(d) / 140 * 1000 + 15);
}

async function capture(page, id, label) {
  await page.screenshot({ path: join(evidence, String(id).padStart(2, "0") + "-" + label + ".png") });
}

async function verifyZoneTexture(page, id, name) {
  const state = await snap(page);
  assert.equal(state.zone, name);
  assert.equal(state.self.species, id);
  assert.equal(state.self.texture, "combat-actor-" + id);
  assert.equal(state.self.drawnFrame, state.self.combatFrame.index);
  const { artDirection, direction } = state.self.combatFrame;
  if (id === 2) assert.ok(["east", "west"].includes(artDirection));
  else assert.equal(artDirection, direction);
}

async function verifyVillage(page, id) {
  await page.goto(url);
  await page.getByText("닉네임을 정하고 입장하세요.", { exact: true }).waitFor();
  await page.locator("#nickname").fill("TenRig" + id);
  await page.locator("#species").selectOption(String(id));
  await page.locator("#join").click();
  await zone(page, "village");
  await verifyZoneTexture(page, id, "village");
  await capture(page, id, "village");
  await page.keyboard.down("KeyA");
  try {
    await wait(page, species => {
      const actor = window.__GM_DEBUG__.snapshot().self;
      return actor?.moving && actor.combatFrame?.action === "walk" &&
        actor.combatFrame.direction === "west" && actor.flipX === (species === 2);
    }, id);
  } finally { await page.keyboard.up("KeyA"); }
  await sleep(180);
}

async function verifyField(page, id) {
  await axis(page, "x", 640);
  await axis(page, "y", 709);
  await zone(page, "field");
  await verifyZoneTexture(page, id, "field");
  await page.locator("#autoToggle").click();
  await wait(page, () => {
    const actor = window.__GM_DEBUG__.snapshot().self;
    return actor.combatFrame?.action === "attack" && actor.drawnFrame === actor.combatFrame.index;
  }, null, 20_000);
  await capture(page, id, "field");
  await page.locator("#autoToggle").click();
  await axis(page, "x", 728);
  await axis(page, "y", 13);
  await page.locator("#travelBack").waitFor();
  await page.locator("#travelBack").click();
  await zone(page, "village");
}

async function verifyRaid(page, id) {
  await axis(page, "x", 580);
  await axis(page, "y", 318);
  await axis(page, "x", 640);
  await page.locator("#raidCreate").click();
  await zone(page, "raid");
  await verifyZoneTexture(page, id, "raid");
  for (const [button, action] of [["#raidDodge", "dodge"], ["#raidAttack", "attack"]]) {
    await page.locator(button).click();
    await wait(page, kind => {
      const actor = window.__GM_DEBUG__.snapshot().self;
      return actor.combatFrame?.action === kind && actor.drawnFrame === actor.combatFrame.index;
    }, action);
    if (action === "attack") await capture(page, id, "raid");
    await sleep(320);
  }
  if (id === 2) {
    const hit = wait(page, () => {
      const state = window.__GM_DEBUG__.snapshot();
      return state.raid.selfHp < 100 && state.self.combatFrame?.action === "hit";
    }, null, 15_000);
    // Begin watching before approaching so the short first hit frame is not missed.
    await Promise.all([hit, axis(page, "y", 292)]);
    await capture(page, id, "raid-hit");
    await wait(page, () => {
      const state = window.__GM_DEBUG__.snapshot();
      return state.raid.selfDown && state.self.combatFrame.action === "down" && state.self.combatFrame.offset === 1;
    }, null, 25_000);
    await capture(page, id, "raid-down");
  }
}

async function verifySpecies(browser, id) {
  const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("response", response => {
    if (response.status() >= 400 && new URL(response.url()).pathname.startsWith("/assets/")) {
      errors.push("Asset failed to load (" + response.status() + ")");
    }
  });
  let stage = "village";
  try {
    await verifyVillage(page, id);
    stage = "field";
    await verifyField(page, id);
    stage = "raid";
    await verifyRaid(page, id);
    assert.deepEqual(errors, []);
    console.log("Species " + id + ": village, field and raid passed");
    return { species: id, villageWalk: true, fieldAttack: true, raidAttackAndDodge: true, raidHitAndDown: id === 2 };
  } catch (error) {
    await capture(page, id, "failed-" + stage).catch(() => {});
    const state = await snap(page).catch(() => null);
    console.error("Species " + id + " failed " + stage, JSON.stringify({
      zone: state?.zone, self: state?.self && {
        x: state.self.serverX, y: state.self.serverY, frame: state.self.combatFrame
      }, errors
    }));
    throw error;
  } finally {
    await context.close();
  }
}

let browser;
try {
  assert.equal(await portOpen(2567), false, "server port in use");
  assert.equal(await portOpen(4173), false, "preview port in use");
  launch(["server/index.mjs"]);
  launch(["node_modules/vite/bin/vite.js", "preview", "--config", "vite.config.mjs"]);
  for (let i = 0; i < 100 && !((await portOpen(2567)) && (await portOpen(4173))); i++) await sleep(150);
  assert.ok((await portOpen(2567)) && (await portOpen(4173)), "trial did not start");
  browser = await chromium.launch({
    headless: true, executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    args: ["--disable-background-timer-throttling", "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows"]
  });
  const selection = process.env.GM_TEN_SPECIES;
  const ids = selection === undefined ? Array.from({ length: 10 }, (_, i) => i) : selection.split(",").map(Number);
  const results = [];
  const failures = [];
  for (let i = 0; i < ids.length; i += 2) {
    for (const result of await Promise.allSettled(ids.slice(i, i + 2).map(id => verifySpecies(browser, id)))) {
      if (result.status === "fulfilled") results.push(result.value);
      else failures.push(result.reason.message);
    }
  }
  await writeFile(join(evidence, "built-browser-result.json"), JSON.stringify({
    passed: failures.length === 0, builtClient: true, results, failures
  }, null, 2));
  assert.deepEqual(failures, []);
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

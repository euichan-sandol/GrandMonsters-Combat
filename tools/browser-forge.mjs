import { verifyRaidRewardTiers } from "./browser-raid-reward-tiers.mjs";
import { verifyTwoPlayerClear } from "./browser-two-player-clear.mjs";
import { shareParty, verifyTwoPlayerRaid } from "./browser-two-player-spin.mjs";
import { verifyRaidNormalRadius } from "./browser-raid-normal-radius.mjs";
import { verifyCrossZoneSpin } from "./browser-cross-zone-spin.mjs";
import { verifyFieldSwitch, verifyFieldReconnect } from "./browser-field-spin.mjs";
import { verifyRemountedSkill, verifySkillAfterRestart } from "./browser-raid-skill.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright";

const out = process.env.GM_FORGE_EVIDENCE;
assert.ok(out);
await mkdir(out, { recursive: true });
const dbPath = join(await mkdtemp(join(tmpdir(), "gm-forge-")), "game.sqlite");
const url = "http://127.0.0.1:4173/?debug=1";
const assistOnly = process.env.GM_FORGE_RAID_ASSIST === "1";
const capTest = process.env.GM_FORGE_RAID_CAP === "1";
const rewardTiers = process.env.GM_FORGE_RAID_TIERS === "1" || assistOnly || capTest;
const clockPath = join(out, "settlement-clock.txt");
const beforeBoundary = Date.parse("2026-12-20T23:59:59.999+09:00");
const launchGame = () => launch(rewardTiers
  ? ["tools/browser-raid-reward-server.mjs", clockPath] : ["server/index.mjs"]);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const source = "training-weapon";
const destination = "reserve-training-weapon";
const errors = [];
const screenshot = (page, name) => page.screenshot({ path: join(out, name) });

function listening(port) {
  return new Promise(resolve => {
    const socket = connect(port, "127.0.0.1");
    socket.once("connect", () => { socket.destroy(); resolve(true); });
    socket.once("error", () => resolve(false));
  });
}
async function waitForPort(port) {
  for (let i = 0; i < 70; i++) {
    if (await listening(port)) return;
    await delay(150);
  }
  throw new Error("Test port did not start: " + port);
}
function launch(args) {
  const child = spawn(process.execPath, args, {
    stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, GM_NEXT_DB: dbPath }
  });
  child.stdout.resume();
  child.stderr.resume();
  return child;
}
async function stop(child) {
  if (child?.exitCode !== null) return;
  const stopped = once(child, "exit");
  child.kill();
  await stopped;
}
async function stage(page) {
  const line = await page.locator("#forgeStage").innerText();
  return Number(/^\+(\d+)/.exec(line)?.[1]);
}

async function enhance(page, id) {
  await page.locator("#forgeItem").selectOption(id);
  let failures = 0;
  let captured = false;
  for (let attempts = 0; attempts < 60; attempts++) {
    if (await stage(page) === 20) break;
    await page.locator("#forgeStrengthen").click();
    await page.waitForFunction(() => /^강화 (성공|실패)/.test(document.querySelector("#forgeStatus")?.textContent));
    if ((await page.locator("#forgeStatus").innerText()).startsWith("강화 실패")) {
      failures++;
      if (!captured && id === source) {
        await screenshot(page, "reinforcement-failure.png");
        captured = true;
      }
    }
  }
  assert.equal(await stage(page), 20);
  assert.equal(await page.locator("#forgeStrengthen").isEnabled(), false);
  return failures;
}

async function mount(page, id, remount) {
  await page.locator("#forgeMount").click();
  await page.locator("#remountDialog").waitFor();
  await page.locator("#remountTarget").selectOption(id);
  await page.locator("#remountApply").click();
  await page.locator("#remountCompleted").waitFor();
  assert.equal(await page.locator("#remountTitle").innerText(), "각성석 " + (remount ? "재장착" : "장착") + " 완료");
  if (remount) assert.equal(await page.locator("#remountSource").innerText(), "출처 · 수련용 주무기");
  else assert.equal(await page.locator("#remountSource").isVisible(), false);
  await screenshot(page, remount ? "remount-with-provenance.png" : "initial-awakening.png");
  await page.locator("#remountAck").click();
  await page.locator("#remountCompleted").waitFor({ state: "hidden" });
  await page.locator("#remountClose").click();
}

let game, preview, browser;
try {
  for (const port of [2567, 4173]) assert.equal(await listening(port), false, "Test port occupied");
  if (rewardTiers) await writeFile(clockPath, String(beforeBoundary));
  game = launchGame();
  preview = launch(["node_modules/vite/bin/vite.js", "preview", "--config", "vite.config.mjs"]);
  await Promise.all([waitForPort(2567), waitForPort(4173)]);
  browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true
  });
  const context = await browser.newContext({ viewport: { width: 844, height: 390 } });
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(url);
  await page.getByText("닉네임을 정하고 입장하세요.", { exact: true }).waitFor();
  await page.locator("#nickname").fill("ForgeJourney");
  await page.locator("#species").selectOption("2");
  await page.locator("#join").click();
  await page.locator("#forgeOpen").click();
  await page.locator("#forgeClaim").click();
  await page.getByText("시범 재료, 각성석과 예비 주무기를 받았습니다.", { exact: true }).waitFor();
  await screenshot(page, "beginner-supplies.png");
  let failures = await enhance(page, source);
  await screenshot(page, "source-plus-20.png");
  await mount(page, source, false);

  await page.locator("#forgeOpen").click();
  await page.locator("#forgeItem").selectOption(source);
  await page.locator("#forgeDismantle").click();
  await screenshot(page, "dismantle-confirmation.png");
  await page.locator("#forgeCancel").click();
  assert.equal(await page.locator("#forgeItem").inputValue(), source);
  await page.locator("#forgeDismantle").click();
  await page.locator("#forgeConfirm").click();
  await page.getByText(/분해 완료.*각성석.*회수/).waitFor();
  assert.equal(await page.locator("#forgeItem option").count(), 1);
  assert.equal(await page.locator("#forgeItem").inputValue(), destination);
  await screenshot(page, "dismantle-stone-recovered.png");
  await page.locator("#forgeMount").click();
  await page.locator("#remountDialog").waitFor();
  await page.getByText("+20 장비와 호환되는 각성석이 필요합니다.", { exact: true }).waitFor();
  assert.equal(await page.locator("#remountApply").isEnabled(), false);
  await page.locator("#remountClose").click();

  await page.locator("#forgeOpen").click();
  failures += await enhance(page, destination);
  await screenshot(page, "replacement-plus-20.png");
  await mount(page, destination, true);
  await page.close();
  await stop(game);
  game = launchGame();
  await waitForPort(2567);

  const restored = await context.newPage();
  restored.on("pageerror", error => errors.push(error.message));
  await restored.goto(url);
  await restored.locator("#forgeOpen").click();
  await restored.getByText(/\+20 · 공격력 22 · 최대 강화 · 수련 각성석 장착/).waitFor();
  assert.equal(await restored.locator("#forgeItem option").count(), 1);
  assert.equal(await restored.locator("#forgeItem").inputValue(), destination);
  assert.equal(await restored.locator("#forgeClaim").isVisible(), false);
  await screenshot(restored, "restored-forge.png");

  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const items = db.prepare("SELECT item_id FROM equipment_items ORDER BY item_id").all().map(row => row.item_id);
    assert.deepEqual(items, [destination]);
    const stone = db.prepare("SELECT source_name,attached_item_id FROM awakening_stones").get();
    assert.equal(stone.source_name, "수련용 주무기");
    assert.equal(stone.attached_item_id, destination);
    assert.equal(db.prepare("SELECT count(*) AS count FROM awakening_receipts").get().count, 2);
  } finally { db.close(); }
  let raidNormalRadius = null;
  if (process.env.GM_FORGE_RADIUS === "1") {
    raidNormalRadius = await verifyRaidNormalRadius(restored, out);
  }
  let combat = null;
  if (process.env.GM_FORGE_RAID === "1") {
    const firstRaid = await verifyRemountedSkill(restored, out);
    await stop(game);
    game = launchGame();
    await waitForPort(2567);
    const raidReconnect = await context.newPage();
    raidReconnect.on("pageerror", error => errors.push(error.message));
    await raidReconnect.goto(url);
    const recovered = await verifySkillAfterRestart(raidReconnect, out);
    combat = { ...firstRaid, ...recovered };
  }
  let fieldCombat = null;
  if (process.env.GM_FORGE_FIELD === "1" || process.env.GM_FORGE_CROSS_ZONE === "1") {
    // The real remount above destroys the original item. Add a clean spare only to this isolated
    // database so the client can exercise changing between two owned weapons.
    const fixture = new DatabaseSync(dbPath);
    try {
      fixture.prepare("INSERT INTO equipment_items SELECT character_id, ? FROM equipment_items WHERE item_id=?").run(source, destination);
      fixture.prepare("DELETE FROM awakening_targets WHERE item_id=?").run(source);
    } finally { fixture.close(); }
  }
  if (process.env.GM_FORGE_FIELD === "1") {
    const first = await verifyFieldSwitch(restored, out, destination, source);
    await stop(game);
    game = launchGame();
    await waitForPort(2567);
    const fieldReconnect = await context.newPage();
    fieldReconnect.on("pageerror", error => errors.push(error.message));
    await fieldReconnect.goto(url);
    fieldCombat = await verifyFieldReconnect(fieldReconnect, out, first, destination);
  }
  const crossZone = process.env.GM_FORGE_CROSS_ZONE === "1"
    ? await verifyCrossZoneSpin(restored, { out, dbPath, ordinary: source, awakened: destination }) : null;
  let twoPlayer = null;
  let raidClear = null;
  if (process.env.GM_FORGE_TWO_PLAYER === "1" || process.env.GM_FORGE_RAID_CLEAR === "1" || rewardTiers) {
    const partner = await browser.newContext({ viewport: { width: 844, height: 390 } });
    const normal = await partner.newPage();
    normal.on("pageerror", error => errors.push(error.message));
    if (rewardTiers) {
      raidClear = await verifyTwoPlayerRaid(restored, normal, { out, url, weapon: destination,
        onJoined: pages => verifyRaidRewardTiers(pages, { out, dbPath, clockPath, beforeBoundary, assistOnly, capTest }) });
    } else if (process.env.GM_FORGE_RAID_CLEAR === "1") {
      raidClear = await verifyTwoPlayerRaid(restored, normal, { out, url, weapon: destination,
        onJoined: pages => verifyTwoPlayerClear(pages, { out, dbPath, rejoin: shareParty }) });
    } else {
      twoPlayer = await verifyTwoPlayerRaid(restored, normal, { out, url, weapon: destination });
    }
  }
  assert.deepEqual(errors, []);
  await writeFile(join(out, "built-browser-result.json"), JSON.stringify({
    passed: true, newCharacterWithoutSeed: true, claimedInGame: true,
    sourceEnhancedTo: 20, replacementEnhancedTo: 20, observedRandomFailures: failures,
    initialAwakening: true, cancelledDismantlePreservedGear: true, confirmedDismantleRecoveredStone: true,
    incompatibleBefore20Blocked: true, recoveredStoneRemounted: true, sourceDisplayed: true,
    persistedAfterServerRestart: true, originalNotRegranted: true, viewport: "844x390", combat, fieldCombat, crossZone, raidNormalRadius, twoPlayer, raidClear
  }, null, 2));
} finally {
  if (browser) await browser.close();
  await stop(game);
  await stop(preview);
}

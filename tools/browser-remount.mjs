import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright";
import { openCharacterStore } from "../server/db/characters.mjs";
import { createEquipment } from "../server/rules/equipment.mjs";
import { createRemount } from "../server/rules/remount.mjs";

const evidence = process.env.GM_REMOUNT_EVIDENCE;
assert.ok(evidence);
await mkdir(evidence, { recursive: true });
const location = "http://127.0.0.1:4173/";
const dbPath = join(await mkdtemp(join(tmpdir(), "gm18-remount-")), "fixture.sqlite");
const store = openCharacterStore(dbPath);
const equipment = createEquipment(store.db);
createRemount(store.db);
const characters = [];
for (const [name, source] of [
  ["RemountSource", "기록에 남은 낡은 검"],
  ["RemountStale", "시험용 옛 무기"],
  ["RemountRecover", null]
]) {
  const character = store.create(name, 2);
  characters.push(character);
  equipment.ensure(character.id);
  store.db.prepare("INSERT INTO awakening_targets VALUES (?, 'training-weapon', ?, 'mainhand', 20, 'test-skill')").run(
    character.id, "수련용 주무기"
  );
  store.db.prepare(`
    INSERT INTO awakening_stones
      (character_id,stone_id,name,family,skill_name,skill_effect,source_name)
    VALUES (?,'test-stone','시험 각성석','test-skill','시험 회전 베기','회오리를 일으키며 전진합니다.',?)
  `).run(character.id, source);
}
store.close();

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const ports = [2567, 4173];
async function listening(port) {
  return new Promise(resolve => {
    const socket = connect(port, "127.0.0.1");
    socket.once("connect", () => { socket.destroy(); resolve(true); });
    socket.once("error", () => resolve(false));
  });
}
async function waitForPort(port) {
  for (let i = 0; i < 70; i++) {
    if (await listening(port)) return;
    await wait(150);
  }
  throw new Error("Local test port did not start: " + port);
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
function dbRead(callback) {
  const db = new DatabaseSync(dbPath);
  try { return callback(db); } finally { db.close(); }
}
async function openGame(context) {
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.on("pageerror", error => { errors.push(error.message); });
  await page.goto(location);
  await page.locator("#remountOpen").waitFor({ state: "visible" });
  return page;
}
async function createContext(browser, character, viewport) {
  const context = await browser.newContext({ viewport });
  await context.addInitScript(c => {
    const storageKey = "gm-next:characters:v1";
    if (!localStorage.getItem(storageKey)) {
      localStorage.setItem(storageKey, JSON.stringify({ last: c.id, list: [c] }));
    }
  }, character);
  return context;
}
const capture = (page, file) => page.screenshot({ path: join(evidence, file) });
const errors = [];
let game, preview, browser;
try {
  for (const port of ports) assert.equal(await listening(port), false, "Test port already occupied");
  game = launch(["server/index.mjs"]);
  preview = launch(["node_modules/vite/bin/vite.js", "preview", "--config", "vite.config.mjs"]);
  await Promise.all(ports.map(waitForPort));
  browser = await chromium.launch({
    headless: true, executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe"
  });
  const [owner, stale, recover] = characters;

  const desktop = await createContext(browser, owner, { width: 1280, height: 720 });
  const first = await openGame(desktop);
  await first.locator("#remountOpen").click();
  await first.locator("#remountApply").click();
  await first.locator("#remountCompleted").waitFor();
  assert.equal(await first.locator("#remountSource").innerText(), "출처 · 기록에 남은 낡은 검");
  assert.equal(await first.locator("#remountItemName").innerText(), "수련용 주무기 +20");
  assert.equal(await first.locator("#remountSkillName").innerText(), "시험 회전 베기");
  assert.ok(await first.evaluate(async () => {
    const icon = new Image();
    icon.src = getComputedStyle(document.querySelector(".remount-icon")).backgroundImage.slice(5, -2);
    await icon.decode();
    return icon.naturalWidth === 1671 && icon.naturalHeight === 941;
  }), "existing GM-18 icon sheet loaded");
  await capture(first, "desktop-success-with-source.png");
  await first.keyboard.press("Enter");
  await first.locator("#remountCompleted").waitFor({ state: "hidden" });
  assert.equal(await first.evaluate(() => document.activeElement.id), "remountClose");
  await desktop.close();

  const mobile = await createContext(browser, stale, { width: 844, height: 390 });
  const second = await openGame(mobile);
  await second.locator("#remountOpen").click();
  await wait(200);
  // Database changes before the already visible confirmation simulates a stale selection.
  dbRead(db => db.prepare("UPDATE awakening_targets SET enhancement=19 WHERE character_id=?").run(stale.id));
  await second.locator("#remountApply").click();
  await second.getByText("장비 상태가 바뀌어 재장착하지 못했습니다.", { exact: true }).waitFor();
  assert.equal(await second.locator("#remountCompleted").isVisible(), false);
  assert.equal(dbRead(db => db.prepare("SELECT attached_item_id FROM awakening_stones WHERE character_id=?").get(stale.id).attached_item_id), null);
  await capture(second, "mobile-stale-failure.png");
  await mobile.close();

  const offline = await createContext(browser, recover, { width: 844, height: 390 });
  let dropInbound = false;
  await offline.routeWebSocket(/^ws:\/\/127\.0\.0\.1:2567\//, ws => {
    const upstream = ws.connectToServer();
    ws.onMessage(message => upstream.send(message));
    upstream.onMessage(message => { if (!dropInbound) ws.send(message); });
  });
  const third = await openGame(offline);
  await third.locator("#remountOpen").click();
  await third.locator("#remountApply").waitFor();
  await third.waitForFunction(() => !document.querySelector("#remountApply").disabled);
  dropInbound = true;
  await third.locator("#remountApply").click();
  const findReceipt = () => dbRead(db => db.prepare(
    "SELECT request_id, acknowledged FROM awakening_receipts WHERE character_id=?"
  ).get(recover.id));
  for (let i = 0; i < 20 && !findReceipt(); i++) await wait(100);
  const receipt = findReceipt();
  assert.ok(receipt, "server committed before reconnect");
  assert.equal(await third.locator("#remountCompleted").isVisible(), false, "successful response was withheld");
  await third.close();
  await stop(game);
  game = launch(["server/index.mjs"]);
  await waitForPort(2567);
  dropInbound = false;
  const restored = await openGame(offline);
  await restored.locator("#remountCompleted").waitFor();
  assert.equal(await restored.locator("#remountSource").isVisible(), false);
  assert.equal(await restored.locator("#remountSource").textContent(), "");
  assert.equal(await restored.locator("#remountItemName").innerText(), "수련용 주무기 +20");
  await capture(restored, "mobile-reconnect-without-source.png");
  await restored.locator("#remountAck").click();
  await restored.locator("#remountCompleted").waitFor({ state: "hidden" });
  assert.equal(findReceipt().request_id, receipt.request_id);
  assert.equal(findReceipt().acknowledged, 1);
  assert.equal(dbRead(db => db.prepare("SELECT COUNT(*) AS count FROM awakening_receipts WHERE character_id=?").get(recover.id).count), 1);
  await restored.close();
  await wait(300);
  const afterAck = await openGame(offline);
  assert.equal(await afterAck.locator("#remountDialog").isVisible(), false);
  await afterAck.locator("#remountOpen").click();
  assert.equal(await afterAck.locator("#remountApply").isEnabled(), false);
  await offline.close();
  assert.deepEqual(errors, []);
  await writeFile(join(evidence, "built-browser-result.json"), JSON.stringify({
    passed: true, successfulResult: true, previousGearSource: true, staleFailurePreservedStone: true,
    resultPacketWithheld: true, resultRecoveredAfterRestart: true, sourceHiddenWithoutRecord: true,
    receiptCountAfterReconnect: 1, acknowledgedResultNotReopened: true,
    desktopAndMobileViewport: true, actualPhoneVerified: false
  }, null, 2));
} finally {
  if (browser) await browser.close();
  await stop(game);
  await stop(preview);
}

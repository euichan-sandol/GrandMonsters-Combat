import assert from "node:assert/strict";
import { join } from "node:path";
import { enterRaid } from "./browser-raid-skill.mjs";

const debug = page => page.evaluate(() => window.__GM_DEBUG__.snapshot());
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const distance = ({ self, raid }) => Math.hypot(self.serverX - raid.bossX, self.serverY - raid.bossY);

async function hold(page, key, until, arg) {
  await page.keyboard.down(key);
  try {
    await page.waitForFunction(until, arg, { timeout: 4000 });
  } finally {
    await page.keyboard.up(key);
  }
}

async function openRecovery(page) {
  await hold(page, "KeyW", () => window.__GM_DEBUG__.snapshot().raid?.phase === "telegraph");
  await hold(page, "KeyD", () => window.__GM_DEBUG__.snapshot().self.serverX >= 522);
  await page.waitForFunction(() => {
    const raid = window.__GM_DEBUG__.snapshot().raid;
    return raid?.phase === "telegraph" && raid.chargeNumber === 2;
  });
  await hold(page, "KeyA", () => window.__GM_DEBUG__.snapshot().self.serverX <= 484);
  await page.waitForFunction(() => window.__GM_DEBUG__.snapshot().raid?.phase === "recover");
}

async function castFromBand(page, out, { min, max, hit }) {
  const center = (min + max) / 2;
  const button = page.locator("#raidSpin");
  await page.waitForFunction(() => {
    const button = document.querySelector("#raidSpin");
    return !button.disabled && !button.classList.contains("awakened");
  });
  await openRecovery(page);
  for (let i = 0; i < 5; i++) {
    const state = await debug(page);
    const dist = distance(state);
    if (dist > min && dist < max) break;
    assert.equal(state.raid.phase, "recover");
    const dx = state.self.serverX - state.raid.bossX, dy = state.self.serverY - state.raid.bossY;
    const axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
    const sign = (axis === "x" ? dx : dy) < 0 ? -1 : 1;
    const outward = dist < center;
    const key = axis === "x" ? (outward === (sign > 0) ? "KeyD" : "KeyA") :
      (outward === (sign > 0) ? "KeyS" : "KeyW");
    await hold(page, key, ({ center, outward }) => {
      const { self, raid } = window.__GM_DEBUG__.snapshot();
      const d = Math.hypot(self.serverX - raid.bossX, self.serverY - raid.bossY);
      return raid.phase !== "recover" || (outward ? d >= center - 2 : d <= center + 2);
    }, { center, outward });
    await pause(60);
  }

  const before = await debug(page);
  assert.equal(before.raid.phase, "recover");
  assert.ok(distance(before) > min && distance(before) < max, `distance before casting: ${distance(before)}`);
  const index = before.raid.trace.length;
  await page.keyboard.press("Digit1");
  await page.waitForFunction(index => window.__GM_DEBUG__.snapshot().raid?.trace.slice(index)
    .some(e => e.type === "spin-start"), index);
  await page.screenshot({ path: join(out, hit ? "raid-normal-hit.png" : "raid-normal-miss.png") });
  await page.waitForFunction(index => window.__GM_DEBUG__.snapshot().raid?.trace.slice(index)
    .some(e => e.type === "spin-end"), index);
  const after = await debug(page);
  const events = after.raid.trace.slice(index);
  const start = events.find(e => e.type === "spin-start");
  const end = events.find(e => e.type === "spin-end");
  const hits = events.filter(e => e.type === "spin-hit");
  assert.equal(after.raid.phase, "recover", "boss remained still for the whole cast");
  assert.equal(after.raid.phaseAt, before.raid.phaseAt);
  const actual = Math.hypot(start.x - after.raid.bossX, start.y - after.raid.bossY);
  assert.ok(actual > min && actual < max, `server cast distance: ${actual}`);
  assert.equal(start.radius, 64);
  assert.equal(start.awakened, false);
  assert.equal(end.hit, hit);
  assert.equal(hits.length, hit ? 1 : 0);
  const hpLost = before.raid.hp - after.raid.hp;
  assert.equal(hpLost, hit ? hits[0].damage : 0);
  return { distancePx: Number(actual.toFixed(3)), radiusPx: start.radius, hit, bossHpBefore: before.raid.hp,
    bossHpAfter: after.raid.hp, damage: hpLost, stationary: end.x === start.x && end.y === start.y };
}

export async function verifyRaidNormalRadius(page, evidence) {
  const close = page.locator("#forgeClose");
  if (await close.isVisible()) await close.click();
  await enterRaid(page);
  const hit = await castFromBand(page, evidence, { min: 54, max: 63.5, hit: true });
  await page.locator("#raidLeave").click();
  await page.waitForFunction(() => window.__GM_DEBUG__.snapshot().zone === "village");
  await enterRaid(page);
  const miss = await castFromBand(page, evidence, { min: 65, max: 75, hit: false });
  assert.ok(hit.stationary && miss.stationary);
  return { hit, miss };
}

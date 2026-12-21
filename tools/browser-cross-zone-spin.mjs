import assert from "node:assert/strict";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { axis, enterField, enterRaid } from "./browser-raid-skill.mjs";

const snapshot = page => page.evaluate(() => window.__GM_DEBUG__.snapshot());
const inZone = (page, zone) => page.waitForFunction(zone => {
  const state = window.__GM_DEBUG__?.snapshot();
  return state?.connected && state.zone === zone && !!state.self;
}, zone);
const spinButton = zone => zone === "field" ? "#fieldSpin" : "#raidSpin";
const trace = (state, zone) => zone === "field" ? state.field.spinTrace : state.raid.trace;

async function assertProfile(page, zone, awakened) {
  await page.waitForFunction(({ selector, awakened }) => {
    const button = document.querySelector(selector);
    const skill = awakened ? "각성 회전 베기" : "회전 베기";
    return button.getClientRects().length > 0 && button.classList.contains("awakened") === awakened &&
      button.textContent.trim().startsWith(skill);
  }, { selector: spinButton(zone), awakened });
}

async function equip(page, id, attack) {
  await page.locator("#equipmentOpen").click();
  await page.locator(`#equipmentSlots [data-item-id="${id}"]`).click();
  await page.getByText(new RegExp(`현재 공격력 ${attack} `)).waitFor();
  await page.locator("#equipmentClose").click();
}

async function cast(page, zone, awakened) {
  await assertProfile(page, zone, awakened);
  const button = page.locator(spinButton(zone));
  await page.waitForFunction(selector => !document.querySelector(selector).disabled, spinButton(zone));
  const previous = trace(await snapshot(page), zone).length;
  await button.click();
  await page.waitForFunction(({ zone, previous }) => {
    const state = window.__GM_DEBUG__.snapshot();
    return (zone === "field" ? state.field?.spinTrace : state.raid?.trace)
      ?.slice(previous).some(event => event.type === "spin-start");
  }, { zone, previous });
  const start = trace(await snapshot(page), zone).slice(previous).find(event => event.type === "spin-start");
  assert.equal(start.awakened, awakened, "the server confirmed the variant");
  return { previous, start };
}

async function moveUntil(page, keys, field, limit, greater) {
  const held = Array.isArray(keys) ? keys : [keys];
  for (const key of held) await page.keyboard.down(key);
  try {
    await page.waitForFunction(({ field, limit, greater }) => {
      const v = window.__GM_DEBUG__.snapshot().self?.[field];
      return greater ? v >= limit : v <= limit;
    }, { field, limit, greater }, { timeout: 4000 });
  } finally {
    for (const key of held) await page.keyboard.up(key);
  }
}

async function raidToField(page) {
  await page.locator("#raidLeave").click();
  await inZone(page, "village");
  // The straight path just east of the well also fits across the bridge.
  await moveUntil(page, ["KeyS", "KeyD"], "serverX", 656, true);
  await page.keyboard.down("KeyS");
  try {
    await inZone(page, "field");
  } finally {
    await page.keyboard.up("KeyS");
  }
}

// Walk from the meadow return point around the well to the left edge of the raid gate.
async function fieldToRaid(page) {
  await page.locator("#travelBack").click();
  await inZone(page, "village");
  await moveUntil(page, ["KeyW", "KeyA"], "serverX", 600, false);
  await moveUntil(page, "KeyW", "serverY", 349, false);
  await moveUntil(page, ["KeyW", "KeyD"], "serverX", 626, true);
  await page.locator("#raidCreate").click();
  await inZone(page, "raid");
}

export async function verifyCrossZoneSpin(page, { out, dbPath, ordinary, awakened }) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    await page.locator("#forgeClose").click();
    await enterField(page);
    const id = (await snapshot(page)).self.id;
    const query = db.prepare("SELECT ready_at FROM raid_skill_cooldowns WHERE character_id=?");
    const deadline = () => query.get(id)?.ready_at;
    const sameDeadline = original => assert.equal(deadline(), original, "stored cooldown deadline did not move");
    const photo = name => page.screenshot({ path: join(out, name) });
    async function blocked(zone, original, image) {
      const before = trace(await snapshot(page), zone).filter(e => e.type === "spin-start").length;
      const remainingMs = original - Date.now();
      assert.ok(remainingMs > 150, `verification reached ${zone} too late: ${remainingMs}ms`);
      assert.equal(await page.locator(spinButton(zone)).isDisabled(), true);
      await page.keyboard.press("Digit1");
      sameDeadline(original);
      assert.equal(trace(await snapshot(page), zone).filter(e => e.type === "spin-start").length, before);
      if (image) await photo(image);
      return remainingMs;
    }

    await equip(page, ordinary, 12);
    await cast(page, "field", false);
    const first = deadline();
    await equip(page, awakened, 32);
    await assertProfile(page, "field", true);
    const switchRemainingMs = await blocked("field", first, "weapon-switch-cooldown.png");

    // Start another fresh cooldown right at the exit so the unmodified game timer is active upon arrival.
    await moveUntil(page, "KeyW", "serverY", 18, false);
    await cast(page, "field", true);
    const meadowDeadline = deadline();
    await fieldToRaid(page);
    await assertProfile(page, "raid", true);
    const fieldToRaidRemainingMs = await blocked("raid", meadowDeadline, "meadow-to-raid-cooldown.png");

    const raidCast = await cast(page, "raid", true);
    await page.waitForFunction(previous => window.__GM_DEBUG__.snapshot().raid?.trace
      .slice(previous).some(e => e.type === "spin-end"), raidCast.previous);
    const end = (await snapshot(page)).raid.trace.slice(raidCast.previous).find(e => e.type === "spin-end");
    assert.equal(Math.round(Math.hypot(end.x - raidCast.start.x, end.y - raidCast.start.y)), 52);
    await cast(page, "raid", true);
    const raidDeadline = deadline();
    await raidToField(page);
    await assertProfile(page, "field", true);
    const raidToFieldRemainingMs = await blocked("field", raidDeadline, "raid-to-meadow-cooldown.png");

    await cast(page, "field", true);
    const reconnectDeadline = deadline();
    await page.reload();
    await inZone(page, "field");
    assert.equal((await snapshot(page)).self.id, id);
    await assertProfile(page, "field", true);
    const reconnectRemainingMs = await blocked("field", reconnectDeadline, "reconnect-cooldown.png");
    await cast(page, "field", true);
    assert.ok(deadline() > reconnectDeadline, "a successful cast after expiry reserves a new deadline");

    await equip(page, ordinary, 12);
    await assertProfile(page, "field", false);
    await axis(page, "x", 728);
    await axis(page, "y", 14);
    await fieldToRaid(page);
    const normalRaid = await cast(page, "raid", false);
    await page.waitForFunction(previous => window.__GM_DEBUG__.snapshot().raid?.trace
      .slice(previous).some(e => e.type === "spin-end"), normalRaid.previous);
    const normalEnd = (await snapshot(page)).raid.trace.slice(normalRaid.previous).find(e => e.type === "spin-end");
    assert.equal(Math.hypot(normalEnd.x - normalRaid.start.x, normalEnd.y - normalRaid.start.y), 0);
    await photo("ordinary-in-raid.png");

    return { equipmentSwitch: { remainingMs: switchRemainingMs, deadlinePreserved: true },
      fieldToRaid: { remainingMs: fieldToRaidRemainingMs, deadlinePreserved: true },
      raidToField: { remainingMs: raidToFieldRemainingMs, deadlinePreserved: true },
      reconnect: { remainingMs: reconnectRemainingMs, deadlinePreserved: true, castAfterExpiry: true },
      awakenedInField: true, awakenedInRaid: true, ordinaryInField: true, ordinaryInRaid: true,
      sameCharacter: true, cooldownMs: 3200 };
  } finally {
    db.close();
  }
}

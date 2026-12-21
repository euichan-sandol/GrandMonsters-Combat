import assert from "node:assert/strict";
import { join } from "node:path";

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const debug = page => page.evaluate(() => window.__GM_DEBUG__.snapshot());
const zone = (page, target) => page.waitForFunction(z => {
  const snapshot = window.__GM_DEBUG__?.snapshot();
  return snapshot?.connected && snapshot.zone === z && !!snapshot.self;
}, target);

async function press(page, code, milliseconds) {
  await page.keyboard.down(code);
  try { await delay(milliseconds); } finally { await page.keyboard.up(code); }
  await delay(130);
}

export async function axis(page, field, target) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const snapshot = await debug(page);
    if (!snapshot.self) return;
    const d = target - (field === "x" ? snapshot.self.serverX : snapshot.self.serverY);
    if (Math.abs(d) <= 5) return;
    const code = field === "x" ? (d < 0 ? "KeyA" : "KeyD") : (d < 0 ? "KeyW" : "KeyS");
    await press(page, code, Math.abs(d) / 140 * 1000 + 15);
    if ((await debug(page)).zone !== snapshot.zone) return;
  }
}

export async function enterField(page) {
  await axis(page, "x", 580);
  await axis(page, "y", 530);
  await axis(page, "x", 640);
  await axis(page, "y", 710);
  await zone(page, "field");
}

export async function enterRaid(page) {
  await axis(page, "x", 580);
  await axis(page, "y", 318);
  await axis(page, "x", 640);
  await page.locator("#raidCreate").click();
  await zone(page, "raid");
}

async function waitSpin(page, traceIndex, awakened) {
  await page.waitForFunction(({ traceIndex, awakened }) => {
    const trace = window.__GM_DEBUG__.snapshot().raid?.trace.slice(traceIndex) ?? [];
    return trace.some(e => e.type === "spin-end" && e.awakened === awakened);
  }, { traceIndex, awakened }, { timeout: 5000 });
  return (await debug(page)).raid.trace.slice(traceIndex);
}

async function castAtSpawn(page, awakened, evidence, capture) {
  await page.waitForFunction(() => !document.querySelector("#raidSpin")?.disabled);
  const current = await debug(page);
  const traceIndex = current.raid.trace.length;
  if (awakened) await page.keyboard.press("Digit1");
  else await page.locator("#raidSpin").click();
  if (capture) {
    await page.waitForFunction(index => window.__GM_DEBUG__.snapshot().raid?.trace
      .slice(index).some(e => e.type === "spin-start"), traceIndex);
    await page.screenshot({ path: join(evidence, capture) });
  }
  const events = await waitSpin(page, traceIndex, awakened);
  const start = events.find(e => e.type === "spin-start");
  const end = events.find(e => e.type === "spin-end");
  assert.ok(start && end, "server returned both phases");
  assert.equal(end.hit, false, "spawn is outside skill reach");
  assert.equal((await debug(page)).raid.hp, current.raid.hp, "a miss preserves the boss HP");
  const travelled = Math.hypot(end.x-start.x, end.y-start.y);
  if (awakened) assert.ok(travelled > 48 && travelled < 53, "authoritative forward movement");
  else assert.equal(travelled, 0, "normal spin is stationary");
  assert.equal(await page.locator("#raidSpin").isEnabled(), false, "skill entered cooldown");
  return travelled;
}

export async function verifyRemountedSkill(page, evidence) {
  await page.locator("#forgeClose").click();
  await enterRaid(page);
  assert.equal(await page.locator("#raidSpin").evaluate(button => button.classList.contains("awakened")), false);
  await castAtSpawn(page, false, evidence);
  console.log("Unworn stone: normal standing spin and miss verified");
  await page.locator("#raidLeave").click();
  await zone(page, "village");

  await enterField(page);
  await page.locator("#equipmentOpen").click();
  await page.locator('#equipmentSlots button[data-slot="mainhand"][data-action="equip"]').click();
  await page.getByText(/현재 공격력 32/).waitFor();
  await page.locator("#equipmentClose").click();
  await axis(page, "x", 728);
  await axis(page, "y", 13);
  await page.locator("#travelBack").click();
  await zone(page, "village");

  await enterRaid(page);
  await page.waitForFunction(() => document.querySelector("#raidSpin")?.classList.contains("awakened"));
  const travelled = await castAtSpawn(page, true, evidence, "awakened-spin-cast.png");
  console.log("Equipped stone: forward cast and miss verified");

  // Observe the boss from a real moving client. It may change position between charges.
  let confirmed = null;
  let warningCaptured = false;
  for (let attempt = 0; attempt < 20 && !confirmed; attempt++) {
    const snap = await debug(page);
    if (snap.raid.selfDown) {
      await delay(400);
      continue;
    }
    const dx = snap.raid.bossX - snap.self.serverX, dy = snap.raid.bossY - snap.self.serverY;
    const distance = Math.hypot(dx, dy);
    if (!warningCaptured && snap.raid.phase === "telegraph") {
      await page.screenshot({ path: join(evidence, "raid-floor-warning.png") });
      warningCaptured = true;
    }
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const directionKey = horizontal ? (dx < 0 ? "KeyA" : "KeyD") : (dy < 0 ? "KeyW" : "KeyS");
    if (distance > 58) {
      await press(page, directionKey, Math.min(450, (distance - 42) / 140 * 1000));
      continue;
    }
    if (await page.locator("#raidSpin").isDisabled()) { await delay(250); continue; }
    const index = snap.raid.trace.length;
    await page.locator("#raidSpin").click();
    await page.waitForFunction(from => window.__GM_DEBUG__.snapshot().raid?.trace.slice(from)
      .some(e => e.type === "spin-hit" || e.type === "spin-end"), index);
    const during = (await debug(page)).raid.trace.slice(index);
    if (during.some(e => e.type === "spin-hit"))
      await page.screenshot({ path: join(evidence, "awakened-spin-damage.png") });
    await page.waitForFunction(from => window.__GM_DEBUG__.snapshot().raid?.trace.slice(from)
      .some(e => e.type === "spin-end"), index);
    const next = await debug(page);
    const hits = next.raid.trace.slice(index).filter(e => e.type === "spin-hit");
    if (!hits.length) continue;
    assert.equal(hits.length, 1, "one cast damages the boss once");
    assert.equal(hits[0].damage, 32);
    assert.equal(next.raid.hp, snap.raid.hp - 32);
    confirmed = hits[0];
  }
  assert.ok(confirmed, "observed a server-authoritative awakened hit");
  await page.close();
  return { normalWhenUnequipped: true, equippedAttack: 32, awakenedTravel: Math.round(travelled), missKeptHp: true, awakenedHitDamage: 32, hitsPerCast: 1 };
}

export async function verifySkillAfterRestart(page, evidence) {
  await zone(page, "village");
  await enterRaid(page);
  await page.waitForFunction(() => document.querySelector("#raidSpin")?.classList.contains("awakened"));
  const travelled = await castAtSpawn(page, true, evidence, "awakened-after-reconnect.png");
  return { sameCharacterReentered: true, awakenedSkillRestored: true, travelAfterRestart: Math.round(travelled) };
}

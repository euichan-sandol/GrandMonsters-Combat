import assert from "node:assert/strict";
import { join } from "node:path";
import { enterField } from "./browser-raid-skill.mjs";

const debug = page => page.evaluate(() => window.__GM_DEBUG__.snapshot());
const slot = (page, id) => page.locator(`#equipmentSlots button[data-item-id="${id}"]`);

async function equip(page, id, attack) {
  await page.locator("#equipmentOpen").click();
  await slot(page, id).click();
  await page.getByText(new RegExp(`현재 공격력 ${attack} `)).waitFor();
  await page.locator("#equipmentClose").click();
}

async function cast(page, { awakened, damage, spawnIndex = 0, beforeHp = 30, key = false, path }) {
  const button = page.locator("#fieldSpin");
  await page.waitForFunction(expected => {
    const el = document.querySelector("#fieldSpin");
    return !el.disabled && el.classList.contains("awakened") === expected;
  }, awakened);
  await page.waitForFunction(({ spawnIndex, beforeHp }) => window.__GM_DEBUG__?.snapshot().field?.monsters
    .some(m => m.spawnIndex === spawnIndex && m.hp === beforeHp && m.state === "alive"), { spawnIndex, beforeHp });
  const current = await debug(page);
  const target = current.field.monsters.find(m => m.spawnIndex === spawnIndex && m.hp === beforeHp);
  const index = current.field.spinTrace.length;
  if (key) await page.keyboard.press("Digit1");
  else await button.click();
  await page.waitForFunction(from => window.__GM_DEBUG__.snapshot().field?.spinTrace.slice(from)
    .some(e => e.type === "spin-start"), index);
  if (path) await page.screenshot({ path });
  await page.waitForFunction(({ from, targetId }) => window.__GM_DEBUG__.snapshot().field?.spinTrace.slice(from)
    .some(e => e.type === "hit" && e.targetId === targetId), { from: index, targetId: target.id });
  if (path) await page.screenshot({ path: path.replace(/\.png$/, "-damage.png") });
  await page.waitForFunction(from => window.__GM_DEBUG__.snapshot().field?.spinTrace.slice(from)
    .some(e => e.type === "spin-end"), index);
  const trace = (await debug(page)).field.spinTrace.slice(index);
  const start = trace.find(e => e.type === "spin-start");
  const end = trace.find(e => e.type === "spin-end");
  const hits = trace.filter(e => e.type === "hit" && e.targetId === target.id);
  assert.equal(start.awakened, awakened);
  assert.equal(end.awakened, awakened);
  assert.equal(hits.length, 1, JSON.stringify({ target, start, end, trace }));
  assert.equal(end.hits, 1);
  assert.equal(hits[0].damage, damage);
  assert.equal(hits[0].hp, Math.max(0, beforeHp - damage));
  const travel = Math.round(Math.hypot(end.x - start.x, end.y - start.y));
  assert.equal(travel, awakened ? 52 : 0);
  assert.equal(await button.isDisabled(), true);
  return { damage, travel, hits: hits.length, targetHp: hits[0].hp };
}

export async function verifyFieldSwitch(page, out, replacement, ordinary) {
  await page.locator("#forgeClose").click();
  await enterField(page);
  await equip(page, replacement, 32);
  await page.keyboard.down("KeyS");
  try {
    await page.waitForFunction(() => window.__GM_DEBUG__.snapshot().self?.serverY >= 48);
  } finally {
    await page.keyboard.up("KeyS");
  }
  const awakened = await cast(page, { awakened: true, damage: 32, key: true, path: join(out, "field-awakened.png") });
  await equip(page, ordinary, 12);
  await page.keyboard.down("KeyW");
  try {
    await page.waitForFunction(() => window.__GM_DEBUG__.snapshot().self?.serverY <= 77);
  } finally {
    await page.keyboard.up("KeyW");
  }
  const ordinaryCast = await cast(page, { awakened: false, damage: 12, path: join(out, "field-switched-normal.png") });
  const id = (await debug(page)).self.id;
  await page.close();
  return { id, awakened, ordinaryCast };
}

export async function verifyFieldReconnect(page, out, first, replacement) {
  await page.waitForFunction(id => {
    const saved = window.__GM_DEBUG__?.snapshot();
    return saved?.connected && saved.zone === "field" && saved.self?.id === id;
  }, first.id);
  const ordinaryAfterRestart = await cast(page, { awakened: false, damage: 12, path: join(out, "field-reconnected-normal.png") });
  await equip(page, replacement, 32);
  const reequipped = await cast(page, { awakened: true, damage: 32, beforeHp: 18, path: join(out, "field-reequipped-awakened.png") });
  return { awakened: first.awakened, ordinaryAfterSwitch: first.ordinaryCast, ordinaryAfterRestart, reequipped, sameCharacter: true };
}

import assert from "node:assert/strict";
import { join } from "node:path";
import { axis, enterField, enterRaid } from "./browser-raid-skill.mjs";

const debug = page => page.evaluate(() => window.__GM_DEBUG__.snapshot());
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function atZone(page, zone) {
  await page.waitForFunction(zone => {
    const s = window.__GM_DEBUG__?.snapshot();
    return s?.connected && s.zone === zone && !!s.self;
  }, zone);
}

export async function shareParty(host, guest) {
  await host.waitForFunction(() => /^[0-9A-F]{10}$/.test(document.querySelector("#raidCode").value));
  await atZone(guest, "village");
  const point = (await debug(guest)).self;
  if (point.serverY > 365) {
    await axis(guest, "x", 580);
    await axis(guest, "y", 318);
    await axis(guest, "x", 640);
  } else {
    await axis(guest, "y", 320);
  }
  const code = await host.locator("#raidCode").inputValue();
  await guest.locator("#raidJoinCode").fill(code);
  await guest.locator("#raidJoin").click();
  await atZone(guest, "raid");
}

async function hud(page, hp) {
  await page.waitForFunction(hp => document.querySelector("#raidHp").value === hp &&
    document.querySelector("#raidHpText").textContent === `체력 ${hp} / 1000`, hp);
  return page.locator("#raidHpText").innerText();
}

async function tap(page, codes, ms = 0) {
  await page.evaluate(async ({ codes, ms }) => {
    const dispatch = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
    for (const code of codes) dispatch("keydown", code);
    if (ms > 0) await new Promise(resolve => setTimeout(resolve, ms));
    for (const code of codes) dispatch("keyup", code);
  }, { codes, ms });
}

function toBoss({ self, raid }) {
  return Math.hypot(self.serverX - raid.bossX, self.serverY - raid.bossY);
}

async function approach(page, snap, flank) {
  const { raid, self } = snap;
  let x = raid.bossX + flank * 34;
  let y = raid.bossY + 12;
  if (raid.phase === "telegraph" || raid.phase === "charge") {
    const { x: startX, y: startY, endX, endY } = raid.path;
    const chargeX = endX - startX, chargeY = endY - startY;
    const length = Math.hypot(chargeX, chargeY);
    if (length > 1) {
      // Approach the charge endpoint from opposite sides, outside the warning strip.
      x = endX - chargeY / length * flank * 36;
      y = endY + chargeX / length * flank * 36;
    }
  }
  const dx = x - self.serverX;
  const dy = y - self.serverY;
  const codes = [];
  if (Math.abs(dx) > 6) codes.push(dx > 0 ? "KeyD" : "KeyA");
  if (Math.abs(dy) > 6) codes.push(dy > 0 ? "KeyS" : "KeyW");
  if (codes.length) await tap(page, codes, Math.min(100, Math.hypot(dx, dy) * 5));
}

async function pairedCast(pages, out, label) {
  const [normal, awakened] = pages;
  const states = await Promise.all(pages.map(debug));
  const ids = states.map(state => state.self.id);
  assert.notEqual(...ids);
  await Promise.all(pages.map((page, i) => page.waitForFunction(({ other, awakened }) => {
    const s = window.__GM_DEBUG__.snapshot();
    return s.others.some(p => p.id === other) && document.querySelector("#raidSpin").classList.contains("awakened") === awakened;
  }, { other: ids[1-i], awakened: i === 1 })));
  let before;
  for (let attempt = 0; attempt < 160; attempt++) {
    const snaps = await Promise.all(pages.map(debug));
    if (snaps.some(s => s.raid.selfDown)) {
      throw new Error(`A party member fell before ${label} cast: ${JSON.stringify(snaps.map(s =>
        ({ hp: s.raid.selfHp, phase: s.raid.phase, distance: Math.round(toBoss(s)) })))}`);
    }
    const ready = await Promise.all(pages.map(page => page.locator("#raidSpin").isEnabled()));
    if (ready.every(Boolean) && snaps.every(s => s.raid.phase === "recover" &&
      Date.now() - s.raid.phaseAt < 650 && toBoss(s) < 49)) {
      before = snaps;
      break;
    }
    await Promise.all(pages.map((page, i) => approach(page, snaps[i], i === 0 ? -1 : 1)));
    await sleep(35);
  }
  assert.ok(before, "both players reached the same reaction window with the skills ready");
  assert.equal(before[0].raid.hp, before[1].raid.hp);
  const indices = before.map(s => s.raid.trace.length);
  await Promise.all(pages.map(page => tap(page, ["Digit1"])));
  await Promise.all(pages.map((page, i) => page.waitForFunction(index => {
    const events = window.__GM_DEBUG__.snapshot().raid?.trace.slice(index) ?? [];
    return events.filter(e => e.type === "spin-end").length >= 2;
  }, indices[i], { timeout: 5000 })));
  const observations = await Promise.all(pages.map(debug));
  const labels = ["normal", "awakened"];
  let total;
  const view = observations.map((state, i) => {
    const relevant = state.raid.trace.slice(indices[i]).filter(e => e.type.startsWith("spin-"));
    const starts = relevant.filter(e => e.type === "spin-start");
    const hits = relevant.filter(e => e.type === "spin-hit");
    const ends = relevant.filter(e => e.type === "spin-end");
    assert.equal(starts.length, 2);
    assert.equal(hits.length, 2);
    assert.equal(ends.length, 2);
    assert.ok(Math.max(...starts.map(e => relevant.indexOf(e))) < Math.min(...ends.map(e => relevant.indexOf(e))));
    const startSkewMs = Math.abs(starts[1].renderedAt - starts[0].renderedAt);
    assert.ok(startSkewMs <= 120, `simultaneous start observed with ${startSkewMs}ms separation`);
    const skills = ids.map((id, j) => {
      const [start] = starts.filter(e => e.actorId === id);
      const ownHits = hits.filter(e => e.actorId === id);
      const ownEnds = ends.filter(e => e.actorId === id);
      assert.equal(ownHits.length, 1);
      assert.equal(ownEnds.length, 1);
      assert.equal(start.awakened, j === 1);
      assert.equal(start.radius, j === 1 ? 53 : 64);
      assert.equal(ownHits[0].awakened, j === 1);
      assert.equal(ownEnds[0].hit, true);
      assert.equal(ownHits[0].damage, j === 1 ? 32 : 10);
      return { variant: labels[j], radiusPx: start.radius, hits: 1, damage: ownHits[0].damage };
    });
    const damage = hits.reduce((sum, e) => sum + e.damage, 0);
    total = damage;
    let expected = before[0].raid.hp;
    for (const hit of hits) {
      expected -= hit.damage;
      assert.equal(hit.hp, expected);
    }
    return { observer: labels[i], startSkewMs: Math.round(startSkewMs * 10) / 10, skills };
  });
  const hp = before[0].raid.hp - total;
  const huds = await Promise.all(pages.map(page => hud(page, hp)));
  assert.equal(huds[0], huds[1]);
  await Promise.all([normal, awakened].map((page, i) =>
    page.screenshot({ path: join(out, `${label}-${labels[i]}.png`) })));
  return { hpBefore: before[0].raid.hp, hpAfter: hp, totalDamage: total, huds, observers: view };
}

export async function verifyTwoPlayerRaid(awakened, normal, { out, url, weapon, onJoined }) {
  await awakened.locator("#forgeClose").click();
  await enterField(awakened);
  await awakened.locator("#equipmentOpen").click();
  await awakened.locator(`#equipmentSlots [data-item-id="${weapon}"]`).click();
  await awakened.getByText(/현재 공격력 32/).waitFor();
  await awakened.locator("#equipmentClose").click();
  await axis(awakened, "y", 13);
  await awakened.locator("#travelBack").click();
  await atZone(awakened, "village");

  await normal.goto(url);
  await normal.locator("#nickname").fill("NormalPartner");
  await normal.locator("#species").selectOption("1");
  await normal.locator("#join").click();
  await atZone(normal, "village");
  await enterRaid(normal);
  await shareParty(normal, awakened);
  if (onJoined) return onJoined([normal, awakened]);
  const guestId = (await debug(awakened)).self.id;
  const first = await pairedCast([normal, awakened], out, "initial");
  console.log(`Both clients registered 10 + 32 once, HP ${first.hpAfter}`);

  let reconnecting = true;
  const keepHostSafe = (async () => {
    while (reconnecting) {
      const snap = await debug(normal);
      if (snap.raid.selfDown) break;
      if (snap.raid.phase === "charge" || snap.raid.phase === "telegraph") {
        await approach(normal, snap, -1);
      }
      await sleep(35);
    }
  })();
  try {
    await awakened.reload();
    await atZone(awakened, "village");
    assert.equal((await debug(awakened)).self.id, guestId);
    await normal.waitForFunction(id => !window.__GM_DEBUG__.snapshot().others.some(p => p.id === id), guestId);
    await shareParty(normal, awakened);
  } finally {
    reconnecting = false;
    await keepHostSafe;
  }
  await Promise.all([normal, awakened].map(page => hud(page, first.hpAfter)));
  const afterReconnect = await pairedCast([normal, awakened], out, "rejoined");
  assert.equal(afterReconnect.hpBefore, first.hpAfter);
  return { first, afterReconnect, sameCharacterRejoined: true, existingPartyKeptBossHp: true };
}

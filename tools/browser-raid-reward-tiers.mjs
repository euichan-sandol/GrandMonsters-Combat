import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createRewards, raidWeekKey, RAID_RARE_MATERIAL } from "../server/rules/rewards.mjs";
import { verifyTwoPlayerClear } from "./browser-two-player-clear.mjs";
import { shareParty } from "./browser-two-player-spin.mjs";
import { enterRaid, enterField } from "./browser-raid-skill.mjs";

export async function verifyRaidRewardTiers(pages, { out, dbPath, clockPath, beforeBoundary, assistOnly = false, capTest = false }) {
  const [returningPlayer, firstTimer] = pages;
  const normalId = await returningPlayer.evaluate(() => window.__GM_DEBUG__.snapshot().self.id);
  const beforeWeekKey = raidWeekKey(beforeBoundary);
  const afterBoundary = beforeBoundary + 1;
  const afterWeekKey = raidWeekKey(afterBoundary);
  const db = new DatabaseSync(dbPath);
  try {
    const rewards = createRewards(db);
    if (capTest) {
      const partnerId = await firstTimer.evaluate(() => window.__GM_DEBUG__.snapshot().self.id);
      rewards.recordRaidClear("test-prior-same-week-clear", [normalId, partnerId], beforeBoundary - 3600000);
      rewards.recordRaidClear("test-second-same-week-clear", [normalId], beforeBoundary - 1800000);
    } else rewards.recordRaidClear("test-prior-same-week-clear", [normalId], beforeBoundary - 3600000);
  } finally {
    db.close();
  }
  const previousOut = join(out, "before-week-reset"), nextOut = join(out, "after-week-reset");
  await mkdir(previousOut, { recursive: true });

  const before = await verifyTwoPlayerClear(pages, {
    out: previousOut, dbPath, rejoin: shareParty, tiers: capTest ? ["repeat", "repeat"] : ["repeat", "lifetime"], weekKey: beforeWeekKey,
    rareQuantities: capTest ? [0, 1] : undefined,
    beforeReconnect: assistOnly ? undefined : () => writeFile(clockPath, String(afterBoundary))
  });
  if (assistOnly) return { assistClear: before };
  await mkdir(nextOut, { recursive: true });
  console.log("Before-reset receipts persisted after the weekly boundary and rejoin.");

  await Promise.all(pages.map(page => page.locator("#raidLeave").click()));
  await Promise.all(pages.map(page => page.waitForFunction(() => {
    const s = window.__GM_DEBUG__?.snapshot();
    return s?.zone === "village" && s.connected && s.self;
  })));
  await enterRaid(returningPlayer);
  await shareParty(returningPlayer, firstTimer);
  const after = await verifyTwoPlayerClear(pages, {
    out: nextOut, dbPath, rejoin: shareParty, tiers: ["weekly", "weekly"], weekKey: afterWeekKey, rareQuantities: capTest ? [1, 1] : undefined
  });
  assert.notEqual(before.grants[0].clearId, after.grants[0].clearId);
  let finalInventory = null;
  if (capTest) {
    finalInventory = [];
    for (const [i, page] of pages.entries()) {
      await page.locator("#raidLeave").click();
      await page.waitForFunction(() => window.__GM_DEBUG__.snapshot().zone === "village");
      await enterField(page);
      await page.locator("#inventoryOpen").click();
      const row = page.locator("#inventoryList li").filter({ hasText: RAID_RARE_MATERIAL.name });
      await row.getByText("×3", { exact: true }).waitFor();
      finalInventory.push(3);
      await page.screenshot({ path: join(nextOut, `inventory-player-${i + 1}.png`) });
    }
  }
  return { finalInventory, beforeBoundary: new Date(beforeBoundary).toISOString(), afterBoundary: new Date(afterBoundary).toISOString(),
    beforeWeekKey, afterWeekKey, previousWeek: before, newWeek: after };
}

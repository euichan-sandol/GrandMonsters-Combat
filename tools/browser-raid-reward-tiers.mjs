import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createRewards, raidWeekKey } from "../server/rules/rewards.mjs";
import { verifyTwoPlayerClear } from "./browser-two-player-clear.mjs";
import { shareParty } from "./browser-two-player-spin.mjs";
import { enterRaid } from "./browser-raid-skill.mjs";

export async function verifyRaidRewardTiers(pages, { out, dbPath, clockPath, beforeBoundary, assistOnly = false }) {
  const [returningPlayer, firstTimer] = pages;
  const normalId = await returningPlayer.evaluate(() => window.__GM_DEBUG__.snapshot().self.id);
  const beforeWeekKey = raidWeekKey(beforeBoundary);
  const afterBoundary = beforeBoundary + 1;
  const afterWeekKey = raidWeekKey(afterBoundary);
  const db = new DatabaseSync(dbPath);
  try {
    createRewards(db).recordRaidClear("test-prior-same-week-clear", [normalId], beforeBoundary - 3600000);
  } finally {
    db.close();
  }
  const previousOut = join(out, "before-week-reset"), nextOut = join(out, "after-week-reset");
  await mkdir(previousOut, { recursive: true });

  const before = await verifyTwoPlayerClear(pages, {
    out: previousOut, dbPath, rejoin: shareParty, tiers: ["repeat", "lifetime"], weekKey: beforeWeekKey,
    beforeReconnect: assistOnly ? undefined : () => writeFile(clockPath, String(afterBoundary))
  });
  if (assistOnly) return { assistClear: before };
  await mkdir(nextOut, { recursive: true });
  console.log("Before reset: repeat and lifetime receipts persisted after crossing the weekly boundary.");

  await Promise.all(pages.map(page => page.locator("#raidLeave").click()));
  await Promise.all(pages.map(page => page.waitForFunction(() => {
    const s = window.__GM_DEBUG__?.snapshot();
    return s?.zone === "village" && s.connected && s.self;
  })));
  await enterRaid(returningPlayer);
  await shareParty(returningPlayer, firstTimer);
  const after = await verifyTwoPlayerClear(pages, {
    out: nextOut, dbPath, rejoin: shareParty, tiers: ["weekly", "weekly"], weekKey: afterWeekKey
  });
  assert.notEqual(before.grants[0].clearId, after.grants[0].clearId);
  return { beforeBoundary: new Date(beforeBoundary).toISOString(), afterBoundary: new Date(afterBoundary).toISOString(),
    beforeWeekKey, afterWeekKey, previousWeek: before, newWeek: after };
}

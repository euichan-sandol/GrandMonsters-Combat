import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { RAID } from "../shared/raid.mjs";
import { RAID_CLEAR_XP, RAID_FIRST_CLEAR_ASSIST_XP, RAID_RARE_MATERIAL } from "../server/rules/rewards.mjs";

const snapshot = page => page.evaluate(() => window.__GM_DEBUG__.snapshot());
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function startCombat(page) {
  await page.evaluate(config => {
    const stick = document.querySelector("#stick");
    const pointerId = 41;
    const key = code => window.dispatchEvent(new KeyboardEvent("keydown", { code, bubbles: true, cancelable: true }));
    const pointer = (type, x, y) => {
      const rect = stick.getBoundingClientRect();
      const radius = document.querySelector("#stickKnob").clientWidth / 2;
      stick.dispatchEvent(new PointerEvent(type, { pointerId, pointerType: "touch", isPrimary: true,
        clientX: rect.left + rect.width / 2 + radius * x, clientY: rect.top + rect.height / 2 + radius * y,
        bubbles: true, cancelable: true }));
    };
    let opened = false;
    function steer(x, y) {
      pointer(opened ? "pointermove" : "pointerdown", x, y);
      opened = true;
    }
    let lastAttack = 0;
    let lastDodge = 0;
    let dodgedPhase = null;
    const interval = setInterval(() => {
      const { self, raid } = window.__GM_DEBUG__.snapshot();
      if (!self || !raid || raid.selfDown || raid.phase === "wipe" || raid.phase === "defeated") {
        if (opened) pointer("pointerup", 0, 0);
        opened = false;
        return;
      }
      const now = Date.now();
      const dx = raid.bossX - self.serverX, dy = raid.bossY - self.serverY;
      const distance = Math.hypot(dx, dy);
      if (raid.phase === "telegraph" || raid.phase === "charge") {
        const { x, y, endX, endY } = raid.path;
        const qx = endX - x, qy = endY - y, length = Math.hypot(qx, qy);
        if (length > 1) {
          const px = self.serverX - x, py = self.serverY - y;
          const along = (px * qx + py * qy) / length;
          const across = (px * -qy + py * qx) / length;
          const duration = Math.max(1, config.chargeMs * length / config.chargeRange);
          const starts = raid.phaseAt + (raid.phase === "telegraph" ? config.telegraphMs : 0);
          const until = starts + Math.max(0, Math.min(1, along / length)) * duration - now;
          if (along >= -5 && along <= length + 6 && Math.abs(across) < 19 && until < 160 && until > -55) {
            const side = Math.sign(across) || 1;
            steer(-qy / length * side, qx / length * side);
            if (dodgedPhase !== raid.chargeNumber + "/" + starts && now - lastDodge > 300) {
              key("ShiftLeft");
              lastDodge = now;
              dodgedPhase = raid.chargeNumber + "/" + starts;
            }
            return;
          }
        }
      }
      if (now - lastDodge < 185) return;
      steer(distance > 48 ? dx / distance : 0, distance > 48 ? dy / distance : 0);
      if (distance <= 54 && now - lastAttack > 375) {
        if (raid.phase === "recover" && Date.now() - raid.phaseAt < 650 && distance < 45 &&
            !document.querySelector("#raidSpin").disabled) key("Digit1");
        else key("Space");
        lastAttack = now;
      }
    }, 26);
    window.__GM_TEST_STOP_COMBAT__ = () => {
      clearInterval(interval);
      if (opened) pointer("pointerup", 0, 0);
    };
  }, { chargeMs: RAID.chargeMs, chargeRange: RAID.chargeRange, telegraphMs: RAID.telegraphMs });
}

function rewardSnapshot(db, ids) {
  const progress = db.prepare("SELECT xp, shards FROM reward_progress WHERE character_id=?");
  const grants = db.prepare("SELECT clear_id AS clearId, xp, tier, week_key AS weekKey, assist_xp AS assistXp, rare_quantity AS rareQuantity FROM raid_clear_rewards WHERE character_id=? ORDER BY clear_id");
  const drops = db.prepare("SELECT count(*) AS count FROM reward_drops WHERE owner_id=?");
  return ids.map(id => ({
    ...(progress.get(id) ?? { xp: 0, shards: 0 }),
    storedPersonalDrops: drops.get(id).count,
    grants: grants.all(id)
  }));
}

async function cleared(page, maxHp) {
  await page.waitForFunction(maxHp => {
    const s = window.__GM_DEBUG__?.snapshot();
    return s?.raid?.phase === "defeated" && s.raid.hp === 0 &&
      document.querySelector("#raidHpText").textContent === `체력 0 / ${maxHp}` &&
      document.querySelector("#raidPhase").textContent === "처치" &&
      !document.querySelector("#raidReward").hidden;
  }, maxHp);
  return page.evaluate(() => ({ phase: document.querySelector("#raidPhase").textContent,
    hp: document.querySelector("#raidHpText").textContent,
    reward: document.querySelector("#raidReward").textContent }));
}

export async function verifyTwoPlayerClear(pages, { out, dbPath, rejoin, tiers = ["lifetime", "lifetime"], weekKey, beforeReconnect = async () => {}, rareQuantities }) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  const initial = await Promise.all(pages.map(snapshot));
  const ids = initial.map(state => state.self.id);
  assert.notEqual(...ids);
  assert.ok(initial.every(s => s.raid.hp === RAID.bossHp && s.raid.phase === "ready"));
  const before = rewardSnapshot(db, ids);
  const maxHp = initial[0].raid.hp;
  const started = Date.now();
  try {
    await Promise.all(pages.map(startCombat));
    let final, lastLog = 0;
    while (Date.now() - started < 240000) {
      const state = await Promise.all(pages.map(snapshot));
      if (state.every(s => s.raid?.phase === "defeated" && s.raid.hp === 0)) {
        final = state;
        break;
      }
      if (Date.now() - lastLog >= 12000) {
        lastLog = Date.now();
        console.log("Live raid", state[0].raid.hp, state[0].raid.phase, state.map(s => s.raid.selfHp));
      }
      await wait(400);
    }
    assert.ok(final, "two-player live raid did not finish within four minutes");
    await Promise.all(pages.map(page => page.evaluate(() => window.__GM_TEST_STOP_COMBAT__?.())));
    const clearScreens = await Promise.all(pages.map(page => cleared(page, maxHp)));
    assert.equal(clearScreens[0].hp, clearScreens[1].hp);
    const after = rewardSnapshot(db, ids);
    const labels = { lifetime: "생애 최초 클리어", weekly: "주간 첫 클리어", repeat: "반복 클리어" };
    const grants = after.map((account, i) => {
      const oldIds = new Set(before[i].grants.map(grant => grant.clearId));
      const added = account.grants.filter(grant => !oldIds.has(grant.clearId));
      const tier = tiers[i], xp = RAID_CLEAR_XP[tier];
      const assistXp = tier !== "lifetime" && tiers.includes("lifetime") ? RAID_FIRST_CLEAR_ASSIST_XP : 0;
      assert.equal(account.xp - before[i].xp, xp + assistXp);
      assert.equal(added[0].assistXp, assistXp);
      const alreadyGranted = before[i].grants.filter(grant => grant.weekKey === added[0].weekKey)
        .reduce((sum, grant) => sum + (grant.rareQuantity ?? 0), 0);
      const rareQuantity = rareQuantities?.[i] ??
        Math.min(RAID_RARE_MATERIAL.perClear, Math.max(0, RAID_RARE_MATERIAL.weeklyCap - alreadyGranted));
      assert.equal(added[0].rareQuantity, rareQuantity);
      assert.equal(account.grants.length, before[i].grants.length + 1);
      assert.equal(added.length, 1);
      assert.equal(added[0].xp, xp);
      assert.equal(added[0].tier, tier);
      if (weekKey) assert.equal(added[0].weekKey, weekKey);
      assert.equal(account.shards, before[i].shards);
      assert.equal(account.storedPersonalDrops, before[i].storedPersonalDrops);
      const assistLabel = assistXp ? ` · 최초 공략 지원 +${assistXp}` : "";
      const rareLabel = rareQuantity ? ` · ${RAID_RARE_MATERIAL.name} +${rareQuantity}` : " · 희귀 재료 주간 상한 도달";
      assert.equal(clearScreens[i].reward, `${labels[tier]} 보상 · 경험치 +${xp}${assistLabel}${rareLabel}`);
      return added[0];
    });
    assert.equal(grants[0].clearId, grants[1].clearId);
    await Promise.all(pages.map((page, i) => page.screenshot({ path: join(out, `clear-player-${i + 1}.png`) })));
    await beforeReconnect();
    const checkpoints = [];
    for (const i of [1, 0]) {
      const returning = pages[i], witness = pages[1-i];
      await returning.reload();
      await returning.waitForFunction(id => {
        const s = window.__GM_DEBUG__?.snapshot();
        return s?.connected && s.zone === "village" && s.self?.id === id;
      }, ids[i]);
      await witness.waitForFunction(id => !window.__GM_DEBUG__.snapshot().others.some(p => p.id === id), ids[i]);
      await rejoin(witness, returning);
      const rejoinedScreens = await Promise.all(pages.map(page => cleared(page, maxHp)));
      assert.deepEqual(rejoinedScreens, clearScreens);
      const rejoinedRewards = rewardSnapshot(db, ids);
      assert.deepEqual(rejoinedRewards, after);
      checkpoints.push({ returningPlayer: i + 1, clearStateRetained: true, rewards: rejoinedRewards });
    }
    await Promise.all(pages.map((page, i) => page.screenshot({ path: join(out, `rejoined-player-${i + 1}.png`) })));
    return { elapsedSeconds: Math.round((final[0].raid.phaseAt - started) / 1000),
      clearScreens, grants, rewardsBefore: before, rewardsAfterClear: after, reconnectChecks: checkpoints,
      raidRewardPaidExactlyOnce: true, noDuplicateRewardOnReconnect: true };
  } finally {
    await Promise.allSettled(pages.map(page => page.evaluate(() => window.__GM_TEST_STOP_COMBAT__?.())));
    db.close();
  }
}

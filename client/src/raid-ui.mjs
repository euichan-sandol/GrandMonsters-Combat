// Direct raid controls and party entry. The server validates every request.
import { applyCooldown } from "./skill-cooldown.mjs";
const REWARD_LABELS = {
  lifetime: "생애 최초 클리어", weekly: "주간 첫 클리어", repeat: "반복 클리어", legacy: "클리어"
};
// Party members other than the local player, from the replicated RaidState.players map (server already sends
// name/hp/maxHp/down for everyone). Pure: takes anything with forEach((player, sessionId) => ...).
export function partyRows(players, selfSid) {
  const rows = [];
  players?.forEach?.((p, sid) => {
    if (sid === selfSid || !p) return;
    rows.push({ id: String(p.id ?? sid), name: String(p.name ?? ""), hp: Number(p.hp) || 0, maxHp: Math.max(1, Number(p.maxHp) || 1), down: !!p.down });
  });
  return rows.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
// Rows for the shared loot list. Pure DOM builder: one <li> per item with roll/pass buttons for a member who has not
// answered yet, and the rolls plus winner once the server has settled the item.
export function lootRows(snapshot, selfId, choose, doc = document) {
  return snapshot.items.map(item => {
    const li = doc.createElement("li");
    const name = doc.createElement("span");
    name.textContent = item.name;
    li.append(name);
    if (item.result) {
      const out = doc.createElement("span");
      const rolls = item.result.rolls.map(r => `${r.name} ${r.roll}`).join(", ");
      out.className = item.result.winnerId === selfId ? "loot-win" : "";
      out.textContent = item.result.winnerId
        ? `획득: ${item.result.winnerName}${rolls ? ` (주사위 ${rolls})` : ""}`
        : "아무도 주사위를 굴리지 않음";
      li.append(out);
    } else if (!item.answered.includes(selfId)) {
      for (const [label, pass] of [["주사위 굴리기", false], ["넘기기", true]]) {
        const b = doc.createElement("button");
        b.type = "button"; b.textContent = label;
        b.addEventListener("click", () => choose(item.id, pass));
        li.append(b);
      }
      const left = doc.createElement("span");
      left.textContent = `${Math.ceil(item.remainingMs / 1000)}초`;
      li.append(left);
    } else {
      const wait = doc.createElement("span");
      wait.textContent = "다른 파티원 기다리는 중";
      li.append(wait);
    }
    return li;
  });
}
export const partyKey = rows => rows.map(r => [r.id, r.name, r.hp, r.maxHp, r.down].join(":")).join("|");

export function attachRaidUi(getScene) {
  const $ = id => document.getElementById(id);
  const gate = $("raidGatePanel"), hud = $("raidHud"), controls = $("raidControls");
  const code = $("raidCode"), msg = $("raidGateMsg"), status = $("raidStatus");
  const joinCode = $("raidJoinCode"), create = $("raidCreate"), join = $("raidJoin");
  let zone = "village", near = false, pending = 0;
  const reward = $("raidReward");
  const lootList = $("raidLoot");
  let selfId = "";
  const spin = $("raidSpin");
  const spinLabel = $("raidSpinLabel");
  const spinIcon = $("raidSpinIcon");
  let timerStart = 0, timerHandle = 0, skillTotal = 3200;
  const clock = $("raidTimer");
  function tickClock() {
    const s = Math.floor((performance.now() - timerStart) / 1000);
    clock.textContent = String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
  }
  let skill = null, skillGated = false, spinPending = false, skillTimer = 0, responseTimer = 0;

  function setSkill(profile) {
    if (!profile || typeof profile.name !== "string" || !Number.isFinite(profile.remainingMs)) return;
    skillTotal = Math.max(skillTotal, profile.remainingMs);
    skill = { ...profile, readyAt: performance.now() + Math.max(0, profile.remainingMs) };
    renderSkill();
  }

  function renderSkill() {
    clearTimeout(skillTimer);
    const remaining = skill ? Math.max(0, skill.readyAt - performance.now()) : 0;
    spin.classList.toggle("awakened", !!skill?.awakened);
    spinIcon.hidden = !skill?.awakened;
    spinLabel.textContent = (skill?.name ?? "회전 베기") +
      (remaining > 0 ? " · " + (remaining / 1000).toFixed(1) + "초" : " (1)");
    spin.disabled = zone !== "raid" || !skill || skillGated || spinPending || remaining > 0;
    applyCooldown(spin, remaining, skillTotal);
    if (remaining > 0) skillTimer = setTimeout(renderSkill, Math.min(100, remaining));
  }

  function requestSpin() {
    if (spin.disabled || !getScene()?.raidAction("spin")) return;
    spinPending = true;
    renderSkill();
    responseTimer = setTimeout(() => { spinPending = false; renderSkill(); }, 3000);
  }
  spin.addEventListener("click", requestSpin);
  // Slots 2-5: one request each; the server owns range and cooldown and answers with raid-action {action:"skill"}.
  const SLOT_NAMES = { 2: "강타", 3: "방어막", 4: "응급 치료", 5: "대폭발" };
  const slotButtons = [2, 3, 4, 5].map(n => $("raidSkill" + n));
  const slotTimers = {};
  function slotCooldown(slot, ms, total) {
    const b = $("raidSkill" + slot); if (!b) return;
    clearTimeout(slotTimers[slot]);
    const end = performance.now() + ms;
    const tick = () => {
      const left = Math.max(0, end - performance.now());
      applyCooldown(b, left, total);
      b.disabled = zone !== "raid" || skillGated || left > 0;
      if (left > 0) slotTimers[slot] = setTimeout(tick, Math.min(100, left));
    };
    tick();
  }
  const slotTotals = { 2: 6000, 3: 10000, 4: 12000, 5: 30000 };
  for (const b of slotButtons) b?.addEventListener("click", () => {
    const slot = Number(b.dataset.slot);
    if (b.disabled) return;
    getScene()?.raidSkill(slot);
  });
  const renderSlots = () => slotButtons.forEach(b => { if (b && !b.classList.contains("cooling")) b.disabled = zone !== "raid" || skillGated; });
  const renderGate = () => { gate.hidden = !(zone === "village" && near); };
  const enableEntry = () => { create.disabled = false; join.disabled = !/^[0-9A-F]{10}$/.test(joinCode.value); };
  function setZone(z) {
    zone = z; near = false;
    skill = null; skillGated = false; spinPending = false;
    clearTimeout(responseTimer); renderSkill();
    clearTimeout(pending); pending = 0;
    msg.textContent = ""; status.textContent = ""; code.value = ""; joinCode.value = "";
    $("raidPartyDetails").open = false;
    $("raidNotice").textContent = "";
    reward.hidden = true; reward.textContent = "";
    lootList.hidden = true; lootList.replaceChildren();
    enableEntry(); renderGate();
    hud.hidden = controls.hidden = zone !== "raid";
    clearInterval(timerHandle); timerHandle = 0;
    if (zone === "raid") { timerStart = performance.now(); tickClock(); timerHandle = setInterval(tickClock, 500); }
    $("raidHp").value = 0; $("raidHpText").textContent = "체력 확인 중";
    $("raidPhase").textContent = "대기";
    $("raidAttack").disabled = $("raidDodge").disabled = false;
    $("raidSelfHp").value = 100; $("raidSelfHpText").textContent = "내 체력 확인 중";
    renderParty([]);
  }
  function renderParty(rows) {
    const list = $("raidParty");
    list.replaceChildren(...rows.map(r => {
      const li = document.createElement("li");
      li.classList.toggle("down", r.down);
      const name = document.createElement("span"); name.className = "partyName"; name.textContent = r.name;
      const bar = document.createElement("progress"); bar.max = r.maxHp; bar.value = r.down ? 0 : Math.min(r.maxHp, Math.max(0, r.hp));
      bar.setAttribute("aria-label", r.name + " 체력");
      const txt = document.createElement("span"); txt.className = "partyHp"; txt.textContent = r.down ? "다운" : `${r.hp}/${r.maxHp}`;
      li.append(name, bar, txt); return li;
    }));
    list.hidden = rows.length === 0;
  }
  function request(kind) {
    if (zone !== "village" || !near || pending) return;
    if (!getScene()?.raidEnter(kind, joinCode.value)) return;
    create.disabled = join.disabled = true;
    msg.textContent = "레이드에 입장하는 중…";
    pending = setTimeout(() => { pending = 0; enableEntry(); msg.textContent = "응답을 기다리지 못했어요. 다시 시도해 주세요."; }, 4000);
  }
  joinCode.addEventListener("input", () => {
    joinCode.value = joinCode.value.toUpperCase().replace(/[^0-9A-F]/g, "").slice(0, 10);
    if (!pending) enableEntry();
  });
  create.addEventListener("click", () => request("create"));
  $("raidJoinForm").addEventListener("submit", e => { e.preventDefault(); request("join"); });
  for (const [id, action] of [["raidAttack","attack"],["raidDodge","dodge"],["raidLeave","travel"]]) {
    $(id).addEventListener("click", () => getScene()?.raidAction(action));
  }
  $("raidCopy").addEventListener("click", async () => {
    if (!code.value) return;
    try {
      if (!navigator.clipboard) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(code.value);
      status.textContent = "파티 코드가 복사됐어요.";
    } catch {
      code.focus(); code.select();
      status.textContent = "코드를 선택했어요. 직접 복사해 주세요.";
    }
  });
  window.addEventListener("keydown", e => {
    if (zone !== "raid" || e.ctrlKey || e.metaKey || e.altKey ||
        e.target?.closest?.("input, textarea, select, [contenteditable]")) return;
    const digit = { Digit2: 2, Digit3: 3, Digit4: 4, Digit5: 5 }[e.code];
    if (digit) {
      e.preventDefault();
      if (!e.repeat && !$("raidSkill" + digit)?.disabled) getScene()?.raidSkill(digit);
      return;
    }
    if (e.code === "Digit1") {
      e.preventDefault();
      if (!e.repeat) requestSpin();
      return;
    }
    if (e.code === "Space" && e.target?.closest?.("button")) return;
    const action = e.code === "Space" ? "attack" :
      (e.code === "ShiftLeft" || e.code === "ShiftRight") ? "dodge" : null;
    if (action) { e.preventDefault(); if (!e.repeat) getScene()?.raidAction(action); }
  });
  return {
    setZone,
    gate(ready) { near = !!ready; renderGate(); if (!near) { msg.textContent = ""; } },
    session(s) { if (typeof s?.id === "string") selfId = s.id; },
    loot(snapshot) {
      if (zone !== "raid" || !Array.isArray(snapshot?.items)) return;
      lootList.replaceChildren(...lootRows(snapshot, selfId, (itemId, pass) => getScene()?.raidRoll(itemId, pass)));
      lootList.hidden = false;
    },
    info(info) {
      if (zone !== "raid") return;
      if (/^[0-9A-F]{10}$/.test(info?.code ?? "")) code.value = info.code;
      setSkill(info?.skill);
      if (Number.isInteger(info?.reward?.xp) && info.reward.xp > 0) {
        const label = REWARD_LABELS[info.reward.tier] ?? REWARD_LABELS.legacy;
        reward.textContent = `${label} 보상 · 경험치 +${info.reward.xp}`;
        if (Number.isInteger(info.reward.assistXp) && info.reward.assistXp > 0) {
          reward.textContent += ` · 최초 공략 지원 +${info.reward.assistXp}`;
        }
        if (info.reward.rareQuantity > 0) {
          reward.textContent += ` · ${info.reward.rareName} +${info.reward.rareQuantity}`;
        } else if (info.reward.rareQuantity === 0) {
          reward.textContent += " · 희귀 재료 주간 상한 도달";
        }
        reward.hidden = false;
      }
    },
    state(s) {
      if (zone !== "raid" || !s || !Number.isFinite(s.hp) || !Number.isFinite(s.maxHp)) return;
      $("raidHp").max = Math.max(1, s.maxHp); $("raidHp").value = Math.max(0, s.hp);
      $("raidHpText").textContent = `체력 ${s.hp} / ${s.maxHp}`;
      $("raidPhase").textContent = ({ ready: "대기", telegraph: "예고", charge: "돌진",
        recover: "숨 고르기", wipe: "전멸", defeated: "처치" })[s.phase] ?? "대기";
      $("raidPhase").dataset.phase = s.phase ?? "ready";
      if (s.phase === "defeated" || s.phase === "wipe") { clearInterval(timerHandle); timerHandle = 0; }
      if (s.self) {
        $("raidSelfHp").max = Math.max(1, s.self.maxHp);
        $("raidSelfHp").value = s.self.hp;
        $("raidSelfHpText").textContent = `내 체력 ${s.self.hp} / ${s.self.maxHp}`;
      }
      if (Array.isArray(s.party)) renderParty(s.party);
      const blocked = s.hp <= 0 || s.phase === "wipe" || !!s.self?.down;
      $("raidAttack").disabled = $("raidDodge").disabled = blocked;
      skillGated = blocked; renderSkill(); renderSlots();
      $("raidNotice").textContent = s.phase === "wipe" ? "전멸했어요. 잠시 후 다시 시작합니다." :
        s.self?.down ? "쓰러졌어요. 파티의 전투가 끝날 때까지 기다려 주세요." :
        s.self?.bonus ? "완벽 회피! 다음 공격 피해 +50%" :
        s.phase === "telegraph" && s.targetSelf ? "돌진 대상 · 띠를 피하세요" :
        s.phase === "recover" ? "반격할 기회예요!" : "";
    },
    action(res) {
      if (res?.action === "spin") {
        clearTimeout(responseTimer);
        spinPending = false;
        if (res.profile) setSkill(res.profile);
        else renderSkill();
        status.textContent = res.ok ? "" : res.reason === "skill-cooldown" ? "회전 베기는 재사용 대기 중입니다."
          : res.reason === "blocked" ? "지금은 회전 베기를 사용할 수 없습니다." : "스킬을 사용할 수 없습니다.";
        return;
      }
      if (res?.action === "skill") {
        const name = SLOT_NAMES[res.slot] ?? "스킬";
        if (res.ok) slotCooldown(res.slot, res.cooldownMs ?? slotTotals[res.slot], res.cooldownMs ?? slotTotals[res.slot]);
        else {
          if (res.reason === "skill-cooldown") slotCooldown(res.slot, res.remainingMs ?? 1000, slotTotals[res.slot]);
          status.textContent = ({ "skill-cooldown": `${name}은(는) 재사용 대기 중입니다.`, far: `${name}은(는) 보스에게 더 가까이 가야 합니다.`,
            full: "체력이 가득 차 있습니다.", blocked: `지금은 ${name}을(를) 사용할 수 없습니다.` })[res.reason] ?? "스킬을 사용할 수 없습니다.";
        }
        return;
      }
      if (!res || res.ok) return;
      const text = ({ far: "원정 입구 근처에서 입장해 주세요.", rate: "잠시 뒤 다시 시도해 주세요.",
        input: "입력값을 확인해 주세요.", party: "파티 코드가 틀렸거나 파티가 가득 찼어요.",
        save: "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.",
        stats: "능력치를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요." })[res.reason] ?? "요청을 처리하지 못했어요.";
      clearTimeout(pending); pending = 0; enableEntry();
      (zone === "raid" ? status : msg).textContent = text;
    },
  };
}

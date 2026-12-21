// Direct raid controls and party entry. The server validates every request.
const REWARD_LABELS = {
  lifetime: "생애 최초 클리어", weekly: "주간 첫 클리어", repeat: "반복 클리어", legacy: "클리어"
};
export function attachRaidUi(getScene) {
  const $ = id => document.getElementById(id);
  const gate = $("raidGatePanel"), hud = $("raidHud"), controls = $("raidControls");
  const code = $("raidCode"), msg = $("raidGateMsg"), status = $("raidStatus");
  const joinCode = $("raidJoinCode"), create = $("raidCreate"), join = $("raidJoin");
  let zone = "village", near = false, pending = 0;
  const reward = $("raidReward");
  const spin = $("raidSpin");
  const spinLabel = $("raidSpinLabel");
  const spinIcon = $("raidSpinIcon");
  let skill = null, skillGated = false, spinPending = false, skillTimer = 0, responseTimer = 0;

  function setSkill(profile) {
    if (!profile || typeof profile.name !== "string" || !Number.isFinite(profile.remainingMs)) return;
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
    if (remaining > 0) skillTimer = setTimeout(renderSkill, Math.min(100, remaining));
  }

  function requestSpin() {
    if (spin.disabled || !getScene()?.raidAction("spin")) return;
    spinPending = true;
    renderSkill();
    responseTimer = setTimeout(() => { spinPending = false; renderSkill(); }, 3000);
  }
  spin.addEventListener("click", requestSpin);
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
    enableEntry(); renderGate();
    hud.hidden = controls.hidden = zone !== "raid";
    $("raidHp").value = 0; $("raidHpText").textContent = "체력 확인 중";
    $("raidPhase").textContent = "대기";
    $("raidAttack").disabled = $("raidDodge").disabled = false;
    $("raidSelfHp").value = 100; $("raidSelfHpText").textContent = "내 체력 확인 중";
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
      if (s.self) {
        $("raidSelfHp").max = Math.max(1, s.self.maxHp);
        $("raidSelfHp").value = s.self.hp;
        $("raidSelfHpText").textContent = `내 체력 ${s.self.hp} / ${s.self.maxHp}`;
      }
      const blocked = s.hp <= 0 || s.phase === "wipe" || !!s.self?.down;
      $("raidAttack").disabled = $("raidDodge").disabled = blocked;
      skillGated = blocked; renderSkill();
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

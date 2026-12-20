// Direct raid controls and party entry. The server validates every request.
export function attachRaidUi(getScene) {
  const $ = id => document.getElementById(id);
  const gate = $("raidGatePanel"), hud = $("raidHud"), controls = $("raidControls");
  const code = $("raidCode"), msg = $("raidGateMsg"), status = $("raidStatus");
  const joinCode = $("raidJoinCode"), create = $("raidCreate"), join = $("raidJoin");
  let zone = "village", near = false, pending = 0;
  const renderGate = () => { gate.hidden = !(zone === "village" && near); };
  const enableEntry = () => { create.disabled = false; join.disabled = !/^[0-9A-F]{10}$/.test(joinCode.value); };
  function setZone(z) {
    zone = z; near = false;
    clearTimeout(pending); pending = 0;
    msg.textContent = ""; status.textContent = ""; code.value = ""; joinCode.value = "";
    enableEntry(); renderGate();
    hud.hidden = controls.hidden = zone !== "raid";
    $("raidHp").value = 0; $("raidHpText").textContent = "체력 확인 중";
    $("raidPhase").textContent = "대기";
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
    if (e.code === "Space" && e.target?.closest?.("button")) return;
    const action = e.code === "Space" ? "attack" :
      (e.code === "ShiftLeft" || e.code === "ShiftRight") ? "dodge" : null;
    if (action) { e.preventDefault(); if (!e.repeat) getScene()?.raidAction(action); }
  });
  return {
    setZone,
    gate(ready) { near = !!ready; renderGate(); if (!near) { msg.textContent = ""; } },
    info(info) { if (zone === "raid" && /^[0-9A-F]{10}$/.test(info?.code ?? "")) code.value = info.code; },
    state(s) {
      if (zone !== "raid" || !s || !Number.isFinite(s.hp) || !Number.isFinite(s.maxHp)) return;
      $("raidHp").max = Math.max(1, s.maxHp); $("raidHp").value = Math.max(0, s.hp);
      $("raidHpText").textContent = `체력 ${s.hp} / ${s.maxHp}`;
      $("raidPhase").textContent = ({ ready: "대기", combat: "전투", defeated: "처치" })[s.phase] ?? "대기";
      $("raidAttack").disabled = s.hp <= 0;
    },
    action(res) {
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

const errors = {
  input: "작업할 장비를 확인해 주세요.", claimed: "시범 재료는 이미 받았습니다.",
  stale: "장비 상태가 바뀌었습니다. 다시 선택해 주세요.", cap: "이미 최고 강화 단계입니다.",
  funds: "강화 재료 또는 골드가 부족합니다.", missing: "가방에서 장비를 찾을 수 없습니다.",
  pending: "각성석 장착 결과부터 확인해 주세요.",
  unawakened: "각성석이 장착된 장비를 선택해 주세요.", request: "다른 요청에 사용된 작업 번호입니다."
};

export function attachForgeUi({ send, onModal, openRemount }) {
  const $ = id => document.getElementById(id);
  const dialog = $("forgeDialog"), open = $("forgeOpen"), select = $("forgeItem");
  const status = $("forgeStatus"), claim = $("forgeClaim"), strengthen = $("forgeStrengthen");
  const dismantle = $("forgeDismantle"), confirm = $("forgeConfirm"), confirmation = $("forgeConfirmation");
  const retry = $("forgeRetry"), stage = $("forgeStage"), terms = $("forgeTerms");
  const overview = $("forgeOverview"), tier = $("forgeTier"), bag = $("forgeBag");
  let state, pending, timer, draft;
  let available = false;
  const item = () => state?.items.find(entry => entry.id === select.value);

  function render() {
    const selected = item();
    const policy = state?.policy;
    $("forgeWallet").textContent = state ? "강화 재료 " + state.material + "개, 골드 " + state.gold : "대장간 정보 확인 중…";
    bag.hidden = !state?.bagGems?.length;
    bag.textContent = bag.hidden ? "" : "보관 중인 보석 · " + state.bagGems.join(", ");
    claim.hidden = !state || state.claimed;
    claim.disabled = !!pending;
    select.disabled = !!pending || !!draft || !state?.items.length;
    strengthen.disabled = !!pending || !selected || selected.enhancement >= 20 ||
      state.material < policy.material || state.gold < policy.gold;
    dismantle.disabled = !!pending || !selected?.stoneName;
    for (const id of ["forgeConfirm", "forgeClose", "forgeMount", "forgeCancel"]) $(id).disabled = !!pending;
    overview.hidden = !selected;
    tier.hidden = !selected;
    if (selected) {
      const capped = selected.enhancement === 20;
      stage.textContent = "+" + selected.enhancement + " · 공격력 " + selected.attack +
        (capped ? " · 최대 강화" : " → 성공 시 +" + (selected.enhancement + 1) + ", 공격력 " + (selected.attack + 1)) +
        (selected.stoneName ? " · " + selected.stoneName + " 장착" : "");
      const guaranteed = selected.failures >= policy.guaranteeAfterFailures;
      terms.textContent = capped ? "" : "시범 비용: 재료 " + policy.material + "개, 골드 " + policy.gold +
        " · " + (guaranteed ? "확정 성공" : "성공률 " + Math.round(policy.chance * 100) + "%") +
        " · 실패 누적 " + selected.failures + "/" + policy.guaranteeAfterFailures;
      for (const [i, bar] of [...tier.children].entries()) {
        bar.classList.toggle("filled", selected.enhancement >= (i+1)*5);
      }
      tier.setAttribute("aria-label", "강화 구간 " + Math.floor(selected.enhancement / 5) + "단계");
    }
    confirmation.hidden = !draft;
    $("forgeActions").hidden = !!draft;
  }

  function close() {
    if (!dialog.open) return;
    dialog.close();
    onModal(false);
    if (available) open.focus();
  }

  function transmit(message) {
    clearTimeout(timer);
    pending = message;
    status.textContent = "처리 중…";
    retry.hidden = true;
    render();
    if (!send(message)) {
      status.textContent = "연결이 끊겼습니다. 다시 접속해 주세요.";
      pending = null;
      render();
      return;
    }
    timer = setTimeout(() => {
      retry.hidden = false;
      status.textContent = "서버 응답을 기다리는 중입니다.";
    }, 5000);
  }

  function request(action, extra = {}) {
    if (!pending) transmit({ action, requestId: crypto.randomUUID(), ...extra });
  }

  open.addEventListener("click", () => {
    if (!dialog.open) { dialog.showModal(); onModal(true); }
    request("state");
  });
  select.addEventListener("change", render);
  claim.addEventListener("click", () => request("claim"));
  strengthen.addEventListener("click", () => {
    const chosen = item();
    if (chosen) request("strengthen", { itemId: chosen.id, expected: chosen.enhancement });
  });
  dismantle.addEventListener("click", () => {
    const chosen = item();
    if (!chosen?.stoneName) return;
    draft = chosen;
    $("forgeReturns").textContent = "분해하면 " + chosen.name + " 장비가 사라집니다. 회수 품목: " + chosen.stoneName +
      ", 강화 재료 " + chosen.returns.material + "개" +
      (chosen.returns.gems.length ? ", 보석 " + chosen.returns.gems.join(", ") : "");
    render();
    $("forgeCancel").focus();
  });
  $("forgeCancel").addEventListener("click", () => {
    draft = null;
    render();
    dismantle.focus();
  });
  confirm.addEventListener("click", () => {
    if (draft) request("dismantle", { itemId: draft.id, expected: draft.enhancement, confirmed: true });
  });
  retry.addEventListener("click", () => { if (pending) transmit(pending); });
  $("forgeClose").addEventListener("click", close);
  $("forgeMount").addEventListener("click", () => {
    close();
    openRemount();
  });
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    if (pending) return;
    if (draft) $("forgeCancel").click();
    else close();
  });

  return {
    isOpen: () => dialog.open,
    setAvailable(value) {
      available = value;
      open.hidden = !value;
      if (!value) {
        clearTimeout(timer);
        pending = null;
        draft = null;
        state = null;
        close();
      }
    },
    update(message) {
      if (message?.error) {
        clearTimeout(timer);
        retry.hidden = !pending;
        status.textContent = "서버에서 결과를 받지 못했습니다. 다시 확인해 주세요.";
        return;
      }
      if (!message?.state || !dialog.open) return;
      if (message.result?.requestId && pending?.requestId !== message.result.requestId) return;
      const chosen = select.value;
      const result = message.result;
      const last = pending?.action;
      clearTimeout(timer);
      pending = null;
      draft = null;
      retry.hidden = true;
      state = message.state;
      select.replaceChildren(...state.items.map(gear => new Option(gear.name + " +" + gear.enhancement, gear.id)));
      if (state.items.some(gear => gear.id === chosen)) select.value = chosen;
      if (!result) status.textContent = state.claimed ? "" : "시범용 각성석과 새 장비를 받은 뒤 강화할 수 있습니다.";
      else if (!result.ok) status.textContent = errors[result.reason] ?? "처리하지 못했습니다.";
      else if (result.action === "claim") status.textContent = "시범 재료, 각성석과 예비 주무기를 받았습니다.";
      else if (result.action === "dismantle") {
        status.textContent = result.name + " 분해 완료. " + result.stoneName + "과(와) 강화 재료 " + result.material + "개 회수" +
          (result.gems.length ? " · 보석 " + result.gems.join(", ") : "");
      } else if (result.success) status.textContent = "강화 성공 · +" + result.before + " → +" + result.after;
      else status.textContent = "강화 실패 · +" + result.before + " 유지, 재료 " + result.material + "개와 골드 " + result.gold + " 소모";
      render();
      if (last === "dismantle") $("forgeMount").focus();
    }
  };
}

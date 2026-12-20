const errors = {
  input: "장비와 각성석을 다시 선택해 주세요.",
  missing: "가방이나 장비 상태가 바뀌었습니다. 다시 선택해 주세요.",
  incompatible: "장비 상태가 바뀌어 재장착하지 못했습니다.",
  pending: "이전에 완료한 재장착 결과를 먼저 확인해 주세요.",
  request: "요청이 변경되었습니다. 상태를 다시 확인해 주세요.",
  storage: "서버에서 결과를 확인하지 못했습니다. 상태를 다시 확인해 주세요."
};

export function attachRemountUi({ send, onModal }) {
  const $ = id => document.getElementById(id);
  const dialog = $("remountDialog");
  const opener = $("remountOpen");
  const target = $("remountTarget");
  const stone = $("remountStone");
  const selection = $("remountSelection");
  const completed = $("remountCompleted");
  const dismiss = $("remountClose");
  const apply = $("remountApply");
  const ack = $("remountAck");
  const refresh = $("remountRefresh");
  const status = $("remountStatus");
  const source = $("remountSource");
  const preview = $("remountPreview");
  let available = false;
  let state = null;
  let pending = null;
  let visibleReceipt = null;
  let timeout;

  function finishRequest() {
    clearTimeout(timeout);
    pending = null;
    ack.disabled = false;
  }

  function setOptions(select, rows, label) {
    const previous = select.value;
    const placeholder = new Option(label, "");
    placeholder.disabled = true;
    select.replaceChildren(placeholder, ...rows.map(row => new Option(
      row.enhancement === undefined ? row.name : row.name + " +" + row.enhancement, row.id
    )));
    select.value = rows.some(row => row.id === previous) ? previous : rows[0]?.id ?? "";
  }

  function renderSelection() {
    const gear = state?.targets.find(t => t.id === target.value);
    const gem = state?.stones.find(s => s.id === stone.value);
    const matches = gear && gem && gear.enhancement === 20 &&
      ["mainhand", "species"].includes(gear.slot) && gear.family === gem.family;
    target.disabled = !!pending || !state?.targets.length;
    stone.disabled = !!pending || !state?.stones.length;
    apply.disabled = !!pending || !matches;
    apply.textContent = gem?.origin === "initial" ? "장착" : "재장착";
    dismiss.disabled = !!pending;
    preview.hidden = !(gear && gem);
    preview.textContent = matches ? gem.skillName + " · " + gem.skillEffect
      : gear && gem ? "+20 장비와 호환되는 각성석이 필요합니다." : "";
  }

  function open() {
    if (!dialog.open) {
      dialog.showModal();
      onModal(true);
    }
  }

  function close() {
    if (!dialog.open) return;
    dialog.close();
    onModal(false);
    if (available) opener.focus();
  }

  function showReceipt(result) {
    const changed = visibleReceipt !== result.requestId;
    visibleReceipt = result.requestId;
    $("remountTitle").textContent = result.mode === "mount" ? "각성석 장착 완료" : "각성석 재장착 완료";
    selection.hidden = true;
    completed.hidden = false;
    $("remountItemName").textContent = result.itemName + " +" + result.enhancement;
    $("remountGearIcon").classList.toggle("species", result.slot === "species");
    $("remountStoneName").textContent = result.stoneName;
    $("remountSkillName").textContent = result.skillName;
    $("remountSkillEffect").textContent = result.skillEffect;
    source.hidden = !result.sourceName;
    source.textContent = result.sourceName ? "출처 · " + result.sourceName : "";
    open();
    if (changed) ack.focus();
  }

  function showSelection() {
    visibleReceipt = null;
    $("remountTitle").textContent = "각성석 재장착";
    selection.hidden = false;
    completed.hidden = true;
    source.hidden = true;
    source.textContent = "";
    setOptions(target, state?.targets ?? [], "재장착할 장비 없음");
    setOptions(stone, state?.stones ?? [], "보유 각성석 없음");
    renderSelection();
  }

  function fail(reason) {
    finishRequest();
    refresh.hidden = false;
    status.textContent = errors[reason] ?? errors.storage;
    renderSelection();
  }

  function request(message, text) {
    if (pending) return;
    pending = message.action;
    status.textContent = text;
    refresh.hidden = true;
    ack.disabled = pending === "ack";
    renderSelection();
    if (!send(message)) {
      fail("storage");
      return;
    }
    timeout = setTimeout(() => fail("storage"), 5000);
  }

  opener.addEventListener("click", () => {
    if (state?.completed) return showReceipt(state.completed);
    showSelection();
    open();
    request({ action: "state" }, "장비와 각성석을 확인하는 중…");
  });
  target.addEventListener("change", renderSelection);
  stone.addEventListener("change", renderSelection);
  apply.addEventListener("click", () => request({
    action: "apply", requestId: crypto.randomUUID(), itemId: target.value, stoneId: stone.value
  }, "재장착 중…"));
  refresh.addEventListener("click", () => request({ action: "state" }, "최근 결과를 확인하는 중…"));
  ack.addEventListener("click", () => request({ action: "ack", requestId: visibleReceipt }, "확인 중…"));
  dismiss.addEventListener("click", () => { if (!pending) close(); });
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    if (!pending && !visibleReceipt) close();
  });

  return {
    setAvailable(value) {
      available = value;
      opener.hidden = !value;
      if (!value) {
        finishRequest();
        state = null;
        visibleReceipt = null;
        close();
      } else if (state?.completed) {
        showReceipt(state.completed);
      }
    },
    isOpen: () => dialog.open,
    update(message) {
      if (message?.error) return fail(message.error);
      if (!message?.state) return;
      state = message.state;
      const action = pending;
      finishRequest();
      refresh.hidden = true;
      status.textContent = "";
      if (state.completed) {
        if (available) showReceipt(state.completed);
      } else {
        const hadReceipt = !!visibleReceipt;
        showSelection();
        if (hadReceipt && (action === "ack" || action === "state")) {
          dismiss.focus();
        } else if (message.result?.ok === false) {
          status.textContent = errors[message.result.reason] ?? errors.storage;
        }
      }
    }
  };
}

// Village shop: buys gear with acorn shards. The server prices, charges and grants; this only shows and asks.
const SLOT_LABELS = { mainhand: "주무기", offhand: "보조무기", head: "머리", body: "몸통", gloves: "장갑", boots: "신발", necklace: "목걸이", ring: "반지", species: "종족" };
const REASONS = { shards: "도토리 조각이 부족합니다.", owned: "이미 가지고 있습니다.", item: "살 수 없는 물건입니다." };

// One <li> per shop item: name, slot, stats, price and a buy button (disabled when owned or too expensive).
export function shopRows(state, buy, doc = document) {
  return state.items.map(item => {
    const li = doc.createElement("li");
    const info = doc.createElement("span");
    const stats = [item.attack ? `공격력 +${item.attack}` : "", item.hp ? `체력 +${item.hp}` : ""].filter(Boolean).join(" · ");
    info.textContent = `${item.name} (${SLOT_LABELS[item.slot] ?? item.slot}) · ${stats}`;
    const b = doc.createElement("button");
    b.type = "button"; b.className = "btn";
    b.textContent = item.owned ? "보유 중" : `${item.price} 조각`;
    b.disabled = item.owned || state.shards < item.price;
    b.addEventListener("click", () => buy(item.id));
    li.append(info, b);
    return li;
  });
}

export function attachShopUi({ send, onModal }) {
  const $ = id => document.getElementById(id);
  const dialog = $("shopDialog"), open = $("shopOpen"), list = $("shopList"), wallet = $("shopWallet"), status = $("shopStatus");
  let state = null, pending = false, available = false;

  function render() {
    wallet.textContent = state ? `도토리 조각 ${state.shards}개` : "상점 정보 확인 중…";
    list.replaceChildren(...(state ? shopRows(state, buy) : []));
    for (const b of list.querySelectorAll("button")) if (pending) b.disabled = true;
  }
  function buy(itemId) {
    if (pending) return;
    pending = true; status.textContent = ""; render();
    if (!send({ action: "buy", itemId })) { pending = false; status.textContent = "지금은 살 수 없습니다."; render(); }
  }
  function close() {
    if (!dialog.open) return;
    dialog.close(); onModal(false);
    if (available) open.focus();
  }
  open.addEventListener("click", () => {
    if (!available || dialog.open) return;
    state = null; status.textContent = ""; render();
    dialog.showModal(); onModal(true);
    send({ action: "state" });
  });
  $("shopClose").addEventListener("click", close);
  dialog.addEventListener("cancel", e => { e.preventDefault(); close(); });
  return {
    isOpen: () => dialog.open,
    setAvailable(value) { available = !!value; open.hidden = !available; if (!available) close(); },
    update(message) {
      pending = false;
      if (message?.error) { status.textContent = "상점에 연결하지 못했습니다."; render(); return; }
      if (message?.state) state = message.state;
      if (message?.result) status.textContent = message.result.ok ? "구매했습니다! 장비창(E)에서 착용하세요." : REASONS[message.result.reason] ?? "구매하지 못했습니다.";
      render();
    },
  };
}

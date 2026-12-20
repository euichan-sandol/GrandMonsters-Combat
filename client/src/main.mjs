import Phaser from "phaser";
import { VillageScene } from "./village-scene.mjs";
import { attachControls } from "./controls.mjs";

// Default 640x360 (chosen 2026-12-20); `?size=480` selects the 480x270 comparison mode.
// `?size=640` still works and equals the default. Same 16:9 ratio.
const params = new URLSearchParams(location.search);
const SIZE = params.get("size") === "480" ? { width: 480, height: 270 } : { width: 640, height: 360 };

const SPECIES = ["인간", "슬라임", "고블린", "오크", "해골", "유령", "버섯족", "꼬마 드래곤", "꼬마 악마", "골렘"];
const NAME_RE = /^[\p{L}\p{N}_-]{2,16}$/u;
const STORE_KEY = "gm-next:characters:v1";

const $ = (id) => document.getElementById(id);
const el = {
  entry: $("entry"), nickname: $("nickname"), species: $("species"), saved: $("saved"),
  join: $("join"), leave: $("leave"), msg: $("entryMsg"), status: $("status"),
  exitNotice: $("exitNotice"), stick: $("stick"), knob: $("stickKnob"),
  fieldPanel: $("fieldPanel"), fieldFold: $("fieldFold"), fieldBody: $("fieldBody"), fieldStatus: $("fieldStatus"),
  fieldProgress: $("fieldProgress"), fieldPresence: $("fieldPresence"), fieldMsg: $("fieldMsg"),
  radiusInput: $("radiusInput"), radiusValue: $("radiusValue"), radiusDown: $("radiusDown"), radiusUp: $("radiusUp"),
  autoToggle: $("autoToggle"), equipmentOpen: $("equipmentOpen"), travelBack: $("travelBack"),
  equipmentPanel: $("equipmentPanel"), equipmentClose: $("equipmentClose"), equipmentSlots: $("equipmentSlots"),
  equipmentAttack: $("equipmentAttack"), equipmentLevel: $("equipmentLevel"), equipmentShards: $("equipmentShards"), equipmentMsg: $("equipmentMsg"),
};

let scene = null;
let inGame = false;
let joining = false;
let leaving = false;
let storageBlocked = false;
let store = { last: null, list: [] }; // saved characters (tokens stay in memory/localStorage only)

if (params.get("stick") === "1") document.body.classList.add("force-stick");

// ---------- small UI helpers ----------
function setStatus(text, tone = "") {
  el.status.textContent = text;
  el.status.className = tone;
}
function setMsg(text, info = false) {
  el.msg.textContent = text;
  el.msg.className = info ? "info" : "";
}
SPECIES.forEach((name, i) => el.species.add(new Option(name, String(i))));

// ---------- saved characters (localStorage) ----------
const validSaved = (c) =>
  c && typeof c.token === "string" && c.token && typeof c.id === "string" && c.id &&
  typeof c.name === "string" && Number.isInteger(c.species) && c.species >= 0 && c.species < SPECIES.length;

function loadStore() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORE_KEY);
  } catch {
    storageBlocked = true;
    return { last: null, list: [] };
  }
  if (!raw) return { last: null, list: [] };
  try {
    const s = JSON.parse(raw);
    if (!s || !Array.isArray(s.list)) throw new Error("shape");
    return { last: typeof s.last === "string" ? s.last : null, list: s.list.filter(validSaved) };
  } catch {
    try { localStorage.setItem(`${STORE_KEY}:corrupt`, raw); } catch { /* keep going */ }
    return { last: null, list: [] };
  }
}

function saveStore() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

function upsertCharacter(c) {
  const i = store.list.findIndex((x) => x.id === c.id);
  if (i >= 0) store.list[i] = c; // existing characters are updated in place, others are never removed
  else store.list.push(c);
  store.last = c.id;
}

function renderSaved(selectId = "") {
  el.saved.length = 1; // keep "new character"
  for (const c of store.list) el.saved.add(new Option(`${c.name} (${SPECIES[c.species]})`, c.id));
  el.saved.value = store.list.some((c) => c.id === selectId) ? selectId : "";
  syncFields();
}

function syncFields() {
  const c = store.list.find((x) => x.id === el.saved.value);
  if (c) {
    el.nickname.value = c.name;
    el.species.value = String(c.species);
  }
  el.nickname.disabled = !!c;
  el.species.disabled = !!c;
}
el.saved.addEventListener("change", () => { setMsg(""); syncFields(); });

// ---------- errors ----------
function errorText(message, code) {
  const m = String(message ?? "");
  switch (code) {
    case 4401: return "저장된 캐릭터를 서버에서 찾을 수 없습니다. 새 캐릭터를 만들어 주세요.";
    case 4403: return "이 캐릭터가 있는 지역으로 들어가지 못했습니다. 잠시 뒤 다시 시도해 주세요.";
    case 4409: return /name/i.test(m) ? "이미 사용 중인 닉네임입니다." : "이미 접속 중인 캐릭터입니다.";
    case 4429: return "마을이 가득 찼습니다 (최대 10명). 잠시 후 다시 시도해 주세요.";
    case 4400: return `입력값을 확인해 주세요. (${m})`;
    default: return "접속할 수 없습니다. 서버가 켜져 있는지 확인해 주세요.";
  }
}

// ---------- screens ----------
function showEntry(message = "", info = false) {
  inGame = false;
  controls.setEnabled(false);
  document.body.classList.remove("in-game");
  el.entry.hidden = false;
  el.leave.hidden = true;
  zone = "village";
  resetField();
  updatePanel();
  setMsg(message, info);
  el.join.disabled = false;
}

function showGame() {
  inGame = true;
  document.body.classList.add("in-game");
  el.entry.hidden = true;
  el.leave.hidden = false;
  updatePanel();
  controls.setEnabled(true);
}

async function start(options, label) {
  if (joining || !scene) return;
  joining = true;
  el.join.disabled = true;
  setMsg("");
  setStatus(label, "warn");
  const ok = await scene.connect(options);
  joining = false;
  if (ok) {
    showGame();
    setStatus("접속 중…", "warn");
  } else {
    el.join.disabled = false;
    setStatus("접속하지 못했습니다.", "err");
  }
}

el.entry.addEventListener("submit", (e) => {
  e.preventDefault();
  if (joining || inGame) return;
  const c = store.list.find((x) => x.id === el.saved.value);
  if (c) {
    start({ token: c.token }, `${c.name}(으)로 접속 중…`);
    return;
  }
  const nickname = el.nickname.value.normalize("NFKC").trim();
  const species = Number(el.species.value);
  if (!NAME_RE.test(nickname)) {
    setMsg("닉네임은 글자·숫자·_·- 로 2~16자여야 합니다.");
    el.nickname.focus();
    return;
  }
  if (!Number.isInteger(species) || species < 0 || species >= SPECIES.length) {
    setMsg("종족을 선택해 주세요.");
    return;
  }
  start({ nickname, species }, `${nickname} 입장 중…`);
});

el.leave.addEventListener("click", () => {
  if (!scene || !inGame) return;
  leaving = true;
  scene.disconnect(); // emits gm:disconnect -> back to the entry screen
});

// ---------- scene events ----------
function onReady(s) {
  scene = s;
  store = loadStore();
  renderSaved(store.last ?? "");
  if (storageBlocked) setMsg("이 브라우저에서는 캐릭터를 저장할 수 없어 자동 복구가 되지 않습니다.", true);
  setStatus("닉네임을 정하고 입장하세요.");
  const last = store.list.find((c) => c.id === store.last);
  if (last && params.get("auto") !== "0") { // restore the last character (?auto=0 turns this off)
    el.saved.value = last.id;
    syncFields();
    start({ token: last.token }, `${last.name}(으)로 다시 접속 중…`);
  }
}

function onSession(s) {
  if (!s || typeof s.token !== "string" || typeof s.id !== "string") return;
  const c = { token: s.token, id: s.id, name: String(s.name ?? ""), species: Number(s.species) };
  if (!validSaved(c)) return;
  upsertCharacter(c);
  const saved = saveStore();
  renderSaved(c.id);
  setStatus(saved ? `접속됨 · ${c.name} (${SPECIES[c.species]})` : `접속됨 · ${c.name} — 저장 실패: 다음에 자동 복구되지 않습니다`, saved ? "ok" : "warn");
}

function onError(message, code) {
  const text = errorText(message, code);
  if (inGame) setStatus(text, "err");
  else setMsg(text);
}

function onDisconnect() {
  const manual = leaving;
  leaving = false;
  joining = false;
  showEntry(
    manual ? "" : "서버와 연결이 끊어졌습니다. '입장'을 누르면 같은 캐릭터로 다시 접속합니다.",
    !manual,
  );
  renderSaved(store.last ?? "");
  setStatus(manual ? "나갔습니다. 다시 입장할 수 있어요." : "연결이 끊어졌습니다.", manual ? "" : "err");
}

function onExit(ready) {
  exitReady = !!ready;
  updatePanel(); // village: bridge-end notice; field: the way back to the village
}

// ---------- meadow panel (visible only in the field) ----------
const RADIUS_MIN = 30;
const RADIUS_MAX = 240;
const RADIUS_DEFAULT = 60;
const RADIUS_STEP = 10;
let zone = "village";
let exitReady = false;
let fieldState = null; // { auto, paused, radius, centerX, centerY } from the server (via gm:field-state)
let fieldInfo = null; // { progress, equipment, inventory } from gm:field-info
let equipmentIsOpen = false;
let radiusDragging = false;
let msgTimer = 0;

const clampRadius = (v) => Math.min(RADIUS_MAX, Math.max(RADIUS_MIN, Math.round(Number.isFinite(v) ? v : RADIUS_DEFAULT)));
const num = (v, fallback = 0) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

function updatePanel() {
  el.fieldPanel.hidden = !(inGame && zone === "field");
  el.travelBack.hidden = !(inGame && zone === "field" && exitReady);
  el.exitNotice.hidden = !(inGame && zone === "village" && exitReady);
}

function setFold(open) {
  el.fieldBody.hidden = !open;
  el.fieldFold.setAttribute("aria-expanded", String(open));
  el.fieldFold.textContent = open ? "접기 ▾" : "펴기 ▴";
}
el.fieldFold.addEventListener("click", () => setFold(el.fieldBody.hidden));

function setRadiusUi(v) {
  const r = clampRadius(v);
  el.radiusInput.value = String(r);
  el.radiusValue.textContent = `${r}px`;
  el.radiusInput.setAttribute("aria-valuetext", `${r} 픽셀`);
  return r;
}

function showFieldMsg(text, tone = "") {
  clearTimeout(msgTimer);
  for (const node of [el.fieldMsg, el.equipmentMsg]) {
    node.textContent = text;
    node.className = tone;
  }
  if (text) msgTimer = setTimeout(() => showFieldMsg(""), 5000);
}

function renderStatus() {
  const s = fieldState;
  let text = "연결 중…";
  let state = "unknown";
  if (s) {
    if (!s.auto) { text = "멈춤"; state = "stopped"; }
    else if (s.paused) { text = "잠시 멈춤 (직접 움직이는 중)"; state = "paused"; }
    else { text = "사냥 중"; state = "hunting"; }
  }
  el.fieldStatus.textContent = `사냥: ${text}`;
  el.fieldStatus.dataset.state = state;
  const on = !!s?.auto;
  el.autoToggle.textContent = on ? "자동사냥 중지" : "자동사냥 시작";
  el.autoToggle.dataset.auto = String(on);
  el.autoToggle.setAttribute("aria-pressed", String(on));
  el.autoToggle.classList.toggle("stop", on);
  el.autoToggle.classList.toggle("primary", !on);
}

function currentAttack() {
  const p = fieldInfo?.progress;
  return num(p?.attack) + num(fieldInfo?.equipment?.attackBonus);
}

function renderProgress() {
  const p = fieldInfo?.progress;
  const d = el.fieldProgress.dataset;
  if (!p) {
    el.fieldProgress.textContent = "정보를 불러오는 중…";
    d.xp = d.level = d.shards = d.attack = "";
    el.equipmentAttack.textContent = "현재 공격력 -";
    el.equipmentLevel.textContent = "레벨 - · 경험치 -";
    el.equipmentShards.textContent = "도토리 조각 -";
    return;
  }
  const attack = currentAttack();
  const text = `Lv ${num(p.level)} · 경험치 ${num(p.levelXp)}/${num(p.nextXp)} · 공격력 ${attack} · 도토리 조각 ${num(p.shards)}`;
  el.fieldProgress.textContent = text;
  d.xp = String(num(p.xp));
  d.level = String(num(p.level));
  d.shards = String(num(p.shards));
  d.attack = String(attack);
  d.levelXp = String(num(p.levelXp));
  d.nextXp = String(num(p.nextXp));
  const bonus = num(fieldInfo?.equipment?.attackBonus);
  el.equipmentAttack.textContent = `현재 공격력 ${attack} (기본 ${num(p.attack)} + 장비 ${bonus})`;
  el.equipmentLevel.textContent = `레벨 ${num(p.level)} · 경험치 ${num(p.levelXp)}/${num(p.nextXp)} (누적 ${num(p.xp)})`;
  const inv = Array.isArray(fieldInfo?.inventory) ? fieldInfo.inventory.find((i) => i && i.id === "acorn-shard") : null;
  el.equipmentShards.textContent = `도토리 조각 ${inv ? num(inv.quantity) : num(p.shards)}개`;
}

function itemText(it) {
  return it && typeof it.name === "string" ? `${it.name} +${num(it.attack)}` : "";
}

// Built with textContent only: nothing from the server is ever parsed as HTML.
function renderEquipment() {
  const slots = Array.isArray(fieldInfo?.equipment?.slots) ? fieldInfo.equipment.slots : [];
  const focused = document.activeElement?.closest?.("#equipmentSlots") ? document.activeElement.dataset.slot : null;
  el.equipmentSlots.textContent = "";
  for (const s of slots) {
    if (!s || typeof s.slot !== "string") continue;
    const li = document.createElement("li");
    const name = document.createElement("span");
    name.className = "slotName";
    name.textContent = String(s.label ?? s.slot);
    const item = document.createElement("span");
    item.className = "slotItem";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn";
    btn.dataset.slot = s.slot;
    if (s.item) {
      item.textContent = itemText(s.item);
      btn.dataset.action = "unequip";
      btn.textContent = "해제";
      btn.setAttribute("aria-label", `${name.textContent} 해제`);
    } else if (s.available) {
      item.textContent = `장착 가능: ${itemText(s.available)}`;
      btn.dataset.action = "equip";
      btn.dataset.itemId = String(s.available.id ?? "");
      btn.textContent = "장착";
      btn.setAttribute("aria-label", `${name.textContent}에 ${s.available.name} 장착`);
    } else {
      item.textContent = "비어 있음";
      item.classList.add("empty");
      btn.dataset.action = "equip";
      btn.textContent = "없음";
      btn.disabled = true;
    }
    li.append(name, item, btn);
    el.equipmentSlots.append(li);
  }
  if (focused) el.equipmentSlots.querySelector(`button[data-slot="${CSS.escape(focused)}"]:not([disabled])`)?.focus();
}

el.equipmentSlots.addEventListener("click", (e) => {
  const btn = e.target.closest?.("button[data-action]");
  if (!btn || btn.disabled || !scene) return;
  if (btn.dataset.action === "unequip") scene.fieldAction("unequip", { slot: btn.dataset.slot });
  else if (btn.dataset.action === "equip" && btn.dataset.itemId) scene.fieldAction("equip", { slot: btn.dataset.slot, itemId: btn.dataset.itemId });
});

function openEquipment() {
  if (!inGame || zone !== "field" || equipmentIsOpen) return;
  equipmentIsOpen = true;
  el.equipmentPanel.hidden = false;
  el.equipmentOpen.setAttribute("aria-expanded", "true");
  controls.setEnabled(false); // no walking while the window is open (auto-hunting goes on)
  scene?.setDirection(0, 0);
  renderEquipment();
  el.equipmentClose.focus();
}

function closeEquipment(focusBack = true) {
  if (!equipmentIsOpen) return;
  equipmentIsOpen = false;
  el.equipmentPanel.hidden = true;
  el.equipmentOpen.setAttribute("aria-expanded", "false");
  if (inGame && zone === "field") controls.setEnabled(true);
  if (focusBack && !el.fieldPanel.hidden) el.equipmentOpen.focus();
}

el.equipmentOpen.addEventListener("click", () => (equipmentIsOpen ? closeEquipment() : openEquipment()));
el.equipmentClose.addEventListener("click", () => closeEquipment());

window.addEventListener("keydown", (e) => {
  if (!inGame || zone !== "field") return;
  if (e.key === "Escape" && equipmentIsOpen) {
    e.preventDefault();
    closeEquipment();
    return;
  }
  if (e.key === "Tab" && equipmentIsOpen) { // keep focus inside the open window
    const items = [...el.equipmentPanel.querySelectorAll("button:not([disabled])")];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    else if (!el.equipmentPanel.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    return;
  }
  const t = e.target;
  if (t && (t.tagName === "TEXTAREA" || t.tagName === "SELECT" || (t.tagName === "INPUT" && t.type !== "range" && t.type !== "button"))) return;
  if (e.code === "KeyE" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    if (equipmentIsOpen) closeEquipment(); else openEquipment();
  }
});

// ---- hunting controls ----
el.autoToggle.addEventListener("click", () => {
  if (!scene || zone !== "field") return;
  if (fieldState?.auto) scene.setAuto(false); // stop is sent at once
  else scene.setAuto(true, clampRadius(Number(el.radiusInput.value))); // start with the chosen radius
});

function commitRadius(r) {
  scene?.previewFieldRadius(r);
  if (fieldState?.auto) scene?.setAuto(true, r); // save only while hunting; the centre stays
}
el.radiusInput.addEventListener("input", () => {
  radiusDragging = true;
  const r = setRadiusUi(Number(el.radiusInput.value));
  scene?.previewFieldRadius(r); // live preview on the map while sliding
});
el.radiusInput.addEventListener("change", () => {
  radiusDragging = false;
  commitRadius(setRadiusUi(Number(el.radiusInput.value)));
});
for (const [btn, dir] of [[el.radiusDown, -1], [el.radiusUp, 1]]) {
  btn.addEventListener("click", () => commitRadius(setRadiusUi(Number(el.radiusInput.value) + dir * RADIUS_STEP)));
}
el.travelBack.addEventListener("click", () => {
  showFieldMsg("마을로 돌아가는 중…", "warn");
  scene?.fieldAction("travel");
});

function resetField() {
  closeEquipment(false);
  clearTimeout(msgTimer);
  fieldState = null;
  fieldInfo = null;
  radiusDragging = false;
  exitReady = false;
  setRadiusUi(RADIUS_DEFAULT);
  showFieldMsg("");
  el.fieldPresence.textContent = "근처 자동사냥 0명 · 보너스 0%";
  el.equipmentSlots.textContent = "";
  renderStatus();
  renderProgress();
}

// ---- scene events ----
function onZone(z) {
  zone = z === "field" ? "field" : "village";
  resetField(); // nothing from the other zone is kept
  if (zone === "field") setFold(true); // the hunting buttons start expanded
  updatePanel();
  if (inGame) controls.setEnabled(true);
}

function onFieldState(s) {
  if (!s || typeof s !== "object") return;
  fieldState = { auto: s.auto === true, paused: s.paused === true, radius: clampRadius(num(s.radius, RADIUS_DEFAULT)) };
  if (!radiusDragging) setRadiusUi(fieldState.radius); // restores the saved radius after a reconnect
  renderStatus();
}

function onFieldRadius(v) {
  if (typeof v === "number") setRadiusUi(v); // ring dragged on the map
}

function onFieldInfo(info) {
  if (!info || typeof info !== "object") return;
  fieldInfo = info;
  renderProgress();
  renderEquipment();
}

function onFieldPresence(p) {
  const count = Math.max(0, Math.floor(num(p?.count)));
  el.fieldPresence.textContent = `근처 자동사냥 ${count}명 · 보너스 0%`;
}

const ACTION_TEXT = {
  pickup: {
    ok: "도토리 조각을 주웠어요.",
    owner: "다른 사람의 드롭이라 주울 수 없어요.",
    far: "조금 더 가까이 가야 주울 수 있어요.",
    missing: "이미 사라진 드롭이에요.",
    taken: "이미 사라진 드롭이에요.",
  },
  equip: {
    ok: "장착했어요.",
    slot: "장착할 수 없는 부위예요.",
    item: "아직 갖고 있지 않은 장비예요.",
    mismatch: "그 부위에는 맞지 않는 장비예요.",
    owner: "내 장비가 아니에요.",
  },
  unequip: { ok: "해제했어요.", slot: "해제할 수 없는 부위예요." },
  travel: {
    far: "초원 입구(위쪽 출구) 근처에서만 마을로 돌아갈 수 있어요.",
    save: "저장하지 못해 이동하지 못했어요. 잠시 뒤 다시 시도해 주세요.",
  },
  auto: {
    enabled: "사냥 설정 값이 올바르지 않아요.",
    radius: "반경 값이 올바르지 않아요.",
    player: "지금은 사냥 설정을 바꿀 수 없어요.",
  },
};

function onFieldAction(res) {
  if (!res || typeof res !== "object") return;
  const table = ACTION_TEXT[res.action];
  if (res.action === "auto" && res.ok) {
    if (res.saved === false) showFieldMsg("사냥 설정을 저장하지 못했어요. 다시 접속하면 설정이 달라질 수 있어요.", "warn");
    return;
  }
  if (res.ok) {
    if (table?.ok) showFieldMsg(table.ok, "ok");
    return;
  }
  showFieldMsg(table?.[res.reason] ?? "요청을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.", "err");
}

// ---------- controls + game ----------
const controls = attachControls({
  setDirection: (x, y) => scene?.setDirection(x, y),
  stick: el.stick,
  knob: el.knob,
});
window.addEventListener("pagehide", () => scene?.disconnect());

new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  pixelArt: true,
  backgroundColor: "#0b0e14",
  input: { activePointers: 2 },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: SIZE.width,
    height: SIZE.height,
  },
  scene: [VillageScene],
  callbacks: {
    preBoot: (game) => {
      game.events.on("gm:ready", onReady);
      game.events.on("gm:session", onSession);
      game.events.on("gm:error", onError);
      game.events.on("gm:disconnect", onDisconnect);
      game.events.on("gm:exit", onExit);
      game.events.on("gm:zone", onZone);
      game.events.on("gm:field-state", onFieldState);
      game.events.on("gm:field-radius", onFieldRadius);
      game.events.on("gm:field-info", onFieldInfo);
      game.events.on("gm:field-presence", onFieldPresence);
      game.events.on("gm:field-action", onFieldAction);
    },
  },
});

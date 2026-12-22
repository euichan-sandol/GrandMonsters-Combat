import { attachForgeUi } from "./forge-ui.mjs";
import { attachShopUi } from "./shop-ui.mjs";
import { loadExternalArt, mountArtDebug } from "./art-slots.mjs";
import { applyCooldown } from "./skill-cooldown.mjs";
import { attachRemountUi } from "./remount-ui.mjs";
import Phaser from "phaser";
import { VillageScene } from "./village-scene.mjs";
import { attachControls } from "./controls.mjs";
import { attachRaidUi } from "./raid-ui.mjs";
import { installNoZoom } from "./no-zoom.mjs";

installNoZoom();

// Default 640x360 (chosen 2026-12-20); `?size=480` selects 480x270 and `?size=960` selects 960x540 (roomier view for 96px figures).
const params = new URLSearchParams(location.search);
// The "임시 그림" (temporary art) label is only shown for ?temp=1; the open version hides it.
document.getElementById("tempBadge").hidden = params.get("temp") !== "1"; // only on explicit request: every zone now uses the new art
const SIZES = { "480": { width: 480, height: 270 }, "640": { width: 640, height: 360 }, "960": { width: 960, height: 540 } };
const SIZE = SIZES[params.get("size")] ?? SIZES["640"];

const SPECIES = ["인간", "슬라임", "고블린", "오크", "해골", "유령", "버섯족", "꼬마 드래곤", "꼬마 악마", "골렘"];
const NAME_RE = /^[\p{L}\p{N}_-]{2,16}$/u;
const STORE_KEY = "gm-next:characters:v1";

import { attachSfx, play as playSfx } from "./sfx.mjs";
import { setBgmZone } from "./bgm.mjs";
import { JOBS, JOB_MIN_LEVEL, STAT_KEYS, buildEffects } from "../../shared/stats.mjs";
import { RAID } from "../../shared/raid.mjs";
import { HAIRS, STYLES, HAIR_LABEL, STYLE_LABEL } from "../../shared/look.mjs";
import { assetUrl } from "./art-slots.mjs";
setBgmZone("village");
const $ = (id) => document.getElementById(id);
attachSfx(document.getElementById("muteToggle"));
const el = {
  entry: $("entry"), nickname: $("nickname"), species: $("species"), saved: $("saved"),
  join: $("join"), leave: $("leave"), msg: $("entryMsg"), status: $("status"),
  exitNotice: $("exitNotice"), stick: $("stick"), knob: $("stickKnob"),
  fieldPanel: $("fieldPanel"), fieldFold: $("fieldFold"), fieldBody: $("fieldBody"), fieldStatus: $("fieldStatus"),
  fieldProgress: $("fieldProgress"), fieldPresence: $("fieldPresence"), fieldMsg: $("fieldMsg"),
  radiusInput: $("radiusInput"), radiusValue: $("radiusValue"), radiusDown: $("radiusDown"), radiusUp: $("radiusUp"),
  fieldActions: $("fieldActions"), fieldSpin: $("fieldSpin"), autoToggle: $("autoToggle"), equipmentOpen: $("equipmentOpen"), travelBack: $("travelBack"),
  equipmentPanel: $("equipmentPanel"), equipmentClose: $("equipmentClose"), equipmentSlots: $("equipmentSlots"),
  equipmentAttack: $("equipmentAttack"), equipmentLevel: $("equipmentLevel"), equipmentShards: $("equipmentShards"), equipmentMsg: $("equipmentMsg"),
  statsOpen: $("statsOpen"), statsPanel: $("statsPanel"), statsClose: $("statsClose"),
  inventoryOpen: $("inventoryOpen"), inventoryPanel: $("inventoryPanel"), inventoryClose: $("inventoryClose"),
  inventoryList: $("inventoryList"), inventoryGear: $("inventoryGear"),
};

let scene = null;
el.join.disabled = true; // enabled by onReady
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
  document.getElementById("lookPick")?.toggleAttribute("hidden", !!c); // an existing character keeps the look it was created with
}
el.saved.addEventListener("change", () => { setMsg(""); syncFields(); });

// ---- look picker on the entry form: hair + class style, shown on a live preview; sent with the join of a NEW character ----
const lookChoice = { hair: HAIRS[0], style: STYLES[0] };
const lookImages = {};
const lookCanvas = document.getElementById("lookPreview");
function redrawLook() {
  // (the live preview of the chosen look comes back with the new SD character art)
  for (const [row, key] of [["hairRow", "hair"], ["styleRow", "style"]]) for (const b of document.querySelectorAll(`#${row} button`)) b.classList.toggle("on", b.dataset.v === lookChoice[key]);
}
for (const [rowId, key, list, labels] of [["hairRow", "hair", HAIRS, HAIR_LABEL], ["styleRow", "style", STYLES, STYLE_LABEL]]) {
  const row = document.getElementById(rowId); if (!row) continue;
  for (const v of list) { const b = document.createElement("button"); b.type = "button"; b.textContent = labels[v]; b.dataset.v = v; b.addEventListener("click", () => { lookChoice[key] = v; redrawLook(); }); row.append(b); }
}
// 외형 종족 (인간 / 해골): saved on this device only for now; the server does not store it yet, so others still see the human skin.
const raceRow = document.getElementById("raceRow");
if (raceRow) {
  const labels = { human: "인간", skeleton: "해골" };
  const paint = () => { const cur = localStorage.getItem("gm-race") === "skeleton" ? "skeleton" : "human"; for (const b of raceRow.querySelectorAll("button")) b.classList.toggle("on", b.dataset.v === cur); };
  for (const v of ["human", "skeleton"]) { const b = document.createElement("button"); b.type = "button"; b.textContent = labels[v]; b.dataset.v = v; b.addEventListener("click", () => { localStorage.setItem("gm-race", v); paint(); }); raceRow.append(b); }
  paint();
}
redrawLook();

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
  raidUi.setZone("village");
  inGame = false;
  remountUi.setAvailable(false);
  forgeUi.setAvailable(false);
  shopUi.setAvailable(false);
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
  remountUi.setAvailable(zone === "village");
  forgeUi.setAvailable(zone === "village");
  shopUi.setAvailable(zone === "village");
  updateModalMovement();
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
  start({ nickname, species, hair: lookChoice.hair, style: lookChoice.style }, `${nickname} 입장 중…`);
});

el.leave.addEventListener("click", () => {
  if (!scene || !inGame) return;
  leaving = true;
  scene.disconnect(); // emits gm:disconnect -> back to the entry screen
});

// ---------- scene events ----------
function onReady(s) {
  scene = s;
  el.join.disabled = false; // the join button stays disabled until the scene exists (start() ignores clicks before that)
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
let spinTimer = 0;
let spinDeadline = 0;
let spinProfile = null;

let weaponSkillReadyAt = 0; // bow / staff skill cooldown (the sword uses the server profile)
function setFieldSpin(profile) {
  clearTimeout(spinTimer);
  spinProfile = profile ?? null;
  spinDeadline = profile ? performance.now() + profile.remainingMs : 0;
  renderFieldSpin();
}

function renderFieldSpin() {
  const remaining = Math.max(0, spinDeadline - performance.now());
  applyCooldown(el.fieldSpin, remaining, 3200);
  el.fieldSpin.disabled = !spinProfile || remaining > 0;
  el.fieldSpin.classList.toggle("awakened", spinProfile?.awakened === true);
  el.fieldSpin.querySelector("#fieldSpinIcon").hidden = !spinProfile?.awakened;
  el.fieldSpin.querySelector("#fieldSpinLabel").textContent = (spinProfile?.name ?? "회전 베기") +
    (remaining > 0 ? ` · ${(remaining / 1000).toFixed(1)}초` : " (1)");
  if (remaining > 0) spinTimer = setTimeout(renderFieldSpin, Math.min(remaining, 100));
}
el.fieldSpin.addEventListener("click", () => {
  if (inGame && zone === "field" && !openWindowName() && !el.fieldSpin.disabled) scene?.fieldAction("spin");
});

let radiusDragging = false;
let msgTimer = 0;

const clampRadius = (v) => Math.min(RADIUS_MAX, Math.max(RADIUS_MIN, Math.round(Number.isFinite(v) ? v : RADIUS_DEFAULT)));
const num = (v, fallback = 0) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

function updatePanel() {
  el.fieldPanel.hidden = !(inGame && zone === "field");
  $("charCard").hidden = !(inGame && zone === "field");
  el.fieldActions.hidden = !(inGame && zone === "field");
  for (const b of [el.equipmentOpen, el.inventoryOpen, el.statsOpen]) b.hidden = !(inGame && zone === "field"); // utility icons live in the top bar
  el.travelBack.hidden = !(inGame && zone === "field"); // the recall button is always there: no walking back to the exit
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

function renderCharCard() { // compact portrait, name, level and EXP card (top left, meadow only)
  const p = fieldInfo?.progress, name = el.nickname.value.trim() || "모험가", sp = el.species.selectedOptions?.[0]?.textContent ?? "";
  $("ccName").textContent = name; $("ccPortrait").textContent = (sp || name).slice(0, 1);
  const lv = num(p?.level) || 1, cur = num(p?.levelXp), next = Math.max(1, num(p?.nextXp) || 100), pct = Math.min(100, Math.round((cur / next) * 100));
  $("ccGoldText").textContent = `${num(fieldInfo?.economy?.gold).toLocaleString("en-US")} G`;
  $("ccLv").textContent = "Lv " + lv + (p?.job && p.job !== "adventurer" ? " · " + (JOBS[p.job]?.name ?? "") : ""); $("ccExpFill").style.width = pct + "%"; $("ccExpText").textContent = `EXP ${cur}/${next}`;
  $("charCard").querySelector(".ccbar").setAttribute("aria-valuenow", String(pct));
}
function renderProgress() {
  renderCharCard();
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
  el.equipmentAttack.textContent = `현재 공격력 ${attack} (기본 ${num(p.attack)} + 장비 ${bonus})` +
    (num(fieldInfo?.equipment?.hpBonus) > 0 ? ` · 레이드 체력 +${num(fieldInfo.equipment.hpBonus)}` : "");
  el.equipmentLevel.textContent = `레벨 ${num(p.level)} · 경험치 ${num(p.levelXp)}/${num(p.nextXp)} (누적 ${num(p.xp)})`;
  const inv = Array.isArray(fieldInfo?.inventory) ? fieldInfo.inventory.find((i) => i && i.id === "acorn-shard") : null;
  el.equipmentShards.textContent = `도토리 조각 ${inv ? num(inv.quantity) : num(p.shards)}개`;
}

function itemText(it) {
  if (!it || typeof it.name !== "string") return "";
  const stats = [num(it.attack) > 0 ? `공격력 +${num(it.attack)}` : "", num(it.hp) > 0 ? `체력 +${num(it.hp)}` : ""].filter(Boolean).join(" ");
  return stats ? `${it.name} (${stats})` : it.name;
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
    for (const alternative of s.alternatives ?? []) {
      const row = document.createElement("li");
      const description = document.createElement("span");
      description.className = "slotItem";
      description.textContent = itemText(alternative);
      const equip = document.createElement("button");
      equip.type = "button";
      equip.className = "btn";
      equip.dataset.slot = s.slot;
      equip.dataset.itemId = alternative.id;
      equip.dataset.action = "equip";
      equip.textContent = s.item ? "교체" : "장착";
      equip.setAttribute("aria-label", `${alternative.name}(으)로 ${equip.textContent}`);
      row.append(description, equip);
      el.equipmentSlots.append(row);
    }
  }
  if (focused) el.equipmentSlots.querySelector(`button[data-slot="${CSS.escape(focused)}"]:not([disabled])`)?.focus();
}

el.equipmentSlots.addEventListener("click", (e) => {
  const btn = e.target.closest?.("button[data-action]");
  if (!btn || btn.disabled || !scene) return;
  if (btn.dataset.action === "unequip") scene.fieldAction("unequip", { slot: btn.dataset.slot });
  else if (btn.dataset.action === "equip" && btn.dataset.itemId) scene.fieldAction("equip", { slot: btn.dataset.slot, itemId: btn.dataset.itemId });
});

// ---- windows: equipment and inventory (only one is open at a time) ----
const CLOSE_MS = 100; // the 80ms fade-out plus a small margin
const WIN = {
  equipment: { panel: el.equipmentPanel, opener: el.equipmentOpen, closer: el.equipmentClose, render: () => renderEquipment() },
  inventory: { panel: el.inventoryPanel, opener: el.inventoryOpen, closer: el.inventoryClose, render: () => renderInventory() },
  stats: { panel: el.statsPanel, opener: el.statsOpen, closer: el.statsClose, render: () => renderStats() },
};
const winState = { equipment: "closed", inventory: "closed", stats: "closed" }; // closed | open | closing
const winTimer = { equipment: 0, inventory: 0, stats: 0 };
const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
const windowBackground = [el.fieldPanel, el.stick, $("game"), $("topbar")];
function setWindowBackgroundInert(inert) {
  for (const node of windowBackground) node.inert = inert;
}
const openWindowName = () => Object.keys(WIN).find((n) => winState[n] === "open") ?? null;

function finishClose(name) {
  clearTimeout(winTimer[name]);
  winTimer[name] = 0;
  const w = WIN[name];
  w.panel.classList.remove("is-open", "is-closing");
  w.panel.hidden = true;
  w.panel.inert = false; // gone for good: nothing is left over to catch clicks or focus
  winState[name] = "closed";
}

// focusSlot: after opening the equipment window, put focus on that slot's button.
function openWindow(name, focusSlot = null) {
  if (!inGame || zone !== "field" || !WIN[name] || winState[name] === "open") return;
  for (const other of Object.keys(WIN)) {
    if (other !== name && winState[other] !== "closed") closeWindow(other, { immediate: true, focusBack: false, keepInput: true });
  }
  const w = WIN[name];
  clearTimeout(winTimer[name]); // opened again while closing: cancel the pending hide
  w.panel.classList.remove("is-closing");
  w.panel.inert = false;
  w.panel.hidden = false;
  void w.panel.offsetWidth; // let the open motion start from the hidden look
  w.panel.classList.add("is-open");
  winState[name] = "open";
  w.opener.setAttribute("aria-expanded", "true");
  controls.setEnabled(false); // no walking while a window is open (auto-hunting goes on)
  setWindowBackgroundInert(true);
  scene?.setDirection(0, 0);
  w.render();
  const target = focusSlot ? w.panel.querySelector(`button[data-slot="${CSS.escape(focusSlot)}"]:not([disabled])`) : null;
  (target ?? w.closer).focus();
}

// immediate: no fade (zone change, disconnect, switching windows). keepInput: the caller is about to open another window.
function closeWindow(name, { focusBack = true, immediate = false, keepInput = false } = {}) {
  const w = WIN[name];
  const st = winState[name];
  if (!w || st === "closed") return;
  if (st === "open") {
    winState[name] = "closing";
    w.opener.setAttribute("aria-expanded", "false");
    w.panel.inert = true;
    if (!keepInput && !openWindowName()) {
      setWindowBackgroundInert(false);
      if (inGame && zone === "field") controls.setEnabled(true);
    }
    if (focusBack && !el.fieldPanel.hidden) w.opener.focus();
  }
  if (immediate || reducedMotion()) {
    finishClose(name);
    return;
  }
  if (!w.panel.classList.contains("is-closing")) {
    w.panel.classList.remove("is-open");
    w.panel.classList.add("is-closing"); // fades out and ignores the pointer
    clearTimeout(winTimer[name]);
    winTimer[name] = setTimeout(() => finishClose(name), CLOSE_MS);
  }
}

function closeAllWindows() {
  for (const name of Object.keys(WIN)) closeWindow(name, { immediate: true, focusBack: false });
}

const toggleWindow = (name) => (winState[name] === "open" ? closeWindow(name) : openWindow(name));
el.equipmentOpen.addEventListener("click", () => { // the gear button opens the "장비/가방" tab of the info window
  if (winState.stats === "open" && statsTab === "gear") closeWindow("stats"); else { setStatsTab("gear"); if (winState.stats !== "open") openWindow("stats"); else renderStats(); }
});
el.inventoryOpen.addEventListener("click", () => toggleWindow("inventory"));
el.equipmentClose.addEventListener("click", () => closeWindow("equipment"));
el.inventoryClose.addEventListener("click", () => closeWindow("inventory"));
el.statsOpen.addEventListener("click", () => toggleWindow("stats"));
el.statsClose.addEventListener("click", () => closeWindow("stats"));

window.addEventListener("keydown", (e) => {
  if (!inGame || zone !== "field") return;
  const open = openWindowName();
  if (e.key === "Escape" && open) {
    e.preventDefault();
    closeWindow(open);
    return;
  }
  if (e.key === "Tab" && open) { // keep focus inside the open window
    const panel = WIN[open].panel;
    const items = [...panel.querySelectorAll("button:not([disabled])")];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    else if (!panel.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    return;
  }
  const t = e.target;
  if (t && (t.tagName === "TEXTAREA" || t.tagName === "SELECT" || (t.tagName === "INPUT" && t.type !== "range" && t.type !== "button"))) return;
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === "Digit1" && !open) {
    e.preventDefault();
    el.fieldSpin.click();
  } else if (e.code === "KeyE") {
    e.preventDefault();
    toggleWindow("equipment");
  } else if (e.code === "KeyI") {
    e.preventDefault();
    toggleWindow("inventory");
  }
});

// ---- inventory window: only what the server's field-info says exists (textContent only) ----
function invRow(nameText, descText, extra) {
  const li = document.createElement("li");
  const box = document.createElement("div");
  box.className = "invText";
  const name = document.createElement("span");
  name.className = "invName";
  name.textContent = nameText;
  box.append(name);
  if (descText) {
    const desc = document.createElement("span");
    desc.className = "invDesc";
    desc.textContent = descText;
    box.append(desc);
  }
  li.append(box, ...extra.after);
  if (extra.state) {
    const st = document.createElement("span");
    st.className = "invState";
    st.textContent = extra.state;
    box.append(st);
  }
  return li;
}

function emptyRow(text) {
  const li = document.createElement("li");
  const p = document.createElement("p");
  p.className = "invEmpty";
  p.textContent = text;
  li.append(p);
  return li;
}

// ---- stats window: spend the +3 points per level, pick the first job. The server checks everything; this only asks. ----
// ---- "장비/가방" tab: slots with rarity borders, bag grid, and a detail area with the change against what is worn ----
let statsTab = "stats", gearSel = null; // gearSel = { slot, itemId, worn }
const RARITY_COLOR = { common: "#aeb8d2", fine: "#5ee08a", rare: "#6ab4ff" };
const SLOT_GLYPH = { mainhand: "⚔", offhand: "◧", head: "♔", body: "▣", gloves: "✋", boots: "▙", necklace: "◎", ring: "○", species: "★" };
function setStatsTab(tab) {
  statsTab = tab === "gear" ? "gear" : tab === "craft" ? "craft" : "stats";
  $("statsTabStats").hidden = statsTab !== "stats"; $("statsTabGear").hidden = statsTab !== "gear"; $("statsTabCraft").hidden = statsTab !== "craft";
  for (const b of $("statsTabs").querySelectorAll("button")) b.setAttribute("aria-selected", String(b.dataset.tab === statsTab));
}
const sgn = (n) => (n > 0 ? "+" + n : String(n));
function gearCard(it, { slot, worn, label }) {
  const b = document.createElement("button"); b.type = "button"; b.className = "gearCard";
  b.dataset.slot = slot; if (it) b.dataset.itemId = it.id; b.dataset.worn = worn ? "1" : "";
  b.style.setProperty("--rar", RARITY_COLOR[it?.rarity] ?? "#3a4466");
  if (gearSel && gearSel.slot === slot && gearSel.itemId === (it?.id ?? null) && gearSel.worn === worn) b.classList.add("sel");
  const g = document.createElement("i"); g.textContent = SLOT_GLYPH[slot] ?? "◆";
  if (it && num(it.plus) > 0) b.dataset.plus = "+" + num(it.plus);
  if (worn) { // slot cell: a square, the slot label on top of the glyph, the rarity underneath
    const n = document.createElement("span"); n.textContent = label ?? slot;
    const s = document.createElement("small"); s.textContent = it ? (it.rarityLabel ?? "일반") : "비어 있음";
    if (it) b.title = `${it.name}`; b.classList.add("slotCell"); b.append(n, g, s); return b;
  }
  const n = document.createElement("span"); n.textContent = it ? (num(it.plus) > 0 ? `+${num(it.plus)} ` : "") + it.name : (label ?? "");
  const s = document.createElement("small"); s.textContent = it ? [num(it.attack) > 0 ? `공격 +${num(it.attack)}` : "", num(it.hp) > 0 ? `체력 +${num(it.hp)}` : ""].filter(Boolean).join(" ") || "옵션 없음" : "비어 있음";
  b.append(g, n, s); return b;
}
function renderGear() {
  const eq = fieldInfo?.equipment, slots = Array.isArray(eq?.slots) ? eq.slots : [];
  const p = fieldInfo?.progress, fx = p ? buildEffects({ ...p.stats, job: p.job }) : null;
  const ec = fieldInfo?.economy;
  if (p) $("gearTotals").textContent = `공격력 ${num(p.attack) + num(eq?.attackBonus)} (기본 ${num(p.attack)} + 장비 ${num(eq?.attackBonus)}) · 레이드 최대 체력 ${Math.max(40, RAID.playerHp + num(eq?.hpBonus) + (fx?.hpBonus ?? 0))}` + (ec ? ` · 골드 ${num(ec.gold)}` : "");
  const slotBox = $("gearSlots"), bag = $("gearBag"); slotBox.textContent = ""; bag.textContent = "";
  for (const s of slots) {
    slotBox.append(gearCard(s.item, { slot: s.slot, worn: true, label: s.label }));
    for (const alt of [s.available, ...(s.alternatives ?? [])]) if (alt) bag.append(gearCard(alt, { slot: s.slot, worn: false }));
  }
  if (!bag.children.length) { const e = document.createElement("p"); e.className = "gearHint"; e.textContent = "가방이 비었어요. 상점에서 사거나 사냥으로 모아 보세요."; bag.append(e); }
  renderGearDetail(slots);
}
function renderGearDetail(slots) {
  const box = $("gearDetail"); box.textContent = "";
  const s = gearSel && slots.find((x) => x.slot === gearSel.slot);
  const it = s && (gearSel.worn ? s.item : [s.available, ...(s.alternatives ?? [])].find((a) => a?.id === gearSel.itemId));
  if (!it) { const h = document.createElement("p"); h.className = "gearHint"; h.textContent = "슬롯이나 가방의 장비를 눌러 보세요."; box.append(h); return; }
  const title = document.createElement("div"); title.className = "gearTitle"; title.style.color = RARITY_COLOR[it.rarity] ?? "#fff";
  title.textContent = `${num(it.plus) > 0 ? "+" + num(it.plus) + " " : ""}${it.name}  [${it.rarityLabel ?? "일반"}]`;
  const desc = document.createElement("p"); desc.textContent = it.description ?? "";
  box.append(title, desc);
  const stat = (label, now, old) => { const d = num(now) - num(old), row = document.createElement("span"); row.className = "gearDelta " + (d > 0 ? "up" : d < 0 ? "down" : "same");
    row.textContent = gearSel.worn ? `${label} ${num(now)}` : `${label} ${num(now)} (${d === 0 ? "변화 없음" : sgn(d)})`; return row; };
  const worn = gearSel.worn ? null : s.item;
  const stats = document.createElement("div"); stats.className = "gearStats";
  stats.append(stat("공격력", it.attack, worn?.attack ?? 0), stat("체력", it.hp, worn?.hp ?? 0)); box.append(stats);
  if (!gearSel.worn && worn) { const w = document.createElement("small"); w.textContent = `현재 장착: ${worn.name} → 교체`; box.append(w); }
  const act = document.createElement("button"); act.type = "button"; act.className = "btn primary"; act.dataset.slot = s.slot;
  if (gearSel.worn) { act.dataset.action = "unequip"; act.textContent = "해제"; } else { act.dataset.action = "equip"; act.dataset.itemId = it.id; act.textContent = "장착"; }
  box.append(act);
  if (!gearSel.worn && it.sellPrice != null) { // worn gear can never be sold: the button is simply not offered, and the server refuses it too
    const sell = document.createElement("button"); sell.type = "button"; sell.className = "btn sell"; sell.dataset.action = "sell"; sell.dataset.itemId = it.id; sell.textContent = `판매 (+${it.sellPrice} 골드)`; box.append(sell);
  } else if (gearSel.worn && it.sellPrice != null) { const w = document.createElement("small"); w.textContent = "착용 중인 장비는 팔 수 없어요."; box.append(w); }
}
$("gearSellCommon").addEventListener("click", () => scene?.fieldAction("sell-common", {}));
$("statsTabs").addEventListener("click", (e) => { const b = e.target.closest?.("button[data-tab]"); if (b) { setStatsTab(b.dataset.tab); renderStats(); } });
$("statsTabGear").addEventListener("click", (e) => {
  const card = e.target.closest?.(".gearCard"), act = e.target.closest?.("#gearDetail button[data-action]");
  if (card) { gearSel = { slot: card.dataset.slot, itemId: card.dataset.itemId ?? null, worn: card.dataset.worn === "1" }; renderGear(); return; }
  if (act && scene) {
    if (act.dataset.action === "sell") scene.fieldAction("sell", { itemId: act.dataset.itemId });
    else if (act.dataset.action === "unequip") scene.fieldAction("unequip", { slot: act.dataset.slot });
    else scene.fieldAction("equip", { slot: act.dataset.slot, itemId: act.dataset.itemId });
    gearSel = null; // the server reply (field-info) redraws everything from the saved state
  }
});

// ---- "제작/강화" tab: every row shows owned / needed for each material ----
const MAT_LABEL = { gold: "골드", shards: "도토리 조각", fragments: "꾸르탄 결정 조각" };
function costChips(costs, owned) {
  const wrap = document.createElement("span"); wrap.className = "chips";
  for (const [kind, need] of Object.entries(costs ?? {})) {
    if (!need) continue;
    const have = num(owned?.[kind]), c = document.createElement("em"); c.className = have >= need ? "ok" : "lack"; c.textContent = `${MAT_LABEL[kind] ?? kind} ${have}/${need}`; wrap.append(c);
  }
  return wrap;
}
function renderCraft() {
  const ec = fieldInfo?.economy, slots = Array.isArray(fieldInfo?.equipment?.slots) ? fieldInfo.equipment.slots : [];
  if (!ec) return;
  $("craftWallet").textContent = `골드 ${num(ec.gold)} · 도토리 조각 ${num(ec.shards)} · 꾸르탄 결정 조각 ${num(ec.fragments)}`;
  const box = $("craftEnhance"); box.textContent = "";
  const items = [];
  for (const s of slots) { if (s.item) items.push({ it: s.item, worn: true }); for (const a of [s.available, ...(s.alternatives ?? [])]) if (a) items.push({ it: a, worn: false }); }
  for (const { it, worn } of items) {
    const row = document.createElement("div"); row.className = "craftRow"; row.style.setProperty("--rar", RARITY_COLOR[it.rarity] ?? "#3a4466");
    const name = document.createElement("b"); name.textContent = `${num(it.plus) > 0 ? "+" + num(it.plus) + " " : ""}${it.name}${worn ? " (착용)" : ""}`;
    const info = document.createElement("small"); info.textContent = `${num(it.attack) > 0 ? `공격 +${num(it.attack)} ` : ""}${num(it.hp) > 0 ? `체력 +${num(it.hp)}` : ""}`;
    const btn = document.createElement("button"); btn.type = "button"; btn.className = "btn"; btn.dataset.action = "enhance"; btn.dataset.itemId = it.id;
    if (it.enhanceCost) { btn.textContent = `+${num(it.plus) + 1} 강화`; btn.disabled = !Object.entries(it.enhanceCost).every(([k, n]) => num(ec[k]) >= n); row.append(name, info, costChips(it.enhanceCost, ec)); }
    else { btn.textContent = "최대"; btn.disabled = true; row.append(name, info); }
    row.append(btn); box.append(row);
  }
  if (!items.length) { const e = document.createElement("p"); e.className = "gearHint"; e.textContent = "강화할 장비가 없어요."; box.append(e); }
  const rbox = $("craftRecipes"); rbox.textContent = "";
  for (const r of ec.recipes ?? []) {
    const row = document.createElement("div"); row.className = "craftRow";
    const name = document.createElement("b"); name.textContent = r.name;
    const info = document.createElement("small"); info.textContent = r.kind === "exchange" ? `→ 골드 ${num(r.gives?.gold)}` : r.done ? "이미 만들었어요" : "보스 전용 장비";
    const chips = document.createElement("span"); chips.className = "chips";
    const owned = { gold: ec.gold, shards: ec.shards, fragments: ec.fragments };
    chips.append(...costChips(Object.fromEntries((r.costs ?? []).map((c) => [c.kind, c.need])), owned).children);
    const btn = document.createElement("button"); btn.type = "button"; btn.className = "btn"; btn.dataset.action = "craft"; btn.dataset.recipeId = r.id;
    btn.textContent = r.kind === "exchange" ? "교환" : r.done ? "완료" : "제작"; btn.disabled = !r.can;
    row.append(name, info, chips, btn); rbox.append(row);
  }
}
$("statsTabCraft").addEventListener("click", (e) => {
  const b = e.target.closest?.("button[data-action]"); if (!b || b.disabled || !scene) return;
  if (b.dataset.action === "enhance") scene.fieldAction("enhance", { itemId: b.dataset.itemId });
  else if (b.dataset.action === "craft") scene.fieldAction("craft", { recipeId: b.dataset.recipeId });
});

const STAT_LABEL = { str: ["힘 (STR)", "공격 데미지 +2"], vit: ["체력 (VIT)", "최대 체력 +10, 치료량 증가"], agi: ["속도 (AGI)", "쿨타임 -2%, 이동 +1% (상한 -30% / +15%)"], dex: ["민첩 (DEX)", "활 데미지 (활을 들었을 때만) · 치명타·공속 보조"], int: ["지능 (INT)", "지팡이 데미지 (지팡이를 들었을 때만) · 최대 MP 보조"] };
function renderStatsDot() {
  const p = fieldInfo?.progress; if (!p) return;
  $("statsDot").hidden = !(num(p.statPoints) > 0 || (p.job === "adventurer" && num(p.level) >= JOB_MIN_LEVEL));
}
function renderStats() {
  const p = fieldInfo?.progress;
  if (!p) return;
  if (statsTab === "gear") { renderGear(); return; }
  if (statsTab === "craft") { renderCraft(); return; }
  const job = JOBS[p.job] ?? JOBS.adventurer, pts = num(p.statPoints);
  { const fx = buildEffects({ ...p.stats, job: p.job }), eq = fieldInfo?.equipment; $("statsDerived").textContent = `${fieldInfo?.combat ? `${fieldInfo.combat.label} 공격력 ${fieldInfo.combat.damage} (${String(fieldInfo.combat.scalingStat).toUpperCase()} 비례)` : `공격력 ${num(p.attack) + num(eq?.attackBonus)}`} · 레이드 최대 체력 ${Math.max(40, RAID.playerHp + num(eq?.hpBonus) + fx.hpBonus)} · 쿨타임 -${Math.round((1 - fx.cooldownMul) * 100)}% · 이동 +${Math.round((fx.speedMul - 1) * 100)}%`; }
  $("statsJob").textContent = `${job.icon} ${job.name}`; $("statsJob").style.color = job.color;
  $("statsLevel").textContent = `Lv ${num(p.level)}`; $("statsPoints").textContent = String(pts);
  const rows = $("statsRows"); rows.textContent = "";
  for (const key of STAT_KEYS) {
    const li = document.createElement("li");
    const applied = fieldInfo?.combat?.scalingStat === key; li.classList.toggle("applied", applied); if (applied) li.style.cssText = "border-left:3px solid #f4d35e;background:rgba(244,211,94,.12)";
    const label = document.createElement("span"); label.textContent = `${STAT_LABEL[key][0]}  ${num(p.stats?.[key])}` + (applied ? "  ★ 적용 중" : "");
    const hint = document.createElement("small"); hint.textContent = STAT_LABEL[key][1];
    const btn = document.createElement("button"); btn.type = "button"; btn.className = "btn"; btn.textContent = "＋"; btn.dataset.stat = key; btn.disabled = pts <= 0; btn.setAttribute("aria-label", `${STAT_LABEL[key][0]} 포인트 1 올리기`);
    li.append(label, hint, btn); rows.append(li);
  }
  const jobs = $("statsJobs"); jobs.textContent = "";
  const canPick = p.job === "adventurer" && num(p.level) >= JOB_MIN_LEVEL;
  for (const id of ["warrior", "mage"]) {
    const j = JOBS[id], b = document.createElement("button"); b.type = "button"; b.className = "btn"; b.dataset.job = id;
    b.textContent = `${j.icon} ${j.name}`; b.title = j.description; b.disabled = !canPick; b.style.borderColor = j.color;
    const d = document.createElement("small"); d.textContent = j.description;
    const wrap = document.createElement("div"); wrap.append(b, d); jobs.append(wrap);
  }
  $("statsMsg").textContent = p.job !== "adventurer" ? `전직 완료: ${job.name}` : num(p.level) < JOB_MIN_LEVEL ? `Lv ${JOB_MIN_LEVEL} 이상에서 전직할 수 있어요.` : "전직은 한 번만 할 수 있어요.";
  $("statsDot").hidden = pts <= 0 && !canPick;
}
$("statsPanel").addEventListener("click", (e) => {
  const b = e.target.closest?.("button[data-stat], button[data-job]");
  if (!b || b.disabled || !scene) return;
  if (b.dataset.stat) scene.fieldAction("stat-add", { stat: b.dataset.stat });
  else if (b.dataset.job) scene.fieldAction("job-change", { job: b.dataset.job });
});

// Thin EXP bar under the raid HP bar. Shows the level and the XP into the current level as last reported by the server.
function renderRaidExp(p, gold) {
  if (Number.isFinite(gold)) $("raidGoldText").textContent = `${gold.toLocaleString("en-US")} G`;
  if (!p || typeof p !== "object") return;
  const cur = num(p.levelXp), next = Math.max(1, num(p.nextXp) || 100), pct = Math.min(100, Math.round((cur / next) * 100));
  $("raidExpFill").style.width = pct + "%"; $("raidExpText").textContent = `Lv ${num(p.level) || 1} · EXP ${cur}/${next}`;
  $("raidExp").setAttribute("aria-valuenow", String(pct));
}
$("statsReset").addEventListener("click", () => scene?.fieldAction("stat-reset", {}));

function renderInventory() {
  const focusedSlot = document.activeElement?.closest?.("#inventoryGear") ? document.activeElement.dataset.gotoSlot : null;
  const inv = Array.isArray(fieldInfo?.inventory) ? fieldInfo.inventory.filter((i) => i && typeof i.name === "string") : [];
  el.inventoryList.textContent = "";
  if (!inv.length) el.inventoryList.append(emptyRow("아직 가진 물건이 없어요. 도토리 몬스터를 처치하고 조각을 주워 보세요."));
  for (const it of inv) {
    const qty = document.createElement("span");
    qty.className = "invQty";
    qty.textContent = `×${num(it.quantity)}`;
    el.inventoryList.append(invRow(it.name, typeof it.description === "string" ? it.description : "", { after: [qty] }));
  }

  // owned gear = equipped items plus items the server says can be equipped; one row per item id
  const owned = new Map();
  const slots = Array.isArray(fieldInfo?.equipment?.slots) ? fieldInfo.equipment.slots : [];
  for (const s of slots) {
    if (!s || typeof s.slot !== "string") continue;
    for (const [it, equipped] of [[s.item, true], [s.available, false], ...(s.alternatives ?? []).map(it => [it, false])]) {
      if (!it || typeof it.id !== "string" || typeof it.name !== "string") continue;
      const prev = owned.get(it.id);
      if (!prev || (equipped && !prev.equipped)) owned.set(it.id, { it, equipped, slot: s.slot, label: String(s.label ?? s.slot) });
    }
  }
  el.inventoryGear.textContent = "";
  if (!owned.size) el.inventoryGear.append(emptyRow("가진 장비가 없어요."));
  for (const g of owned.values()) {
    const go = document.createElement("button");
    go.type = "button";
    go.className = "btn";
    go.dataset.gotoSlot = g.slot;
    go.textContent = "장비 창에서 보기";
    go.setAttribute("aria-label", `${g.it.name} 장비 창에서 보기`);
    const state = g.equipped ? `장착 중 · ${g.label}` : `보유 중 · ${g.label}에 장착할 수 있어요`;
    el.inventoryGear.append(invRow(itemText(g.it), typeof g.it.description === "string" ? g.it.description : "", { after: [go], state }));
  }
  if (focusedSlot) el.inventoryGear.querySelector(`button[data-goto-slot="${CSS.escape(focusedSlot)}"]`)?.focus();
}

el.inventoryGear.addEventListener("click", (e) => {
  const btn = e.target.closest?.("button[data-goto-slot]");
  if (btn) openWindow("equipment", btn.dataset.gotoSlot); // switches windows: the inventory closes at once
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
  scene?.fieldAction("travel", { home: true });
});

function resetField() {
  closeAllWindows(); // nothing stays open across zones or disconnects
  clearTimeout(msgTimer);
  fieldState = null;
  fieldInfo = null;
  setFieldSpin(null);
  radiusDragging = false;
  exitReady = false;
  setRadiusUi(RADIUS_DEFAULT);
  showFieldMsg("");
  el.fieldPresence.textContent = "근처 자동사냥 0명 · 보너스 0%";
  el.equipmentSlots.textContent = "";
  el.inventoryList.textContent = "";
  el.inventoryGear.textContent = "";
  renderStatus();
  renderProgress();
}

// ---- scene events ----
function onZone(z) {
  zone = ["field", "raid"].includes(z) ? z : "village";
  setBgmZone(zone);
  raidUi.setZone(zone);
  resetField(); // nothing from the other zone is kept
  if (zone === "field") setFold(!matchMedia("(pointer: coarse), (max-height: 420px)").matches); // phones start with the info card folded
  updatePanel();
  remountUi.setAvailable(inGame && zone === "village");
  forgeUi.setAvailable(inGame && zone === "village");
  shopUi.setAvailable(inGame && zone === "village");
  if (inGame) updateModalMovement();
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
  const wt = info.combat?.weapon ?? "sword";
  if (wt === "sword") setFieldSpin(info.skill);        // the sword's spin keeps its own server profile
  else setFieldSpin({ remainingMs: Math.max(0, weaponSkillReadyAt - Date.now()), name: info.combat?.skill?.label });
  el.fieldSpin.title = `${info.combat?.label ?? "검"}: ${info.combat?.skill?.label ?? "회전 베기"} - ${info.combat?.skill?.description ?? ""}`;
  renderProgress();
  renderEquipment();
  renderInventory();
  if (winState.stats === "open") renderStats(); else renderStatsDot();
}

function onFieldPresence(p) {
  const count = Math.max(0, Math.floor(num(p?.count)));
  el.fieldPresence.textContent = `근처 자동사냥 ${count}명 · 보너스 0%`;
}

const ACTION_TEXT = {
  sell: { ok: "장비를 팔았어요.", worn: "착용 중인 장비는 팔 수 없어요.", starter: "기본 장비는 팔 수 없어요.", owner: "가진 장비가 아니에요.", item: "알 수 없는 장비예요." },
  "sell-common": { ok: "일반 장비를 팔았어요.", none: "팔 수 있는 일반 장비가 없어요." },
  enhance: { ok: "강화했어요!", gold: "골드가 모자라요.", shards: "도토리 조각이 모자라요.", fragments: "꾸르탄 결정 조각이 모자라요.", max: "이미 최대 강화예요.", owner: "가진 장비가 아니에요." },
  craft: { ok: "완성했어요!", gold: "골드가 모자라요.", shards: "도토리 조각이 모자라요.", fragments: "꾸르탄 결정 조각이 모자라요.", owned: "이미 가지고 있어요." },
  "stat-reset": { ok: "스탯을 초기화했어요. 포인트를 다시 나눠 보세요." },
  "stat-add": { ok: "스탯을 올렸어요.", points: "남은 포인트가 없어요.", stat: "알 수 없는 스탯이에요." },
  "job-change": { ok: "전직했어요!", level: "아직 전직할 레벨이 아니에요.", already: "이미 전직했어요.", job: "알 수 없는 직업이에요." },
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
  if (res.action === "spin") {
    if (res.weapon && res.weapon !== "sword") {             // bow volley / staff fireball
      const left = res.ok ? res.cooldownMs : res.remainingMs ?? 0; weaponSkillReadyAt = Date.now() + left;
      setFieldSpin({ remainingMs: left, name: fieldInfo?.combat?.skill?.label });
      if (!res.ok && res.reason === "swap-cooldown") showFieldMsg("무기를 바꾼 직후라 잠시 기다려야 해요.", "warn");
      return;
    }
    if (res.profile) setFieldSpin(res.profile);
    if (!res.ok && !res.profile) showFieldMsg("지금은 회전 베기를 사용할 수 없어요.", "err");
    return;
  }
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
const raidUi = attachRaidUi(() => scene);
const remountUi = attachRemountUi({
  send: message => scene?.remountAction(message),
  onModal: updateModalMovement
});
const shopUi = attachShopUi({
  send: message => scene?.shopAction(message),
  onModal: () => updateModalMovement()
});
const forgeUi = attachForgeUi({
  send: message => scene?.forgeAction(message),
  onModal: updateModalMovement,
  openRemount: () => $("remountOpen").click()
});
function updateModalMovement() {
  controls.setEnabled(inGame && !remountUi.isOpen() && !forgeUi.isOpen() && !shopUi.isOpen());
}
window.addEventListener("pagehide", () => scene?.disconnect());

await loadExternalArt().catch(() => {}); // optional external art slots, bounded to 2s; falls back to built-in art
if (params.get("debug") === "1" && !document.querySelector('meta[name="gm-private-mode"][content="1"]')) mountArtDebug(); // slot status overlay, ?debug=1 only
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
      game.events.on("gm:remount", message => remountUi.update(message));
      game.events.on("gm:forge", message => forgeUi.update(message));
      game.events.on("gm:shop", message => shopUi.update(message));
      game.events.on("gm:error", onError);
      game.events.on("gm:disconnect", onDisconnect);
      game.events.on("gm:exit", onExit);
      game.events.on("gm:zone", onZone);
      game.events.on("gm:field-state", onFieldState);
      game.events.on("gm:field-radius", onFieldRadius);
      game.events.on("gm:field-info", onFieldInfo);
      game.events.on("gm:field-presence", onFieldPresence);
      game.events.on("gm:field-action", onFieldAction);
      game.events.on("gm:raid-gate", ready => raidUi.gate(ready));
      game.events.on("gm:raid-info", info => { raidUi.info(info); renderRaidExp(info?.progress, info?.gold); });
      game.events.on("gm:raid-loot", loot => raidUi.loot(loot));
      game.events.on("gm:session", s => raidUi.session(s));
      game.events.on("gm:raid-state", state => raidUi.state(state));
      game.events.on("gm:raid-action", action => raidUi.action(action));
    },
  },
});


// ---- title screen: the start button (or a tap anywhere) fades it out and reveals the character select / create panel; ?debug / ?notitle skip it for tests ----
{
  const title = document.getElementById("title"), start = document.getElementById("titleStart");
  const params = new URLSearchParams(location.search);
  if (title) {
    const close = () => { if (title.classList.contains("leaving")) return; title.classList.add("leaving"); setTimeout(() => { title.hidden = true; el.nickname?.focus?.(); }, 460); };
    if (params.has("debug") || params.has("notitle")) title.hidden = true;
    else { title.addEventListener("click", close); title.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") close(); }); start?.focus({ preventScroll: true }); }
  }
}

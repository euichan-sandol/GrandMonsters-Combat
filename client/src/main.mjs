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
    case 4403: return "이 캐릭터는 아직 열리지 않은 지역에 있어 입장할 수 없습니다.";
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
  el.exitNotice.hidden = true;
  setMsg(message, info);
  el.join.disabled = false;
}

function showGame() {
  inGame = true;
  document.body.classList.add("in-game");
  el.entry.hidden = true;
  el.leave.hidden = false;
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
  el.exitNotice.hidden = !ready;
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
    },
  },
});

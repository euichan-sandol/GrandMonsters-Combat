// GM 스킬 연출(모든 접속자)과 GM 전용 스킬 바. 판정은 서버(/gm-skill)가 한다.
import { GM_SKILLS } from '/balance.mjs';

const ICON = { judgment: '⚡', timestop: '⏸', authority: '👑' };
const KEYS = { KeyQ: 'judgment', KeyE: 'timestop', KeyR: 'authority' };
const CSS = `
#gm-fx{position:fixed;inset:0;z-index:40;pointer-events:none;overflow:hidden}
#gm-fx .flash{position:absolute;inset:0;background:radial-gradient(circle,rgba(255,246,190,.85),rgba(255,190,40,.35));animation:gmflash .9s ease-out forwards}
#gm-fx .bolt{position:absolute;top:0;bottom:0;width:46px;translate:-50% 0;transform-origin:50% 0;background:linear-gradient(90deg,transparent,rgba(255,205,60,.9) 28%,#fffbe0 50%,rgba(255,205,60,.9) 72%,transparent);animation:gmbolt 1.4s ease-out both}
#gm-fx .bolt::after{content:'';position:absolute;left:50%;bottom:8%;width:120px;height:38px;translate:-50% 0;border-radius:50%;border:4px solid #ffd84a;background:rgba(255,232,130,.55)}
#gm-fx .stop{position:absolute;inset:0;box-shadow:inset 0 0 0 5px #ffcf33,inset 0 0 70px rgba(255,200,50,.75)}
#gm-fx .count{position:absolute;left:50%;top:27%;translate:-50% 0;font:900 16px system-ui,sans-serif;white-space:nowrap;padding:4px 12px;border-radius:14px;background:rgba(58,36,16,.85);color:#ffe34d}
#gm-fx .msg{position:absolute;left:50%;top:18%;translate:-50% 0;max-width:94vw;width:max-content;text-align:center;font:900 22px system-ui,sans-serif;word-break:keep-all;color:#ffe34d;text-shadow:2px 2px #5a3a00,-2px -2px #5a3a00,2px -2px #5a3a00,-2px 2px #5a3a00;animation:gmmsg 1.8s ease-out forwards}
#world .gm-wave{position:absolute;width:520px;height:300px;translate:-50% -50%;border-radius:50%;border:10px solid #ffd84a;background:radial-gradient(closest-side,transparent 60%,rgba(255,226,110,.55));z-index:2950;pointer-events:none;animation:gmwave 1.2s ease-out both}
#world .actor.gm-aura::before{content:'';position:absolute;left:50%;bottom:-6px;width:64px;height:84px;translate:-50% 0;border-radius:50%;border:3px solid #ffd84a;background:radial-gradient(closest-side,rgba(255,226,110,.55),transparent);pointer-events:none;z-index:-1}
#gm-skillbar{position:fixed;z-index:31;display:flex;flex-direction:column;gap:6px;left:calc(192px + env(safe-area-inset-left,0px));top:calc(150px + env(safe-area-inset-top,0px))}
#gm-skillbar button{width:58px;height:52px;padding:0;display:flex;flex-direction:column;align-items:center;justify-content:center;border:3px solid #ffd84a;border-radius:14px;background:#4a2a0c;color:#ffe9b0;font:900 10px system-ui,sans-serif;cursor:pointer;touch-action:manipulation}
#gm-skillbar button b{font-size:19px;line-height:1.1}
#gm-skillbar button:disabled{opacity:.55}
@media(orientation:portrait){#gm-skillbar{left:calc(8px + env(safe-area-inset-left,0px));top:calc(404px + env(safe-area-inset-top,0px));flex-direction:row}}
@keyframes gmflash{0%{opacity:0}12%{opacity:1}to{opacity:0}}
@keyframes gmbolt{0%{opacity:0;scale:1 0}12%{opacity:1;scale:1.3 1}30%{scale:.7 1}45%{scale:1.1 1}75%{opacity:.9}to{opacity:0;scale:.2 1}}
@keyframes gmwave{0%{scale:.1;opacity:1}75%{opacity:.85}to{scale:2.4;opacity:0}}
@keyframes gmmsg{0%{scale:.5;opacity:0}12%{scale:1.15;opacity:1}24%{scale:1}80%{opacity:1}to{opacity:0}}
@media(prefers-reduced-motion:reduce){#gm-fx .flash{display:none}#gm-fx .bolt,#world .gm-wave{animation:gmflash 1.4s linear both}#gm-fx .msg{animation:none}}
`;

export function createGmSkillView({ world, actors, token, shake, toast, talking }) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const layer = document.createElement('div'); layer.id = 'gm-fx'; document.body.append(layer);
  const seen = new Set(), until = new Map();   // 쿨타임이 끝나는 시각
  let bar = null, stop = null, auraId = null;
  const node = (parent, cls, ms) => {
    const el = document.createElement('div'); el.className = cls; parent.append(el);
    if (ms) setTimeout(() => el.remove(), ms);
    return el;
  };
  const message = f => {
    for (const old of layer.querySelectorAll('.msg')) old.remove();
    node(layer, 'msg', 1800).textContent = ICON[f.kind] + ' ' + (f.name ? f.name + ' · ' : 'GM · ') + GM_SKILLS[f.kind].name + '!';
  };
  function play(f) {
    message(f);
    const spec = GM_SKILLS[f.kind], lite = document.body.classList.contains('lite');
    if (f.kind === 'judgment') {
      node(layer, 'flash', 900);
      const bolts = lite ? spec.liteBolts : spec.bolts;
      for (let i = 0; i < bolts; i++) { const b = node(layer, 'bolt', f.ms); b.style.left = 8 + i * 84 / (bolts - 1) + '%'; b.style.animationDelay = (i * 67 % 250) + 'ms'; }
      shake({ px: 16, ms: 700 });
    } else if (f.kind === 'authority') {
      node(layer, 'flash', 900);
      for (let i = 0; i < (lite ? spec.liteRings : spec.rings); i++) { const w = node(world, 'gm-wave', f.ms); w.style.left = f.x + '%'; w.style.top = f.y + '%'; w.style.animationDelay = i * 220 + 'ms'; }
      shake({ px: 8, ms: 400 });
    } else shake({ px: 6, ms: 250 });
  }
  function render(effects = []) {
    for (const f of effects) {
      if (seen.has(f.seq)) continue;
      seen.add(f.seq);
      if (seen.size > 60) seen.delete(seen.values().next().value);
      play(f);
    }
    // 시간 정지는 이어지는 동안 테두리·남은 시간·황금 오라를 유지한다
    const active = effects.filter(f => f.kind === 'timestop').at(-1);
    if (active) {
      stop ??= node(layer, 'stop');
      const count = stop.firstChild ?? node(stop, 'count');
      count.textContent = '⏸ 시간 정지 ' + Math.ceil((active.ms - active.age) / 1000) + '초';
    } else { stop?.remove(); stop = null; }
    if (auraId && auraId !== active?.by) { actors.get(auraId)?.classList.remove('gm-aura'); auraId = null; }
    if (active) { auraId = active.by; actors.get(auraId)?.classList.add('gm-aura'); }
    paint();
  }
  function paint() {
    if (!bar) return;
    for (const b of bar.children) {
      const left = (until.get(b.dataset.kind) ?? 0) - Date.now(), spec = GM_SKILLS[b.dataset.kind];
      b.disabled = left > 0;
      const text = left > 0 ? Math.ceil(left / 1000) + '초' : spec.key + ' ' + spec.name.replace(/^(심판의|운영자의) /, '');
      if (b.lastChild.textContent !== text) b.lastChild.textContent = text;
    }
  }
  async function use(kind) {
    if ((until.get(kind) ?? 0) > Date.now()) return;
    until.set(kind, Date.now() + 300); paint();
    try {
      const res = await fetch('/gm-skill', { method: 'POST', body: JSON.stringify({ id: token(), kind }) }), done = await res.json();
      if (done.ok) until.set(kind, Date.now() + done.cooldownMs);
      else if (done.reason === 'cooldown') until.set(kind, Date.now() + done.left);
      else toast(res.status === 403 ? 'GM 권한이 없어요' : 'GM 스킬을 쓸 수 없어요');
    } catch { toast('연결을 확인하세요'); }
    paint();
  }
  // GM 스킬 모드: 켜면 스킬 바가 보이고 Q·E·R 이 GM 스킬이 된다
  function setMode(on) {
    if (on === Boolean(bar)) return;
    if (!on) { bar.remove(); bar = null; return; }
    bar = document.createElement('div'); bar.id = 'gm-skillbar';
    for (const kind of Object.keys(GM_SKILLS)) {
      const b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1; b.dataset.kind = kind; b.setAttribute('aria-label', 'GM ' + GM_SKILLS[kind].name);
      const icon = document.createElement('b'); icon.textContent = ICON[kind];
      b.append(icon, document.createElement('span'));
      b.addEventListener('mousedown', e => e.preventDefault());
      b.onclick = () => use(kind);
      bar.append(b);
    }
    document.body.append(bar); paint();
  }
  addEventListener('keydown', e => {
    const kind = KEYS[e.code];
    if (!bar || !kind || document.querySelector('dialog[open]') || e.target.closest?.('input, select, textarea')) return;
    if (kind === 'timestop' && talking()) return;   // NPC·시설 앞의 E 는 대화
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat) use(kind);
  }, true);
  return { render, setMode };
}

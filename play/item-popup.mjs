// 아이템 상세 팝업(인벤토리·장비창·상점 공용)과 비교 계산, 아이콘 폴백.
// 목록은 아이콘+이름+강화만 보이고, 능력치·설명·버튼은 여기서 보여 준다.
import { emblemSvg, tintOf } from '../weapon-skins.mjs';

export const STAT_KEYS = [['attack', '공격력'], ['defense', '방어력'], ['hp', '최대 체력'], ['mp', '최대 MP'], ['crit', '치명타'], ['skillPower', '스킬 위력']];
const PERCENT = new Set(['crit', 'skillPower']);
export const statValue = (key, v) => PERCENT.has(key) ? Math.round(v * 1000) / 10 + '%' : String(Math.round(v * 10) / 10);

// item 의 능력치와, 같은 부위에 끼고 있는 worn 과의 차이. worn 이 undefined 면 비교하지 않는다(null 이면 빈 부위).
export function statRows(item, worn) {
  const rows = [];
  for (const [key, label] of STAT_KEYS) {
    const next = item?.[key] ?? 0, now = worn?.[key] ?? 0;
    if (!next && !now) continue;
    const d = Math.round((next - now) * 1000) / 1000;
    rows.push({ key, label, value: statValue(key, next), ...(worn !== undefined && { diff: d > 0 ? '+' + statValue(key, d) : d < 0 ? '-' + statValue(key, -d) : '=', sign: Math.sign(d) }) });
  }
  return rows;
}

const SLOT_EMBLEM = { head: 'helmet', body: 'armor', gloves: 'gauntlet', boots: 'boots', ring: 'ring', necklace: 'necklace', offhand: 'shield', mainhand: 'sword' };
// 그림을 못 받았을 때 쓰는 부위별 도트 아이콘. group 을 주면 무기군 모양을 쓴다
export const fallbackSrc = (slot, id, tier, group) =>
  'data:image/svg+xml,' + encodeURIComponent(emblemSvg(group ?? SLOT_EMBLEM[slot] ?? slot ?? 'other', tintOf(id, tier)));

// 아이콘 상자 안의 <img> 가 깨지면 그 상자의 폴백으로 바꾼다. 3단계 폴백(data-step)은 자체 처리에 맡긴다
export function watchBrokenIcons(doc) {
  doc.addEventListener('error', e => {
    const img = e.target;
    if (img?.tagName !== 'IMG' || img.dataset.step || img.dataset.fell) return;
    const box = img.closest('[data-fallback]');
    if (!box) return;
    img.dataset.fell = '1';
    img.src = box.dataset.fallback;
  }, true);
}

// spec: { icon, name, badge, grade, rarity, quality, sub, rows, desc, lines:[{text,cls,color}], actions:[{label,action,run,keep,disabled}], extra(actionsEl) }
export function createItemPopup(doc) {
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(doc.createElement(tag), props); n.append(...kids.filter(Boolean)); return n; };
  const dialog = el('dialog', { id: 'item-popup' }), card = el('div', { className: 'ip-card' }), note = el('p', { className: 'ip-note' });
  note.setAttribute('role', 'status');
  dialog.append(card);
  doc.body.append(dialog);
  let source = null, shown = '';
  // 바깥(어두운 곳)을 누르면 닫는다. ESC 는 dialog 가 처리한다
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { source = null; shown = ''; note.textContent = ''; });
  function paint(spec) {
    const signature = JSON.stringify([spec.name, spec.sub, spec.badge, spec.rows, spec.desc, spec.lines, spec.actions.map(a => [a.label, a.disabled]), spec.state]);
    if (signature === shown) return;
    shown = signature;
    dialog.setAttribute('aria-label', spec.name);
    const icon = el('span', { className: 'ip-icon' }, spec.icon);
    if (spec.grade) icon.dataset.grade = spec.grade;
    if (spec.rarity) icon.dataset.rarity = spec.rarity;
    if (spec.quality) icon.dataset.quality = spec.quality;
    const head = el('header', {}, icon, el('div', {}, el('h3', { textContent: spec.name }), spec.badge && el('b', { className: 'ip-badge', textContent: spec.badge }), el('small', { textContent: spec.sub ?? '' })));
    const stats = spec.rows?.length ? el('dl', {}, ...spec.rows.flatMap(r => [el('dt', { textContent: r.label }), el('dd', { textContent: r.value }),
      el('dd', { className: 'ip-diff' + (r.sign > 0 ? ' up' : r.sign < 0 ? ' down' : ''), textContent: r.diff ?? '' })])) : null;
    const lines = (spec.lines ?? []).map(l => { const p = el('p', { textContent: l.text, className: l.cls ?? '' }); if (l.color) p.style.color = l.color; return p; });
    const actions = el('div', { className: 'ip-actions' });
    for (const a of spec.actions) {
      const b = el('button', { type: 'button', textContent: a.label, disabled: Boolean(a.disabled) });
      b.dataset.action = a.action;
      b.onclick = () => a.run(b);
      actions.append(b);
    }
    const close = el('button', { type: 'button', textContent: '닫기', onclick: () => dialog.close() });
    close.dataset.action = 'close';
    actions.append(close);
    const wrap = el('div', {}, actions);
    spec.extra?.(wrap);
    card.replaceChildren(head, ...(stats ? [stats] : []), ...(spec.desc ? [el('p', { className: 'ip-desc', textContent: spec.desc })] : []), ...lines, note, wrap);
  }
  return {
    // build() 는 지금 상태의 spec 을 돌려준다(없어졌으면 null). refresh() 때 다시 부른다
    open(build) {
      const spec = build();
      if (!spec) return;
      source = build; shown = ''; note.textContent = '';
      paint(spec);
      if (!dialog.open) dialog.showModal();
      card.scrollTop = 0;
    },
    refresh() {
      if (!source || !dialog.open) return;
      const spec = source();
      if (spec) paint(spec); else dialog.close();
    },
    say(text) { note.textContent = text; },
    close() { dialog.close(); },
    get isOpen() { return dialog.open; },
  };
}

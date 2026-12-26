// 사막·심해 신전 안내 표지판: 지도 위 표식과 안내 모달. 내용과 ✓/✗ 는 서버(/guide)가 만든다.
import { GUIDE_PLACES } from '/maps.mjs';

const CSS = `
#world .guide-tag{position:absolute;translate:12px -100%;margin-top:-2px;z-index:2900;font:900 9px system-ui,sans-serif;white-space:nowrap;padding:3px 6px;border:2px solid #5a3510;border-radius:12px;background:#ffe27a;color:#3a2410;cursor:pointer}
dialog#guide{width:min(96vw,800px);max-width:none;box-sizing:border-box;max-height:calc(100dvh - 8px);overflow:auto;padding:8px 10px;color:#3a2410;background:#fff7df;border:3px solid #5a3510;border-radius:16px;font-family:Jua,system-ui,sans-serif}
dialog#guide::backdrop{background:rgba(20,12,4,.6)}
#guide header{display:flex;align-items:center;justify-content:space-between;gap:8px}
#guide h2{margin:0;font-size:17px;word-break:keep-all}
#guide-close{flex:none;min-width:76px;min-height:36px;font:inherit;font-size:14px;border:2px solid #5a3510;border-radius:10px;background:#5a3510;color:#ffe9b0;cursor:pointer}
#guide .cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:6px}
#guide section{background:#fff;border:2px solid #d9b77a;border-radius:10px;padding:5px 7px}
#guide h3{margin:0 0 3px;font-size:13px;color:#9a4b00;word-break:keep-all}
#guide ul{list-style:none;margin:0;padding:0}
#guide li{display:flex;gap:5px;font:12px/1.35 system-ui,sans-serif;margin:3px 0;word-break:keep-all}
#guide li i{flex:none;font-style:normal;font-weight:900;width:12px}
#guide li.done i{color:#178a3a}#guide li.todo i{color:#c92a2a}
@media(orientation:portrait){#guide .cols{grid-template-columns:1fr}}
`;

export function createGuideView({ token, toast, closed }) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const dialog = document.createElement('dialog'); dialog.id = 'guide';
  const header = document.createElement('header'), title = document.createElement('h2'), close = document.createElement('button'), cols = document.createElement('div');
  title.id = 'guide-title'; dialog.setAttribute('aria-labelledby', 'guide-title');
  close.type = 'button'; close.id = 'guide-close'; close.textContent = '✕ 닫기'; close.onclick = () => dialog.close();
  cols.className = 'cols'; header.append(title, close); dialog.append(header, cols); document.body.append(dialog);
  dialog.addEventListener('close', () => closed?.());
  const el = (tag, text) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; return node; };

  function paint(info) {
    title.textContent = info.title;
    cols.replaceChildren(...info.blocks.map(block => {
      const section = el('section'), list = el('ul');
      for (const { text, done } of block.lines) {
        const item = el('li');
        item.className = done === null ? '' : done ? 'done' : 'todo';
        item.append(el('i', done === null ? '·' : done ? '✓' : '✗'), el('span', text));
        list.append(item);
      }
      section.append(el('h3', block.head), list);
      return section;
    }));
  }
  async function open(id) {
    try {
      const info = await (await fetch('/guide', { method: 'POST', body: JSON.stringify({ id: token(), data: { id } }) })).json();
      if (!info.ok) { toast(info.reason === 'far' ? '표지판에 더 가까이 가세요' : '안내를 읽을 수 없어요'); return; }
      paint(info);
      if (!dialog.open) dialog.showModal();
      close.focus();
    } catch { toast('연결을 확인하세요'); }
  }
  // 구역을 새로 그릴 때 표지판 위에 '안내' 표식을 세운다(누르면 상호작용)
  function decorate(world, zone) {
    for (const [key, place] of Object.entries(GUIDE_PLACES)) {
      if (place.zone !== zone) continue;
      const tag = el('button', '📜 안내');
      tag.type = 'button'; tag.className = 'guide-tag'; tag.dataset.use = key;
      tag.style.left = place.x + '%'; tag.style.top = place.y + '%';
      world.append(tag);
    }
  }
  return { open, decorate };
}

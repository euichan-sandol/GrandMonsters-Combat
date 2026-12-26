import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('./play/index.html', import.meta.url), 'utf8').replace(/\r/g, '');
const source = html.match(/let xpKey='';\nfunction paintXp\(pr\)\{[\s\S]*?\n\}/)[0];

function screen() {
  let writes = 0;
  const nodes = {};
  const node = () => { let text = '', width = ''; return {
    get textContent() { return text; }, set textContent(v) { text = v; writes++; },
    style: { get width() { return width; }, set width(v) { width = v; writes++; } },
  }; };
  const document = { querySelector: id => nodes[id] ??= node() };
  const txt = (el, v) => { if (el.textContent !== String(v)) el.textContent = String(v); };
  const paint = new Function('document', 'txt', source + '\nreturn paintXp;')(document, txt);
  return { paint, nodes, writes: () => writes };
}

test('경험치 막대는 현재/필요와 퍼센트를 적고 바뀔 때만 갱신한다', () => {
  const s = screen();
  s.paint({ level: 3, levelXp: 50, nextXp: 200 });
  assert.equal(s.nodes['#me-xp-text'].textContent, '50/200');
  assert.equal(s.nodes['#me-xp-pct'].textContent, ' (25%)');
  assert.equal(s.nodes['#me-xp'].style.width, '25%');
  const before = s.writes();
  s.paint({ level: 3, levelXp: 50, nextXp: 200 });
  assert.equal(s.writes(), before);
  s.paint({ level: 4, levelXp: 0, nextXp: 250 });
  assert.equal(s.nodes['#me-xp-text'].textContent, '0/250');
  assert.equal(s.nodes['#me-xp'].style.width, '0%');
});

test('필요 경험치가 없으면 MAX 로 가득 채운다', () => {
  const s = screen();
  s.paint({ level: 99, levelXp: 0, nextXp: null });
  assert.equal(s.nodes['#me-xp-text'].textContent, 'MAX');
  assert.equal(s.nodes['#me-xp-pct'].textContent, '');
  assert.equal(s.nodes['#me-xp'].style.width, '100%');
});

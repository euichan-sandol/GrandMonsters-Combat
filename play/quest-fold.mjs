// 퀘스트 추적창 접기/펴기. 상태는 저장소에 남기고, 접힌 동안 새 수락·완료가 생기면 칩에 알린다.
export const FOLD_KEY = 'grand-monsters-quest-folded';

export function createFold(storage) {
  const read = () => { try { return storage?.getItem(FOLD_KEY) === '1'; } catch { return false; } };
  let folded = read(), known = null, fresh = 0;
  return {
    get folded() { return folded; },
    toggle() {
      folded = !folded;
      if (!folded) fresh = 0;
      try { storage?.setItem(FOLD_KEY, folded ? '1' : '0'); } catch {}
      return folded;
    },
    // lines: 진행 중인 의뢰 [{id, state}]. 반환: 칩에 쓸 글과 배지('!' 완료, '+n' 새 수락, '' 없음)
    view(lines) {
      if (known && folded) fresh += lines.filter(q => !known.has(q.id)).length;
      known = new Set(lines.map(q => q.id));
      const ready = lines.some(q => q.state === 'ready');
      return {
        label: '퀘스트 (' + lines.length + ') ' + (folded ? '▼' : '▲'),
        badge: !folded ? '' : ready ? '!' : fresh ? '+' + fresh : '',
      };
    },
  };
}

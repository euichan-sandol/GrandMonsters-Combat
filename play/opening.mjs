// 신규 캐릭터 오프닝 만화 2장. 그림을 바꿀 때는 assets/opening/ 의 파일을 교체하고 V 를 올린다.
// split: 위·아래 두 컷의 경계(원본 세로 px). 가로 화면에서는 두 컷을 나란히 놓아 크게 보여 준다.
const V = 1;
export const OPENING_PAGES = [
  { src: '/opening/opening_page1.png?v=' + V, name: 'opening_page1.png', split: 830, alt: '오프닝 만화 1장: 서클원들과 게임하던 밤, 갑작스러운 서비스 종료 공지' },
  { src: '/opening/opening_page2.png?v=' + V, name: 'opening_page2.png', split: 903, alt: '오프닝 만화 2장: 스마트폰 속으로 빨려 들어가 그랜드몬스터즈 세계에 소환되다' },
];
const SIZE = { w: 1024, h: 1536 };

// 화면과 무관한 넘김 상태: 1장 → 2장 → 끝. 건너뛰기는 어디서든 끝. onDone 은 한 번만.
export function createOpeningFlow({ pages = OPENING_PAGES.length, onPage = () => {}, onDone = () => {} } = {}) {
  let page = 0, done = false;
  const finish = skipped => { if (done) return; done = true; onDone({ skipped }); };
  return {
    get page() { return page; },
    get done() { return done; },
    next() { if (done) return; if (page < pages - 1) onPage(++page); else finish(false); },
    skip() { finish(true); },
  };
}

export function createOpeningView(dialog) {
  const stage = dialog.querySelector('.stage'), nextButton = dialog.querySelector('[data-next]'), skipButton = dialog.querySelector('[data-skip]');
  let flow = null, after = null, tappedAt = 0;
  function paint(index) {
    const page = OPENING_PAGES[index];
    const sheet = document.createElement('div');
    sheet.className = 'sheet';
    const heights = [page.split, SIZE.h - page.split];
    sheet.style.setProperty('--wide', heights.reduce((sum, h) => sum + SIZE.w / h, 0));
    heights.forEach((h, i) => {
      const panel = document.createElement('div'), img = document.createElement('img');
      panel.className = 'panel';
      panel.style.setProperty('--ratio', SIZE.w / h);
      panel.style.setProperty('--shift', (i ? -page.split : 0) / SIZE.w * 100 + '%');
      img.src = page.src;
      img.alt = i ? '' : page.alt;
      img.onerror = () => {
        const card = document.createElement('div');
        card.className = 'sheet missing';
        card.textContent = '오프닝 ' + (index + 1) + '장 · ' + page.name + ' 준비 중';
        sheet.replaceWith(card);
      };
      panel.append(img);
      sheet.append(panel);
    });
    stage.replaceChildren(sheet);
    nextButton.textContent = index === OPENING_PAGES.length - 1 ? '마을로 입장 ▸' : '넘기기 ▸';
    const upcoming = OPENING_PAGES[index + 1];
    if (upcoming) new Image().src = upcoming.src;
  }
  // 연달아 두 번 눌려 한 장을 지나치지 않게 한다
  const tap = () => { const now = performance.now(); if (now - tappedAt < 450) return; tappedAt = now; flow?.next(); };
  dialog.addEventListener('click', e => { if (!e.target.closest('[data-skip]')) tap(); });
  skipButton.addEventListener('click', () => flow?.skip());
  dialog.addEventListener('cancel', e => { e.preventDefault(); flow?.skip(); });
  dialog.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'ArrowRight') { e.preventDefault(); tap(); }
  });
  return {
    get open() { return dialog.open; },
    show(onDone) {
      after = onDone;
      tappedAt = performance.now();
      flow = createOpeningFlow({ onPage: paint, onDone: result => { dialog.close(); after?.(result); } });
      paint(0);
      if (!dialog.open) dialog.showModal();
      nextButton.focus({ preventScroll: true });
    },
    close() { flow = null; dialog.close(); },
  };
}

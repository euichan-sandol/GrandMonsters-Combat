// shadowBlur 빛을 한 번만 그려 두고 다시 쓰는 캐시. 모양·색·번짐이 같으면 같은 그림이 나온다.
const cache = new WeakMap();
export const BLUR_STEP = 0.5;   // 숨 쉬듯 변하는 번짐은 0.5px 단위로 나눠 저장한다

// img 를 k 배로 그렸을 때의 빛 무리. { canvas, pad }: (x-pad, y-pad)에 그리면 원래 그림 뒤에 맞는다.
export function halo(img, color, blur, { k = 1, times = 1, step = BLUR_STEP, smooth = false } = {}) {
  if (typeof document === 'undefined' || !img) return null;
  const size = Math.round(blur / step) * step;
  let byKey = cache.get(img);
  if (!byKey) cache.set(img, byKey = new Map());
  const key = color + '|' + size + '|' + k + '|' + times;
  let made = byKey.get(key);
  if (made) return made;
  const w = Math.ceil((img.naturalWidth || img.width) * k), h = Math.ceil((img.naturalHeight || img.height) * k);
  if (!w || !h) return null;
  const pad = Math.ceil(size * 1.5) + 2, canvas = document.createElement('canvas');
  canvas.width = w + pad * 2; canvas.height = h + pad * 2;
  const g = canvas.getContext('2d');
  g.imageSmoothingEnabled = smooth;
  // 그림 본체는 화면 밖에 두고 그림자(빛)만 남긴다
  const away = canvas.width + w;
  g.shadowColor = color; g.shadowBlur = size; g.shadowOffsetX = away;
  for (let i = 0; i < times; i++) g.drawImage(img, pad - away, pad, w, h);
  byKey.set(key, made = { canvas, pad });
  return made;
}

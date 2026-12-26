"""선택창 일러스트: 검은 배경 투명화 → 내용에 맞춰 자르고 높이 420px 로 줄인다."""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets/charselect-v2'
# 이름 → (원본, 검정 위에 번지는 빛이 있는 영역 x0,y0,x1,y1)
SHEETS = {
    'human': ('GM-CharSelect-Human-Warrior-SD-v2.png', []),
    'elf': ('GM-CharSelect-Elf-Archer-SD-v2.png', [(730, 480, 864, 610)]),
    'skeleton': ('GM-CharSelect-Skeleton-Mage-SD-v2.png', [(0, 190, 290, 510), (665, 495, 830, 630)]),
}
OUT.mkdir(parents=True, exist_ok=True)
for name, (src, glows) in SHEETS.items():
    a = np.array(Image.open(ROOT / 'Visuals' / src).convert('RGBA')).astype(float)
    m = a[..., :3].max(2)
    label, n = ndimage.label(m <= 14)
    edge = np.unique(np.concatenate([label[0], label[-1], label[:, 0], label[:, -1]]))
    clear = np.isin(label, edge[edge > 0])
    # 활과 몸 사이처럼 안에 갇힌 순수 검정 배경
    for k in range(1, n + 1):
        part = label == k
        if part.sum() > 1000 and np.median(m[part]) <= 1:
            clear |= part
    alpha = np.where(clear, 0.0, 1.0)
    for x0, y0, x1, y1 in glows:
        soft = np.clip((m[y0:y1, x0:x1] - 8) / 72, 0, 1)
        dim = m[y0:y1, x0:x1] < 80
        region = alpha[y0:y1, x0:x1]
        region[dim] = soft[dim]
        rgb = a[y0:y1, x0:x1, :3]
        rgb[dim] = np.clip(rgb[dim] / np.maximum(soft[dim], 0.05)[:, None], 0, 255)
    # 오른쪽 아래 구석의 생성 도구 별 표시는 캐릭터가 아니므로 뺀다
    alpha[1000:, 700:] = 0
    a[..., 3] = alpha * 255
    img = Image.fromarray(a.astype(np.uint8))
    img = img.crop(img.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox())
    img = img.resize((round(img.width * 420 / img.height), 420), Image.LANCZOS)
    img.save(OUT / f'{name}.png')
    print(name, img.size)

# 흰 배경 일러스트 (고블린·슬라임 수녀)
WHITE = {'goblin': 'GM-CharSelect-Goblin-SD-v2.png', 'slime_nun': 'GM-CharSelect-SlimeNun-SD-v2.png'}
for name, src in WHITE.items():
    a = np.array(Image.open(ROOT / 'Visuals' / src).convert('RGB')).astype(float)
    low = a.min(2)
    label, n = ndimage.label(low >= 244)
    edge = np.unique(np.concatenate([label[0], label[-1], label[:, 0], label[:, -1]]))
    clear = np.isin(label, edge[edge > 0])
    # 망치 자루와 몸 사이처럼 안에 갇힌 순백 배경
    for k in range(1, n + 1):
        part = label == k
        if part.sum() > 600 and np.median(low[part]) >= 254:
            clear |= part
    # 테두리의 흰 번짐을 반투명하게 정리
    fringe = ndimage.binary_dilation(clear, iterations=2) & ~clear
    alpha = np.where(clear, 0.0, 1.0)
    soft = np.clip((255 - low) / 90, 0, 1)
    alpha[fringe] = soft[fringe]
    k = np.maximum(alpha, 0.05)[..., None]
    a[fringe] = np.clip((a - 255 * (1 - k)) / k, 0, 255)[fringe]
    # 오른쪽 아래 생성 도구 표시 제거
    alpha[840:, 840:] = 0
    img = Image.fromarray(np.dstack([a, alpha * 255]).astype(np.uint8), 'RGBA')
    img = img.crop(img.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox())
    img = img.resize((round(img.width * 420 / img.height), 420), Image.LANCZOS)
    img.save(OUT / f'{name}.png')
    print(name, img.size)

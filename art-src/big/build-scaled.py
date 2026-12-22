"""Bakes a 96px 4-direction sheet (768x2304) down to a smaller cell, pixel-clean: each 96px cell is resized with an alpha-weighted
Lanczos filter to `inner` px, alpha is thresholded to 0/255, the result is centred horizontally in a `frame` px cell with the feet on
the last row, and the sheet gets a global 15-colour palette. Used so the figure fits the monster scale without runtime scaling.
Usage from repo root: python art-src/big/build-scaled.py <species> <96px sheet> [frame=64] [inner=62]"""
import json, subprocess, sys
from PIL import Image
import numpy as np
SRC = 96
name, src = sys.argv[1], sys.argv[2]
F = int(sys.argv[3]) if len(sys.argv) > 3 else 64
inner = int(sys.argv[4]) if len(sys.argv) > 4 else 62
sheet = np.array(Image.open(src).convert("RGBA")).astype(np.float32)
assert sheet.shape[:2] == (24 * SRC, 8 * SRC), sheet.shape
def shrink(cell):
    a = cell[:, :, 3:4] / 255.0; pm = cell[:, :, :3] * a
    chans = [Image.fromarray(np.dstack([pm, a * 255.0])[:, :, i], "F").resize((inner, inner), Image.LANCZOS) for i in range(4)]
    out = np.dstack([np.array(c) for c in chans]); al = out[:, :, 3:4] / 255.0
    rgb = np.where(al > 0.05, out[:, :, :3] / np.maximum(al, 0.05), 0)
    res = np.dstack([np.clip(rgb, 0, 255), np.where(al[:, :, 0] >= 0.5, 255, 0)]).astype(np.uint8)
    res[res[:, :, 3] == 0] = 0
    return res
out = np.zeros((24 * F, 8 * F, 4), np.uint8)
for r in range(24):
    for c in range(8):
        cell = sheet[r * SRC:(r + 1) * SRC, c * SRC:(c + 1) * SRC]
        if cell[:, :, 3].max() == 0: continue
        out[r * F + F - inner:(r + 1) * F, c * F + (F - inner) // 2:c * F + (F - inner) // 2 + inner] = shrink(cell)
idle = out[0:F, 0:F, 3]; ys = np.where((idle > 0).any(axis=1))[0]
shift = (F - 1) - int(ys.max())
if shift > 0:
    moved = np.zeros_like(out)
    for r in range(24): moved[r * F + shift:(r + 1) * F] = out[r * F:(r + 1) * F - shift]
    out = moved
path = f"client/public/assets/external/{name}-sd.png"
Image.fromarray(out, "RGBA").save(path)
subprocess.run([sys.executable, "art-src/slot-quantize.py", path, "15"], check=True)
slots = json.load(open("client/src/art-slots.json", encoding="utf8")); spec = slots["sprites"][name]
spec["frame"] = F; spec["figure"] = int(ys.max() - ys.min() + 1); spec.pop("maxColors", None)
spec["note"] = f"{src.split('/')[-1]}: 96px 4-direction sheet baked to {inner}px figures in {F}px cells (codex art, cleaned by the Unity thread)"
json.dump(slots, open("client/src/art-slots.json", "w", encoding="utf8"), ensure_ascii=False, indent=2)
print("built", name, "frame", F, "figure", spec["figure"], "shift", shift)

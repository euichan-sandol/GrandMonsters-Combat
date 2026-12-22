"""Installs a finished 4-direction 96px sheet (768x2304, 8 cols x 24 rows) as a species slot. Only moves every frame down by one
constant so the idle feet touch the last cell row (the game anchors the cell bottom to the ground) and writes the slot values.
Usage from repo root: python art-src/big/build-full.py <species> <sheet png>   e.g. human art-src/big/officer-96.png"""
import json, sys
from PIL import Image
import numpy as np
F = 96
name, src = sys.argv[1], sys.argv[2]
sheet = Image.open(src).convert("RGBA"); assert sheet.size == (8 * F, 24 * F), sheet.size
idle = np.array(sheet.crop((0, 0, F, F)))[:, :, 3]; ys = np.where(idle.any(axis=1))[0]
shift = (F - 1) - int(ys.max())
if shift > 0:
    arr = np.array(sheet); out = np.zeros_like(arr)
    for r in range(24): out[r * F + shift:(r + 1) * F] = arr[r * F:(r + 1) * F - shift]
    sheet = Image.fromarray(out, "RGBA")
sheet.save(f"client/public/assets/external/{name}-sd.png")
slots = json.load(open("client/src/art-slots.json", encoding="utf8")); spec = slots["sprites"][name]
spec["frame"] = F; spec["figure"] = int(ys.max() - ys.min() + 1); spec["maxColors"] = 24
spec["note"] = f"{src.split('/')[-1]}: 96px 4-direction sheet (codex art, cleaned by the Unity thread)"
json.dump(slots, open("client/src/art-slots.json", "w", encoding="utf8"), ensure_ascii=False, indent=2)
print("built", name, "shift", shift, "figure", spec["figure"])

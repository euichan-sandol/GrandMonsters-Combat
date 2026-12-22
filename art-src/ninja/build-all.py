"""Builds the ten species slots from the Ninja Adventure pack (CC0, Pixel-Boy and AAA): chibi 16px sprites enlarged 3x into 48px
cells, 4 directions x 6 motions. The zip is extracted to tmp/packs/ninja/x (not committed). Usage from repo root:
  python art-src/ninja/build-all.py"""
import json, os, subprocess, sys
from PIL import Image
import numpy as np
PACK = "tmp/packs/ninja/x/Ninja Adventure - Asset Pack/Actor/"
OUT = "client/public/assets/external/"
S, SRC, F = 3, 16, 64
ORDER = ["idle", "walk", "attack", "hit", "dodge", "down"]
DIRS = ["east", "west", "north", "south"]
COL = {"south": 0, "north": 1, "west": 2, "east": 3}        # pack columns: down, up, left, right
STEP = {"east": (1, 0), "west": (-1, 0), "north": (0, -1), "south": (0, 1)}
# species -> (kind, folder) ; kind "char" uses SeparateAnim files, "mob" uses one 4x4 sheet (columns directions, rows frames)
SPECIES = {
  "human": ("char", "Boy"), "slime": ("mob", "Slime/Slime.png"), "goblin": ("char", "DemonGreen"), "orc": ("char", "GreenPig"),
  "skeleton": ("char", "Skeleton"), "ghost": ("mob", "Spirit/SpriteSheet.png"), "mushroom": ("mob", "Mushroom/mushroom.png"),
  "dragon": ("mob", "Dragon/SpriteSheet.png"), "demon": ("char", "Tengu"), "golem": ("char", "Statue"),
}
def load(path): return Image.open(path).convert("RGBA")
def frame(img, col, row=0): return img.crop((col * SRC, row * SRC, (col + 1) * SRC, (row + 1) * SRC))
def shift(im, dx, dy):
    out = Image.new("RGBA", im.size, (0, 0, 0, 0)); out.alpha_composite(im, (dx, dy)); return out
def flash(im):
    a = np.array(im).astype(np.float32); m = a[:, :, 3] > 0
    a[m, :3] = a[m, :3] * 0.4 + 255 * 0.6; return Image.fromarray(a.astype(np.uint8), "RGBA")
def frames_for(kind, folder, d):
    c = COL[d]; dx, dy = STEP[d]
    if kind == "char":
        base = PACK + "Character/" + folder + "/SeparateAnim/"
        idle, walk, atk, dead, jump = (load(base + n + ".png") for n in ["Idle", "Walk", "Attack", "Dead", "Jump"])
        I, A, J = frame(idle, c), frame(atk, c), frame(jump, c)
        W = [frame(walk, c, r) for r in range(4)]; D = frame(dead, 0)
        return {"idle": [I, W[0]], "walk": W, "attack": [shift(I, -dx, -dy), A, shift(A, dx, dy)], "hit": [flash(I), I],
                "dodge": [I, J, J], "down": [D, D]}
    sheet = load(PACK + "Monster/" + folder)
    R = [frame(sheet, c, r) for r in range(4)]
    return {"idle": [R[0], R[1]], "walk": R, "attack": [shift(R[0], -dx, -dy), R[2], shift(R[2], dx, dy)], "hit": [flash(R[0]), R[0]],
            "dodge": [R[1], R[2], R[0]], "down": [R[3], R[3]]}
slots = json.load(open("client/src/art-slots.json", encoding="utf8"))
for name, (kind, folder) in SPECIES.items():
    sheet = Image.new("RGBA", (8 * F, 24 * F), (0, 0, 0, 0)); fig = 0
    for di, d in enumerate(DIRS):
        fr = frames_for(kind, folder, d)
        for mi, m in enumerate(ORDER):
            for k, im in enumerate(fr[m]):
                sheet.alpha_composite(im.resize((SRC * S, SRC * S), Image.NEAREST), (k * F + (F - SRC * S) // 2, (di * 6 + mi) * F + F - SRC * S))
    # the game anchors the cell bottom to the ground: move every frame down so the idle feet touch the last row
    idle = np.array(sheet.crop((0, 0, F, F)))[:, :, 3]; used = np.where(idle.any(axis=1))[0]
    fig = int(used.max() - used.min() + 1); shiftv = (F - 1) - int(used.max())
    if shiftv:
        arr = np.array(sheet); outa = np.zeros_like(arr)
        for r in range(24):
            blk = arr[r * F:(r + 1) * F]
            if shiftv > 0: outa[r * F + shiftv:(r + 1) * F] = blk[:F - shiftv]
            else: outa[r * F:(r + 1) * F + shiftv] = blk[-shiftv:]
        sheet = Image.fromarray(outa, "RGBA")
    out = OUT + name + "-sd.png"; sheet.save(out)
    subprocess.run([sys.executable, "art-src/slot-quantize.py", out, "15"], check=True, stdout=subprocess.DEVNULL)
    spec = slots["sprites"][name]; spec["frame"] = F; spec["figure"] = fig
    spec["note"] = f"Ninja Adventure (CC0, Pixel-Boy and AAA): {folder}; 16px art enlarged 3x into 64px cells; 4 directions x 6 motions"
    print("built", name, "<-", folder, "figure", fig)
json.dump(slots, open("client/src/art-slots.json", "w", encoding="utf8"), ensure_ascii=False, indent=2)

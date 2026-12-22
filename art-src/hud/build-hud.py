"""Draws the four 9-slice HUD frames (hud-card, hud-button, hud-bar, hud-modal) in an anime-RPG style: pure-black 1px outline,
gold trim with a lighter top edge, dark navy centre, jewelled corners. 8px corner slice, binary alpha, 12 colours at most.
Usage from repo root: python art-src/hud/build-hud.py"""
from PIL import Image
OUT = "client/public/assets/external/"
K = (0, 0, 0, 255)
GOLD, GOLD_HI, GOLD_LO = (244, 196, 82, 255), (255, 232, 160, 255), (176, 120, 40, 255)
NAVY, NAVY_HI, NAVY_LO = (21, 28, 58, 255), (44, 60, 120, 255), (12, 16, 36, 255)
PLUM, PLUM_HI = (38, 24, 64, 255), (84, 58, 138, 255)
BLUE, BLUE_HI, BLUE_LO = (60, 92, 214, 255), (128, 164, 255, 255), (30, 48, 128, 255)
JEWEL = (255, 110, 150, 255)

def canvas(n, fill):
    im = Image.new("RGBA", (n, n), (0, 0, 0, 0)); px = im.load()
    for y in range(n):
        for x in range(n): px[x, y] = fill
    return im, px
def ring(px, n, inset, color):          # one pixel ring at `inset` from the edge
    for i in range(inset, n - inset):
        for x, y in ((i, inset), (i, n - 1 - inset), (inset, i), (n - 1 - inset, i)): px[x, y] = color
def round_corners(px, n):                # cut the four corner pixels to transparent so the outline reads as rounded
    for x, y in ((0, 0), (n - 1, 0), (0, n - 1), (n - 1, n - 1)): px[x, y] = (0, 0, 0, 0)
    for x, y in ((1, 0), (0, 1), (n - 2, 0), (n - 1, 1), (1, n - 1), (0, n - 2), (n - 2, n - 1), (n - 1, n - 2)): px[x, y] = K
def top_light(px, n, inset, color):      # lighter top edge of a ring, between the corners
    for x in range(inset + 2, n - inset - 2): px[x, inset] = color
def jewels(px, n, inset, color, hi):
    for x, y in ((inset + 1, inset + 1), (n - 2 - inset, inset + 1), (inset + 1, n - 2 - inset), (n - 2 - inset, n - 2 - inset)):
        px[x, y] = color; px[x - 1 if x > n // 2 else x + 1, y] = GOLD_LO
    return

def panel(name, centre, inner, inner_hi, jewel=True):
    n = 32; im, px = canvas(n, centre)
    ring(px, n, 0, K); ring(px, n, 1, GOLD_LO); ring(px, n, 2, GOLD); top_light(px, n, 2, GOLD_HI); ring(px, n, 3, K)
    ring(px, n, 4, inner); top_light(px, n, 4, inner_hi)
    round_corners(px, n)
    if jewel:
        for x, y in ((4, 4), (n - 5, 4), (4, n - 5), (n - 5, n - 5)): px[x, y] = JEWEL
    im.save(OUT + name + ".png")
def button():
    n = 24; im, px = canvas(n, BLUE)
    ring(px, n, 0, K); ring(px, n, 1, GOLD); top_light(px, n, 1, GOLD_HI); ring(px, n, 2, GOLD_LO); ring(px, n, 3, BLUE_LO)
    for x in range(4, n - 4): px[x, 4] = BLUE_HI
    round_corners(px, n); im.save(OUT + "hud-button.png")
def bar():
    n = 24; track = (36, 28, 46, 255); im, px = canvas(n, track)
    ring(px, n, 0, K); ring(px, n, 1, GOLD_LO); ring(px, n, 2, (92, 70, 34, 255)); ring(px, n, 3, track)
    round_corners(px, n); im.save(OUT + "hud-bar.png")
panel("hud-card", NAVY, NAVY_HI, (84, 108, 190, 255))
panel("hud-modal", PLUM, PLUM_HI, (132, 98, 196, 255))
button(); bar()
for f in ("hud-card", "hud-button", "hud-bar", "hud-modal"):
    im = Image.open(OUT + f + ".png"); cols = {p[:3] for p in im.getdata() if p[3]}; print(f, im.size, len(cols), "colours")

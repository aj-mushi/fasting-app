"""Generate the app icons. Run: python3 scripts/make-icons.py"""
from PIL import Image, ImageDraw
import math, os

def icon(size, pad_frac):
    s = size * 4  # draw large, then downscale for smooth edges
    img = Image.new("RGB", (s, s), (13, 17, 23))
    d = ImageDraw.Draw(img)
    pad = s * pad_frac
    w = s * 0.09
    box = [pad, pad, s - pad, s - pad]
    d.arc(box, 0, 360, fill=(36, 44, 56), width=int(w))
    # Orange progress arc, about 3/4 of the way round from the top.
    steps = 120
    for i in range(steps):
        a0 = -90 + 270 * i / steps
        t = i / steps
        col = (255, int(122 + (179 - 122) * t), int(69 + (71 - 69) * t))
        d.arc(box, a0, a0 + 270 / steps + 1, fill=col, width=int(w))
    # Rounded cap at the end of the arc.
    r = (s - 2 * pad) / 2 - w / 2
    cx = cy = s / 2
    for ang, col in ((-90, (255, 122, 69)), (180, (255, 179, 71))):
        x = cx + r * math.cos(math.radians(ang)); y = cy + r * math.sin(math.radians(ang))
        d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=col)
    return img.resize((size, size), Image.LANCZOS)

os.makedirs("public/icons", exist_ok=True)
icon(180, 0.2).save("public/icons/apple-touch-icon.png")
icon(192, 0.2).save("public/icons/icon-192.png")
icon(512, 0.2).save("public/icons/icon-512.png")
icon(512, 0.28).save("public/icons/icon-maskable-512.png")

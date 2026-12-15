"""Generate the app icons. Run: python3 scripts/make-icons.py

The icon is a day on a clock face: a teal fasting arc (about three quarters) and an
amber eating arc (the rest) on the app's dark green, with a small light dot where
the fast ends and the eating window begins. Same colours as the app (css/app.css).
"""
from PIL import Image, ImageDraw
import math, os

BG = (10, 20, 22)            # --bg
TEAL_A = (20, 184, 166)      # --accent
TEAL_B = (94, 234, 212)      # --accent-2
AMBER = (255, 179, 71)       # --eat
TRACK = (24, 45, 44)         # --card-2
DOT = (230, 242, 240)        # --text

FAST_DEG = 270  # fasting part of the ring, from the top, clockwise


def mix(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def icon(size, pad_frac, rounded=False):
    s = size * 4  # draw large, then downscale for smooth edges
    img = Image.new("RGB", (s, s), BG)
    d = ImageDraw.Draw(img)
    pad = s * pad_frac
    w = s * 0.11
    box = [pad, pad, s - pad, s - pad]
    r = (s - 2 * pad) / 2 - w / 2
    cx = cy = s / 2
    gap = 34  # degrees between the two arcs, measured centre to centre of the round ends
    d.arc(box, 0, 360, fill=TRACK, width=int(w))

    def cap(ang, col, scale=1.0):
        x = cx + r * math.cos(math.radians(ang)); y = cy + r * math.sin(math.radians(ang))
        rr = w / 2 * scale
        d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=col)

    # Amber eating arc.
    a0, a1 = -90 + FAST_DEG + gap / 2, 270 - gap / 2
    d.arc(box, a0, a1, fill=AMBER, width=int(w))
    cap(a0, AMBER); cap(a1, AMBER)
    # Teal fasting arc with a gentle gradient.
    t0, t1 = -90 + gap / 2, -90 + FAST_DEG - gap / 2
    steps = 180
    for i in range(steps):
        a = t0 + (t1 - t0) * i / steps
        d.arc(box, a, a + (t1 - t0) / steps + 1, fill=mix(TEAL_A, TEAL_B, i / steps), width=int(w))
    cap(t0, TEAL_A); cap(t1, TEAL_B)
    # Light dot where the fast ends.
    cap(t1, DOT, 0.42)
    return img.resize((size, size), Image.LANCZOS)


os.makedirs("public/icons", exist_ok=True)
icon(180, 0.2).save("public/icons/apple-touch-icon.png")
icon(192, 0.2).save("public/icons/icon-192.png")
icon(512, 0.2).save("public/icons/icon-512.png")
icon(512, 0.28).save("public/icons/icon-maskable-512.png")
icon(1024, 0.2).save("ios/Fasting/Assets.xcassets/AppIcon.appiconset/icon-1024.png")

"""Make the app icons from the Funga brand icon. Run: python3 scripts/make-icons.py

The source is docs/brand/icon-1024.png (candle F inside a flame ring, "Premium dark").
It is drawn by scripts/brand/export.mjs; see docs/brand/README.md.
Icon file names carry "funga-" so iPhones fetch the new icon instead of a cached old one:
if the artwork changes again, give the files new names too (and update index.html,
manifest.webmanifest and sw.js).
"""
from PIL import Image
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = Image.open(os.path.join(ROOT, 'docs/brand/icon-1024.png')).convert('RGB')  # no transparency (App Store rule)
OUT = {
    'public/icons/funga-touch-180.png': 180,
    'public/icons/funga-192.png': 192,
    'public/icons/funga-512.png': 512,
    'public/icons/funga-maskable-512.png': 512,  # the mark sits well inside the maskable safe zone
    'ios/Fasting/Assets.xcassets/AppIcon.appiconset/icon-1024.png': 1024,
}
for path, size in OUT.items():
    src.resize((size, size), Image.LANCZOS).save(os.path.join(ROOT, path))
    print('wrote', path)

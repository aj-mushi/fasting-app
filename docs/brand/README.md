# Funga brand

The icon is a candle F inside a flame ring: the F's stem is a candle whose flame sits in the gap of the
fasting ring, and its two arms are a fork and a knife. Style: "Premium dark", slim candle (48 of 1024) with refined fork and knife.

| File | Use |
| --- | --- |
| `icon.svg`, `icon-1024.png` | App icon source (the PNGs in `public/icons/` and the iOS AppIcon are made from it) |
| `mark-on-dark.svg`, `mark-on-light.svg` | The mark without a background |
| `logo-dark.png`, `logo-light.png` | Mark + "Funga" wordmark (Open Sans Bold), transparent, for dark or light backgrounds |

Colours: teal `#5eead4` → `#0d9488`, flame `#ffc46b` → `#ff6a3d`, background `#123433` → `#050c0d`.

To redraw: `node scripts/brand/export.mjs docs/brand` (needs Playwright), then `python3 scripts/make-icons.py`.
The Fast page logo is the inline mark in `public/js/brand.js` (from `scripts/brand/brandmark.mjs`).

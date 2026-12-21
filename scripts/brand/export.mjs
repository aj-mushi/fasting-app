import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
import { icon, markSvg, styles } from './combo.mjs';
import fs from 'fs';
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const ic = icon('w48');
// light-background mark: dark arms instead of white
styles.premiumLight = { ...styles.w48, arms: '#0b3b38' };
fs.writeFileSync(`${out}/icon.svg`, ic);
fs.writeFileSync(`${out}/mark-on-dark.svg`, markSvg('w48'));
fs.writeFileSync(`${out}/mark-on-light.svg`, markSvg('premiumLight'));
const font = fs.readFileSync(new URL('../../public/fonts/open-sans-latin.woff2', import.meta.url)).toString('base64');
const uri = (s) => 'data:image/svg+xml;base64,' + Buffer.from(s).toString('base64');
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
await p.setContent(`<body style="margin:0">${ic}</body>`); await p.locator('svg').screenshot({ path: `${out}/icon-1024.png` });
for (const [mode, bg, fg, k] of [['dark', 'transparent', '#ffffff', 'w48'], ['light', 'transparent', '#0b3b38', 'premiumLight']]) {
  await p.setViewportSize({ width: 1400, height: 400 });
  await p.setContent(`<style>@font-face{font-family:OS;src:url(data:font/woff2;base64,${font})}body{margin:0;background:transparent}</style><div id=l style="display:inline-flex;align-items:center;padding:20px;font:700 200px OS;letter-spacing:-5px;color:${fg}"><img src="${uri(markSvg(k))}" style="height:330px"><span style="margin-left:40px">Funga</span></div>`);
  await p.waitForTimeout(150); await p.locator('#l').screenshot({ path: `${out}/logo-${mode}.png`, omitBackground: true });
}
await b.close();

import * as db from '../db.js';
import { h, icon, sheet, toast } from '../ui.js';
import * as native from '../native.js';
import { dayReport, barcode, footerFor } from '../lib/day.js';
import { activityData } from '../lib/activity.js';
import { targetsFrom } from '../lib/nutrition.js';
import { DAY, goalLabel } from '../lib/time.js';

// Share your day (Analytics): one day as a 1080×1920 image, the size Stories use, in one of two
// styles: a till receipt or a card. Shared through the iPhone app's share sheet, the browser's
// share sheet, or saved as a PNG.

const W = 1080;
const H = 1920;
const MONO = '"Courier New", ui-monospace, Menlo, "DejaVu Sans Mono", monospace';
const SANS = '"Open Sans", system-ui, sans-serif';
const PREFS_KEY = 'shareDay';

const prefs = () => ({ style: 'receipt', hideWeight: false, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') });
const savePrefs = (p) => localStorage.setItem(PREFS_KEY, JSON.stringify({ style: p.style, hideWeight: p.hideWeight }));

export function shareButton() {
  return h('button', { type: 'button', class: 'card share-day-btn', onclick: openShare },
    h('span', { class: 'share-ico' }, icon('share')),
    h('div', { class: 'grow' }, h('strong', {}, 'Share your day'), h('div', { class: 'muted small' }, 'Your fast, food, water and more as an image')),
    icon('forward', 'chev'));
}

export async function openShare() {
  const [fasts, meals, water, weights, moods, settings] = await Promise.all(
    ['fasts', 'meals', 'water', 'weights', 'moods'].map((s) => db.all(s)).concat(db.getSettings()));
  const data = { fasts, meals, water, weights, moods };
  const { activity } = activityData(settings);
  const kcalGoal = targetsFrom(settings).kcal;
  const p = prefs();
  let offset = 0; // days back from today
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const img = h('img', { class: 'share-preview', alt: 'Preview of your day image' });
  const dayLabel = h('strong', {});
  const next = h('button', { type: 'button', class: 'icon-btn big-arrow', 'aria-label': 'Next day', onclick: () => { offset--; draw(); } }, '›');
  const styleRow = h('div', { class: 'tabs-mini' });
  const hide = h('button', { type: 'button', class: 'switch', role: 'switch', onclick: () => { p.hideWeight = !p.hideWeight; draw(); } }, h('span', {}));
  let report;

  async function draw() {
    savePrefs(p);
    const day = Date.now() - offset * DAY;
    report = dayReport(data, settings, { day, activity, hideWeight: p.hideWeight, kcalGoal });
    dayLabel.textContent = offset === 0 ? 'Today' : offset === 1 ? 'Yesterday' : report.date;
    next.disabled = offset === 0;
    hide.classList.toggle('on', p.hideWeight);
    hide.setAttribute('aria-checked', String(p.hideWeight));
    styleRow.replaceChildren(...[['receipt', 'Receipt'], ['card', 'Card']].map(([k, l]) =>
      h('button', { type: 'button', class: p.style === k ? 'on' : '', onclick: () => { p.style = k; draw(); } }, l)));
    await document.fonts?.ready;
    (p.style === 'card' ? drawCard : drawReceipt)(canvas.getContext('2d'), report, day);
    img.src = canvas.toDataURL('image/png');
  }

  sheet('Share your day', h('div', { class: 'stack' },
    h('div', { class: 'period-nav' },
      h('button', { type: 'button', class: 'icon-btn big-arrow', 'aria-label': 'Previous day', onclick: () => { offset++; draw(); } }, '‹'),
      dayLabel, next),
    img,
    h('div', { class: 'row-line' }, styleRow, h('span', { class: 'grow' }), h('span', { class: 'small' }, 'Hide weight'), hide)), [
    { label: 'Save image', onClick: () => { save(canvas, report); return false; } },
    { label: 'Share', kind: 'primary', onClick: () => share(canvas, report).then(() => false) },
  ]);
  draw();
}

const fileName = (report) => `my-day-${report.date.replace(/\s+/g, '-').toLowerCase()}.png`;

function save(canvas, report) {
  const a = h('a', { href: canvas.toDataURL('image/png'), download: fileName(report) });
  document.body.append(a);
  a.click();
  a.remove();
}

async function share(canvas, report) {
  if (native.isNative()) {
    await native.send({ type: 'shareImage', png: canvas.toDataURL('image/png').split(',')[1] });
    return;
  }
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  const file = new File([blob], fileName(report), { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'My day' }); } catch { /* cancelled */ }
  } else {
    save(canvas, report);
    toast('Saved the image. Share it from your photos or downloads.');
  }
}

// ---------- Drawing ----------

function background(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#13857a');
  g.addColorStop(0.55, '#0d4f4a');
  g.addColorStop(1, '#071a19');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

function brand(ctx, y) {
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = `600 30px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText('Fasting · one day at a time', W / 2, y);
}

function spaced(ctx, text, x, y, spacing) {
  // Canvas letterSpacing where supported, else draw as is.
  if ('letterSpacing' in ctx) { ctx.letterSpacing = `${spacing}px`; ctx.fillText(text, x, y); ctx.letterSpacing = '0px'; } else ctx.fillText(text, x, y);
}

function dashed(ctx, x1, x2, y) {
  ctx.save();
  ctx.strokeStyle = '#9aa5a3';
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 9]);
  ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke();
  ctx.restore();
}

function drawReceipt(ctx, r, day) {
  background(ctx);
  const left = 150;
  const right = W - 150;
  const pad = 60;
  const rowH = 70;
  const lines = r.rows.length || 1;
  const paperH = 250 + lines * rowH + 60 + (r.weight ? 90 : 0) + 80 + 230;
  const top = Math.max(110, (H - paperH) / 2 - 30);

  // Paper with a torn (scalloped) bottom edge.
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 20;
  ctx.fillStyle = '#fbfaf4';
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(right, top);
  ctx.lineTo(right, top + paperH);
  const bump = 30;
  for (let x = right; x > left; x -= bump) ctx.arc(x - bump / 2, top + paperH, bump / 2, 0, Math.PI, false);
  ctx.lineTo(left, top);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const ink = '#1b2624';
  const soft = '#5b6866';
  const L = left + pad;
  const R = right - pad;
  let y = top + 120;
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.font = `bold 68px ${MONO}`;
  spaced(ctx, 'MY DAY', W / 2, y, 10);
  y += 62;
  ctx.fillStyle = soft;
  ctx.font = `36px ${MONO}`;
  ctx.fillText(r.date, W / 2, y);
  y += 52;
  dashed(ctx, L, R, y);
  y += 78;

  const row = (label, value, { bold = false, size = 38 } = {}) => {
    ctx.fillStyle = ink;
    ctx.font = `${bold ? 'bold ' : ''}${size}px ${MONO}`;
    ctx.textAlign = 'left';
    ctx.fillText(label.toUpperCase(), L, y);
    ctx.textAlign = 'right';
    ctx.fillText(value, R, y);
  };
  if (!r.rows.length) {
    ctx.fillStyle = soft; ctx.font = `36px ${MONO}`; ctx.textAlign = 'center';
    ctx.fillText('NOTHING LOGGED YET', W / 2, y);
    y += rowH;
  }
  for (const x of r.rows) { row(x.label, x.value); y += rowH; }
  y -= 18;
  dashed(ctx, L, R, y);
  y += 84;
  if (r.weight) { row('Weight', r.weight.value, { bold: true, size: 44 }); y += 84; }
  row('Streak', `${r.streak} day${r.streak === 1 ? '' : 's'}`);
  y += 70;

  // Barcode.
  const bars = barcode(day);
  const unit = (R - L) / bars.reduce((s, b) => s + b + 1, 0);
  let x = L;
  ctx.fillStyle = ink;
  for (const b of bars) { ctx.fillRect(x, y, b * unit, 90); x += (b + 1) * unit; }
  y += 145;
  ctx.fillStyle = soft;
  ctx.textAlign = 'center';
  ctx.font = `32px ${MONO}`;
  spaced(ctx, footerFor(day).toUpperCase(), W / 2, y, 3);

  brand(ctx, H - 90);
}

function roundRect(ctx, x, y, w, hgt, rad) {
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + hgt, rad);
  ctx.arcTo(x + w, y + hgt, x, y + hgt, rad);
  ctx.arcTo(x, y + hgt, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawCard(ctx, r, day) {
  background(ctx);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 64px ${SANS}`;
  spaced(ctx, 'MY DAY', W / 2, 190, 8);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = `600 38px ${SANS}`;
  ctx.fillText(r.date, W / 2, 250);

  // The fast as a ring.
  const cx = W / 2;
  const cy = 560;
  const rad = 230;
  ctx.lineCap = 'round';
  ctx.lineWidth = 38;
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.stroke();
  if (r.fast) {
    const frac = Math.min(1, r.fast.ms / (r.fast.goalHours * 3600_000));
    ctx.strokeStyle = '#5eead4';
    ctx.beginPath(); ctx.arc(cx, cy, rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.01, frac)); ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 96px ${SANS}`;
  const fastRow = r.rows.find((x) => x.key === 'fast');
  ctx.fillText(fastRow ? fastRow.value.replace(' ✓', '') : '—', cx, cy + 25);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = `600 36px ${SANS}`;
  ctx.fillText(r.fast ? `${r.fast.running ? 'fasting' : 'fasted'} · ${goalLabel(r.fast.goalHours)} goal${r.fast.reached ? ' ✓' : ''}` : 'no fast', cx, cy + 80);

  // Tiles: everything else, then weight and streak.
  const tiles = r.rows.filter((x) => x.key !== 'fast').map((x) => [x.label, x.value]);
  if (r.weight) tiles.push(['Weight', r.weight.value]);
  tiles.push(['Streak', `${r.streak} day${r.streak === 1 ? '' : 's'}`]);
  const cols = 2;
  const gap = 28;
  const tw = (W - 2 * 110 - gap) / cols;
  const th = 140;
  const y0 = 880;
  const shown = tiles.slice(0, 10);
  shown.forEach(([label, value], i) => {
    const x = 110 + (i % cols) * (tw + gap);
    const y = y0 + Math.floor(i / cols) * (th + gap);
    // An odd last tile spans the full width.
    const w = i === shown.length - 1 && i % cols === 0 ? tw * 2 + gap : tw;
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    roundRect(ctx, x, y, w, th, 30);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = `700 28px ${SANS}`;
    spaced(ctx, label.toUpperCase(), x + 34, y + 56, 2);
    ctx.fillStyle = '#ffffff';
    let size = 50;
    ctx.font = `800 ${size}px ${SANS}`;
    while (ctx.measureText(value).width > w - 68 && size > 28) { size -= 2; ctx.font = `800 ${size}px ${SANS}`; }
    ctx.fillText(value, x + 34, y + 112);
  });
  const end = y0 + Math.ceil(shown.length / cols) * (th + gap);
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = `600 34px ${SANS}`;
  ctx.fillText(footerFor(day), W / 2, Math.min(H - 160, end + 70));
  brand(ctx, H - 80);
}

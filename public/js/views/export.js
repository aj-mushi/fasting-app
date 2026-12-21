// Export for your doctor (#13), from You > Your data: pick a period, then a PDF summary or a CSV
// with one row per day. In the iPhone app both open the share sheet; in the browser the PDF is
// a print page (Share > Print or Save to Files) and the CSV downloads.
import * as db from '../db.js';
import { h, sheet, toast } from '../ui.js';
import * as native from '../native.js';
import { account } from '../sync.js';
import { REPORT_PERIODS, reportStart, reportData, reportCSV, reportHTML } from '../lib/report.js';

let months = 3;

export function openDoctorExport() {
  const chips = h('div', { class: 'chips' });
  const drawChips = () => chips.replaceChildren(...REPORT_PERIODS.map((p) =>
    h('button', { type: 'button', class: `chip ${p.months === months ? 'on' : ''}`, onclick: () => { months = p.months; drawChips(); } }, p.label)));
  drawChips();
  sheet('Export for your doctor', h('div', { class: 'stack' },
    h('p', { class: 'muted small' }, 'Weight, BMI, fasts, water and calories for the period you pick. Nothing is uploaded: the file is made on this phone.'),
    chips,
    h('button', { type: 'button', class: 'btn primary', onclick: () => run('pdf') }, 'PDF summary'),
    h('button', { type: 'button', class: 'btn', onclick: () => run('csv') }, 'CSV spreadsheet (one row per day)')), []);
}

async function run(kind) {
  const [fasts, weights, water, meals, settings] = await Promise.all(
    ['fasts', 'weights', 'water', 'meals'].map((s) => db.all(s)).concat(db.getSettings()));
  const data = { fasts, weights, water, meals };
  const now = Date.now();
  const rd = reportData(data, settings, reportStart(months, data, now), now);
  if (!rd.rows.length) { toast('Nothing logged in that period yet.'); return; }
  const stamp = new Date().toISOString().slice(0, 10);
  if (kind === 'csv') {
    const text = reportCSV(rd, settings);
    const name = `funga-health-${stamp}.csv`;
    if (native.isNative()) return native.send({ type: 'shareFile', name, text });
    return saveFile(new File([text], name, { type: 'text/csv' }));
  }
  const html = reportHTML(rd, settings, { name: account()?.name ?? '' });
  if (native.isNative()) return native.send({ type: 'shareFile', name: `funga-health-${stamp}.pdf`, html });
  // Browser: open the summary and bring up Print, where "Save as PDF" (or Share on iPhone) lives.
  const url = URL.createObjectURL(new Blob([html.replace('</body>', '<script>addEventListener("load",()=>setTimeout(print,300))</script></body>')], { type: 'text/html' }));
  const win = window.open(url, '_blank');
  if (!win) await saveFile(new File([html], `funga-health-${stamp}.html`, { type: 'text/html' }));
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function saveFile(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: file.name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = h('a', { href: URL.createObjectURL(file), download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

// Export for your doctor (#13): one row per day (weight, BMI, fasting hours, water, calories) as CSV,
// and a printable summary that becomes a PDF. Pure, metric inside; weights shown in your unit.
import { HOUR, DAY, dayKey, startOfDay } from './time.js';
import { completedFasts, fastProgress } from './stats.js';
import { bmi, bmiBand, waistToHeight } from './body.js';
import { weightOut } from './units.js';
import { isExtra } from './extras.js';

export const REPORT_PERIODS = [
  { months: 3, label: '3 months' },
  { months: 6, label: '6 months' },
  { months: 12, label: '12 months' },
  { months: 0, label: 'Everything' },
];

const round1 = (x) => Math.round(x * 10) / 10;
const iso = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Start of the report: `months` back from today (0 = from the first thing logged). */
export function reportStart(months, data, now = Date.now()) {
  if (months) { const d = new Date(startOfDay(now)); d.setMonth(d.getMonth() - months); return d.getTime(); }
  const all = [...(data.fasts ?? []).map((f) => f.start), ...(data.weights ?? []).map((w) => w.at), ...(data.water ?? []).map((w) => w.at), ...(data.meals ?? []).map((m) => m.at)];
  return all.length ? startOfDay(Math.min(...all)) : startOfDay(now);
}

/** Everything the CSV and the PDF need for [from, now]. */
export function reportData({ fasts = [], weights = [], water = [], meals = [] }, settings = {}, from, now = Date.now()) {
  const inR = (ts) => ts >= from && ts <= now;
  const days = new Map();
  const day = (ts) => {
    const k = dayKey(ts);
    if (!days.has(k)) days.set(k, { date: iso(ts), ts: startOfDay(ts), kg: null, fastHours: 0, fasts: 0, waterMl: 0, kcal: 0, meals: 0 });
    return days.get(k);
  };
  const ws = weights.filter((w) => inR(w.at)).sort((a, b) => a.at - b.at);
  for (const w of ws) day(w.at).kg = w.kg; // the last weigh-in of the day
  const fs = completedFasts(fasts).filter((f) => inR(f.end)).sort((a, b) => a.end - b.end);
  for (const f of fs) { const d = day(f.end); d.fastHours += (f.end - f.start) / HOUR; d.fasts++; }
  for (const w of water) if (inR(w.at) && !isExtra(w)) day(w.at).waterMl += Number(w.ml) || 0;
  for (const m of meals) if (inR(m.at)) { const d = day(m.at); d.kcal += Number(m.kcal) || 0; d.meals++; }
  const rows = [...days.values()].sort((a, b) => a.ts - b.ts)
    .map((d) => ({ ...d, fastHours: round1(d.fastHours), bmi: d.kg != null ? bmi(d.kg, settings.heightCm) : null }));

  const first = ws[0], last = ws[ws.length - 1];
  const hours = fs.map((f) => (f.end - f.start) / HOUR);
  const loggedFoodDays = rows.filter((r) => r.meals).length;
  const waterDays = rows.filter((r) => r.waterMl).length;
  const lastBmi = last ? bmi(last.kg, settings.heightCm) : null;
  return {
    from, to: now, rows,
    weighIns: ws,
    fastsList: fs.map((f) => ({ start: f.start, end: f.end, hours: round1((f.end - f.start) / HOUR), goal: f.goalHours, reached: fastProgress(f).reached })),
    summary: {
      days: Math.max(1, Math.round((startOfDay(now) - startOfDay(from)) / DAY) + 1),
      firstKg: first?.kg ?? null, lastKg: last?.kg ?? null, changeKg: first && last ? last.kg - first.kg : null,
      bmi: lastBmi, bmiBand: bmiBand(lastBmi, settings.bmiAdjusted)?.label ?? null,
      whtr: settings.waistCm ? waistToHeight(settings.waistCm, settings.heightCm) : null,
      fasts: fs.length, avgHours: hours.length ? round1(hours.reduce((a, b) => a + b, 0) / hours.length) : 0,
      longestHours: hours.length ? round1(Math.max(...hours)) : 0,
      over24: hours.filter((x) => x >= 24).length,
      avgKcal: loggedFoodDays ? Math.round(rows.reduce((s, r) => s + r.kcal, 0) / loggedFoodDays) : null,
      avgWaterMl: waterDays ? Math.round(rows.reduce((s, r) => s + r.waterMl, 0) / waterDays) : null,
    },
  };
}

/** One row per day, for a spreadsheet. */
export function reportCSV(rd, settings = {}) {
  const unit = settings.weightUnit === 'lb' ? 'lb' : 'kg';
  const head = ['date', `weight_${unit}`, 'bmi', 'fasts_ended', 'fasting_hours', 'water_ml', 'calories_kcal', 'meals_logged'];
  const lines = rd.rows.map((r) => [r.date, r.kg != null ? weightOut(r.kg, unit) : '', r.bmi ?? '', r.fasts || '', r.fasts ? r.fastHours : '',
    r.waterMl || '', r.meals ? Math.round(r.kcal) : '', r.meals || ''].join(','));
  return [head.join(','), ...lines].join('\n') + '\n';
}

/** A self-contained HTML page (plain tables, inline styles) that prints well and turns into a PDF. */
export function reportHTML(rd, settings = {}, { name = '' } = {}) {
  const unit = settings.weightUnit === 'lb' ? 'lb' : 'kg';
  const s = rd.summary;
  const w = (kg) => (kg == null ? '–' : `${weightOut(kg, unit).toFixed(1)} ${unit}`);
  const date = (ts) => new Date(ts).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
  const time = (ts) => new Date(ts).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const row = (k, v) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`;
  const sign = (kg) => (kg == null ? '–' : `${kg > 0 ? '+' : ''}${weightOut(kg, unit).toFixed(1)} ${unit}`);
  const weighRows = rd.weighIns.slice(-60).map((x) => `<tr><td>${esc(date(x.at))}</td><td>${esc(w(x.kg))}</td><td>${esc(bmi(x.kg, settings.heightCm)?.toFixed(1) ?? '–')}</td></tr>`).join('');
  const fastRows = rd.fastsList.slice(-60).reverse().map((f) => `<tr><td>${esc(time(f.start))}</td><td>${esc(time(f.end))}</td><td>${f.hours}h</td><td>${f.goal}h${f.reached ? ' ✓' : ''}</td></tr>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Funga health summary</title>
<style>
body{font-family:-apple-system,Helvetica,Arial,sans-serif;color:#111;margin:28px;font-size:12px}
h1{font-size:20px;margin:0 0 2px}h2{font-size:14px;margin:22px 0 6px;border-bottom:1px solid #ccc;padding-bottom:3px}
.sub{color:#555;margin:0 0 12px}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:4px 6px;border-bottom:1px solid #e5e5e5}
.kv th{width:45%;font-weight:600;color:#333}.list th{background:#f3f5f5;font-weight:600}.note{color:#666;font-size:10px;margin-top:20px}
</style></head><body>
<h1>Fasting and weight summary</h1>
<p class="sub">${name ? `${esc(name)} · ` : ''}${esc(date(rd.from))} to ${esc(date(rd.to))} (${s.days} days) · from the Funga app</p>
<h2>Body</h2><table class="kv">
${row('Height', settings.heightCm ? `${settings.heightCm} cm` : 'Not set')}
${row('Weight at start', w(s.firstKg))}${row('Weight now', w(s.lastKg))}${row('Change', sign(s.changeKg))}
${row('BMI now', s.bmi != null ? `${s.bmi}${s.bmiBand ? ` (${s.bmiBand}${settings.bmiAdjusted ? ', adjusted cut-offs' : ''})` : ''}` : '–')}
${s.whtr != null ? row('Waist-to-height ratio', s.whtr) : ''}
${row('Weigh-ins', rd.weighIns.length)}
</table>
<h2>Fasting</h2><table class="kv">
${row('Fasts finished', s.fasts)}${row('Average length', s.fasts ? `${s.avgHours} hours` : '–')}
${row('Longest', s.fasts ? `${s.longestHours} hours` : '–')}${row('Fasts of 24 hours or more', s.over24)}
</table>
<h2>Food and water (days logged)</h2><table class="kv">
${row('Average calories', s.avgKcal != null ? `${s.avgKcal.toLocaleString()} kcal a day` : 'Not logged')}
${row('Average water', s.avgWaterMl != null ? `${(s.avgWaterMl / 1000).toFixed(1)} L a day` : 'Not logged')}
</table>
${weighRows ? `<h2>Weigh-ins${rd.weighIns.length > 60 ? ' (last 60)' : ''}</h2><table class="list"><tr><th>Date</th><th>Weight</th><th>BMI</th></tr>${weighRows}</table>` : ''}
${fastRows ? `<h2>Fasts${rd.fastsList.length > 60 ? ' (last 60)' : ''}</h2><table class="list"><tr><th>Started</th><th>Ended</th><th>Length</th><th>Goal</th></tr>${fastRows}</table>` : ''}
<p class="note">Logged by the person in the Funga app, not measured by a clinic. Calories are estimates. BMI uses WHO bands${settings.bmiAdjusted ? ' with NICE’s lower cut-offs (23 / 27.5)' : ''}.</p>
</body></html>`;
}

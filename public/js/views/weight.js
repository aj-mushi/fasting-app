import * as db from '../db.js';
import { h, svg, sheet, field, toast, confirmSheet } from '../ui.js';
import { weightSummary } from '../lib/stats.js';
import { weightOut, weightIn, formatWeight } from '../lib/units.js';
import { formatWhen, toLocalInput, fromLocalInput, DAY } from '../lib/time.js';
import { viaHealth } from '../lib/health.js';

export const title = 'Weight';

export async function render(root) {
  const [weights, settings] = await Promise.all([db.all('weights'), db.getSettings()]);
  const unit = settings.weightUnit;
  const s = weightSummary(weights);

  const input = h('input', {
    type: 'number', inputmode: 'decimal', step: '0.1', min: '20', max: '700',
    placeholder: s ? String(weightOut(s.latest.kg, unit)) : unit === 'kg' ? '80.0' : '176.0',
    'aria-label': `Weight in ${unit}`,
  });
  const save = async () => {
    const v = Number(input.value);
    if (!(v > 0)) { toast(`Enter your weight in ${unit}.`); return; }
    await db.put('weights', { at: Date.now(), kg: weightIn(v, unit), note: '' });
    toast(`Logged ${v} ${unit}.`);
  };

  root.append(
    h('form', { class: 'card log-form', onsubmit: (e) => { e.preventDefault(); save(); } },
      h('div', { class: 'big-input' }, input, h('span', { class: 'unit' }, unit)),
      h('button', { class: 'btn primary', type: 'submit' }, 'Log weight')),
  );

  if (!s) {
    root.append(h('p', { class: 'empty' }, 'Log your first weigh-in to start tracking your progress.'));
    return;
  }

  const goal = settings.goalWeightKg;
  root.append(
    h('div', { class: 'stats-row' },
      stat('Current', formatWeight(s.latest.kg, unit)),
      stat('Total change', formatWeight(s.change, unit, { signed: true }), trendClass(s.change)),
      goal
        ? stat('To goal', formatWeight(Math.abs(s.latest.kg - goal), unit))
        : stat('Last 7 days', formatWeight(s.change7, unit, { signed: true }), trendClass(s.change7))),
    ...(s.sorted.length > 1 ? [h('div', { class: 'card chart-card' }, chart(s.sorted, unit, goal))] : []), // append() would print "false"
    h('h3', { class: 'section-title' }, 'History'),
    h('ul', { class: 'list' }, [...s.sorted].reverse().slice(0, 60).map((w, i, arr) => {
      const prev = arr[i + 1];
      const diff = prev ? w.kg - prev.kg : 0;
      return h('li', { class: 'row', onclick: () => editWeight(w, unit) },
        h('div', { class: 'grow' }, h('strong', {}, formatWeight(w.kg, unit)), h('div', { class: 'muted small' }, formatWhen(w.at) + viaHealth(w))),
        prev && h('span', { class: `small ${trendClass(diff)}` }, formatWeight(diff, unit, { signed: true })));
    })),
  );
}

const trendClass = (d) => (d < -0.05 ? 'down' : d > 0.05 ? 'up' : 'muted');
const stat = (k, v, cls = '') => h('div', { class: 'stat' }, h('strong', { class: cls }, v), h('span', {}, k));

/** Line chart of the last 90 days. The full dashboard comes in step 3. */
function chart(sorted, unit, goalKg) {
  const W = 340, H = 150, P = 10;
  const from = Math.max(sorted[0].at, sorted[sorted.length - 1].at - 90 * DAY);
  const pts = sorted.filter((w) => w.at >= from);
  const shown = pts.length > 1 ? pts : sorted.slice(-2);
  const vals = shown.map((w) => w.kg).concat(goalKg ?? []);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 1) { lo -= 0.5; hi += 0.5; }
  const t0 = shown[0].at, t1 = shown[shown.length - 1].at || t0 + 1;
  const x = (t) => P + ((t - t0) / (t1 - t0 || 1)) * (W - 2 * P);
  const y = (kg) => P + (1 - (kg - lo) / (hi - lo)) * (H - 2 * P);
  const d = shown.map((w, i) => `${i ? 'L' : 'M'}${x(w.at).toFixed(1)},${y(w.kg).toFixed(1)}`).join(' ');
  return h('div', {},
    h('div', { class: 'chart-head' }, h('span', { class: 'muted small' }, 'Last 90 days'),
      h('span', { class: 'muted small' }, `${weightOut(lo, unit)}–${weightOut(hi, unit)} ${unit}`)),
    svg('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none' },
      goalKg && svg('line', { class: 'goal-line', x1: P, x2: W - P, y1: y(goalKg), y2: y(goalKg) }),
      svg('path', { class: 'line', d }),
      shown.map((w) => svg('circle', { class: 'pt', cx: x(w.at), cy: y(w.kg), r: 3 }))));
}

function editWeight(w, unit) {
  const value = h('input', { type: 'number', inputmode: 'decimal', step: '0.1', value: String(weightOut(w.kg, unit)) });
  const at = h('input', { type: 'datetime-local', value: toLocalInput(w.at) });
  sheet('Edit weigh-in', h('div', { class: 'stack' }, field(`Weight (${unit})`, value), field('Date and time', at)), [
    {
      label: 'Delete', kind: 'danger',
      onClick: async () => { if (await confirmSheet('Delete this weigh-in?', 'This cannot be undone.')) await db.remove('weights', w.id); },
    },
    {
      label: 'Save', kind: 'primary',
      onClick: () => {
        const v = Number(value.value), ts = fromLocalInput(at.value);
        if (!(v > 0) || !Number.isFinite(ts)) { toast('Check the weight and date.'); return false; }
        return db.put('weights', { ...w, kg: weightIn(v, unit), at: ts });
      },
    },
  ]);
}

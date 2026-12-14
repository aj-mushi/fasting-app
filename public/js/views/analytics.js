import * as db from '../db.js';
import { h, svg } from '../ui.js';
import { fastStreak } from '../lib/stats.js';
import {
  PERIODS, periodRange, comparable, summary, change, bucketHours, dailyHours, records, bucketWeights, weightChange,
} from '../lib/analytics.js';
import { formatHM, HOUR } from '../lib/time.js';
import { weightOut, formatWeight } from '../lib/units.js';

export const title = 'Analytics';

// Kept between visits so coming back shows the same period.
const state = { kind: 'month', offset: 0 };
const LABELS = { week: 'Week', month: 'Month', quarter: 'Quarter', year: 'Year' };

export async function render(root) {
  const [fasts, weights, settings] = await Promise.all([db.all('fasts'), db.all('weights'), db.getSettings()]);
  const draw = () => {
    root.replaceChildren(...build(fasts, weights, settings, () => draw()));
  };
  draw();
}

function build(fasts, weights, settings, redraw) {
  const now = Date.now();
  const r = periodRange(state.kind, state.offset, now);
  const prev = comparable(r.prevRange(), r, now);
  const s = summary(fasts, r, now);
  const p = summary(fasts, prev, now);
  const goal = settings.fastGoalHours;
  const set = (patch) => { Object.assign(state, patch); redraw(); };

  return [
    h('div', { class: 'seg wide' }, PERIODS.map((k) =>
      h('button', { class: state.kind === k ? 'on' : '', onclick: () => set({ kind: k, offset: 0 }) }, LABELS[k]))),
    h('div', { class: 'period-nav' },
      h('button', { class: 'icon-btn big-arrow', 'aria-label': 'Previous', onclick: () => set({ offset: state.offset + 1 }) }, '‹'),
      h('strong', {}, r.label),
      h('button', { class: 'icon-btn big-arrow', 'aria-label': 'Next', disabled: state.offset === 0, onclick: () => set({ offset: state.offset - 1 }) }, '›')),

    h('div', { class: 'grid-2' },
      card('Fasts', String(s.count), change(s.count, p.count)),
      card('Hours fasted', fmtH(s.totalHours), change(s.totalHours, p.totalHours)),
      card('Average fast', s.count ? formatHM(s.avgHours * HOUR) : '–', change(s.avgHours, p.avgHours)),
      card('Goal reached', s.count ? `${Math.round(s.goalRate * 100)}%` : '–', change(s.goalRate, p.goalRate)),
      card('Longest fast', s.longestHours ? formatHM(s.longestHours * HOUR) : '–', change(s.longestHours, p.longestHours)),
      card('Days fasted', `${dailyHours(fasts, r, now).filter((d) => d.hours > 0).length} / ${s.days}`, null)),
    h('p', { class: 'muted tiny center' }, `Compared with ${prev.label}`),

    section(state.kind === 'week' ? 'Hours fasted per day' : `Average hours fasted per day, by ${state.kind === 'year' ? 'month' : 'week'}`,
      hoursChart(bucketHours(fasts, r, now), goal),
      `Line: your ${goal}h goal`),
    section('Fasting calendar', heatmap(dailyHours(fasts, r, now), goal, r)),
    section('Weight and fasting', weightChart(bucketHours(fasts, r, now), bucketWeights(weights, r), settings.weightUnit),
      weightNote(weightChange(weights, r), settings.weightUnit)),
    section('Streaks and records', recordsList(fasts, now)),
  ];
}

const fmtH = (hrs) => (hrs >= 100 ? `${Math.round(hrs)}h` : `${Math.round(hrs * 10) / 10}h`);

function card(label, value, delta) {
  const pct = delta == null ? null : Math.round(delta * 100);
  return h('div', { class: 'stat' },
    h('strong', {}, value),
    h('span', {}, label),
    pct == null ? null : h('span', { class: `delta ${pct > 0 ? 'good' : pct < 0 ? 'bad' : ''}` },
      `${pct > 0 ? '▲' : pct < 0 ? '▼' : '='} ${Math.abs(pct)}%`));
}

const section = (heading, body, foot) =>
  h('div', { class: 'card' },
    h('div', { class: 'chart-head' }, h('span', { class: 'small strong' }, heading)),
    body,
    foot ? h('p', { class: 'muted tiny chart-foot' }, foot) : null);

/** Bars of average hours per day, with the goal as a dashed line. */
function hoursChart(buckets, goal) {
  const W = 340, H = 150, top = 8, bottom = 18;
  const max = Math.max(goal + 2, ...buckets.map((b) => b.value ?? 0));
  const y = (v) => top + (1 - v / max) * (H - top - bottom);
  const bw = (W - 8) / buckets.length;
  return svg('svg', { class: 'chart bars-svg', viewBox: `0 0 ${W} ${H}` },
    buckets.map((b, i) => {
      const x = 4 + i * bw + bw * 0.15;
      const v = b.value ?? 0;
      return [
        svg('rect', { class: `hbar ${b.value == null ? 'future' : v >= goal ? 'hit' : 'miss'}`, x, width: bw * 0.7, y: y(v), height: Math.max(1.5, y(0) - y(v)), rx: 3 }),
        svg('text', { class: 'axis', x: x + bw * 0.35, y: H - 4, 'text-anchor': 'middle' }, b.label),
        b.value ? svg('text', { class: 'val', x: x + bw * 0.35, y: y(v) - 3, 'text-anchor': 'middle' }, buckets.length <= 13 ? String(Math.round(v)) : '') : null,
      ];
    }),
    svg('line', { class: 'goal-line', x1: 0, x2: W, y1: y(goal), y2: y(goal) }));
}

/** One square per day, darker for longer fasts. Calendar grid for a week or month, GitHub-style for longer. */
function heatmap(days, goal, r) {
  const level = (d) => (d.future ? 'future' : d.hours <= 0 ? 'l0' : d.hours < goal * 0.75 ? 'l1' : d.hours < goal ? 'l2' : d.hours < goal + 4 ? 'l3' : 'l4');
  const lead = (new Date(r.start).getDay() + 6) % 7; // Monday first
  const title = (d) => `${new Date(d.day).toLocaleDateString([], { month: 'short', day: 'numeric' })}: ${d.hours ? formatHM(d.hours * HOUR) : 'no fast'}`;
  const legend = h('div', { class: 'heat-legend muted tiny' }, 'Less',
    ['l0', 'l1', 'l2', 'l3', 'l4'].map((l) => h('span', { class: `cell ${l}` })), 'More');

  if (days.length <= 31) {
    const heads = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => h('span', { class: 'muted tiny center' }, d));
    return h('div', {},
      h('div', { class: 'cal' }, heads,
        Array.from({ length: lead }, () => h('span', {})),
        days.map((d) => h('span', { class: `cell ${level(d)}`, title: title(d) },
          h('span', { class: 'tiny' }, new Date(d.day).getDate())))),
      legend);
  }
  // GitHub style: one column per week (Monday on top), drawn as SVG so it scales cleanly.
  const cells = [...Array.from({ length: lead }, () => null), ...days];
  const cols = Math.ceil(cells.length / 7);
  const W = 340, size = W / cols, gap = Math.min(3, size * 0.15);
  return h('div', {},
    svg('svg', { class: 'gh', viewBox: `0 0 ${W} ${size * 7}` },
      cells.map((d, i) => d && svg('rect', {
        class: `cell ${level(d)}`, x: Math.floor(i / 7) * size, y: (i % 7) * size,
        width: size - gap, height: size - gap, rx: Math.min(3, size * 0.2),
      }, svg('title', {}, title(d))))),
    legend);
}
/** Fasting bars with the weight line drawn over them. */
function weightChart(buckets, kgs, unit) {
  const known = kgs.filter((v) => v != null);
  if (!known.length) return h('p', { class: 'empty small' }, 'Log your weight to see it next to your fasting.');
  const W = 340, H = 150, top = 12, bottom = 18;
  const maxH = Math.max(1, ...buckets.map((b) => b.value ?? 0));
  let lo = Math.min(...known), hi = Math.max(...known);
  if (hi - lo < 1) { lo -= 0.5; hi += 0.5; }
  const bw = (W - 8) / buckets.length;
  const cx = (i) => 4 + i * bw + bw / 2;
  const yb = (v) => top + (1 - v / maxH) * (H - top - bottom);
  const yw = (kg) => top + (1 - (kg - lo) / (hi - lo)) * (H - top - bottom);
  const pts = kgs.map((kg, i) => (kg == null ? null : [cx(i), yw(kg)])).filter(Boolean);
  return h('div', {},
    svg('svg', { class: 'chart bars-svg', viewBox: `0 0 ${W} ${H}` },
      buckets.map((b, i) => [
        svg('rect', { class: 'hbar faint', x: cx(i) - bw * 0.35, width: bw * 0.7, y: yb(b.value ?? 0), height: Math.max(0, yb(0) - yb(b.value ?? 0)), rx: 3 }),
        svg('text', { class: 'axis', x: cx(i), y: H - 4, 'text-anchor': 'middle' }, b.label),
      ]),
      pts.length > 1 ? svg('path', { class: 'wline', d: pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ') }) : null,
      pts.map(([x, y]) => svg('circle', { class: 'wpt', cx: x, cy: y, r: 3.5 }))),
    h('div', { class: 'legend-row muted tiny' },
      h('span', {}, h('i', { class: 'key bar' }), 'Avg hours fasted per day'),
      h('span', {}, h('i', { class: 'key line' }), `Weight (${weightOut(lo, unit)}–${weightOut(hi, unit)} ${unit})`)));
}

function weightNote(diffKg, unit) {
  if (diffKg == null) return null;
  return `Weight change this period: ${formatWeight(diffKg, unit, { signed: true })}`;
}

function recordsList(fasts, now) {
  const rec = records(fasts);
  const streak = fastStreak(fasts, now);
  const d = (ts, opts) => new Date(ts).toLocaleDateString([], opts);
  const row = (k, v, sub) => h('li', { class: 'row' },
    h('div', { class: 'grow' }, h('span', {}, k), sub ? h('div', { class: 'muted tiny' }, sub) : null), h('strong', {}, v));
  return h('ul', { class: 'list flat' },
    row('Current streak', `${streak} day${streak === 1 ? '' : 's'}`, 'Days in a row with a fast that reached its goal'),
    row('Best streak', `${rec.bestStreak} day${rec.bestStreak === 1 ? '' : 's'}`),
    row('Longest fast', rec.longest ? formatHM(rec.longest.hours * HOUR) : '–', rec.longest && d(rec.longest.at, { month: 'short', day: 'numeric', year: 'numeric' })),
    row('Best week', rec.bestWeek ? fmtH(rec.bestWeek.hours) : '–', rec.bestWeek && `Week of ${d(rec.bestWeek.start, { month: 'short', day: 'numeric', year: 'numeric' })}`),
    row('Most fasts in a month', rec.bestMonth ? String(rec.bestMonth.count) : '–', rec.bestMonth && d(rec.bestMonth.start, { month: 'long', year: 'numeric' })));
}

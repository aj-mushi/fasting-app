import * as db from '../db.js';
import { h, svg } from '../ui.js';
import { fastStreak } from '../lib/stats.js';
import {
  PERIODS, periodRange, comparable, summary, change, bucketHours, dailyHours, records, bucketWeights, weightChange,
  daySegments, typicalTimes, goalTrend, lengthDistribution, bucketCalories, waterDays,
} from '../lib/analytics.js';
import { formatHM, HOUR } from '../lib/time.js';
import { weightOut, formatWeight } from '../lib/units.js';
import { activitySummary, bucketSteps } from '../lib/health.js';

export const title = 'Analytics';

// Kept between visits so coming back shows the same period.
const state = { kind: 'month', offset: 0 };
const LABELS = { week: 'Week', month: 'Month', quarter: 'Quarter', year: 'Year' };

export async function render(root) {
  const [fasts, weights, meals, water, settings] = await Promise.all(
    ['fasts', 'weights', 'meals', 'water'].map((s) => db.all(s)).concat(db.getSettings()));
  const draw = () => {
    root.replaceChildren(...build({ fasts, weights, meals, water }, settings, () => draw()));
  };
  draw();
}

function build({ fasts, weights, meals, water }, settings, redraw) {
  sectionCount = 0;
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
    h('h3', { class: 'section-title' }, 'Details'),

    section(state.kind === 'week' ? 'Hours fasted per day' : `Average hours fasted per day, by ${state.kind === 'year' ? 'month' : 'week'}`,
      hoursChart(bucketHours(fasts, r, now), goal),
      `Line: your ${goal}h goal`),
    state.kind !== 'week' && section(`Goal reached, by ${state.kind === 'year' ? 'month' : 'week'}`,
      trendChart(goalTrend(fasts, r)), 'Share of fasts that reached their goal'),
    section('Fasting calendar', heatmap(dailyHours(fasts, r, now), goal, r)),
    section('When you fast', timeline(daySegments(fasts, r, now), typicalTimes(fasts, r))),
    section('Fast lengths', lengthChart(lengthDistribution(fasts, r), goal), 'Number of fasts in each length band'),
    section('Weight and fasting', weightChart(bucketHours(fasts, r, now), bucketWeights(weights, r), settings.weightUnit),
      weightNote(weightChange(weights, r), settings.weightUnit)),
    section('Calories, water and fasting', caloriesChart(bucketCalories(meals, r), bucketHours(fasts, r, now), settings.calorieGoalKcal),
      waterNote(waterDays(water, r, settings.waterGoalMl, now))),
    activitySection(settings.healthActivity, r, bucketHours(fasts, r, now)),
    section('Streaks and records', recordsList(fasts, now)),
  ].filter(Boolean);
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

// The first chart is open; the rest fold away so the overview fits on one screen.
// Which ones you opened is kept between visits.
const opened = new Set(['first']);
let sectionCount = 0;
function section(heading, body, foot) {
  const key = sectionCount++ === 0 ? 'first' : heading.split(',')[0];
  const el = h('details', { class: 'card fold', open: opened.has(key) },
    h('summary', { class: 'chart-head' }, h('span', { class: 'small strong' }, heading), h('span', { class: 'fold-ico', html: CHEVRON })),
    body,
    foot ? h('p', { class: 'muted tiny chart-foot' }, foot) : null);
  el.addEventListener('toggle', () => (el.open ? opened.add(key) : opened.delete(key)));
  return el;
}
const CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>';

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

// ---------- Goal trend, timeline, lengths, calories ----------

const clock = (min) => new Date(2000, 0, 1, Math.floor(min / 60), min % 60).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** Line of the goal hit rate (0-100%) per bucket; gaps where no fast ended. */
function trendChart(buckets) {
  if (!buckets.some((b) => b.value != null)) return h('p', { class: 'empty small' }, 'No finished fasts in this period yet.');
  const W = 340, H = 130, top = 14, bottom = 18, left = 26;
  const bw = (W - left) / buckets.length;
  const cx = (i) => left + i * bw + bw / 2;
  const y = (v) => top + (1 - v) * (H - top - bottom);
  const pts = buckets.map((b, i) => (b.value == null ? null : [cx(i), y(b.value), b.value]));
  const path = pts.reduce((d, p, i) => (p ? `${d}${d && pts[i - 1] ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}` : d), '');
  return svg('svg', { class: 'chart bars-svg', viewBox: `0 0 ${W} ${H}` },
    [0, 0.5, 1].map((v) => [
      svg('line', { class: 'grid', x1: left, x2: W, y1: y(v), y2: y(v) }),
      svg('text', { class: 'axis', x: 0, y: y(v) + 3 }, `${v * 100}%`),
    ]),
    svg('path', { class: 'tline', d: path }),
    pts.map((p) => p && [
      svg('circle', { class: 'tpt', cx: p[0], cy: p[1], r: 3.5 }),
      buckets.length <= 14 ? svg('text', { class: 'val', x: p[0], y: p[1] - 7, 'text-anchor': 'middle' }, `${Math.round(p[2] * 100)}`) : null,
    ]),
    buckets.map((b, i) => svg('text', { class: 'axis', x: cx(i), y: H - 4, 'text-anchor': 'middle' }, b.label)));
}

/** Each day as a row on a 24-hour clock with its fasting time filled in (week and month); typical window otherwise. */
function timeline(days, typical) {
  const W = 340, left = 26, right = 6;
  const x = (hr) => left + (hr / 24) * (W - left - right);
  const ticks = [0, 6, 12, 18, 24];
  const axisLabel = (hr) => (hr === 0 || hr === 24 ? '12a' : hr === 12 ? '12p' : hr < 12 ? `${hr}a` : `${hr - 12}p`);
  const note = typical.start && typical.end
    ? h('p', { class: 'muted tiny chart-foot' },
        `Usually from ${clock(typical.start.minutes)} to ${clock(typical.end.minutes)}. ` +
        `Start times vary by about ${formatHM(typical.start.spread * 60000)}, end times by ${formatHM(typical.end.spread * 60000)}.`)
    : h('p', { class: 'muted tiny chart-foot' }, 'Finish a few fasts to see your usual times.');

  if (days.length > 31) {
    // Too many days for rows: show the typical fasting window on one 24-hour bar.
    if (!typical.start) return note;
    const s = typical.start.minutes / 60, e = typical.end.minutes / 60;
    const spans = s <= e ? [[s, e]] : [[s, 24], [0, e]];
    return h('div', {},
      svg('svg', { class: 'chart', viewBox: `0 0 ${W} 46`, style: 'height:auto' },
        svg('rect', { class: 'track', x: x(0), width: x(24) - x(0), y: 6, height: 18, rx: 6 }),
        spans.map(([a, b]) => svg('rect', { class: 'seg hit', x: x(a), width: x(b) - x(a), y: 6, height: 18, rx: 6 })),
        ticks.map((t) => svg('text', { class: 'axis', x: x(t), y: 40, 'text-anchor': 'middle' }, axisLabel(t)))),
      note);
  }
  const row = days.length > 7 ? 9 : 20, gap = days.length > 7 ? 3 : 6;
  const H = days.length * (row + gap) + 16;
  return h('div', {},
    svg('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, style: 'height:auto' },
      ticks.map((t) => svg('line', { class: 'grid', x1: x(t), x2: x(t), y1: 0, y2: H - 14 })),
      days.map((d, i) => {
        const y = i * (row + gap);
        const date = new Date(d.day);
        return [
          (days.length <= 7 || i % 7 === 0 || date.getDate() === 1) &&
            svg('text', { class: 'axis', x: 0, y: y + row - 1 }, days.length <= 7 ? date.toLocaleDateString([], { weekday: 'short' }) : String(date.getDate())),
          svg('rect', { class: `track ${d.future ? 'future' : ''}`, x: x(0), width: x(24) - x(0), y, height: row, rx: 3 }),
          d.parts.map((p) => svg('rect', { class: `seg ${p.running ? 'running' : p.reached ? 'hit' : 'miss'}`, x: x(p.from), width: Math.max(1, x(p.to) - x(p.from)), y, height: row, rx: 3 })),
        ];
      }),
      ticks.map((t) => svg('text', { class: 'axis', x: x(t), y: H - 2, 'text-anchor': 'middle' }, axisLabel(t)))),
    note);
}

/** Count of fasts per length band; the band containing the goal is highlighted. */
function lengthChart(bins, goal) {
  const max = Math.max(1, ...bins.map((b) => b.count));
  if (!bins.some((b) => b.count)) return h('p', { class: 'empty small' }, 'No finished fasts in this period yet.');
  const W = 340, H = 140, top = 14, bottom = 18;
  const bw = W / bins.length;
  const y = (v) => top + (1 - v / max) * (H - top - bottom);
  return svg('svg', { class: 'chart bars-svg', viewBox: `0 0 ${W} ${H}` },
    bins.map((b, i) => {
      const x = i * bw + bw * 0.15;
      const isGoal = goal >= b.min && goal < b.max;
      return [
        svg('rect', { class: `hbar ${isGoal ? 'hit' : 'miss'}`, x, width: bw * 0.7, y: y(b.count), height: Math.max(1.5, y(0) - y(b.count)), rx: 3 }),
        b.count ? svg('text', { class: 'val', x: x + bw * 0.35, y: y(b.count) - 3, 'text-anchor': 'middle' }, String(b.count)) : null,
        svg('text', { class: 'axis', x: x + bw * 0.35, y: H - 4, 'text-anchor': 'middle' }, b.label),
      ];
    }));
}

/** Average calories per logged day (bars, with the goal line) and fasting hours per day (line). */
function caloriesChart(cal, fastBuckets, goalKcal) {
  if (!cal.some((b) => b.value != null)) return h('p', { class: 'empty small' }, 'Log meals on the Food tab to see calories next to your fasting.');
  const W = 340, H = 150, top = 12, bottom = 18;
  const maxK = Math.max(goalKcal * 1.15, ...cal.map((b) => b.value ?? 0));
  const maxH = Math.max(1, ...fastBuckets.map((b) => b.value ?? 0));
  const bw = (W - 8) / cal.length;
  const cx = (i) => 4 + i * bw + bw / 2;
  const yk = (v) => top + (1 - v / maxK) * (H - top - bottom);
  const yh = (v) => top + (1 - v / maxH) * (H - top - bottom);
  const pts = fastBuckets.map((b, i) => (b.value == null ? null : [cx(i), yh(b.value)])).filter(Boolean);
  return h('div', {},
    svg('svg', { class: 'chart bars-svg', viewBox: `0 0 ${W} ${H}` },
      cal.map((b, i) => [
        b.value != null && svg('rect', { class: `kbar ${b.value > goalKcal ? 'over' : ''}`, x: cx(i) - bw * 0.35, width: bw * 0.7, y: yk(b.value), height: yk(0) - yk(b.value), rx: 3 }),
        svg('text', { class: 'axis', x: cx(i), y: H - 4, 'text-anchor': 'middle' }, b.label),
      ]),
      svg('line', { class: 'goal-line kcal', x1: 0, x2: W, y1: yk(goalKcal), y2: yk(goalKcal) }),
      pts.length > 1 ? svg('path', { class: 'tline', d: pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ') }) : null,
      pts.map(([x, y]) => svg('circle', { class: 'tpt', cx: x, cy: y, r: 3 }))),
    h('div', { class: 'legend-row muted tiny' },
      h('span', {}, h('i', { class: 'key kcal' }), 'Avg calories per logged day'),
      h('span', {}, h('i', { class: 'key kcal-goal' }), `${goalKcal.toLocaleString()} kcal goal`),
      h('span', {}, h('i', { class: 'key fast' }), 'Avg hours fasted per day')));
}

function waterNote({ met, logged }) {
  if (!logged) return 'No water logged in this period.';
  return `Water goal met on ${met} of the ${logged} day${logged === 1 ? '' : 's'} you logged water.`;
}

/** Steps and workouts from Apple Health (iPhone app), with fasting as a line. Hidden without data. */
function activitySection(activity, r, fastBuckets) {
  const a = activitySummary(activity, r);
  if (!a.avgSteps && !a.workouts) return null;
  const steps = bucketSteps(activity, r);
  const W = 340, H = 150, top = 12, bottom = 18;
  const maxS = Math.max(1, ...steps.map((b) => b.value ?? 0));
  const maxH = Math.max(1, ...fastBuckets.map((b) => b.value ?? 0));
  const bw = (W - 8) / steps.length;
  const cx = (i) => 4 + i * bw + bw / 2;
  const ys = (v) => top + (1 - v / maxS) * (H - top - bottom);
  const yh = (v) => top + (1 - v / maxH) * (H - top - bottom);
  const pts = fastBuckets.map((b, i) => (b.value == null ? null : [cx(i), yh(b.value)])).filter(Boolean);
  const foot = [
    a.avgSteps && `${a.avgSteps.toLocaleString()} steps a day on average`,
    a.workouts && `${a.workouts} workout${a.workouts === 1 ? '' : 's'} (${formatHM(a.workoutMin * 60_000)})`,
    a.activeKcal && `${a.activeKcal.toLocaleString()} active kcal`,
  ].filter(Boolean).join(' · ');
  return section('Activity and fasting',
    h('div', {},
      svg('svg', { class: 'chart bars-svg', viewBox: `0 0 ${W} ${H}` },
        steps.map((b, i) => [
          b.value != null && svg('rect', { class: 'hbar faint', x: cx(i) - bw * 0.35, width: bw * 0.7, y: ys(b.value), height: ys(0) - ys(b.value), rx: 3 }),
          svg('text', { class: 'axis', x: cx(i), y: H - 4, 'text-anchor': 'middle' }, b.label),
        ]),
        pts.length > 1 ? svg('path', { class: 'tline', d: pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ') }) : null,
        pts.map(([x, y]) => svg('circle', { class: 'tpt', cx: x, cy: y, r: 3 }))),
      h('div', { class: 'legend-row muted tiny' },
        h('span', {}, h('i', { class: 'key bar' }), 'Avg steps per day (Apple Health)'),
        h('span', {}, h('i', { class: 'key fast' }), 'Avg hours fasted per day'))),
    foot);
}

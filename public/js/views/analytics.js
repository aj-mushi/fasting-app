import * as db from '../db.js';
import { h, svg, glideSeg, icon, sheet, field, toast } from '../ui.js';
import { dayKey } from '../lib/time.js';
import * as native from '../native.js';
import { fastStreak } from '../lib/stats.js';
import {
  PERIODS, periodRange, comparable, summary, change, bucketHours, dailyHours, records, bucketWeights, weightChange,
  daySegments, typicalTimes, goalTrend, lengthDistribution, bucketCalories, waterDays,
  customRange, completeness, emptyDays, sampleHistory,
} from '../lib/analytics.js';
import { formatHM, HOUR } from '../lib/time.js';
import { bucketMood, moodVsFasting, startVsEnd } from '../lib/mood.js';
import { weightOut, formatWeight } from '../lib/units.js';
import { activitySummary, bucketSteps } from '../lib/health.js';
import { activityData, sample, METRICS, activityTotals, bucketMetric, workoutBreakdown, formatMetric } from '../lib/activity.js';
import { buildFacts, enoughData, quickTakeaways, chartHelp, SAMPLE_INSIGHT } from '../lib/insights.js';
import { aiState, getInsight, cached } from '../insights.js';
import { shareButton } from './share.js';
import { reviewCard } from './review.js';

export const title = 'Analytics';

// Kept between visits so coming back shows the same period.
const state = { kind: 'month', offset: 0, metric: 'steps', range: null };
const LABELS = { week: 'Week', month: 'Month', quarter: 'Quarter', year: 'Year', custom: 'Custom' };
// The fixed period whose wording fits the range on screen (a custom range borrows one).
let viewKind = 'month';
// "See sample charts" when there is nothing logged yet. Never saved.
const sampleCharts = { on: false };

export async function render(root) {
  // Notifications and links can open a period: #/analytics?period=week&offset=1
  const q = new URLSearchParams(location.hash.split('?')[1] ?? '');
  if (PERIODS.includes(q.get('period'))) Object.assign(state, { kind: q.get('period'), offset: Math.max(0, Number(q.get('offset')) || 0) });
  const [realFasts, weights0, meals0, water0, moods0, settings] = await Promise.all(
    ['fasts', 'weights', 'meals', 'water', 'moods'].map((s) => db.all(s)).concat(db.getSettings()));
  const empty = !realFasts.length && !meals0.length && !weights0.length;
  const sampled = empty && sampleCharts.on ? sampleHistory() : null;
  const data = sampled ?? { fasts: realFasts, weights: weights0, meals: meals0, water: water0, moods: moods0 };
  // The period switcher stays put between redraws so its highlight can slide to the new choice.
  const body = h('div', { class: 'stack' });
  const draw = () => body.replaceChildren(...build(data, settings, draw));
  const pickRange = () => rangeSheet((range) => {
    Object.assign(state, { kind: 'custom', offset: 0, range });
    periods.setValue('custom'); draw();
  });
  const periods = glideSeg({
    options: [...PERIODS, 'custom'].map((k) => ({ label: LABELS[k], value: k })),
    value: state.kind,
    onPick: (k) => {
      if (k === 'custom') { pickRange(); return; }
      Object.assign(state, { kind: k, offset: 0 }); periods.setValue(k); draw();
    },
    haptic: () => native.send({ type: 'haptic' }),
  });
  state.pickRange = pickRange;
  root.append(...[
    empty ? emptyState(sampled, () => { sampleCharts.on = !sampleCharts.on; dispatchEvent(new HashChangeEvent('hashchange')); }) : null,
    periods, body,
  ].filter(Boolean));
  attachTips(root);
  draw();
}

/** Nothing logged yet: say what Analytics will show, and offer a preview with made-up numbers. */
function emptyState(sampled, toggle) {
  return h('div', { class: `card empty-analytics ${sampled ? 'on' : ''}` },
    h('strong', {}, sampled ? 'Sample charts' : 'Your charts will appear here'),
    h('p', { class: 'muted small' }, sampled
      ? 'These numbers are made up, so you can see what Analytics shows. Your own data replaces them once you log a fast, a meal or a weigh-in.'
      : 'Log a fast, a meal or a weigh-in and your week, month and year fill in here.'),
    h('button', { class: 'btn small', onclick: toggle }, sampled ? 'Hide sample charts' : 'See sample charts'));
}

/** Pick any start and end day. Defaults to the last 30 days. */
function rangeSheet(done) {
  const iso = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const now = Date.now();
  const from = h('input', { type: 'date', value: iso(state.range?.start ?? now - 29 * 86400000), max: iso(now) });
  const to = h('input', { type: 'date', value: iso(state.range?.end ?? now), max: iso(now) });
  const parse = (v) => { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d, 12).getTime(); };
  sheet('Custom range', h('div', { class: 'stack' }, field('From', from), field('To', to)), [
    { label: 'Cancel' },
    {
      label: 'Show', kind: 'primary',
      onClick: () => {
        if (!from.value || !to.value) { toast('Pick both days.'); return false; }
        const a = parse(from.value), b = parse(to.value);
        if ((Math.max(a, b) - Math.min(a, b)) / 86400000 > 3 * 366) { toast('Pick up to 3 years.'); return false; }
        return done({ start: Math.min(a, b), end: Math.max(a, b) });
      },
    },
  ]);
}

/**
 * Tap a bar, a calendar day or a point on any chart to see its exact value in a small bubble.
 * Works on anything with data-tip, or an SVG shape with a <title>.
 */
function attachTips(root) {
  const bubble = h('div', { class: 'chart-tip', role: 'status', hidden: true });
  let shownFor = null;
  const hide = () => { bubble.hidden = true; shownFor?.classList.remove('tipped'); shownFor = null; };
  root.addEventListener('click', (e) => {
    const el = e.target.closest?.('[data-tip], .chart rect, .chart circle, .gh rect, .cal .cell');
    const text = el?.dataset?.tip ?? el?.querySelector?.(':scope > title')?.textContent ?? el?.getAttribute?.('title');
    if (!el || !text || el === shownFor) { hide(); return; }
    hide();
    const card = el.closest('.card') ?? root;
    if (bubble.parentNode !== card) card.append(bubble);
    bubble.textContent = text;
    bubble.hidden = false;
    const cb = card.getBoundingClientRect(), b = el.getBoundingClientRect();
    const left = Math.min(Math.max(b.left + b.width / 2 - cb.left, 70), cb.width - 70);
    bubble.style.left = `${left}px`;
    bubble.style.top = `${b.top - cb.top - 8}px`;
    el.classList.add('tipped');
    shownFor = el;
  });
  root.addEventListener('scroll', hide, { passive: true, capture: true });
}

function build({ fasts, weights, meals, water, moods }, settings, redraw) {
  sectionCount = 0;
  const now = Date.now();
  const r = state.kind === 'custom' && state.range ? customRange(state.range.start, state.range.end, now) : periodRange(state.kind === 'custom' ? 'month' : state.kind, state.offset, now);
  viewKind = r.as ?? r.kind;
  const prev = comparable(r.prevRange(), r, now);
  const s = summary(fasts, r, now);
  const p = summary(fasts, prev, now);
  const goal = settings.fastGoalHours;
  const set = (patch) => { Object.assign(state, patch); redraw(); };
  facts = buildFacts({ fasts, weights, meals, water, moods }, settings, r, prev, activityData(settings, now).activity, now);

  return [
    r.kind === 'custom'
      ? h('div', { class: 'period-nav' },
          h('strong', {}, `${r.label} · ${r.days} days`),
          h('button', { class: 'link small', onclick: () => state.pickRange?.() }, 'Change'))
      : h('div', { class: 'period-nav' },
          h('button', { class: 'icon-btn big-arrow', 'aria-label': 'Previous', onclick: () => set({ offset: state.offset + 1 }) }, '‹'),
          h('strong', {}, r.label),
          h('button', { class: 'icon-btn big-arrow', 'aria-label': 'Next', disabled: state.offset === 0, onclick: () => set({ offset: state.offset - 1 }) }, '›')),

    h('div', { class: 'grid-2' },
      card('Fasts', String(s.count), change(s.count, p.count), p.count ? String(p.count) : null),
      card('Hours fasted', fmtH(s.totalHours), change(s.totalHours, p.totalHours), p.count ? fmtH(p.totalHours) : null),
      card('Average fast', s.count ? formatHM(s.avgHours * HOUR) : '–', change(s.avgHours, p.avgHours), p.count ? formatHM(p.avgHours * HOUR) : '–'),
      card('Goal reached', s.count ? `${Math.round(s.goalRate * 100)}%` : '–', change(s.goalRate, p.goalRate), p.count ? `${Math.round(p.goalRate * 100)}%` : '–'),
      card('Longest fast', s.longestHours ? formatHM(s.longestHours * HOUR) : '–', change(s.longestHours, p.longestHours), p.longestHours ? formatHM(p.longestHours * HOUR) : '–'),
      card('Days fasted', `${dailyHours(fasts, r, now).filter((d) => d.hours > 0).length} / ${s.days}`, null)),
    h('p', { class: 'muted tiny center' }, `Compared with ${prev.label}`),
    completenessCard(completeness({ fasts, meals, water, weights, moods }, r, now)),
    state.kind === 'year' ? reviewCard({ fasts, weights, meals, water, moods }, settings, new Date(r.start).getFullYear(), now) : null,
    insightCard(facts),
    // Your numbers come first; sharing them comes after you've seen them.
    shareButton(),
    h('h3', { class: 'section-title' }, 'Details'),

    section(viewKind === 'week' ? 'Hours fasted per day' : `Average hours fasted per day, by ${viewKind === 'year' ? 'month' : 'week'}`,
      hoursChart(bucketHours(fasts, r, now), goal),
      `Line: your ${goal}h goal`),
    viewKind !== 'week' && section(`Goal reached, by ${viewKind === 'year' ? 'month' : 'week'}`,
      trendChart(goalTrend(fasts, r)), 'Share of fasts that reached their goal'),
    section('Fasting calendar', heatmap(dailyHours(fasts, r, now), goal, r, emptyDays({ fasts, meals, water, weights, moods }, r, now))),
    section('When you fast', timeline(daySegments(fasts, r, now), typicalTimes(fasts, r))),
    section('Fast lengths', lengthChart(lengthDistribution(fasts, r), goal), 'Number of fasts in each length band'),
    section('Weight and fasting', weightChart(bucketHours(fasts, r, now), bucketWeights(weights, r), settings.weightUnit),
      weightNote(weightChange(weights, r), settings.weightUnit)),
    section('Calories, water and fasting', caloriesChart(bucketCalories(meals, r), bucketHours(fasts, r, now), settings.calorieGoalKcal),
      waterNote(waterDays(water, r, settings.waterGoalMl, now))),
    section('Mood, energy and fasting', moodChart(bucketMood(moods, r), bucketHours(fasts, r, now)), moodNote(moods, fasts, r)),
    section('Streaks and records', recordsList(fasts, now)),
    ...activityPart(settings, r, prev, now, redraw),
    activitySection(activityData(settings, now).activity, r, bucketHours(fasts, r, now)),
  ].filter(Boolean);
}

/** How much of the period has logs, overall and for each kind. Gaps are shown, not hidden. */
function completenessCard(c) {
  if (!c.days) return null;
  const pct = Math.round(c.pct * 100);
  return h('details', { class: 'card fold completeness' },
    h('summary', { class: 'chart-head' },
      h('span', { class: 'small strong' }, 'Data completeness'),
      h('span', { class: 'fold-meta' }, h('span', { class: `comp-pct ${pct >= 70 ? 'good' : pct >= 40 ? 'mid' : 'low'}` }, `${pct}%`), h('span', { class: 'fold-ico', html: CHEVRON }))),
    h('div', { class: 'comp-list' }, c.kinds.map((k) =>
      h('div', { class: 'comp-row', 'data-tip': `${k.label}: logged on ${k.done} of ${k.of} ${k.unit}` },
        h('span', { class: 'small' }, k.label),
        h('span', { class: 'comp-bar' }, h('span', { style: `width:${k.of ? Math.round((k.done / k.of) * 100) : 0}%` })),
        h('span', { class: 'muted tiny' }, `${k.done}/${k.of}`)))),
    h('p', { class: 'muted tiny chart-foot' }, 'Days up to today with at least one entry. Weight counts once a week. Charts treat days without logs as gaps, not zeros.'));
}

const fmtH = (hrs) => (hrs >= 100 ? `${Math.round(hrs)}h` : `${Math.round(hrs * 10) / 10}h`);

function card(label, value, delta, before) {
  const pct = delta == null ? null : Math.round(delta * 100);
  return h('div', { class: 'stat' },
    h('strong', {}, value),
    h('span', {}, label),
    h('span', { class: 'stat-compare' },
      pct == null ? null : h('span', { class: `delta ${pct > 0 ? 'good' : pct < 0 ? 'bad' : ''}` },
        `${pct > 0 ? '▲' : pct < 0 ? '▼' : '='} ${Math.abs(pct)}%`),
      before != null && before !== '–' ? h('span', { class: 'muted tiny' }, `vs ${before}`) : null));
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
    foot ? h('p', { class: 'muted tiny chart-foot' }, foot) : null,
    explainPart(heading));
  el.addEventListener('toggle', () => (el.open ? opened.add(key) : opened.delete(key)));
  return el;
}
// ---------- AI insights ----------

let facts = null; // the numbers for the period on screen, sent to the AI
const sampleShown = { on: false };
const sparkle = () => icon('sparkle', 'ai-ico');

/** Headline, points and tip, as the AI (or the example) wrote them. */
function insightBody(result, { example = false } = {}) {
  return [
    h('strong', { class: 'ai-headline' }, result.headline),
    h('ul', { class: 'ai-points' }, result.points.map((p) => h('li', {}, p))),
    result.tip ? h('p', { class: 'ai-tip small' }, h('span', { class: 'strong' }, 'Try this: '), result.tip) : null,
    h('p', { class: 'muted tiny ai-note' }, example
      ? 'Example of what you\'ll see. Not your data.'
      : 'Written by AI from your numbers. Patterns, not medical advice.'),
  ].filter(Boolean);
}

const loadingLines = () => h('div', { class: 'ai-loading', 'aria-label': 'Loading' }, h('i'), h('i'), h('i'));

/** The summary card under the headline numbers: AI when it's set up, quick takeaways otherwise. */
function insightCard(f) {
  const word = LABELS[f.period.kind].toLowerCase();
  const title = h('div', { class: 'ai-title' }, sparkle(), h('span', {}, `Your ${word} in plain words`));
  const box = h('div', { class: 'ai-body' });
  const card = h('section', { class: 'card insight-card' }, title, box);
  if (!enoughData(f)) {
    box.append(h('p', { class: 'muted small' }, `Log a few fasts and weigh-ins this ${word} and you'll get a plain-words read on how it's going here.`));
    return card;
  }
  const request = { kind: 'summary', facts: f };
  const fallback = (why) => {
    const q = quickTakeaways(f);
    box.replaceChildren(...[
      q ? h('strong', { class: 'ai-headline' }, q.headline) : null,
      q ? h('ul', { class: 'ai-points' }, q.points.map((p) => h('li', {}, p))) : null,
      h('p', { class: 'muted tiny ai-note' }, why, ' ',
        h('button', { class: 'link tiny', onclick: () => { sampleShown.on = !sampleShown.on; fallback(why); } },
          sampleShown.on ? 'Hide the example' : 'See an example')),
      sampleShown.on ? h('div', { class: 'ai-example' }, insightBody(SAMPLE_INSIGHT, { example: true })) : null,
    ].filter(Boolean));
  };
  const ask = () => {
    box.replaceChildren(loadingLines());
    getInsight(request)
      .then((res) => box.replaceChildren(...insightBody(res)))
      .catch((err) => {
        if (err.status === 503) { fallback(AI_OFF); return; }
        box.replaceChildren(h('p', { class: 'muted small' }, err.message, ' ', h('button', { class: 'link', onclick: ask }, 'Try again')));
      });
  };
  box.append(loadingLines());
  cached(request).then((hit) => {
    if (hit) { box.replaceChildren(...insightBody(hit)); return; }
    aiState().then((s) => (s === 'ready' ? ask() : fallback(s === 'setup' ? AI_OFF : AI_NO_SERVER)));
  });
  return card;
}
const AI_OFF = 'AI insights switch on once the server has AI turned on (see docs/SERVER.md).';
const AI_NO_SERVER = 'Connect to your server on the You page to get AI insights.';

/** "Explain this" under a chart: how to read it, then (with AI) what it says about this period. */
function explainPart(heading) {
  const help = chartHelp(heading);
  if (!help || !facts) return null;
  const f = facts;
  const out = h('div', { class: 'ai-explain', hidden: true });
  const btn = h('button', { class: 'link tiny explain-btn', onclick: () => {
    out.hidden = !out.hidden;
    btn.replaceChildren(sparkle(), out.hidden ? 'Explain this' : 'Hide explanation');
    if (out.hidden || out.childElementCount) return;
    const ai = h('div', {}, loadingLines());
    out.append(h('p', { class: 'small' }, h('span', { class: 'strong' }, 'How to read it: '), help), ai);
    const request = { kind: 'chart', chart: heading, help, facts: f };
    const show = (res) => ai.replaceChildren(...[
      h('p', { class: 'small ai-headline' }, res.headline),
      h('ul', { class: 'ai-points small' }, res.points.map((p) => h('li', {}, p))),
      res.tip ? h('p', { class: 'ai-tip small' }, h('span', { class: 'strong' }, 'Try this: '), res.tip) : null,
    ].filter(Boolean));
    aiState().then((s) => {
      if (s !== 'ready' || !enoughData(f)) { ai.replaceChildren(); return; }
      getInsight(request).then(show).catch((err) => ai.replaceChildren(
        h('p', { class: 'muted tiny' }, err.status === 503 ? AI_OFF : err.message)));
    });
  } }, sparkle(), 'Explain this');
  return h('div', { class: 'explain-wrap' }, btn, out);
}

const CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>';

/** Bars of average hours per day, with the goal as a dashed line. */
const bucketLabel = (b) => {
  const d = (t, o) => new Date(t).toLocaleDateString([], o);
  if (b.end - b.start <= 26 * HOUR) return d(b.start, { weekday: 'short', month: 'short', day: 'numeric' });
  if (b.end - b.start >= 27 * 24 * HOUR) return d(b.start, { month: 'long' });
  return `${d(b.start, { month: 'short', day: 'numeric' })} – ${d(b.end - 1, { month: 'short', day: 'numeric' })}`;
};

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
        svg('rect', { class: `hbar ${b.value == null ? 'future' : v >= goal ? 'hit' : 'miss'}`, x, width: bw * 0.7, y: y(v), height: Math.max(1.5, y(0) - y(v)), rx: 3, 'data-tip': b.value == null ? 'Not yet' : `${bucketLabel(b)}: ${formatHM(v * HOUR)}` }),
        svg('text', { class: 'axis', x: x + bw * 0.35, y: H - 4, 'text-anchor': 'middle' }, b.label),
        b.value ? svg('text', { class: 'val', x: x + bw * 0.35, y: y(v) - 3, 'text-anchor': 'middle' }, buckets.length <= 13 ? String(Math.round(v)) : '') : null,
      ];
    }),
    svg('line', { class: 'goal-line', x1: 0, x2: W, y1: y(goal), y2: y(goal) }));
}

/** One square per day, darker for longer fasts. Calendar grid for a week or month, GitHub-style for longer. */
function heatmap(days, goal, r, missing = new Set()) {
  const level = (d) => (d.future ? 'future' : d.hours <= 0 && missing.has(dayKey(d.day)) ? 'nodata' : d.hours <= 0 ? 'l0' : d.hours < goal * 0.75 ? 'l1' : d.hours < goal ? 'l2' : d.hours < goal + 4 ? 'l3' : 'l4');
  const lead = (new Date(r.start).getDay() + 6) % 7; // Monday first
  const title = (d) => `${new Date(d.day).toLocaleDateString([], { month: 'short', day: 'numeric' })}: ${d.hours ? formatHM(d.hours * HOUR) : missing.has(dayKey(d.day)) ? 'nothing logged' : 'no fast'}`;
  const legend = h('div', { class: 'heat-legend muted tiny' }, 'Less',
    ['l0', 'l1', 'l2', 'l3', 'l4'].map((l) => h('span', { class: `cell ${l}` })), 'More',
    missing.size ? h('span', { class: 'heat-gap' }, h('span', { class: 'cell nodata' }), 'Nothing logged') : null);

  if (days.length <= 31) {
    const heads = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => h('span', { class: 'muted tiny center' }, d));
    return h('div', {},
      h('div', { class: 'cal' }, heads,
        Array.from({ length: lead }, () => h('span', {})),
        days.map((d) => h('span', { class: `cell ${level(d)}`, title: title(d), 'data-tip': title(d) },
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

/** Average mood and energy (1-5) per bucket as two lines, over faint bars of fasting hours. */
function moodChart(buckets, fastBuckets) {
  if (!buckets.some((b) => b.count)) return h('p', { class: 'empty small' }, 'Check in from the Log tab, or when you start or end a fast, to see your mood and energy here.');
  const W = 340, H = 150, top = 12, bottom = 18, left = 22;
  const maxH = Math.max(1, ...fastBuckets.map((b) => b.value ?? 0));
  const bw = (W - left - 4) / buckets.length;
  const cx = (i) => left + i * bw + bw / 2;
  const y5 = (v) => top + (1 - (v - 1) / 4) * (H - top - bottom);
  const yh = (v) => top + (1 - v / maxH) * (H - top - bottom);
  const line = (key, cls, pt) => {
    const pts = buckets.map((b, i) => (b[key] == null ? null : [cx(i), y5(b[key])]));
    const d = pts.reduce((s, p, i) => (p ? `${s}${s && pts[i - 1] ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}` : s), '');
    return [svg('path', { class: cls, d }), pts.filter(Boolean).map(([x, y]) => svg('circle', { class: pt, cx: x, cy: y, r: 3 }))];
  };
  return h('div', {},
    svg('svg', { class: 'chart bars-svg', viewBox: `0 0 ${W} ${H}` },
      [1, 3, 5].map((v) => [
        svg('line', { class: 'grid', x1: left, x2: W, y1: y5(v), y2: y5(v) }),
        svg('text', { class: 'axis', x: 4, y: y5(v) + 3 }, String(v)),
      ]),
      fastBuckets.map((b, i) => [
        b.value != null && svg('rect', { class: 'hbar faint', x: cx(i) - bw * 0.35, width: bw * 0.7, y: yh(b.value), height: Math.max(0, yh(0) - yh(b.value)), rx: 3 }),
        svg('text', { class: 'axis', x: cx(i), y: H - 4, 'text-anchor': 'middle' }, b.label),
      ]),
      line('energy', 'eline', 'ept'),
      line('mood', 'mline', 'mpt')),
    h('div', { class: 'legend-row muted tiny' },
      h('span', {}, h('i', { class: 'key mood' }), 'Mood (1–5)'),
      h('span', {}, h('i', { class: 'key energy' }), 'Energy (1–5)'),
      h('span', {}, h('i', { class: 'key bar' }), 'Avg hours fasted per day')));
}

/** What the check-ins show, in plain numbers: goal days against other days, and start against end. */
function moodNote(moods, fasts, r) {
  const v = moodVsFasting(moods, fasts, r);
  if (!v.count) return null;
  const f = (n) => (n == null ? '–' : n.toFixed(1));
  const parts = [];
  const g = v.goalDays, o = v.otherDays;
  if (g.days && o.days) parts.push(`Days you reached your fasting goal: mood ${f(g.mood)}, energy ${f(g.energy)}. Other days: mood ${f(o.mood)}, energy ${f(o.energy)}.`);
  const se = startVsEnd(moods, r);
  if (se.start.count && se.end.count) parts.push(`Energy at the start of fasts ${f(se.start.energy)}, at the end ${f(se.end.energy)}.`);
  return parts.join(' ') || `${v.count} check-in${v.count === 1 ? '' : 's'} this period.`;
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

// ---------- Activity (Apple Health, iPhone app) ----------

const BY = { week: 'day', month: 'week', quarter: 'week', year: 'month' };
const metricValue = (key, v) => `${formatMetric(key, v)}${key === 'steps' ? '' : ` ${METRICS.find((m) => m.key === key).short}`}`;

/** Headline numbers, a chart per target, how often targets were reached, and workouts by type. */
function activityPart(settings, r, prev, now, redraw) {
  const { activity: act, workouts, isSample } = activityData(settings, now);
  const t = activityTotals(act, workouts, r, settings, now);
  const p = activityTotals(act, workouts, prev, settings, now);
  const head = h('h3', { class: 'section-title' }, isSample ? 'Activity (sample data)' : 'Activity');
  if (!t.days && !t.workouts) {
    return [head, h('div', { class: 'card' }, h('p', { class: 'muted small' },
      Object.keys(act).length
        ? 'No activity from Apple Health in this period.'
        : 'Steps, distance, active calories and exercise show up here once Apple Health is connected in the iPhone app (You, then Apple Health). ',
      Object.keys(act).length ? null : h('button', { class: 'link', onclick: () => { sample.on = true; redraw(); } }, 'Try it with sample data')))];
  }
  const avgCard = (m) => card(`${m.label} a day`, metricValue(m.key, t.avg[m.key]), change(t.avg[m.key], p.avg[m.key]));
  return [
    head,
    h('div', { class: 'grid-2' },
      METRICS.map(avgCard),
      card('Workouts', String(t.workouts), change(t.workouts, p.workouts)),
      card('All 4 targets hit', `${t.allDays} / ${t.periodDays}`, null)),
    section(`Activity per ${BY[viewKind]}`, metricChart(act, r, settings, now),
      viewKind === 'week' ? 'Dashed line: your daily target' : `Average per day in each ${BY[viewKind]}. Dashed line: your daily target`),
    section('Targets reached', targetList(t, settings)),
    t.workouts ? section('Workouts', workoutList(workoutBreakdown(workouts, r), t)) : null,
  ];
}

/**
 * Bars for one target (picked with a glide switcher above the chart), with the target as a dashed line.
 * Press and slide across the bars, like the dock: the bar under your finger lights up and its
 * numbers show above the chart. The last one you touched stays picked when you let go.
 */
function metricChart(act, r, goals, now) {
  const wrap = h('div', {});
  const readout = h('div', { class: 'scrub-readout' });
  const area = h('div', { class: 'scrub-area' });
  let buckets = [], rects = [], picked = null;

  const bucketName = (b) => {
    const opts = viewKind === 'week' ? { weekday: 'long', month: 'short', day: 'numeric' }
      : viewKind === 'year' ? { month: 'long', year: 'numeric' } : null;
    if (opts) return new Date(b.start).toLocaleDateString([], opts);
    const d = (t) => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' });
    return `Week of ${d(b.start)} – ${d(b.end - 1)}`;
  };
  const showReadout = () => {
    const m = METRICS.find((x) => x.key === state.metric);
    const b = buckets[picked];
    rects.forEach((el, i) => el.classList.toggle('sel', i === picked));
    area.classList.toggle('has-sel', picked != null);
    if (!b) {
      readout.replaceChildren(h('span', { class: 'muted tiny' }, `Press and slide across the bars to see each ${BY[viewKind]}`));
      return;
    }
    const goal = goals[m.goalKey];
    const per = viewKind === 'week' ? '' : ' a day';
    readout.replaceChildren(
      h('span', { class: 'tiny muted' }, bucketName(b)),
      b.value == null
        ? h('strong', {}, 'No data')
        : h('strong', {}, `${metricValue(m.key, b.value)}${m.key === 'steps' ? ' steps' : ''}${per}`),
      b.value == null ? null : h('span', { class: `tiny ${b.value >= goal ? 'good' : 'muted'}` },
        b.value >= goal ? 'Target hit' : `${Math.round((b.value / goal) * 100)}% of target`));
  };

  const drawChart = () => {
    const m = METRICS.find((x) => x.key === state.metric);
    const goal = goals[m.goalKey];
    buckets = bucketMetric(act, r, m.key, now);
    const W = 340, H = 150, top = 14, bottom = 18;
    const max = Math.max(goal * 1.15, ...buckets.map((b) => b.value ?? 0));
    const y = (v) => top + (1 - v / max) * (H - top - bottom);
    const bw = (W - 8) / buckets.length;
    const label = (v) => (m.key === 'distanceM' ? formatMetric(m.key, v) : v >= 10000 ? `${Math.round(v / 1000)}k` : v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)));
    rects = [];
    const el = svg('svg', { class: `chart bars-svg metric-${m.key}`, viewBox: `0 0 ${W} ${H}` },
      buckets.map((b, i) => {
        const x = 4 + i * bw + bw * 0.15;
        const v = b.value ?? 0;
        const rect = svg('rect', { class: `abar ${b.value == null ? 'future' : v >= goal ? 'hit' : 'miss'}`, x, width: bw * 0.7, y: y(v), height: Math.max(1.5, y(0) - y(v)), rx: 3 });
        rects.push(rect);
        return [
          rect,
          svg('text', { class: 'axis', x: x + bw * 0.35, y: H - 4, 'text-anchor': 'middle' }, b.label),
          b.value && buckets.length <= 13 ? svg('text', { class: 'val', x: x + bw * 0.35, y: y(v) - 3, 'text-anchor': 'middle' }, label(v)) : null,
        ];
      }),
      svg('line', { class: 'goal-line', x1: 0, x2: W, y1: y(goal), y2: y(goal) }));
    area.replaceChildren(el);
    if (picked != null && picked >= buckets.length) picked = null;
    showReadout();
  };

  // Which bar is under the finger: the chart is 340 wide with 4 on each side.
  const barAt = (clientX) => {
    const box = area.getBoundingClientRect();
    const x = ((clientX - box.left) / box.width) * 340 - 4;
    return Math.max(0, Math.min(buckets.length - 1, Math.floor(x / ((340 - 8) / buckets.length))));
  };
  let pointer = null;
  const select = (i) => {
    if (i === picked) return;
    picked = i;
    showReadout();
    native.send({ type: 'haptic' });
  };
  area.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointer = e.pointerId;
    area.setPointerCapture?.(e.pointerId);
    area.classList.add('scrubbing');
    select(barAt(e.clientX));
  });
  area.addEventListener('pointermove', (e) => { if (e.pointerId === pointer) select(barAt(e.clientX)); });
  const stop = () => { pointer = null; area.classList.remove('scrubbing'); };
  area.addEventListener('pointerup', stop);
  area.addEventListener('pointercancel', stop);
  area.addEventListener('lostpointercapture', stop);

  drawChart();
  const pick = glideSeg({
    className: 'small metric-seg',
    options: METRICS.map((m) => ({ label: m.key === 'activeKcal' ? 'Calories' : m.label, value: m.key })),
    value: state.metric,
    onPick: (k) => { state.metric = k; pick.setValue(k); drawChart(); },
    haptic: () => native.send({ type: 'haptic' }),
  });
  wrap.append(pick, readout, area);
  return wrap;
}

function targetList(t, goals) {
  return h('ul', { class: 'list flat' }, METRICS.map((m) => {
    const n = t.targetDays[m.key];
    const pct = t.days ? n / t.days : 0;
    return h('li', { class: 'row target-row' },
      h('div', { class: 'grow' },
        h('span', {}, `${m.label}`),
        h('div', { class: 'muted tiny' }, `Target ${metricValue(m.key, goals[m.goalKey])}`),
        h('div', { class: `tgt-track metric-${m.key}` }, h('i', { style: `width:${Math.round(pct * 100)}%` }))),
      h('strong', {}, `${n} / ${t.days} days`));
  }));
}

function workoutList(groups, t) {
  return h('div', {},
    h('ul', { class: 'list flat' }, groups.map((g) => h('li', { class: 'row' },
      icon('activity', 'workout-ico'),
      h('div', { class: 'grow' },
        h('span', {}, g.label),
        h('div', { class: 'muted tiny' }, [
          formatHM(g.min * 60_000),
          g.distanceM ? `${formatMetric('distanceM', g.distanceM)} km` : null,
          g.kcal ? `${Math.round(g.kcal).toLocaleString()} kcal` : null,
        ].filter(Boolean).join(' · '))),
      h('strong', {}, `${g.count}×`)))),
    h('p', { class: 'muted tiny chart-foot' }, `${t.workouts} workout${t.workouts === 1 ? '' : 's'}, ${formatHM(t.workoutMin * 60_000)} in total`));
}

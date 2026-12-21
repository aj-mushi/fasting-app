// Pure calculations for the Analytics tab. A finished fast counts on the day it ended
// (the same rule as the streak), and a running fast is left out until it ends.
import { HOUR, DAY, dayKey, startOfDay } from './time.js';
import { completedFasts, fastProgress } from './stats.js';

export const PERIODS = ['week', 'month', 'quarter', 'year'];

const noon = (ts) => startOfDay(ts) + 12 * HOUR; // safe stepping across daylight-saving changes
const addDays = (ts, n) => startOfDay(noon(ts) + n * DAY);
const mondayOf = (ts) => addDays(ts, -((new Date(ts).getDay() + 6) % 7));
const monthStart = (y, m) => new Date(y, m, 1).getTime();
const fmt = (ts, opts) => new Date(ts).toLocaleDateString([], opts);

/**
 * The period `offset` steps back from the one containing `now`.
 * Returns { kind, start, end (exclusive), label, prev: { start, end }, buckets: [{ start, end, label }] }.
 * Week: one bucket per day. Month and quarter: one per week (Mon-Sun, clipped). Year: one per month.
 */
export function periodRange(kind, offset = 0, now = Date.now()) {
  const d = new Date(now);
  let start, end;
  if (kind === 'week') {
    start = addDays(mondayOf(now), -7 * offset);
    end = addDays(start, 7);
  } else if (kind === 'month') {
    start = monthStart(d.getFullYear(), d.getMonth() - offset);
    end = monthStart(d.getFullYear(), d.getMonth() - offset + 1);
  } else if (kind === 'quarter') {
    const q = Math.floor(d.getMonth() / 3) - offset;
    start = monthStart(d.getFullYear(), q * 3);
    end = monthStart(d.getFullYear(), q * 3 + 3);
  } else {
    start = monthStart(d.getFullYear() - offset, 0);
    end = monthStart(d.getFullYear() - offset + 1, 0);
  }
  const buckets = [];
  if (kind === 'week') {
    for (let t = start; t < end; t = addDays(t, 1)) buckets.push({ start: t, end: addDays(t, 1), label: fmt(t, { weekday: 'narrow' }) });
  } else if (kind === 'year') {
    for (let m = 0; m < 12; m++) {
      const s = monthStart(new Date(start).getFullYear(), m);
      buckets.push({ start: s, end: monthStart(new Date(start).getFullYear(), m + 1), label: fmt(s, { month: 'narrow' }) });
    }
  } else {
    for (let t = mondayOf(start); t < end; t = addDays(t, 7)) {
      const s = Math.max(t, start);
      buckets.push({ start: s, end: Math.min(addDays(t, 7), end), label: fmt(s, { day: 'numeric' }) });
    }
  }
  const s = new Date(start);
  const e = new Date(end - 1);
  const label = kind === 'week'
    ? `${fmt(start, { month: 'short', day: 'numeric' })} – ${fmt(end - 1, { month: 'short', day: 'numeric' })}`
    : kind === 'month' ? fmt(start, { month: 'long', year: 'numeric' })
      : kind === 'quarter' ? `Q${Math.floor(s.getMonth() / 3) + 1} ${s.getFullYear()}`
        : String(e.getFullYear());
  return { kind, start, end, label, buckets, prevRange: () => periodRange(kind, offset + 1, now) };
}

const inRange = (ts, r) => ts >= r.start && ts < r.end;
const hours = (f) => (f.end - f.start) / HOUR;

/** Days of the range that have started (so the current week isn't judged on future days). */
export const elapsedDays = (r, now = Date.now()) =>
  Math.max(0, Math.round((Math.min(r.end, addDays(now, 1)) - r.start) / DAY));

/**
 * The previous period cut to the same length as the current one so far, so a half-finished
 * month is compared with the first half of last month rather than all of it.
 */
export function comparable(prev, r, now = Date.now()) {
  if (now >= r.end) return prev;
  const end = Math.min(prev.end, addDays(prev.start, elapsedDays(r, now)));
  const label = `${fmt(prev.start, { month: 'short', day: 'numeric' })} – ${fmt(end - 1, { month: 'short', day: 'numeric' })}`;
  return { ...prev, end, label };
}

export function summary(fasts, r, now = Date.now()) {
  const list = completedFasts(fasts).filter((f) => inRange(f.end, r));
  const total = list.reduce((s, f) => s + hours(f), 0);
  const hit = list.filter((f) => fastProgress(f).reached).length;
  return {
    count: list.length,
    totalHours: total,
    avgHours: list.length ? total / list.length : 0,
    goalRate: list.length ? hit / list.length : 0,
    longestHours: list.length ? Math.max(...list.map(hours)) : 0,
    days: elapsedDays(r, now),
  };
}

/** Percent change from `before` to `after`, or null when there is nothing to compare. */
export const change = (after, before) => (before > 0 ? (after - before) / before : null);

/**
 * Average fasting hours per (elapsed) day in each bucket. Future buckets, and buckets from
 * before the first fast was ever logged, get null so they aren't drawn as zero.
 */
export function bucketHours(fasts, r, now = Date.now()) {
  const done = completedFasts(fasts);
  const firstUse = fasts.length ? Math.min(...fasts.map((f) => f.start)) : Infinity;
  return r.buckets.map((b) => {
    const days = elapsedDays(b, now);
    if (!days || b.end <= firstUse) return { ...b, value: null };
    const total = done.filter((f) => inRange(f.end, b)).reduce((s, f) => s + hours(f), 0);
    return { ...b, value: total / days };
  });
}

/** Hours fasted on each day of the range: [{ day (ts at midnight), hours, future }]. */
export function dailyHours(fasts, r, now = Date.now()) {
  const totals = new Map();
  for (const f of completedFasts(fasts)) {
    if (!inRange(f.end, r)) continue;
    const k = dayKey(f.end);
    totals.set(k, (totals.get(k) ?? 0) + hours(f));
  }
  const out = [];
  for (let t = r.start; t < r.end; t = addDays(t, 1)) {
    out.push({ day: t, hours: totals.get(dayKey(t)) ?? 0, future: t > now });
  }
  return out;
}

/** All-time records. */
export function records(fasts) {
  const done = completedFasts(fasts);
  const goalDays = [...new Set(done.filter((f) => fastProgress(f).reached).map((f) => noon(f.end)))].sort((a, b) => a - b);
  let best = 0, run = 0, prev = null;
  for (const t of goalDays) {
    run = prev != null && Math.round((t - prev) / DAY) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = t;
  }
  const byWeek = new Map();
  const byMonth = new Map();
  for (const f of done) {
    const w = mondayOf(f.end);
    byWeek.set(w, (byWeek.get(w) ?? 0) + hours(f));
    const d = new Date(f.end);
    const m = monthStart(d.getFullYear(), d.getMonth());
    byMonth.set(m, (byMonth.get(m) ?? 0) + 1);
  }
  const top = (map) => [...map].reduce((a, b) => (b[1] > a[1] ? b : a), [null, 0]);
  const longest = done.reduce((a, f) => (!a || hours(f) > hours(a) ? f : a), null);
  return {
    bestStreak: best,
    longest: longest && { hours: hours(longest), at: longest.end },
    bestWeek: byWeek.size ? { start: top(byWeek)[0], hours: top(byWeek)[1] } : null,
    bestMonth: byMonth.size ? { start: top(byMonth)[0], count: top(byMonth)[1] } : null,
  };
}

/** Latest weight in each bucket (kg) or null if none was logged then. */
export function bucketWeights(weights, r) {
  return r.buckets.map((b) => {
    const inB = weights.filter((w) => inRange(w.at, b)).sort((a, z) => z.at - a.at);
    return inB.length ? inB[0].kg : null;
  });
}

/** Weight change over the range: last weigh-in in the range minus the last one before it (or the first in it). */
export function weightChange(weights, r) {
  const sorted = [...weights].sort((a, b) => a.at - b.at);
  const inside = sorted.filter((w) => inRange(w.at, r));
  if (!inside.length) return null;
  const before = sorted.filter((w) => w.at < r.start).pop() ?? inside[0];
  return inside[inside.length - 1].kg - before.kg;
}

// ---------- Timing, goal trend, lengths, calories and water ----------

/**
 * For each day of the range, the parts of fasts that fall on it, as hours since midnight:
 * [{ day, parts: [{ from, to, reached, running }] }]. Fasts that cross midnight are split.
 * The running fast is drawn up to now.
 */
export function daySegments(fasts, r, now = Date.now()) {
  const out = [];
  for (let t = r.start; t < r.end; t = addDays(t, 1)) {
    const dayEnd = addDays(t, 1);
    const parts = [];
    for (const f of fasts) {
      const end = f.end ?? now;
      if (end <= t || f.start >= dayEnd) continue;
      const from = Math.max(f.start, t), to = Math.min(end, dayEnd);
      parts.push({
        from: (from - t) / HOUR, to: (to - t) / HOUR,
        reached: fastProgress(f, now).reached, running: f.end == null,
      });
    }
    out.push({ day: t, parts, future: t > now });
  }
  return out;
}

/** Average clock time (minutes after midnight) and typical spread, handling times around midnight. */
export function clockAverage(timestamps) {
  if (!timestamps.length) return null;
  let sx = 0, sy = 0;
  for (const ts of timestamps) {
    const d = new Date(ts);
    const a = ((d.getHours() * 60 + d.getMinutes()) / 1440) * 2 * Math.PI;
    sx += Math.cos(a); sy += Math.sin(a);
  }
  const n = timestamps.length;
  const mean = ((Math.atan2(sy, sx) / (2 * Math.PI)) * 1440 + 1440) % 1440;
  const R = Math.min(1, Math.hypot(sx, sy) / n);
  const spread = R >= 1 ? 0 : (Math.sqrt(-2 * Math.log(R)) / (2 * Math.PI)) * 1440;
  return { minutes: Math.round(mean), spread: Math.round(spread) };
}

/** Typical start and end times of the fasts that ended in the range. */
export function typicalTimes(fasts, r) {
  const list = completedFasts(fasts).filter((f) => inRange(f.end, r));
  return { start: clockAverage(list.map((f) => f.start)), end: clockAverage(list.map((f) => f.end)), count: list.length };
}

/** Share of fasts that reached their goal, per bucket (null where no fast ended). */
export function goalTrend(fasts, r) {
  const done = completedFasts(fasts);
  return r.buckets.map((b) => {
    const list = done.filter((f) => inRange(f.end, b));
    return { ...b, value: list.length ? list.filter((f) => fastProgress(f).reached).length / list.length : null, count: list.length };
  });
}

export const LENGTH_BINS = [
  { label: '<13h', min: 0, max: 13 }, { label: '13–16h', min: 13, max: 16 }, { label: '16–18h', min: 16, max: 18 },
  { label: '18–20h', min: 18, max: 20 }, { label: '20–24h', min: 20, max: 24 }, { label: '24h+', min: 24, max: Infinity },
];

/** How many fasts in the range fell into each length band. */
export function lengthDistribution(fasts, r) {
  const list = completedFasts(fasts).filter((f) => inRange(f.end, r)).map(hours);
  return LENGTH_BINS.map((b) => ({ ...b, count: list.filter((x) => x >= b.min && x < b.max).length }));
}

/** Average calories per day in each bucket, over days that have any meal logged (null if none). */
export function bucketCalories(meals, r) {
  return r.buckets.map((b) => {
    const inB = meals.filter((m) => inRange(m.at, b));
    const days = new Set(inB.map((m) => dayKey(m.at))).size;
    return { ...b, value: days ? inB.reduce((s, m) => s + m.kcal, 0) / days : null };
  });
}

/** Days in the range (so far) on which the water goal was met. */
export function waterDays(water, r, goalMl, now = Date.now()) {
  const totals = new Map();
  for (const w of water) if (inRange(w.at, r)) totals.set(dayKey(w.at), (totals.get(dayKey(w.at)) ?? 0) + w.ml);
  return { met: [...totals.values()].filter((ml) => ml >= goalMl).length, logged: totals.size, days: elapsedDays(r, now) };
}

/**
 * A period you pick yourself, from the day `startMs` falls on through the day `endMs` falls on.
 * Up to 14 days shows a bar per day, up to 26 weeks a bar per week, longer a bar per month.
 * `as` is the fixed period whose wording and charts fit (week = daily bars, month = weekly, year = monthly).
 */
export function customRange(startMs, endMs, now = Date.now()) {
  const start = startOfDay(Math.min(startMs, endMs));
  const end = addDays(Math.max(startMs, endMs), 1);
  const days = Math.round((end - start) / DAY);
  const as = days <= 14 ? 'week' : days <= 182 ? 'month' : 'year';
  const buckets = [];
  if (as === 'week') {
    for (let t = start; t < end; t = addDays(t, 1)) buckets.push({ start: t, end: addDays(t, 1), label: fmt(t, { weekday: 'narrow' }) });
  } else if (as === 'month') {
    for (let t = mondayOf(start); t < end; t = addDays(t, 7)) {
      const s = Math.max(t, start);
      buckets.push({ start: s, end: Math.min(addDays(t, 7), end), label: fmt(s, { day: 'numeric' }) });
    }
  } else {
    const d = new Date(start);
    for (let m = monthStart(d.getFullYear(), d.getMonth()); m < end; m = monthStart(new Date(m).getFullYear(), new Date(m).getMonth() + 1)) {
      const s = Math.max(m, start);
      buckets.push({ start: s, end: Math.min(monthStart(new Date(m).getFullYear(), new Date(m).getMonth() + 1), end), label: fmt(s, { month: 'narrow' }) });
    }
  }
  const sameYear = new Date(start).getFullYear() === new Date(end - 1).getFullYear();
  const opts = sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' };
  const label = `${fmt(start, opts)} – ${fmt(end - 1, opts)}`;
  return {
    kind: 'custom', as, days, start, end, label, buckets,
    prevRange: () => customRange(addDays(start, -days), addDays(start, -1), now),
  };
}

/**
 * How complete your logs are in a period: for fasts, meals, water, weight and mood, the number of
 * days (up to today) with at least one entry. `pct` is the share of day-and-kind slots filled.
 * Weight counts weekly, because weighing in every day isn't the goal.
 */
export function completeness({ fasts = [], meals = [], water = [], weights = [], moods = [] }, r, now = Date.now()) {
  const days = [];
  for (let t = r.start; t < Math.min(r.end, now + 1); t = addDays(t, 1)) days.push(dayKey(t));
  const n = days.length;
  const inDays = (list, at = (x) => x.at) => {
    const set = new Set(list.map((x) => at(x)).filter((ts) => ts != null && inRange(ts, r)).map(dayKey));
    return days.filter((d) => set.has(d)).length;
  };
  const weeks = Math.max(1, Math.ceil(n / 7));
  const weighedWeeks = new Set(weights.filter((w) => inRange(w.at, r)).map((w) => Math.floor((startOfDay(w.at) - r.start) / (7 * DAY)))).size;
  const kinds = [
    { key: 'fasts', label: 'Fasts', done: inDays(fasts.filter((f) => f.end), (f) => f.end), of: n, unit: 'days' },
    { key: 'meals', label: 'Meals', done: inDays(meals), of: n, unit: 'days' },
    { key: 'water', label: 'Water', done: inDays(water.filter((w) => !w.kind)), of: n, unit: 'days' },
    { key: 'weight', label: 'Weight', done: Math.min(weighedWeeks, weeks), of: weeks, unit: 'weeks' },
    { key: 'mood', label: 'Mood', done: inDays(moods), of: n, unit: 'days' },
  ];
  const filled = kinds.reduce((s, k) => s + (k.of ? k.done / k.of : 0), 0);
  return { days: n, kinds, pct: n ? filled / kinds.length : 0 };
}

/** Days in the range (up to today) with nothing logged at all, as day keys. */
export function emptyDays(data, r, now = Date.now()) {
  const logged = new Set();
  for (const list of Object.values(data)) for (const x of list ?? []) {
    const ts = x.end ?? x.at;
    if (ts != null && inRange(ts, r)) logged.add(dayKey(ts));
  }
  const out = new Set();
  for (let t = r.start; t < Math.min(r.end, now + 1); t = addDays(t, 1)) if (!logged.has(dayKey(t))) out.add(dayKey(t));
  return out;
}

/**
 * Made-up history for the "See sample charts" preview when you have no data yet. Never saved.
 * Deterministic, so the preview looks the same each time.
 */
export function sampleHistory(now = Date.now()) {
  let seed = 7;
  const rand = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const fasts = [], meals = [], water = [], weights = [], moods = [];
  for (let i = 120; i >= 1; i--) {
    const day = addDays(startOfDay(now), -i);
    if (rand() < 0.82) {
      const len = 13 + Math.round(rand() * 8);
      const start = day + (19 + rand() * 2) * HOUR;
      fasts.push({ id: `s${i}`, start, end: start + len * HOUR, goalHours: 16 });
    }
    meals.push({ id: `m${i}`, at: day + 13 * HOUR, kcal: 600 + Math.round(rand() * 400), items: [] });
    if (rand() < 0.7) meals.push({ id: `n${i}`, at: day + 18.5 * HOUR, kcal: 500 + Math.round(rand() * 300), items: [] });
    water.push({ id: `w${i}`, at: day + 15 * HOUR, ml: 1500 + Math.round(rand() * 1200) });
    if (i % 4 === 0) weights.push({ id: `k${i}`, at: day + 7 * HOUR, kg: 84 - (120 - i) * 0.03 + rand() * 0.6 });
    if (rand() < 0.5) moods.push({ id: `o${i}`, at: day + 20 * HOUR, mood: 3 + Math.round(rand() * 2), energy: 2 + Math.round(rand() * 3) });
  }
  return { fasts, meals, water, weights, moods };
}

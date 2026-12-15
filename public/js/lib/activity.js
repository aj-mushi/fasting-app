// Pure helpers for the Activity tab and the Activity part of Analytics.
// Daily numbers come from Apple Health (iPhone app): settings.healthActivity is a map of
// "YYYY-MM-DD" -> { steps, distanceM, activeKcal, exerciseMin, workouts, workoutMin },
// and settings.healthWorkouts is a list of { id, type, start, end, min, kcal?, distanceM?, source }.
import { dayKey, DAY } from './time.js';

/** The four daily targets, in the order they are shown. `goalKey` is the setting that holds the target. */
export const METRICS = [
  { key: 'steps', goalKey: 'stepsGoal', label: 'Steps', unit: 'steps', short: '' },
  { key: 'distanceM', goalKey: 'distanceGoalM', label: 'Distance', unit: 'km', short: 'km' },
  { key: 'activeKcal', goalKey: 'activeKcalGoal', label: 'Active calories', unit: 'kcal', short: 'kcal' },
  { key: 'exerciseMin', goalKey: 'exerciseGoalMin', label: 'Exercise', unit: 'min', short: 'min' },
];

export const DEFAULT_GOALS = { stepsGoal: 10000, distanceGoalM: 8000, activeKcalGoal: 500, exerciseGoalMin: 30 };

/** Workout type from the iPhone app -> label shown in lists. */
export const WORKOUT_LABELS = {
  walk: 'Walk', run: 'Run', cycle: 'Cycle', hike: 'Hike', swim: 'Swim', strength: 'Strength training',
  hiit: 'HIIT', yoga: 'Yoga', elliptical: 'Elliptical', row: 'Rowing', stairs: 'Stairs', dance: 'Dance',
  sport: 'Sport', other: 'Workout',
};
export const workoutLabel = (type) => WORKOUT_LABELS[type] ?? 'Workout';

/** Value as shown: 8,412 steps, 6.3 km, 412 kcal, 28 min. */
export function formatMetric(key, value) {
  const v = value || 0;
  if (key === 'distanceM') return (v / 1000).toLocaleString([], { maximumFractionDigits: v >= 100_000 ? 0 : 1 });
  return Math.round(v).toLocaleString();
}

/** One day's numbers (zeros when nothing was recorded). */
export function dayActivity(activity = {}, ts) {
  const d = activity[dayKey(ts)] ?? {};
  return { steps: d.steps || 0, distanceM: d.distanceM || 0, activeKcal: d.activeKcal || 0, exerciseMin: d.exerciseMin || 0 };
}

/** { key, value, goal, fraction, hit } for each target on one day. */
export function progress(day, goals) {
  return METRICS.map((m) => {
    const goal = goals[m.goalKey] || DEFAULT_GOALS[m.goalKey];
    const value = day[m.key] || 0;
    return { ...m, value, goal, fraction: goal ? value / goal : 0, hit: value >= goal };
  });
}

/** Workouts that started on the given day, newest first. */
export function workoutsOn(workouts = [], ts) {
  const key = dayKey(ts);
  return workouts.filter((w) => dayKey(w.start) === key).sort((a, b) => b.start - a.start);
}

/** Merge new workouts (by id) into what is kept, dropping ones older than `keepDays`. */
export function mergeWorkouts(kept = [], incoming = [], now = Date.now(), keepDays = 800) {
  const byId = new Map(kept.map((w) => [w.id, w]));
  for (const w of incoming) byId.set(w.id, w);
  const oldest = now - keepDays * DAY;
  return [...byId.values()].filter((w) => w.start >= oldest).sort((a, b) => a.start - b.start);
}

/** Days in [start, end) as day keys, oldest first (stops at today). */
function daysIn(r, now) {
  const out = [];
  const today = dayKey(now);
  // Step from noon to noon so clock changes never skip or repeat a day.
  for (let t = r.start + DAY / 2; t < r.end; t += DAY) {
    const k = dayKey(t);
    if (k > today) break;
    out.push(k);
  }
  return out;
}

/**
 * Totals and daily averages for a period ({ start, end } in ms).
 * Averages are over days that have any recorded activity, so days before Health was connected don't count.
 * `targetDays` counts days where each target was reached, and `allDays` days where all four were.
 */
export function activityTotals(activity = {}, workouts = [], r, goals = DEFAULT_GOALS, now = Date.now()) {
  const keys = daysIn(r, now);
  const days = keys.map((k) => activity[k]).filter((d) => d && (d.steps || d.activeKcal || d.distanceM || d.exerciseMin));
  const total = {}, avg = {}, targetDays = {};
  for (const m of METRICS) {
    total[m.key] = days.reduce((s, d) => s + (d[m.key] || 0), 0);
    avg[m.key] = days.length ? total[m.key] / days.length : 0;
    const goal = goals[m.goalKey] || DEFAULT_GOALS[m.goalKey];
    targetDays[m.key] = days.filter((d) => (d[m.key] || 0) >= goal).length;
  }
  const allDays = days.filter((d) => METRICS.every((m) => (d[m.key] || 0) >= (goals[m.goalKey] || DEFAULT_GOALS[m.goalKey]))).length;
  const inPeriod = workouts.filter((w) => w.start >= r.start && w.start < r.end);
  return {
    days: days.length, periodDays: keys.length, total, avg, targetDays, allDays,
    workouts: inPeriod.length,
    workoutMin: inPeriod.reduce((s, w) => s + (w.min || 0), 0),
  };
}

/** Average per recorded day of one metric in each bucket (null where nothing was recorded). */
export function bucketMetric(activity = {}, r, key, now = Date.now()) {
  return r.buckets.map((b) => {
    if (b.start > now) return { ...b, value: null };
    const t = activityTotals(activity, [], b, DEFAULT_GOALS, now);
    return { ...b, value: t.days ? t.avg[key] : null };
  });
}

/** Workouts in a period grouped by type: [{ type, label, count, min, distanceM, kcal }], most first. */
export function workoutBreakdown(workouts = [], r) {
  const groups = new Map();
  for (const w of workouts) {
    if (w.start < r.start || w.start >= r.end) continue;
    const g = groups.get(w.type) ?? { type: w.type, label: workoutLabel(w.type), count: 0, min: 0, distanceM: 0, kcal: 0 };
    g.count += 1; g.min += w.min || 0; g.distanceM += w.distanceM || 0; g.kcal += w.kcal || 0;
    groups.set(w.type, g);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || b.min - a.min);
}

/** Days in a row (ending today, or yesterday if today isn't done yet) where every target was reached. */
export function targetStreak(activity = {}, goals = DEFAULT_GOALS, now = Date.now()) {
  const hitAll = (ts) => progress(dayActivity(activity, ts), goals).every((p) => p.hit);
  let t = now;
  if (!hitAll(t)) t -= DAY;
  let n = 0;
  while (hitAll(t) && n < 3650) { n += 1; t -= DAY; }
  return n;
}

/**
 * Made-up activity for the last ~13 months, so the Activity screens can be tried in a browser
 * (where Apple Health isn't available). Never saved; the same numbers every time.
 */
export function sampleActivity(now = Date.now()) {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const activity = {};
  const workouts = [];
  const types = ['walk', 'walk', 'run', 'strength', 'cycle', 'yoga'];
  for (let i = 400; i >= 0; i--) {
    const t = now - i * DAY;
    const steps = Math.round(5000 + rnd() * 8000 + (i < 60 ? 1500 : 0));
    activity[dayKey(t)] = { steps, distanceM: Math.round(steps * 0.74), activeKcal: Math.round(220 + rnd() * 450), exerciseMin: Math.round(10 + rnd() * 45) };
    if (rnd() < 0.55 || i === 0) {
      const d = new Date(t);
      d.setHours(i === 0 ? Math.min(6, d.getHours()) : 6 + Math.floor(rnd() * 12), Math.floor(rnd() * 60), 0, 0);
      const type = i === 0 ? 'walk' : types[Math.floor(rnd() * types.length)];
      const min = Math.round(20 + rnd() * 50);
      workouts.push({
        id: `sample-${i}`, type, start: d.getTime(), end: d.getTime() + min * 60_000, min, source: 'Sample',
        kcal: Math.round(min * (5 + rnd() * 5)),
        distanceM: ['walk', 'run', 'cycle'].includes(type) ? Math.round(min * (type === 'cycle' ? 350 : type === 'run' ? 170 : 90)) : undefined,
      });
    }
  }
  return { activity, workouts };
}

// Whether the browser is showing sample data (kept until the page reloads).
export const sample = { on: false };
/** The activity to show: real Health data, or sample data when that was asked for and there is none. */
export function activityData(settings, now = Date.now()) {
  const activity = settings.healthActivity ?? {};
  const workouts = settings.healthWorkouts ?? [];
  const real = Object.keys(activity).length > 0 || workouts.length > 0;
  if (real || !sample.on) return { activity, workouts, real, isSample: false };
  return { ...sampleActivity(now), real: false, isSample: true };
}

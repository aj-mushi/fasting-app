// AI insights: turns the logs for one Analytics period into a small, rounded summary that is
// sent to the app's server (never raw entries, photos or notes), plus quick takeaways worked
// out on the phone for when the AI isn't set up. Pure functions, tested in tests/insights.test.js.
import { HOUR } from './time.js';
import { summary, bucketHours, goalTrend, bucketWeights, weightChange, bucketCalories, typicalTimes, change } from './analytics.js';
import { bucketMetric, activityTotals } from './activity.js';
import { weightOut } from './units.js';

const r1 = (n) => (n == null || Number.isNaN(n) ? null : Math.round(n * 10) / 10);
const r0 = (n) => (n == null || Number.isNaN(n) ? null : Math.round(n));
const pct = (n) => (n == null ? null : Math.round(n * 100));
const inB = (ts, b) => ts >= b.start && ts < b.end;
const clock = (m) => (m == null ? null : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
const avg = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

/** Average of one field (1-5 check-ins) per bucket, or null. */
function bucketAvg(entries, r, field) {
  return r.buckets.map((b) => r1(avg(entries.filter((e) => inB(e.at, b) && e[field] > 0).map((e) => e[field]))));
}

function waterPerDay(water, r) {
  return r.buckets.map((b) => {
    const list = water.filter((w) => inB(w.at, b));
    const days = new Set(list.map((w) => new Date(w.at).toDateString())).size;
    return days ? r0(list.reduce((s, w) => s + w.ml, 0) / days) : null;
  });
}

/**
 * The numbers the AI sees for one period: totals now and in the comparable stretch before,
 * and one row per chart bar (day, week or month). Weight is in the person's own unit.
 */
export function buildFacts({ fasts = [], weights = [], meals = [], water = [], moods = [] }, settings, r, prev, activity = {}, now = Date.now()) {
  const unit = settings.weightUnit === 'lb' ? 'lb' : 'kg';
  const s = summary(fasts, r, now);
  const p = summary(fasts, prev, now);
  const hours = bucketHours(fasts, r, now);
  const goals = goalTrend(fasts, r);
  const kg = bucketWeights(weights, r);
  const kcal = bucketCalories(meals, r);
  const ml = waterPerDay(water, r);
  const steps = bucketMetric(activity, r, 'steps', now);
  const mood = bucketAvg(moods, r, 'mood');
  const energy = bucketAvg(moods, r, 'energy');
  const wc = weightChange(weights, r);
  const times = typicalTimes(fasts, r);
  const act = activityTotals(activity, [], r, settings, now);
  const actPrev = activityTotals(activity, [], prev, settings, now);
  const has = (xs) => xs.some((v) => v != null);

  const rows = r.buckets.map((b, i) => {
    if (b.start > now) return null;
    const row = { from: new Date(b.start).toISOString().slice(0, 10) };
    if (hours[i].value != null) row.fastHoursPerDay = r1(hours[i].value);
    if (goals[i].count) Object.assign(row, { fastsEnded: goals[i].count, goalReachedPct: pct(goals[i].value) });
    if (kg[i] != null) row[`weight_${unit}`] = weightOut(kg[i], unit);
    if (kcal[i].value != null) row.kcalPerLoggedDay = r0(kcal[i].value);
    if (ml[i] != null) row.waterMlPerLoggedDay = ml[i];
    if (steps[i].value != null) row.stepsPerDay = r0(steps[i].value);
    if (mood[i] != null) row.mood1to5 = mood[i];
    if (energy[i] != null) row.energy1to5 = energy[i];
    return Object.keys(row).length > 1 ? row : null;
  }).filter(Boolean);

  return {
    period: { kind: r.kind, label: r.label, daysSoFar: s.days, comparedWith: prev.label, rowsAre: r.kind === 'week' ? 'days' : r.kind === 'year' ? 'months' : 'weeks' },
    goals: { fastHours: settings.fastGoalHours, waterMl: settings.waterGoalMl, kcal: settings.calorieGoalKcal, steps: settings.stepsGoal },
    fasting: {
      fasts: s.count, hours: r1(s.totalHours), avgHours: r1(s.avgHours), goalReachedPct: pct(s.goalRate), longestHours: r1(s.longestHours),
      typicalStart: clock(times.start?.minutes), typicalEnd: clock(times.end?.minutes),
      before: { fasts: p.count, hours: r1(p.totalHours), avgHours: r1(p.avgHours), goalReachedPct: pct(p.goalRate) },
    },
    weight: wc == null ? null : { unit, change: r1(weightOut(wc, unit)), goal: settings.goalWeightKg ? weightOut(settings.goalWeightKg, unit) : null },
    activity: act.days ? { stepsPerDay: r0(act.avg.steps), stepsBefore: actPrev.days ? r0(actPrev.avg.steps) : null, daysStepsGoalHit: act.targetDays.steps, daysWithData: act.days } : null,
    tracked: {
      meals: has(kcal.map((b) => b.value)), water: has(ml), mood: has(mood), energy: has(energy),
    },
    rows,
  };
}

/** True when there is enough in the period to say anything useful. */
export const enoughData = (facts) => facts.fasting.fasts > 0 || facts.rows.length >= 2;

const n = (x, one, many = `${one}s`) => `${x} ${x === 1 ? one : many}`;

/**
 * A few plain observations worked out on the phone, shown when the AI isn't available.
 * Returns { headline, points: [string] } or null when there's too little data.
 */
export function quickTakeaways(facts) {
  if (!enoughData(facts)) return null;
  const f = facts.fasting;
  const points = [];
  const word = facts.period.kind;
  if (f.fasts) {
    const d = change(f.hours, f.before.hours);
    points.push(`You finished ${n(f.fasts, 'fast')} for ${f.hours} hours in total${d == null ? '' : `, ${Math.abs(Math.round(d * 100))}% ${d >= 0 ? 'more' : 'less'} than the same stretch before`}.`);
    points.push(`${f.goalReachedPct}% of fasts reached their goal, averaging ${f.avgHours}h each${f.longestHours > f.avgHours + 1 ? ` (longest ${f.longestHours}h)` : ''}.`);
  }
  if (facts.weight && facts.weight.change != null) {
    const c = facts.weight.change;
    points.push(c === 0 ? 'Your weight held steady.' : `Your weight went ${c < 0 ? 'down' : 'up'} ${Math.abs(c)} ${facts.weight.unit}.`);
  }
  // Which rows had the most fasting, and how weight moved across them.
  const key = `weight_${facts.weight?.unit ?? 'kg'}`;
  const withW = facts.rows.filter((r) => r[key] != null && r.fastHoursPerDay != null);
  if (withW.length >= 3) {
    const sorted = [...withW].sort((a, b) => b.fastHoursPerDay - a.fastHoursPerDay);
    const half = Math.ceil(sorted.length / 2);
    const drop = (rows) => avg(rows.slice(1).map((row, i) => row[key] - rows[i][key]));
    const byTime = (rows) => [...rows].sort((a, b) => a.from.localeCompare(b.from));
    const hi = drop(byTime(sorted.slice(0, half))), lo = drop(byTime(sorted.slice(half)));
    if (hi != null && lo != null && hi < lo) points.push(`Weight tended to fall more in the ${facts.period.rowsAre} you fasted longer.`);
  }
  if (facts.activity?.stepsPerDay) {
    points.push(`You averaged ${facts.activity.stepsPerDay.toLocaleString()} steps a day and hit your steps target on ${n(facts.activity.daysStepsGoalHit, 'day')}.`);
  }
  return {
    headline: f.fasts ? `Your ${word} in numbers` : `Your ${word} so far`,
    points: points.slice(0, 4),
  };
}

/** What each chart shows, for "Explain this" (and the AI's context). */
export const CHART_HELP = {
  'Hours fasted': 'Each bar is the average hours you fasted per day in that day, week or month. Solid bars reached your goal (the dashed line), faded ones fell short.',
  'Goal reached': 'The share of fasts that hit their goal in each week or month. Higher and steadier is better.',
  'Fasting calendar': 'One square per day. Darker squares mean longer fasts; empty squares are days with no finished fast.',
  'When you fast': 'Each row is a day and the bars show when you were fasting. Lining up at similar times every day makes fasting feel easier.',
  'Fast lengths': 'How many fasts fell into each length band. Most of your fasts should sit around your goal.',
  'Weight and fasting': 'Your latest weight in each bar, drawn against the hours you fasted. Look for weight easing down as fasting hours go up.',
  'Calories, water and fasting': 'Bars are average calories on days you logged food; the line is hours fasted. Below the dashed line means under your calorie goal.',
  'Mood, energy and fasting': 'Your average mood and energy check-ins (1 to 5) in each day, week or month, next to the hours you fasted. Look for the fast lengths that leave you feeling best.',
  'Streaks and records': 'Your best runs and longest fasts across all time.',
  'Activity and fasting': 'Bars are average daily steps from Apple Health; the line is hours fasted.',
  'Activity per': 'Bars show one activity target per day, week or month against your daily target (dashed line). Press and slide across them for exact numbers.',
  'Targets reached': 'How many days you hit each activity target in this period.',
  'Workouts': 'Your workouts in this period grouped by type.',
};
export const chartHelp = (title) => CHART_HELP[Object.keys(CHART_HELP).find((k) => title.toLowerCase().includes(k.toLowerCase()))] ?? '';

/** The example the app shows (clearly labelled) before the AI is switched on. */
export const SAMPLE_INSIGHT = {
  headline: 'Longer fasts lined up with your best weight weeks',
  points: [
    'You fasted 18.4 hours a day on average, up from 16.1 hours in the same stretch last month.',
    'The two weeks with the most fasting were also the two weeks your weight dropped most (0.9 kg and 0.7 kg).',
    'Goal-reached days slipped on weekends: 3 of your 4 missed goals were on a Saturday or Sunday.',
    'Energy check-ins were highest on days after a 16-18 hour fast, and a little lower after fasts over 22 hours.',
  ],
  tip: 'Try starting your Saturday fast an hour earlier, after dinner, so the weekend goal is easier to reach.',
};

// "Share your day" (Analytics): the numbers for one day, as lines for a receipt or a card.
// Pure, so it can be tested in Node; the drawing is in views/share.js.
import { dayKey, startOfDay, formatHM, HOUR } from './time.js';
import { fastProgress, fastStreak } from './stats.js';
import { macros, sumKcal, mealItems } from './food.js';
import { moodOf, energyOf } from './mood.js';
import { dayActivity } from './activity.js';
import { formatWater, weightOut } from './units.js';

const on = (ts, day) => dayKey(ts) === dayKey(day);
const n = (v) => Math.round(v).toLocaleString('en-US');

/** The fast to show for a day: the longest one that ended that day, or the one running now. */
export function fastOfDay(fasts, day, now = Date.now()) {
  const ended = fasts.filter((f) => f.end != null && on(f.end, day))
    .map((f) => ({ f, p: fastProgress(f) })).sort((a, b) => b.p.elapsed - a.p.elapsed)[0];
  if (ended) return { ms: ended.p.elapsed, goalHours: ended.f.goalHours, reached: ended.p.reached, running: false };
  const running = on(now, day) && fasts.find((f) => f.end == null && f.start <= now);
  if (running) {
    const p = fastProgress(running, now);
    return { ms: p.elapsed, goalHours: running.goalHours, reached: p.reached, running: true };
  }
  return null;
}

/** The newest weight on or before the day, and the change since the one before it (at least 1 day earlier). */
export function weightOfDay(weights, day) {
  const end = startOfDay(day) + 24 * HOUR;
  const list = weights.filter((w) => w.at < end).sort((a, b) => b.at - a.at);
  const last = list[0];
  if (!last) return null;
  const prev = list.find((w) => w.at < startOfDay(last.at));
  return { kg: last.kg, changeKg: prev ? last.kg - prev.kg : null, today: on(last.at, day) };
}

/**
 * Everything the share image shows.
 * data: { fasts, meals, water, weights, moods }, settings, activity (from activityData).
 * Returns { date, fast, rows: [{ key, label, value, ok }], weight, streak }.
 */
export function dayReport(data, settings, { day = Date.now(), now = Date.now(), activity = {}, hideWeight = false, kcalGoal } = {}) {
  const meals = (data.meals ?? []).filter((m) => on(m.at, day));
  const items = meals.flatMap(mealItems);
  const kcal = sumKcal(meals);
  const m = macros(items);
  const waterMl = (data.water ?? []).filter((w) => on(w.at, day)).reduce((s, w) => s + (Number(w.ml) || 0), 0);
  const steps = dayActivity(activity, day).steps;
  const mood = (data.moods ?? []).filter((x) => on(x.at, day)).sort((a, b) => b.at - a.at)[0];
  const fast = fastOfDay(data.fasts ?? [], day, now);
  const goal = kcalGoal ?? settings.calorieGoalKcal;

  const rows = [];
  if (fast) rows.push({ key: 'fast', label: fast.running ? 'Fasting' : 'Fast', value: `${formatHM(fast.ms)}${fast.reached ? ' ✓' : ''}`, ok: fast.reached });
  if (kcal > 0) {
    rows.push({ key: 'kcal', label: 'Calories', value: goal ? `${n(kcal)} / ${n(goal)}` : n(kcal), ok: goal ? kcal <= goal * 1.05 : null });
    rows.push({ key: 'protein', label: 'Protein', value: `${n(m.protein)} g` });
    rows.push({ key: 'carbs', label: 'Carbs', value: `${n(m.carbs)} g` });
    rows.push({ key: 'fat', label: 'Fat', value: `${n(m.fat)} g` });
  }
  if (waterMl > 0) rows.push({ key: 'water', label: 'Water', value: formatWater(waterMl, settings.waterUnit), ok: waterMl >= (settings.waterGoalMl || Infinity) });
  if (steps > 0) rows.push({ key: 'steps', label: 'Steps', value: n(steps), ok: steps >= (settings.stepsGoal || Infinity) });
  if (mood && (moodOf(mood.mood) || energyOf(mood.energy))) {
    rows.push({ key: 'mood', label: 'Mood', value: [moodOf(mood.mood)?.label, energyOf(mood.energy) ? `energy ${mood.energy}/5` : null].filter(Boolean).join(' · ') });
  }

  let weight = null;
  const w = !hideWeight && weightOfDay(data.weights ?? [], day);
  if (w) {
    const unit = settings.weightUnit || 'kg';
    const change = w.changeKg != null && Math.abs(weightOut(w.changeKg, unit)) >= 0.05
      ? ` (${w.changeKg > 0 ? '+' : '−'}${Math.abs(weightOut(w.changeKg, unit)).toFixed(1)})` : '';
    weight = { value: `${weightOut(w.kg, unit).toFixed(1)} ${unit}${change}`, down: w.changeKg != null && w.changeKg < 0 };
  }
  const streak = fastStreak(data.fasts ?? [], Math.min(now, startOfDay(day) + 24 * HOUR - 1));
  return {
    date: new Date(day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).replace(',', ''),
    isToday: on(day, now),
    fast,
    kcal,
    rows,
    weight,
    streak,
    empty: !rows.length && !weight,
  };
}

/** A short random-looking but stable barcode pattern for a day, as bar widths (1-3). */
export function barcode(seed, count = 44) {
  let x = [...String(seed)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7);
  return Array.from({ length: count }, () => { x = (x * 1103515245 + 12345) >>> 0; return 1 + ((x >>> 16) % 3); });
}

export const FOOTERS = ['Thank you for showing up', 'One day at a time', 'Small steps, every day', 'Proud of today'];
export const footerFor = (day) => FOOTERS[new Date(day).getDate() % FOOTERS.length];

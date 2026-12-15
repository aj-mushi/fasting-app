// Pure helpers for the calorie log.
import { dayKey } from './time.js';

export const sumKcal = (items) => items.reduce((s, it) => s + (Number(it.kcal) || 0), 0);

export function macros(items) {
  const out = { protein: 0, carbs: 0, fat: 0 };
  for (const it of items ?? []) for (const k of Object.keys(out)) out[k] += Number(it[k]) || 0;
  return out;
}

export const mealsOn = (meals, ts) => {
  const key = dayKey(ts);
  return meals.filter((m) => dayKey(m.at) === key).sort((a, b) => b.at - a.at);
};

/** Most recently logged distinct meals (by name), for one-tap re-logging. */
export function recentMeals(meals, limit = 6) {
  const seen = new Set();
  const out = [];
  for (const m of [...meals].sort((a, b) => b.at - a.at)) {
    const key = m.name.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(m);
    if (out.length === limit) break;
  }
  return out;
}

/** Fit an image inside max x max pixels, keeping its shape. */
export function fitSize(width, height, max) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** Meal types offered in the meal picker, in day order. */
export const MEAL_TYPES = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];

/** A sensible meal type for a time of day: breakfast 4–11, lunch 11–16, dinner 16–22, else snack. */
export function mealTypeAt(ms) {
  const hour = new Date(ms).getHours();
  if (hour >= 4 && hour < 11) return 'Breakfast';
  if (hour >= 11 && hour < 16) return 'Lunch';
  if (hour >= 16 && hour < 22) return 'Dinner';
  return 'Snack';
}

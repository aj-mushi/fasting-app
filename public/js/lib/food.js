// Pure helpers for the calorie log.
import { dayKey } from './time.js';

export const sumKcal = (items) => items.reduce((s, it) => s + (Number(it.kcal) || 0), 0);

/** Protein, carbs and fat (g), fiber and sugar (g) and sodium (mg) added up over items. */
export function macros(items) {
  const out = { protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium: 0 };
  for (const it of items ?? []) for (const k of Object.keys(out)) out[k] += Number(it[k]) || 0;
  for (const k of Object.keys(out)) out[k] = Math.round(out[k] * 10) / 10;
  return out;
}

/** Every number a meal item can carry. Sodium is in mg, the rest in g (kcal in kcal). */
export const NUTRIENTS = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium'];

/** True when at least one item says how much fiber, sugar or sodium it has. */
export const hasMicros = (items) => (items ?? []).some((it) => ['fiber', 'sugar', 'sodium'].some((k) => it[k] != null && it[k] !== ''));

/** The items of a meal, or the meal itself when it was logged as one line. */
export const mealItems = (meal) => (meal.items?.length ? meal.items : [meal]);

/**
 * The same item at a new number of portions. Numbers scale from one portion's worth, kept in
 * `per` the first time so repeated steps don't pile up rounding errors.
 */
export function scaleItem(it, qty) {
  const was = Number(it.qty) || 1;
  const per = it.per ?? Object.fromEntries(NUTRIENTS.filter((k) => it[k] !== '' && it[k] != null).map((k) => [k, (Number(it[k]) || 0) / was]));
  const out = { ...it, qty, per };
  for (const [k, v] of Object.entries(per)) out[k] = k === 'kcal' || k === 'sodium' ? Math.round(v * qty) : Math.round(v * qty * 10) / 10;
  return out;
}

/** Saved meals: what to keep of a logged meal so it can be logged again in one tap. */
export function toSaved(meal, id) {
  const items = mealItems(meal).map(({ per, ...it }) => it);
  const named = MEAL_TYPES.includes(meal.name) ? items.map((it) => it.name).join(', ') : meal.name;
  return { id, name: (named || 'Meal').slice(0, 60), kcal: sumKcal(items), items, savedAt: Date.now() };
}

/** Which saved meal (if any) a logged meal came from, or matches by name and calories. */
export const savedMatch = (saved, meal) =>
  (saved ?? []).find((s) => s.id === meal.savedId || (s.name === meal.name && s.kcal === meal.kcal));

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

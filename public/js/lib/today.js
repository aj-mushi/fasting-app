import { dayKey } from './time.js';
import { mealsOn, sumKcal } from './food.js';
import { latestToday, moodOf } from './mood.js';

/**
 * The compact "Your day" overview on the Today tab: water, meals, mood and steps so far today.
 * Other drinks (coffee, salt...) are logged with ml 0, so they never add to water.
 */
export function dayOverview({ water = [], meals = [], moods = [], activity = {}, settings = {} }, now = Date.now()) {
  const key = dayKey(now);
  const waterMl = water.filter((e) => dayKey(e.at) === key && !e.kind).reduce((s, e) => s + (e.ml || 0), 0);
  const todays = mealsOn(meals, now);
  const mood = latestToday(moods, now);
  const steps = activity[key]?.steps ?? null;
  return {
    water: { ml: waterMl, goal: settings.waterGoalMl || 2000, pct: Math.min(1, waterMl / (settings.waterGoalMl || 2000)) },
    meals: { count: todays.length, kcal: sumKcal(todays) },
    mood: mood ? { emoji: moodOf(mood.mood)?.emoji ?? '🙂', label: moodOf(mood.mood)?.label ?? 'Logged' } : null,
    steps: steps == null ? null : { count: steps, goal: settings.stepsGoal || 8000, pct: Math.min(1, steps / (settings.stepsGoal || 8000)) },
  };
}

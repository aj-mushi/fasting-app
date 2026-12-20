// What the iPhone widgets show (ios/FastingWidgets). The web app works this out and sends it to
// the app with { type: 'widgets', data } (js/native.js), which keeps a copy for the widgets.
// Everything is plain numbers and short strings so the Swift side stays simple.
import { HOUR, DAY, dayKey, startOfDay } from './time.js';
import { activeFast, completedFasts, fastProgress, fastStreak } from './stats.js';
import { mealsOn, sumKcal, macros } from './food.js';
import { targetsFrom } from './nutrition.js';
import { pickIdea } from './ideas.js';
import { dayActivity } from './activity.js';
import { ozToMl } from './units.js';

export const HEAT_DAYS = 35;
const WEIGHT_DAYS = 90;
const WEIGHT_POINTS = 30;

/** Hours of the longest fast that ended on each day (a running fast counts for today). */
function hoursByDay(fasts, now) {
  const out = new Map();
  for (const f of fasts) {
    const end = f.end ?? now;
    const hours = Math.max(0, end - f.start) / HOUR;
    const key = dayKey(end);
    out.set(key, Math.max(out.get(key) ?? 0, hours));
  }
  return out;
}

/** The longest run of goal-reached days ever, with the same one-rest-day rule as fastStreak. */
export function bestStreak(fasts) {
  const days = [...new Set(completedFasts(fasts).filter((f) => fastProgress(f).reached).map((f) => dayKey(f.end)))].sort();
  if (!days.length) return 0;
  const noon = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12).getTime(); };
  let best = 1, run = 1;
  for (let i = 1; i < days.length; i++) {
    const gap = Math.round((noon(days[i]) - noon(days[i - 1])) / DAY);
    run = gap <= 2 ? run + 1 : 1; // one day off in between keeps the run going
    best = Math.max(best, run);
  }
  return best;
}

/** Monday-first fractions (0..1) of the goal reached on each day of this week; null for days still to come. */
function thisWeek(fasts, goalHours, now) {
  const byDay = hoursByDay(fasts, now);
  const today = new Date(now);
  const monday = startOfDay(now) - ((today.getDay() + 6) % 7) * DAY + 12 * HOUR;
  return Array.from({ length: 7 }, (_, i) => {
    const t = monday + i * DAY;
    if (t > startOfDay(now) + DAY) return null;
    const goal = goalHours || 16;
    return Math.min(1, (byDay.get(dayKey(t)) ?? 0) / goal);
  });
}

function weightBlock(weights, settings, now) {
  const sorted = [...weights].filter((w) => Number(w.kg) > 0).sort((a, b) => a.at - b.at);
  if (!sorted.length) return null;
  const latest = sorted[sorted.length - 1];
  const recent = sorted.filter((w) => w.at >= now - WEIGHT_DAYS * DAY);
  const pts = recent.length >= 2 ? recent : sorted.slice(-WEIGHT_POINTS);
  // Thin out to at most WEIGHT_POINTS, always keeping the latest.
  const step = Math.max(1, Math.ceil(pts.length / WEIGHT_POINTS));
  const thin = pts.filter((_, i) => (pts.length - 1 - i) % step === 0);
  const first = pts[0];
  return {
    unit: settings.weightUnit === 'lb' ? 'lb' : 'kg',
    latestKg: round1(latest.kg),
    latestAt: latest.at,
    firstKg: round1(first.kg),
    firstAt: first.at,
    goalKg: settings.goalWeightKg ? round1(settings.goalWeightKg) : null,
    points: thin.map((w) => round1(w.kg)),
  };
}

function ideaBlock({ meals, settings, current, lastEnd, now }) {
  if (settings.mealIdeaCard === false) return null;
  const today = mealsOn(meals, now);
  const t = targetsFrom(settings);
  const eaten = macros(today.flatMap((m) => (m.items?.length ? m.items : [m])));
  const breaking = Boolean(current) || Boolean(lastEnd && now - lastEnd < 3 * HOUR && !meals.some((m) => m.at > lastEnd));
  const idea = pickIdea({
    kcalLeft: Math.round(t.kcal - sumKcal(today)),
    proteinLeft: Math.round(t.protein - eaten.protein),
    dailyKcal: t.kcal,
    prefs: settings.foodPrefs ?? {},
    breaking,
  });
  if (!idea) return null;
  return { name: idea.name, emoji: idea.emoji, kcal: Math.round(sumKcal(idea.items)), protein: Math.round(macros(idea.items).protein) };
}

const round1 = (x) => Math.round(Number(x) * 10) / 10;

export function widgetData({ fasts = [], weights = [], water = [], meals = [], settings = {}, now = Date.now() }) {
  const current = activeFast(fasts);
  const done = completedFasts(fasts);
  const lastEnd = done[0]?.end ?? null;
  const goalHours = current?.goalHours ?? settings.fastGoalHours ?? 16;
  const todayStart = startOfDay(now);

  const waterUnit = settings.waterUnit === 'oz' ? 'oz' : 'ml';
  const waterMl = water.filter((e) => e.at >= todayStart && e.at < todayStart + DAY).reduce((s, e) => s + (Number(e.ml) || 0), 0);

  const byDay = hoursByDay(fasts, now);
  const heat = Array.from({ length: HEAT_DAYS }, (_, i) => {
    const t = todayStart - (HEAT_DAYS - 1 - i) * DAY + 12 * HOUR;
    return round1(byDay.get(dayKey(t)) ?? 0);
  });

  const recent = done.filter((f) => f.end >= now - 30 * DAY);
  const avgHours = recent.length ? round1(recent.reduce((s, f) => s + (f.end - f.start), 0) / recent.length / HOUR) : 0;

  const steps = dayActivity(settings.healthActivity ?? {}, now).steps;
  const hasHealth = Object.keys(settings.healthActivity ?? {}).length > 0;

  return {
    updatedAt: now,
    day: dayKey(now),
    fastGoalHours: settings.fastGoalHours ?? 16,
    water: {
      ml: Math.round(waterMl),
      goalMl: Math.round(settings.waterGoalMl ?? 2500),
      glassMl: Math.round(waterUnit === 'oz' ? ozToMl(8) : 250),
      unit: waterUnit,
    },
    kcal: { eaten: Math.round(sumKcal(mealsOn(meals, now))), goal: Math.round(targetsFrom(settings).kcal || settings.calorieGoalKcal || 2000) },
    steps: hasHealth ? { value: Math.round(steps), goal: Math.round(settings.stepsGoal ?? 10000) } : null,
    weight: weightBlock(weights, settings, now),
    streak: {
      days: fastStreak(fasts, now),
      best: bestStreak(fasts),
      week: thisWeek(fasts, goalHours, now),
      fasts30: recent.length,
      avgHours,
    },
    heat,
    idea: ideaBlock({ meals, settings, current, lastEnd, now }),
  };
}

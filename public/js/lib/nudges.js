// Daily nudges: drink water, log meals, weigh in, start the planned fast.
// The same list feeds the bell at the top of the app (what is still to do today) and the
// notifications (see reminders.js). Pure, so it can be unit tested.
//
// Settings (all synced):
//   waterNudges   true|false  nudges at 11 AM, 3 PM and 7 PM when behind on water
//   mealNudgeTime 'HH:MM'|''  evening nudge when no meal is logged that day
//   weighInDay    0-6|-1      day of the week to weigh in (0 = Sunday, -1 = off)
//   weighInTime   'HH:MM'
import { DAY, HOUR, startOfDay, formatTime } from './time.js';
import { activeFast } from './stats.js';
import { atTime, planFor } from './schedule.js';
import { ramadanStatus, withDefaults as ramadanSettings } from './ramadan.js';

/** [hour, share of the daily water goal you'd want by then] */
export const WATER_CHECKS = [[11, 0.25], [15, 0.5], [19, 0.75]];

const sumDay = (entries, field, from) => entries.filter((e) => e.at >= from && e.at < from + DAY).reduce((s, e) => s + (Number(e[field]) || 0), 0);
const fmtL = (ml) => (ml >= 1000 ? `${(ml / 1000).toFixed(1)} L` : `${Math.round(ml)} ml`);

/**
 * Nudges for the day containing `dayTs`.
 * data = { fasts, water, meals, weights }; entries outside that day are ignored.
 * Returns [{ id, kind, title, detail, at, done, skipped, url, notify: [{ at, title, body }] }].
 * `done` and `skipped` only reflect what is logged so far, so future days start not done.
 */
export function dayNudges(dayTs, data, settings, now = Date.now()) {
  const day = startOfDay(dayTs);
  const isToday = day === startOfDay(now);
  const out = [];
  const fasts = data.fasts ?? [];
  const current = activeFast(fasts);
  // Fasting all day: started before this day began and still going (or ended after it).
  const fastingAllDay = (f) => f && f.start < day && (f.end == null ? isToday || day < now : f.end >= day + DAY);

  // Fast start from the schedule.
  // On days of Ramadan (mode on) the day's fast runs from suhoor to iftar instead.
  const ramadan = ramadanSettings(settings.ramadan);
  const inRamadan = ramadan.on && Boolean(ramadanStatus(day + 12 * HOUR, ramadan, 0)?.day);
  const plan = inRamadan ? null : planFor(day + 12 * HOUR, settings);
  if (plan) {
    const started = fasts.some((f) => f.start >= plan.start - 3 * HOUR && f.start < day + DAY) || (isToday && current && current.start < plan.start);
    out.push({
      id: 'fast', kind: 'fast', at: plan.start, url: './#/fast',
      title: `Start your ${plan.hours}h fast`,
      detail: started ? 'Started' : `Planned for ${formatTime(plan.start)}`,
      done: started, skipped: false, notify: [], // the start notification comes from reminders.js
    });
  }

  // Water: one bell item, up to three notifications.
  if (settings.waterNudges) {
    const goal = Number(settings.waterGoalMl) || 2500;
    const had = sumDay(data.water ?? [], 'ml', day);
    const notify = [];
    for (const [hour, share] of WATER_CHECKS) {
      if (isToday && had >= goal * share) continue; // on track by then already
      notify.push({
        at: atTime(day, `${hour}:00`),
        title: 'Time for some water 💧',
        body: isToday ? `${fmtL(had)} of ${fmtL(goal)} so far today. Tap to log a glass.` : `Aim for ${fmtL(goal * share)} by now. Tap to log a glass.`,
      });
    }
    out.push({
      id: 'water', kind: 'water', at: atTime(day, `${WATER_CHECKS[0][0]}:00`), url: './#/log?tab=water',
      title: 'Drink water', detail: `${fmtL(had)} of ${fmtL(goal)}`,
      done: had >= goal, skipped: false, notify,
    });
  }

  // Meals: evening nudge if nothing is logged.
  const mealAt = atTime(day, settings.mealNudgeTime);
  if (mealAt != null) {
    const meals = (data.meals ?? []).filter((m) => m.at >= day && m.at < day + DAY).length;
    const skipped = meals === 0 && fasts.some(fastingAllDay);
    const done = meals > 0;
    out.push({
      id: 'meals', kind: 'food', at: mealAt, url: './#/log?tab=food',
      title: 'Log your meals',
      detail: done ? `${meals} logged today` : skipped ? 'Fasting today' : 'Nothing logged yet',
      done, skipped,
      notify: done || skipped ? [] : [{ at: mealAt, title: 'Log today’s meals 🍽️', body: 'Nothing logged yet today. Snap a photo or add it in a few taps.' }],
    });
  }

  // Weigh-in on the chosen day.
  const wday = Number(settings.weighInDay);
  if (wday >= 0 && new Date(day + 12 * HOUR).getDay() === wday) {
    const at = atTime(day, settings.weighInTime || '07:30');
    const done = (data.weights ?? []).some((w) => w.at >= day && w.at < day + DAY);
    out.push({
      id: 'weight', kind: 'weight', at, url: './#/log?tab=weight',
      title: 'Weigh in', detail: done ? 'Logged' : 'Your weekly weigh-in',
      done, skipped: false,
      notify: done ? [] : [{ at, title: 'Weigh-in day ⚖️', body: 'Step on the scale before breakfast and log it.' }],
    });
  }

  return out.sort((a, b) => a.at - b.at);
}

/** Bell badge: nudges for today whose time has come and that are not done. */
export const dueCount = (nudges, now = Date.now()) => nudges.filter((n) => !n.done && !n.skipped && n.at <= now).length;

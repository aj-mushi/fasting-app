// Weekly fasting schedule: a usual start time and goal for each day of the week.
// Pure, so it can be unit tested.
//
// settings.fastSchedule = { on: true|false, days: [Sun, Mon, …, Sat] }
//   each day is { start: 'HH:MM', hours: 16 } or null for a day off.
import { DAY, HOUR, startOfDay } from './time.js';

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const SHORT_DAYS = WEEKDAYS.map((d) => d.slice(0, 3));

/** A fresh schedule: every day the same start time and goal. */
export const everyDay = (start = '20:00', hours = 16) => ({ on: true, days: Array.from({ length: 7 }, () => ({ start, hours })) });

/** Parses 'HH:MM' -> [h, m], or null. */
export function parseTime(value) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value ?? '');
  if (!m) return null;
  const [hh, mm] = [Number(m[1]), Number(m[2])];
  return hh < 24 && mm < 60 ? [hh, mm] : null;
}

/** ms for 'HH:MM' on the day containing `dayTs` (local time, safe across DST). */
export function atTime(dayTs, hhmm) {
  const t = parseTime(hhmm);
  if (!t) return null;
  const d = new Date(startOfDay(dayTs) + 12 * HOUR);
  d.setHours(t[0], t[1], 0, 0);
  return d.getTime();
}

/**
 * The planned fast for the day containing `dayTs`: { start (ms), hours } or null.
 * Uses the weekly schedule when it is on, else the single daily start time (older setting).
 */
export function planFor(dayTs, settings) {
  const sched = settings.fastSchedule;
  if (sched?.on && Array.isArray(sched.days)) {
    const day = sched.days[new Date(startOfDay(dayTs) + 12 * HOUR).getDay()];
    if (!day) return null;
    const start = atTime(dayTs, day.start);
    return start == null ? null : { start, hours: Number(day.hours) || Number(settings.fastGoalHours) || 16 };
  }
  const start = atTime(dayTs, settings.dailyStartTime);
  return start == null ? null : { start, hours: Number(settings.fastGoalHours) || 16 };
}

/**
 * The goal to offer on the Fast tab when no fast is running: today's planned goal, unless
 * you picked a different goal today.
 */
export function goalForToday(settings, now = Date.now()) {
  const plan = settings.fastSchedule?.on ? planFor(now, settings) : null;
  if (plan && settings.goalPickedOn !== startOfDay(now)) return plan.hours;
  return Number(settings.fastGoalHours) || 16;
}

/** The next planned start after `now` within a week, or null. */
export function nextPlanned(settings, now = Date.now()) {
  for (let i = 0; i <= 7; i++) {
    const p = planFor(startOfDay(now) + i * DAY + 12 * HOUR, settings);
    if (p && p.start > now) return p;
  }
  return null;
}

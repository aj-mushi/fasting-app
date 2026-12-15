// Challenges for the Explore tab. Pure data and calculations, so they can be unit tested in Node.
//
// Every fasting challenge is a run of ordinary daily fasts with an eating window each day,
// never one long multi-day fast. Keep new ones that way, and keep daily goals moderate.

import { HOUR, DAY, dayKey, startOfDay } from './time.js';

export const DOCTOR_NOTE =
  'Longer fasts and multi-day challenges aren’t right for everyone. Check with a doctor if you have a health condition, are pregnant or take medication.';

export const CHALLENGES = [
  { id: 'starter-3', title: '3-day starter', days: 3, hours: 13, kind: 'fast',
    blurb: 'One 13-hour fast a day for three days. A gentle way to begin.' },
  { id: 'five-16', title: '5-day fasting challenge', days: 5, hours: 16, kind: 'fast',
    blurb: 'One 16-hour fast each day for five days, eating in an 8-hour window.' },
  { id: 'week-14', title: '7-day steady week', days: 7, hours: 14, kind: 'fast',
    blurb: 'A 14-hour fast every day for a week. Consistency over length.' },
  { id: 'water-7', title: '7-day water goal', days: 7, kind: 'water',
    blurb: 'Reach your daily water goal every day for a week.' },
  { id: 'two-weeks-16', title: '14-day 16:8', days: 14, hours: 16, kind: 'fast',
    blurb: 'Two weeks of daily 16-hour fasts. Rest days are fine; just pick up the next day.' },
];

export const byId = (id) => CHALLENGES.find((c) => c.id === id) ?? null;

/**
 * Day-by-day progress of a challenge started at `startedAt`.
 * A fast day counts when a fast of at least `hours` ended that day; a water day when the
 * day's total reached `waterGoalMl`. Returns { days: [{ day, state }], done, finished, today }.
 * state is 'done', 'missed', 'today' (not done yet) or 'future'.
 */
export function challengeProgress(ch, startedAt, { fasts = [], water = [], waterGoalMl = 2500 } = {}, now = Date.now()) {
  const doneDays = new Set();
  if (ch.kind === 'water') {
    const totals = new Map();
    for (const w of water) totals.set(dayKey(w.at), (totals.get(dayKey(w.at)) ?? 0) + w.ml);
    for (const [k, ml] of totals) if (ml >= waterGoalMl) doneDays.add(k);
  } else {
    for (const f of fasts) if (f.end != null && f.end - f.start >= ch.hours * HOUR) doneDays.add(dayKey(f.end));
  }
  const first = startOfDay(startedAt) + 12 * HOUR;
  const todayKey = dayKey(now);
  const days = [];
  let pastToday = false;
  for (let i = 0; i < ch.days; i++) {
    const key = dayKey(first + i * DAY);
    const state = doneDays.has(key) ? 'done' : key === todayKey ? 'today' : pastToday || key > todayKey ? 'future' : 'missed';
    if (key === todayKey) pastToday = true;
    days.push({ day: key, state });
  }
  const done = days.filter((d) => d.state === 'done').length;
  const todayIndex = days.findIndex((d) => d.day === todayKey);
  return {
    days,
    done,
    today: todayIndex === -1 ? (todayKey > days[days.length - 1].day ? ch.days : 0) : todayIndex + 1,
    finished: done === ch.days || todayKey > days[days.length - 1].day,
  };
}

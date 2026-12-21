import test from 'node:test';
import assert from 'node:assert/strict';
import { planFor, goalForToday, everyDay, nextPlanned } from '../public/js/lib/schedule.js';
import { dayNudges, dueCount } from '../public/js/lib/nudges.js';
import { planReminders } from '../public/js/lib/reminders.js';
import { HOUR, DAY, startOfDay } from '../public/js/lib/time.js';

// A Monday at 9 AM local time.
const monday = (() => { const d = new Date(2026, 11, 21, 9, 0, 0, 0); return d.getTime(); })();
const at = (dayTs, h, m = 0) => { const d = new Date(dayTs); d.setHours(h, m, 0, 0); return d.getTime(); };

test('weekly schedule gives each day its own start and goal, with days off', () => {
  const sched = everyDay('20:00', 16);
  sched.days[0] = { start: '18:00', hours: 20 }; // Sunday
  sched.days[6] = null; // Saturday off
  const s = { fastSchedule: sched, fastGoalHours: 16 };
  assert.deepEqual(planFor(monday, s), { start: at(monday, 20), hours: 16 });
  const sunday = monday + 6 * DAY;
  assert.deepEqual(planFor(sunday, s), { start: at(sunday, 18), hours: 20 });
  assert.equal(planFor(monday + 5 * DAY, s), null);
});

test('without a schedule the single daily start time still works', () => {
  assert.deepEqual(planFor(monday, { dailyStartTime: '19:30', fastGoalHours: 18 }), { start: at(monday, 19, 30), hours: 18 });
  assert.equal(planFor(monday, { dailyStartTime: '' }), null);
});

test("today's goal follows the schedule unless picked by hand today", () => {
  const sched = everyDay('20:00', 18);
  assert.equal(goalForToday({ fastSchedule: sched, fastGoalHours: 16 }, monday), 18);
  assert.equal(goalForToday({ fastSchedule: sched, fastGoalHours: 13, goalPickedOn: startOfDay(monday) }, monday), 13);
  assert.equal(goalForToday({ fastSchedule: sched, fastGoalHours: 13, goalPickedOn: startOfDay(monday) - DAY }, monday), 18);
  assert.equal(goalForToday({ fastGoalHours: 16 }, monday), 16);
  assert.equal(nextPlanned({ fastSchedule: sched }, monday).start, at(monday, 20));
});

const nudgeSettings = { waterNudges: true, waterGoalMl: 2000, mealNudgeTime: '20:00', weighInDay: 1, weighInTime: '07:30' };

test('nudges: water, meals and weigh-in, done once logged', () => {
  const none = dayNudges(monday, { fasts: [], water: [], meals: [], weights: [] }, nudgeSettings, monday);
  assert.deepEqual(none.map((n) => n.id), ['weight', 'water', 'meals']);
  assert.equal(dueCount(none, monday), 1); // only the 7:30 weigh-in is due at 9 AM
  assert.equal(none.find((n) => n.id === 'water').notify.length, 3);

  const logged = dayNudges(monday, {
    fasts: [],
    water: [{ at: monday - HOUR, ml: 2000 }],
    meals: [{ at: monday - HOUR, kcal: 400 }],
    weights: [{ at: monday - HOUR, kg: 80 }],
  }, nudgeSettings, monday);
  assert.ok(logged.every((n) => n.done));
  assert.equal(dueCount(logged, monday + 12 * HOUR), 0);
});

test('water nudges skip the checks you are already on track for', () => {
  const half = dayNudges(monday, { water: [{ at: monday, ml: 1100 }] }, nudgeSettings, monday);
  // 1.1 L of 2 L covers 11 AM (25%) and 3 PM (50%), not 7 PM (75%).
  assert.deepEqual(half.find((n) => n.id === 'water').notify.map((j) => new Date(j.at).getHours()), [19]);
});

test('no meal nudge on a day you fast through', () => {
  const fasts = [{ start: monday - 20 * HOUR, end: null, goalHours: 36 }];
  const m = dayNudges(monday, { fasts, meals: [] }, nudgeSettings, monday).find((n) => n.id === 'meals');
  assert.equal(m.skipped, true);
  assert.equal(m.notify.length, 0);
});

test('reminders include nudges for the next few days only, and drop logged ones today', () => {
  const s = { ...nudgeSettings, remindGoal: false, remindBeforeMin: 0, fastSchedule: everyDay('20:00', 16) };
  const jobs = planReminders([], s, monday, { water: [], meals: [], weights: [] });
  const tags = jobs.map((j) => j.tag);
  assert.ok(tags.includes('fast-start') && tags.includes('nudge-water') && tags.includes('nudge-meals'));
  assert.ok(jobs.filter((j) => j.tag.startsWith('nudge')).every((j) => j.at < monday + 4 * DAY + DAY));
  assert.ok(jobs.length < 64, `too many jobs for iOS: ${jobs.length}`);
  const logged = planReminders([], s, monday, { water: [], meals: [{ at: monday - HOUR, kcal: 300 }], weights: [] });
  const todayMeal = logged.filter((j) => j.tag === 'nudge-meals' && j.at < startOfDay(monday) + DAY);
  assert.equal(todayMeal.length, 0);
});

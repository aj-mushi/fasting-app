import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  progress, dayActivity, activityTotals, bucketMetric, mergeWorkouts, workoutsOn, workoutBreakdown,
  targetStreak, formatMetric, DEFAULT_GOALS,
} from '../public/js/lib/activity.js';
import { periodRange } from '../public/js/lib/analytics.js';

const at = (y, m, d, hh = 12) => new Date(y, m - 1, d, hh).getTime();
const now = at(2026, 12, 15, 18);
const goals = { ...DEFAULT_GOALS };
const act = {
  '2026-12-08': { steps: 12000, distanceM: 9000, activeKcal: 600, exerciseMin: 45 },
  '2026-12-09': { steps: 4000, distanceM: 3000, activeKcal: 200, exerciseMin: 10 },
  '2026-12-13': { steps: 11000, distanceM: 8500, activeKcal: 520, exerciseMin: 35 },
  '2026-12-14': { steps: 10500, distanceM: 8100, activeKcal: 510, exerciseMin: 31 },
  '2026-12-15': { steps: 6000, distanceM: 4200, activeKcal: 300, exerciseMin: 32 },
};

test('progress against the four targets', () => {
  const p = progress(dayActivity(act, now), goals);
  assert.deepEqual(p.map((x) => x.key), ['steps', 'distanceM', 'activeKcal', 'exerciseMin']);
  assert.equal(p[0].fraction, 0.6);
  assert.deepEqual(p.map((x) => x.hit), [false, false, false, true]);
  assert.equal(progress(dayActivity(act, at(2026, 12, 1)), goals)[0].value, 0);
});

test('totals, averages and target days for a week', () => {
  const week = periodRange('week', 1, now); // 7-13 Dec
  const t = activityTotals(act, [], week, goals, now);
  assert.equal(t.days, 3);
  assert.equal(t.periodDays, 7);
  assert.equal(t.total.steps, 27000);
  assert.equal(t.avg.steps, 9000);
  assert.equal(t.targetDays.steps, 2);
  assert.equal(t.allDays, 2);
  // The current week stops at today.
  assert.equal(activityTotals(act, [], periodRange('week', 0, now), goals, now).periodDays, 2);
});

test('buckets average recorded days and leave the future empty', () => {
  const b = bucketMetric(act, periodRange('week', 0, now), 'steps', now);
  assert.equal(b.length, 7);
  assert.equal(b[0].value, 10500);
  assert.equal(b[1].value, 6000);
  assert.equal(b[2].value, null);
});

test('workouts merge by id, list by day and group by type', () => {
  const w1 = { id: 'a', type: 'walk', start: at(2026, 12, 15, 7), end: at(2026, 12, 15, 8), min: 40, distanceM: 3500, kcal: 180 };
  const w2 = { id: 'b', type: 'strength', start: at(2026, 12, 15, 17), end: at(2026, 12, 15, 18), min: 50, kcal: 250 };
  const old = { id: 'z', type: 'run', start: at(2020, 1, 1), min: 30 };
  let kept = mergeWorkouts([old, w1], [{ ...w1, min: 42 }, w2], now);
  assert.deepEqual(kept.map((w) => w.id), ['a', 'b']);
  assert.equal(kept[0].min, 42);
  assert.deepEqual(workoutsOn(kept, now).map((w) => w.id), ['b', 'a']);
  const g = workoutBreakdown([...kept, { ...w1, id: 'c', start: at(2026, 12, 14, 7) }], periodRange('month', 0, now));
  assert.equal(g[0].type, 'walk');
  assert.equal(g[0].count, 2);
  assert.equal(g[0].distanceM, 7000);
  const t = activityTotals(act, kept, periodRange('month', 0, now), goals, now);
  assert.equal(t.workouts, 2);
  assert.equal(t.workoutMin, 92);
});

test('streak of days with every target hit', () => {
  assert.equal(targetStreak(act, goals, now), 2); // today not done yet: 13 and 14 Dec
  assert.equal(targetStreak({}, goals, now), 0);
});

test('formatting', () => {
  assert.equal(formatMetric('distanceM', 6340), '6.3');
  assert.equal(formatMetric('steps', 8412.4), (8412).toLocaleString());
});

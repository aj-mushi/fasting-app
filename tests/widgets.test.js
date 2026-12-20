import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widgetData, bestStreak, HEAT_DAYS } from '../public/js/lib/widgets.js';

const H = 3600_000;
const at = (d, hh, mm = 0) => new Date(2026, 11, d, hh, mm).getTime();
const now = at(20, 14, 47); // Sunday 20 Dec 2026

const fasts = [
  { id: 'run', start: at(19, 20, 15), end: null, goalHours: 18 },
  { id: 'a', start: at(18, 20), end: at(19, 13), goalHours: 16 },
  { id: 'b', start: at(17, 20), end: at(18, 12), goalHours: 16 },
  { id: 'c', start: at(15, 20), end: at(16, 9), goalHours: 16 }, // missed goal (13h)
  { id: 'd', start: at(10, 20), end: at(11, 14), goalHours: 16 },
];
const settings = { waterGoalMl: 2500, waterUnit: 'ml', weightUnit: 'kg', goalWeightKg: 78, calorieGoalKcal: 1900, fastGoalHours: 16,
  healthActivity: { '2026-12-20': { steps: 6420 } }, stepsGoal: 10000 };

test('widget data for today', () => {
  const d = widgetData({
    fasts,
    weights: [{ at: at(1, 8), kg: 87.9 }, { at: at(20, 7), kg: 84.24 }],
    water: [{ at: at(20, 8), ml: 1000 }, { at: at(20, 11), ml: 750 }, { at: at(19, 22), ml: 500 }],
    meals: [{ at: at(19, 18), kcal: 700, items: [{ kcal: 700 }] }],
    settings,
    now,
  });
  assert.equal(d.day, '2026-12-20');
  assert.deepEqual(d.water, { ml: 1750, goalMl: 2500, glassMl: 250, unit: 'ml' });
  assert.equal(d.kcal.eaten, 0);
  assert.equal(d.kcal.goal, 1900);
  assert.deepEqual(d.steps, { value: 6420, goal: 10000 });
  assert.equal(d.weight.latestKg, 84.2);
  assert.equal(d.weight.firstKg, 87.9);
  assert.equal(d.weight.goalKg, 78);
  assert.deepEqual(d.weight.points, [87.9, 84.2]);
  assert.equal(d.heat.length, HEAT_DAYS);
  assert.equal(d.heat.at(-1), 18.5); // running fast so far today
  assert.equal(d.heat.at(-2), 17); // fast a, ended on the 19th
  // Monday 14th .. Sunday 20th
  assert.equal(d.streak.week.length, 7);
  assert.equal(d.streak.week[2], 13 / 18);
  assert.equal(d.streak.week[6], 1);
  assert.equal(d.streak.fasts30, 4);
  assert.ok(d.idea?.name && d.idea.kcal > 0);
});

test('no steps without Apple Health, ounces for water', () => {
  const d = widgetData({ settings: { waterUnit: 'oz' }, now });
  assert.equal(d.steps, null);
  assert.equal(d.weight, null);
  assert.equal(d.water.unit, 'oz');
  assert.equal(d.water.glassMl, 237);
  assert.equal(d.streak.days, 0);
});

test('best streak allows one rest day', () => {
  assert.equal(bestStreak(fasts), 2); // 18th, 19th (16th missed goal, 11th alone)
  const run = [9, 10, 12, 13].map((d, i) => ({ id: `r${i}`, start: at(d, 20) - 24 * H, end: at(d, 14), goalHours: 16 }));
  assert.equal(bestStreak(run), 4);
  assert.equal(bestStreak([]), 0);
});

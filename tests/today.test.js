import test from 'node:test';
import assert from 'node:assert/strict';
import { dayOverview } from '../public/js/lib/today.js';
import { dayKey } from '../public/js/lib/time.js';

const now = new Date(2026, 11, 21, 13, 0).getTime();
const H = 3600e3;

test('dayOverview counts only today and only plain water', () => {
  const o = dayOverview({
    water: [{ at: now - H, ml: 500 }, { at: now - 2 * H, ml: 0, kind: 'coffee' }, { at: now - 30 * H, ml: 900 }],
    meals: [{ at: now - H, kcal: 600 }, { at: now - 30 * H, kcal: 400 }],
    moods: [{ at: now - H, mood: 4 }],
    activity: { [dayKey(now)]: { steps: 4000 } },
    settings: { waterGoalMl: 2000, stepsGoal: 8000 },
  }, now);
  assert.equal(o.water.ml, 500);
  assert.equal(o.water.pct, 0.25);
  assert.equal(o.meals.count, 1);
  assert.equal(o.mood.label, 'Good');
  assert.equal(o.steps.pct, 0.5);
});

test('dayOverview leaves mood and steps empty when nothing is logged', () => {
  const o = dayOverview({}, now);
  assert.equal(o.mood, null);
  assert.equal(o.steps, null);
  assert.equal(o.meals.count, 0);
});

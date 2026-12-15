import { test } from 'node:test';
import assert from 'node:assert/strict';
import { healthChanges, toHealth, fromHealth, mergeActivity, activitySummary, bucketSteps, viaHealth } from '../public/js/lib/health.js';
import { periodRange } from '../public/js/lib/analytics.js';

const at = (y, m, d, hh = 12) => new Date(y, m - 1, d, hh).getTime();

test('local changes go to Health, imported ones never go back', () => {
  const data = {
    weights: [
      { id: 'w1', at: 1000, kg: 80, updatedAt: 500 }, // before `since`
      { id: 'w2', at: 2000, kg: 79.5, updatedAt: 1500 },
      { id: 'hk-ABC', at: 2100, kg: 79, source: 'health', updatedAt: 1600 },
      { id: 'w3', at: 2200, kg: 79.2, updatedAt: 100, receivedAt: 1700 }, // came from another phone
    ],
    water: [{ id: 'a1', at: 3000, ml: 250, updatedAt: 1200 }],
    meals: [{ id: 'm1', at: 4000, kcal: 640, items: [{ name: 'Rice' }, { name: 'Beans' }], protein: 20, updatedAt: 1300 }],
  };
  const deletions = [
    { store: 'water', id: 'a0', updatedAt: 1100 },
    { store: 'weights', id: 'hk-OLD', updatedAt: 1100 },
    { store: 'fasts', id: 'f1', updatedAt: 1100 },
    { store: 'meals', id: 'm0', updatedAt: 10 },
  ];
  const { records, deleted } = healthChanges(data, deletions, 1000);
  assert.deepEqual(records.map((r) => r.id), ['w2', 'w3', 'a1', 'm1']);
  assert.deepEqual(deleted, ['a0']);
  const meal = records.find((r) => r.id === 'm1');
  assert.equal(meal.name, 'Rice, Beans');
  assert.equal(meal.kcal, 640);
  assert.equal(meal.carbs, 0);
  assert.equal(toHealth('weights', { id: 'x', at: 5, kg: 0 }), null);
});

test('samples from Health become app records', () => {
  const w = fromHealth({ store: 'weights', uuid: 'U1', at: 1000.4, value: 80.1234, source: 'Withings' });
  assert.deepEqual(w, { id: 'hk-U1', at: 1000, source: 'health', sourceName: 'Withings', kg: 80.12, note: '' });
  const m = fromHealth({ store: 'meals', uuid: 'U2', at: 1, value: 512.6, source: 'MyFitnessPal' });
  assert.equal(m.kcal, 513);
  assert.equal(m.name, 'From MyFitnessPal');
  assert.equal(viaHealth(m), ' · from MyFitnessPal');
  assert.equal(viaHealth({ source: 'manual' }), '');
  assert.equal(fromHealth({ store: 'water', uuid: 'U3', at: 1, value: 249.6 }).ml, 250);
});

test('daily activity is merged, trimmed and summarised', () => {
  const now = at(2026, 12, 14);
  let act = mergeActivity({ '2020-01-01': { steps: 1 } }, [
    { day: '2026-12-08', steps: 8000, activeKcal: 300 },
    { day: '2026-12-09', steps: 4000, workouts: 1, workoutMin: 45 },
  ], now);
  assert.equal(act['2020-01-01'], undefined);
  act = mergeActivity(act, [{ day: '2026-12-09', steps: 6000, workouts: 1, workoutMin: 45 }, { day: '2026-12-14', steps: 10000 }], now);
  const week = periodRange('week', 1, now); // 7-13 Dec
  assert.deepEqual(activitySummary(act, week), { days: 2, avgSteps: 7000, activeKcal: 300, workouts: 1, workoutMin: 45 });
  const buckets = bucketSteps(act, week);
  assert.equal(buckets.length, 7);
  assert.equal(buckets[1].value, 8000);
  assert.equal(buckets[0].value, null);
});

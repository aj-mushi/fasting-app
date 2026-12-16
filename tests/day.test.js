import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayReport, fastOfDay, weightOfDay, barcode, footerFor } from '../public/js/lib/day.js';

const H = 3600_000;
const day = new Date(2026, 11, 15, 20, 0).getTime();
const at = (hh, mm = 0, d = 15) => new Date(2026, 11, d, hh, mm).getTime();
const settings = { calorieGoalKcal: 2050, waterUnit: 'ml', waterGoalMl: 2500, weightUnit: 'kg', stepsGoal: 10000 };

const data = {
  fasts: [
    { id: 'a', start: at(20, 0, 14), end: at(12, 20), goalHours: 16 },
    { id: 'b', start: at(20, 0, 13), end: at(10, 0, 14), goalHours: 16 },
  ],
  meals: [
    { at: at(12, 30), kcal: 900, items: [{ name: 'A', kcal: 900, protein: 70, carbs: 90, fat: 30 }] },
    { at: at(19, 0), kcal: 990, items: [{ name: 'B', kcal: 990, protein: 72, carbs: 98, fat: 31 }] },
    { at: at(19, 0, 14), kcal: 500, items: [{ name: 'C', kcal: 500 }] },
  ],
  water: [{ at: at(9), ml: 1500 }, { at: at(15), ml: 1100 }],
  weights: [{ at: at(7, 0, 12), kg: 92 }, { at: at(7), kg: 91.6 }],
  moods: [{ at: at(12, 25), mood: 4, energy: 4 }],
};

test('a day becomes receipt lines', () => {
  const r = dayReport(data, settings, { day, now: day, activity: { '2026-12-15': { steps: 9412 } } });
  const v = Object.fromEntries(r.rows.map((x) => [x.key, x.value]));
  assert.equal(v.fast, '16h 20m ✓');
  assert.equal(v.kcal, '1,890 / 2,050');
  assert.equal(v.protein, '142 g');
  assert.equal(v.carbs, '188 g');
  assert.equal(v.fat, '61 g');
  assert.equal(v.water, '2.6 L');
  assert.equal(v.steps, '9,412');
  assert.equal(v.mood, 'Good · energy 4/5');
  assert.equal(r.weight.value, '91.6 kg (−0.4)');
  assert.equal(r.streak, 1); // the fast on the 14th was 14h, short of its goal
  assert.equal(r.date, 'Tue 15 Dec 2026');
});

test('hide weight, empty days and a running fast', () => {
  assert.equal(dayReport(data, settings, { day, now: day, hideWeight: true }).weight, null);
  const empty = dayReport({ fasts: [], meals: [] }, settings, { day, now: day });
  assert.ok(empty.empty);
  const running = fastOfDay([{ start: day - 14 * H, end: null, goalHours: 16 }], day, day);
  assert.equal(running.running, true);
  assert.equal(running.reached, false);
});

test('weight change compares with an earlier day', () => {
  const w = weightOfDay([{ at: at(7), kg: 91.6 }, { at: at(6), kg: 91.9 }, { at: at(7, 0, 10), kg: 92.4 }], day);
  assert.equal(w.kg, 91.6);
  assert.ok(Math.abs(w.changeKg + 0.8) < 1e-9);
  assert.equal(weightOfDay([], day), null);
});

test('barcode and footer are stable for a day', () => {
  assert.deepEqual(barcode(day), barcode(day));
  assert.ok(barcode(day).every((b) => b >= 1 && b <= 3));
  assert.equal(typeof footerFor(day), 'string');
});

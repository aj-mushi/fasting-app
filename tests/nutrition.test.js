import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bmi, bmiBand, healthyRange, waistToHeight, whtrBand, bmr, suggestKcal, suggestGoal, bmiPosition, ageFrom } from '../public/js/lib/body.js';
import { gramsFor, PRESETS, suggestMacros, microDefaults, targetsFrom, macroKcal, macrosMatch, matchedKcal, percentOf } from '../public/js/lib/nutrition.js';
import { scaleItem, macros, toSaved, savedMatch, hasMicros } from '../public/js/lib/food.js';
import { FOODS, itemFromFood } from '../public/js/lib/foods.js';
import { productToItem, validCode } from '../worker/foodfacts.js';
import { cleanEstimate } from '../worker/estimate.js';

test('BMI and its bands, WHO and NICE-adjusted', () => {
  assert.equal(bmi(92, 178), 29);
  assert.equal(bmi(null, 178), null);
  assert.equal(bmiBand(29, false).key, 'over');
  assert.equal(bmiBand(29, true).key, 'obese');
  assert.equal(bmiBand(24, true).key, 'over');
  assert.equal(bmiBand(24, false).key, 'healthy');
  assert.equal(bmiBand(17).key, 'under');
  assert.deepEqual(healthyRange(178), { min: 59, max: 78 });
  assert.deepEqual(healthyRange(178, true), { min: 59, max: 72 });
  assert.equal(bmiPosition(18.5), 0.14);
});

test('waist to height ratio (NICE: under 0.5 is healthy)', () => {
  assert.equal(waistToHeight(98, 178), 0.55);
  assert.equal(whtrBand(0.45).key, 'healthy');
  assert.equal(whtrBand(0.55).key, 'over');
  assert.equal(whtrBand(0.62).key, 'obese');
  assert.equal(waistToHeight(null, 178), null);
});

test('Mifflin-St Jeor and suggested calories', () => {
  assert.equal(bmr({ kg: 92, cm: 178, age: 34, sex: 'male' }), 1867.5);
  assert.equal(bmr({ kg: 70, cm: 165, age: 40, sex: 'female' }), 700 + 1031.25 - 200 - 161);
  assert.equal(bmr({ kg: 92, cm: 178, age: 34, sex: '' }), null);
  // 1867.5 × 1.375 − 550 = 2017.8 → 2000
  assert.equal(suggestKcal({ kg: 92, cm: 178, age: 34, sex: 'male', activity: 'light', pace: 0.5 }), 2000);
  // Never below the floor.
  assert.equal(suggestKcal({ kg: 50, cm: 155, age: 60, sex: 'female', activity: 'sedentary', pace: 0.75 }), 1200);
  assert.equal(ageFrom(1990, new Date(2026, 5, 1)), 36);
});

test('suggested goal: 10% first step, then top of the healthy range', () => {
  const g = suggestGoal({ kg: 92, cm: 178, pace: 0.5 });
  assert.equal(g.first, 83);
  assert.equal(g.final, 78);
  assert.equal(g.weeksFirst, 18);
  assert.equal(g.weeksFinal, 28);
  const near = suggestGoal({ kg: 80, cm: 178 });
  assert.equal(near.first, 78);
  assert.equal(suggestGoal({ kg: 70, cm: 178 }).inRange, true);
});

test('macro targets add up and Match fixes a mismatch', () => {
  assert.deepEqual(gramsFor(2000, PRESETS.balanced), { protein: 150, carbs: 200, fat: 67 });
  const s = suggestMacros(2050, 78);
  assert.equal(s.protein, 125);
  assert.equal(s.fat, 68);
  assert.ok(Math.abs(macroKcal(s) - 2050) <= 8);
  assert.deepEqual(microDefaults(2050), { fiber: 29, sugar: 50, sodium: 2300 });
  const t = targetsFrom({ calorieGoalKcal: 2000, macroGoals: { protein: 150, carbs: 200, fat: 65 }, macroPreset: 'custom' });
  assert.equal(macroKcal(t), 1985);
  assert.equal(macrosMatch(t), false);
  assert.equal(matchedKcal(t), 1985);
  assert.equal(percentOf(150, 'protein', 2000), 30);
  const d = targetsFrom({ calorieGoalKcal: 1800 });
  assert.equal(d.preset, 'balanced');
  assert.equal(d.protein, 135);
  assert.equal(d.sodium, 2300);
});

test('items scale by portion without piling up rounding', () => {
  const chapati = itemFromFood(FOODS.find((f) => f.id === 'chapati'), 1);
  let it = scaleItem(chapati, 1.5);
  it = scaleItem(it, 2);
  assert.equal(it.kcal, 360);
  assert.equal(it.sodium, 500);
  assert.equal(it.qty, 2);
  const legacy = scaleItem({ name: 'Rice', kcal: 400, protein: 8, qty: 2 }, 1);
  assert.equal(legacy.kcal, 200);
  assert.equal(legacy.protein, 4);
  assert.equal(legacy.fiber, undefined);
});

test('built-in foods carry fiber, sugar and sodium', () => {
  for (const f of FOODS) for (const k of ['fiber', 'sugar', 'sodium']) assert.ok(Number.isFinite(f[k]) && f[k] >= 0, `${f.id}.${k}`);
  assert.equal(hasMicros([{ kcal: 1 }]), false);
  assert.equal(hasMicros([itemFromFood(FOODS[0])]), true);
  assert.equal(macros([itemFromFood(FOODS[0]), itemFromFood(FOODS[0])]).sodium, 20);
});

test('saved meals keep the foods and get a useful name', () => {
  const meal = { name: 'Lunch', kcal: 535, items: [{ name: 'Pilau', kcal: 330, per: { kcal: 330 } }, { name: 'Beef stew', kcal: 205 }] };
  const s = toSaved(meal, 'abc');
  assert.equal(s.name, 'Pilau, Beef stew');
  assert.equal(s.items[0].per, undefined);
  assert.equal(savedMatch([s], { ...meal, savedId: 'abc' }), s);
  assert.equal(savedMatch([s], { name: 'Dinner', kcal: 1 }), undefined);
});

test('Open Food Facts products become items, per serving when listed', () => {
  const serving = productToItem({
    code: '6161101600118', product_name: 'Mango juice', brands: 'Azam', serving_size: '250 ml',
    nutriments: { 'energy-kcal_serving': 120, carbohydrates_serving: 29, sugars_serving: 28, sodium_serving: 0.01, proteins_serving: 0, fat_serving: 0 },
  });
  assert.deepEqual({ ...serving }, { name: 'Mango juice (Azam)', portion: '250 ml', kcal: 120, protein: 0, carbs: 29, fat: 0, source: 'off', code: '6161101600118', qty: 1, sugar: 28, sodium: 10 });
  const per100 = productToItem({ product_name: 'Peanuts', nutriments: { energy_100g: 2470, proteins_100g: 25.8, fat_100g: 49.2, salt_100g: 1 } });
  assert.equal(per100.portion, '100 g');
  assert.equal(per100.kcal, 590);
  assert.equal(per100.sodium, 400);
  assert.equal(productToItem({ product_name: 'Mystery' }), null);
  assert.equal(validCode('6161101600118'), true);
  assert.equal(validCode('12ab'), false);
});

test('AI estimates keep fiber, sugar and sodium when given', () => {
  const r = cleanEstimate({ items: [{ name: 'Egg', kcal: 78, protein_g: 6, carbs_g: 1, fat_g: 5, fiber_g: 0, sugar_g: 1, sodium_mg: 62 }, { name: 'Toast', kcal: 80 }] });
  assert.equal(r.items[0].sodium, 62);
  assert.equal(r.items[0].fiber, 0);
  assert.equal(r.items[1].sodium, undefined);
  assert.equal(r.items[0].source, 'ai');
});

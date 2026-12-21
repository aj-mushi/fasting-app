import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOODS, searchFoods, foodById, itemFromFood } from '../public/js/lib/foods.js';
import { greeting } from '../public/js/lib/time.js';

test('every food has a unique id and sensible numbers', () => {
  const ids = new Set();
  for (const f of FOODS) {
    assert.ok(!ids.has(f.id), `duplicate id ${f.id}`);
    ids.add(f.id);
    assert.ok(f.name && f.portion, f.id);
    for (const k of ['kcal', 'protein', 'carbs', 'fat']) assert.ok(Number.isFinite(f[k]) && f[k] >= 0, `${f.id}.${k}`);
    // Calories should roughly match the macros (4/4/9 per gram), within a loose margin.
    const fromMacros = f.protein * 4 + f.carbs * 4 + f.fat * 9;
    assert.ok(Math.abs(fromMacros - f.kcal) <= Math.max(25, f.kcal * 0.2), `${f.id}: ${f.kcal} vs ${fromMacros}`);
  }
});

test('search finds foods by name and by Swahili alias', () => {
  assert.equal(searchFoods('ugali')[0].id, 'ugali');
  assert.equal(searchFoods('Chapati')[0].id, 'chapati');
  assert.equal(searchFoods('wali')[0].id, 'wali');
  assert.ok(searchFoods('maharage').some((f) => f.id === 'maharage'));
  assert.ok(searchFoods('samaki').some((f) => f.id === 'fried-fish'));
  assert.ok(searchFoods('fried fish').some((f) => f.id === 'fried-fish'));
  assert.deepEqual(searchFoods('u'), []);
  assert.deepEqual(searchFoods('zzzz'), []);
  assert.ok(searchFoods('a', 5).length <= 5);
});

test('portions scale calories and macros', () => {
  const ugali = foodById('ugali');
  const one = itemFromFood(ugali);
  assert.equal(one.kcal, 300);
  assert.equal(one.ref, 'ugali');
  assert.equal(one.portion, ugali.portion);
  const half = itemFromFood(ugali, 0.5);
  assert.equal(half.kcal, 150);
  assert.equal(half.carbs, 32);
  assert.equal(itemFromFood(foodById('chapati'), 2).kcal, 360);
  assert.match(itemFromFood(foodById('chapati'), 2).portion, /^2 × /);
});

test('greeting follows the time of day and uses the first name', () => {
  const at = (h) => new Date(2026, 11, 15, h, 30).getTime();
  assert.equal(greeting(at(8)), 'Good morning 👋');
  assert.equal(greeting(at(13), 'Alvin Mushi'), 'Good afternoon, Alvin 👋');
  assert.equal(greeting(at(19), '  '), 'Good evening 👋');
  assert.equal(greeting(at(0), 'Alvin'), 'Good morning, Alvin 👋');
  assert.equal(greeting(at(17), null), 'Good evening 👋');
});

test('Tanzanian dishes are found by their Swahili names', async () => {
  const { searchFoods } = await import('../public/js/lib/foods.js');
  assert.equal(searchFoods('wali maharage')[0].id, 'wali-maharage');
  assert.equal(searchFoods('chipsi kuku')[0].id, 'chipsi-kuku');
  assert.equal(searchFoods('kisamvu')[0].id, 'kisamvu');
  assert.equal(searchFoods('urojo')[0].id, 'urojo');
});

test('portions show their Swahili serving name', async () => {
  const { localServing, portionLabel, FOODS } = await import('../public/js/lib/foods.js');
  assert.equal(localServing('1 plate'), 'sahani 1');
  assert.equal(localServing('3 pieces'), 'vipande 3');
  assert.equal(portionLabel('150 g'), '150 g');
  assert.equal(portionLabel('1 bowl'), '1 bowl · bakuli 1');
  const ids = FOODS.map((f) => f.id);
  assert.equal(new Set(ids).size, ids.length, 'food ids are unique');
  for (const f of FOODS) assert.ok(f.fiber !== undefined && f.sodium !== undefined, f.id);
});

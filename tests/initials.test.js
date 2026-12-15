import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initials } from '../public/js/lib/initials.js';

test('two names give two letters', () => {
  assert.equal(initials('Alvin Mushi'), 'AM');
  assert.equal(initials('  alvin   j   mushi '), 'AM');
});
test('one name gives one letter, no name falls back to email', () => {
  assert.equal(initials('Alvin'), 'A');
  assert.equal(initials('', 'zed@example.com'), 'Z');
  assert.equal(initials('', ''), '');
});

import { mealTypeAt } from '../public/js/lib/food.js';
test('meal type follows the time of day', () => {
  const at = (h) => new Date(2026, 0, 1, h, 30).getTime();
  assert.equal(mealTypeAt(at(7)), 'Breakfast');
  assert.equal(mealTypeAt(at(13)), 'Lunch');
  assert.equal(mealTypeAt(at(19)), 'Dinner');
  assert.equal(mealTypeAt(at(23)), 'Snack');
  assert.equal(mealTypeAt(at(2)), 'Snack');
});

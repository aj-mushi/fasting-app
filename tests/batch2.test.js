import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guessAisle, parseEntry, addItems, byAisle, checklistLines } from '../public/js/lib/grocery.js';
import { COMBOS, allowed, pickIdea, mealTarget, prefsSummary, words } from '../public/js/lib/ideas.js';
import { foodById } from '../public/js/lib/foods.js';
import { ideaPrompt, cleanIdea } from '../worker/mealidea.js';
import { groceryTask } from '../worker/ticktick.js';

test('aisles are guessed from the item name', () => {
  assert.equal(guessAisle('Tilapia'), 'protein');
  assert.equal(guessAisle('Sukuma wiki'), 'produce');
  assert.equal(guessAisle('Maize flour'), 'grains');
  assert.equal(guessAisle('Tomato paste'), 'pantry');
  assert.equal(guessAisle('Coconut milk'), 'pantry');
  assert.equal(guessAisle('Milk'), 'dairy');
  assert.equal(guessAisle('Batteries'), 'other');
});

test('entries are read with their quantity', () => {
  assert.deepEqual(parseEntry('2 kg rice'), { name: 'Rice', qty: '2 kg' });
  assert.deepEqual(parseEntry('eggs x12'), { name: 'Eggs', qty: '12' });
  assert.deepEqual(parseEntry('  onions '), { name: 'Onions', qty: '' });
});

test('adding merges repeats and keeps the order by aisle', () => {
  let n = 0;
  const newId = () => `id${n++}`;
  let list = addItems([], [{ name: 'Rice', qty: '1 kg' }, { name: 'Tomatoes' }], { now: 1, newId });
  list = addItems(list, [{ name: 'tomato', qty: '4', from: 'Fish curry' }, { name: 'Tilapia' }], { now: 2, newId });
  assert.equal(list.length, 3);
  const tomato = list.find((x) => x.name === 'Tomatoes');
  assert.equal(tomato.qty, '4');
  assert.equal(tomato.from, 'Fish curry');
  assert.deepEqual(byAisle(list).map((a) => a.key), ['produce', 'protein', 'grains']);
  list[0].done = true;
  assert.deepEqual(checklistLines(list), ['Tomatoes · 4', 'Tilapia']);
  // A ticked item can be added again as a new one.
  assert.equal(addItems(list, [{ name: 'Rice' }], { now: 3, newId }).length, 4);
});

test('every combo uses foods from the built-in list', () => {
  for (const c of COMBOS) for (const [id] of c.foods) assert.ok(foodById(id), `${c.id}: ${id}`);
});

test('preferences rule out dislikes, allergies and meat for vegetarians', () => {
  const ids = (prefs) => allowed(prefs).map((x) => x.combo.id);
  assert.ok(!ids({ dislikes: 'fish' }).some((id) => /fish|dagaa/.test(id)));
  assert.ok(!ids({ allergies: 'peanuts' }).includes('oats-banana'));
  assert.ok(!ids({ allergies: 'eggs' }).includes('eggs-avocado'));
  const veg = allowed({ notes: 'I am vegetarian' });
  assert.ok(veg.length > 3 && veg.every((x) => x.combo.tags.includes('vegetarian')));
  assert.ok(!ids({ notes: 'vegan' }).includes('yoghurt-fruit'));
  assert.ok(!ids({ dislikes: 'meat' }).some((id) => /beef|goat|chicken|mshikaki/.test(id)));
});

test('a liked food comes first, and Another idea moves on', () => {
  const a = pickIdea({ kcalLeft: 1400, dailyKcal: 2000, prefs: { likes: 'fish' } });
  assert.match(a.name, /fish|dagaa/i);
  assert.match(a.why, /fish, which you like/);
  assert.ok(a.items.length && a.groceries.length);
  const b = pickIdea({ kcalLeft: 1400, dailyKcal: 2000, prefs: { likes: 'fish' }, skip: [a.id] });
  assert.notEqual(b.id, a.id);
  // Everything ruled out: no idea.
  assert.equal(pickIdea({ prefs: { notes: 'vegan', dislikes: 'beans, oats, lentils' } }), null);
});

test('meal size follows what is left, within limits', () => {
  assert.equal(mealTarget(2000, 2000), 900);
  assert.equal(mealTarget(100, 2000), 350);
  assert.equal(mealTarget(600, 2000), 600);
  const small = pickIdea({ kcalLeft: 400, dailyKcal: 2000 });
  assert.ok(small.items.reduce((s, it) => s + it.kcal, 0) < 700);
});

test('preference summary and word lists', () => {
  assert.deepEqual(words('fish, Beans;\n mango'), ['fish', 'beans', 'mango']);
  assert.deepEqual(prefsSummary({ likes: 'fish, beans', allergies: 'nuts', budget: 'budget' }), ['Likes fish, beans', 'Avoid nuts', 'Budget-friendly']);
});

test('the AI prompt carries what is left and the preferences, and the reply is cleaned', () => {
  const p = ideaPrompt({ kcalLeft: 812.4, proteinLeft: 60, mealType: 'Dinner', breaking: true, target: 650,
    prefs: { likes: 'fish', allergies: 'peanuts', budget: 'budget' }, avoid: ['Beans stew'], ask: 'something warm' });
  assert.match(p, /Dinner, breaking a fast/);
  assert.match(p, /812 kcal/);
  assert.match(p, /never use|avoid completely/);
  assert.match(p, /peanuts/);
  assert.match(p, /Beans stew/);
  assert.match(p, /something warm/);
  const idea = cleanIdea({ name: 'Fish', emoji: 'x', why: 'Fits.', items: [{ name: 'Tilapia', kcal: 300, protein_g: 40 }],
    groceries: [{ name: 'Tilapia', qty: '1', aisle: 'meat' }, { name: '' }] });
  assert.equal(idea.emoji, '🍽️');
  assert.equal(idea.items[0].protein, 40);
  assert.deepEqual(idea.groceries, [{ name: 'Tilapia', qty: '1', aisle: 'other' }]);
});

test('groceries go to TickTick as one checklist task', () => {
  const t = groceryTask(['Rice · 2 kg', '', ' Tilapia '], { title: 'Groceries · 16 Dec', timeZone: 'Africa/Dar_es_Salaam' });
  assert.equal(t.kind, 'CHECKLIST');
  assert.equal(t.title, 'Groceries · 16 Dec');
  assert.deepEqual(t.items.map((x) => x.title), ['Rice · 2 kg', 'Tilapia']);
  assert.equal(t.items[0].status, 0);
});

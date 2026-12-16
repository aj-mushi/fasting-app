// "Break your fast with…": meal ideas built from the built-in food list, so there is always an
// idea even with no server. The AI version (worker/mealidea.js) returns the same shape.
// An idea: { name, emoji, why, items: [meal items], groceries: [{ name, qty, aisle }], source }.
import { foodById, itemFromFood } from './foods.js';
import { sumKcal, macros } from './food.js';

// Each combo: id, name, emoji, the foods in it as [foodId, portions], the shopping for it,
// and tags that preferences can match ("fish", "vegetarian" and so on).
const C = (id, name, emoji, foods, groceries, tags) => ({ id, name, emoji, foods, groceries, tags });
const g = (name, qty = '', aisle) => ({ name, qty, aisle });

export const COMBOS = [
  C('fish-ugali', 'Grilled fish with ugali and sukuma', '🐟', [['grilled-fish', 1], ['ugali', 0.75], ['sukuma', 1]],
    [g('Tilapia', '1 whole'), g('Maize flour', '1 kg'), g('Sukuma wiki', '1 bunch'), g('Lemon', '2')], ['fish', 'local', 'high-protein']),
  C('chicken-rice', 'Grilled chicken, rice and kachumbari', '🍗', [['chicken-breast', 1], ['wali', 1], ['kachumbari', 1]],
    [g('Chicken breast', '500 g'), g('Rice', '1 kg'), g('Tomatoes', '4'), g('Onion', '2')], ['chicken', 'high-protein']),
  C('beans-chapati', 'Beans stew with chapati and greens', '🫘', [['maharage', 1], ['chapati', 1], ['mchicha', 1]],
    [g('Dry beans', '1 kg'), g('Wheat flour', '1 kg'), g('Mchicha', '1 bunch'), g('Tomatoes', '3')], ['vegetarian', 'beans', 'local', 'budget']),
  C('ndengu-rice', 'Green grams with rice', '🍛', [['ndengu', 1], ['wali', 0.75], ['kachumbari', 1]],
    [g('Green grams', '500 g'), g('Rice', '1 kg'), g('Coconut milk', '1 tin'), g('Onion', '2')], ['vegetarian', 'beans', 'budget']),
  C('lentil-greens', 'Lentils, sweet potato and greens', '🥬', [['dengu', 1], ['sweet-potato', 1], ['sukuma', 1]],
    [g('Lentils', '500 g'), g('Sweet potatoes', '1 kg'), g('Sukuma wiki', '1 bunch')], ['vegetarian', 'beans', 'light']),
  C('eggs-avocado', 'Omelette, avocado and brown bread', '🍳', [['omelette', 1], ['avocado', 1], ['bread-brown', 2]],
    [g('Eggs', '1 tray'), g('Avocados', '2'), g('Brown bread', '1 loaf'), g('Tomatoes', '2')], ['eggs', 'vegetarian', 'quick', 'breakfast']),
  C('oats-banana', 'Oat porridge with banana and peanut butter', '🥣', [['oats', 1], ['banana', 1], ['peanut-butter', 1]],
    [g('Oats', '500 g'), g('Bananas', '1 bunch'), g('Peanut butter', '1 jar')], ['vegetarian', 'quick', 'breakfast', 'light']),
  C('yoghurt-fruit', 'Yoghurt with mango and dates', '🥭', [['yoghurt', 1], ['mango', 1], ['dates', 1]],
    [g('Plain yoghurt', '500 ml'), g('Mangoes', '2'), g('Dates', '1 pack')], ['vegetarian', 'light', 'quick', 'dairy']),
  C('beef-matoke', 'Beef stew with matoke', '🍌', [['beef-stew', 1], ['matoke', 1], ['cabbage', 1]],
    [g('Beef', '500 g'), g('Green bananas', '6'), g('Cabbage', '1 small'), g('Tomatoes', '3')], ['beef', 'meat', 'local']),
  C('goat-cassava', 'Goat stew with boiled cassava', '🍖', [['goat-stew', 1], ['cassava', 1], ['kachumbari', 1]],
    [g('Goat meat', '500 g'), g('Cassava', '1 kg'), g('Tomatoes', '3'), g('Onion', '2')], ['goat', 'meat', 'local']),
  C('fish-curry-rice', 'Fish curry with coconut rice', '🍛', [['fish-curry', 1], ['wali-nazi', 0.75], ['salad', 1]],
    [g('Kingfish', '500 g'), g('Rice', '1 kg'), g('Coconut milk', '1 tin'), g('Curry powder', '1 pack')], ['fish', 'coconut', 'local']),
  C('dagaa-ugali', 'Dagaa with ugali and mchicha', '🐠', [['dagaa', 1], ['ugali', 0.75], ['mchicha', 1]],
    [g('Dagaa', '250 g'), g('Maize flour', '1 kg'), g('Mchicha', '1 bunch')], ['fish', 'local', 'budget']),
  C('chicken-stew-chapati', 'Chicken stew with chapati', '🍲', [['chicken-stew', 1], ['chapati', 1], ['salad', 1]],
    [g('Chicken', '1 whole'), g('Wheat flour', '1 kg'), g('Tomatoes', '4'), g('Onion', '2'), g('Carrots', '3')], ['chicken', 'local']),
  C('mshikaki-salad', 'Mshikaki with potato and salad', '🍢', [['mshikaki', 2], ['potato', 1], ['salad', 1]],
    [g('Beef cubes', '500 g'), g('Potatoes', '1 kg'), g('Lettuce', '1'), g('Lemon', '2')], ['beef', 'meat', 'high-protein']),
  C('githeri-avocado', 'Githeri with avocado', '🌽', [['githeri', 1.25], ['avocado', 1]],
    [g('Maize and beans', '1 kg'), g('Avocados', '2'), g('Onion', '1')], ['vegetarian', 'beans', 'local', 'budget']),
];

const fold = (s) => String(s ?? '').toLowerCase();
/** Words from a comma or line separated list: "fish, no pork" -> ['fish', 'no pork']. */
export const words = (text) => fold(text).split(/[,;\n]+/).map((w) => w.trim()).filter((w) => w.length > 1);

/** Everything a preference word could match in a combo: its name, tags, foods and groceries. */
function haystack(c) {
  const foods = c.foods.map(([id]) => foodById(id)).filter(Boolean);
  return fold([c.name, ...c.tags, ...foods.flatMap((f) => [f.name, ...f.aliases]), ...c.groceries.map((x) => x.name)].join(' | '));
}
// "meat" and "vegetarian" cover several foods, so they get a little help.
const ALSO = { meat: ['beef', 'goat', 'chicken', 'nyama', 'mshikaki'], dairy: ['yoghurt', 'milk', 'cheese'], eggs: ['egg', 'omelette'], egg: ['egg', 'omelette'] };
const hits = (hay, w) => [w, ...(ALSO[w] ?? [])].some((x) => hay.includes(x.replace(/s$/, '')));

/** Combos you can eat: nothing you dislike or are allergic to, and vegetarian/vegan respected. */
export function allowed(prefs = {}) {
  const avoid = [...words(prefs.dislikes), ...words(prefs.allergies)];
  const likes = words(prefs.likes);
  const notes = fold(`${prefs.notes ?? ''} ${prefs.likes ?? ''}`);
  const veg = /\bvegan|vegetarian|no meat\b/.test(notes);
  return COMBOS.filter((c) => {
    const hay = haystack(c);
    if (avoid.some((w) => hits(hay, w))) return false;
    if (veg && !c.tags.includes('vegetarian')) return false;
    if (/\bvegan\b/.test(notes) && (c.tags.includes('eggs') || c.tags.includes('dairy') || /egg|yoghurt|milk/.test(hay))) return false;
    return true;
  }).map((c) => ({ combo: c, liked: likes.filter((w) => hits(haystack(c), w)) }));
}

/**
 * How big the next meal should be: what is left today, kept between 350 and 900 kcal, and at
 * most 700 when it breaks a fast (a moderate first meal sits better than a very big one).
 */
export function mealTarget(kcalLeft, dailyKcal, breaking = false) {
  const share = Math.round((dailyKcal || 2000) * 0.35);
  const left = Number.isFinite(kcalLeft) ? kcalLeft : share;
  return Math.max(350, Math.min(breaking ? 700 : 900, Math.min(left, Math.max(share, left / 2))));
}

/** Scale a combo's portions towards a calorie target (only by 0.75 to 1.5, in quarters). */
function build(combo, target) {
  const base = sumKcal(combo.foods.map(([id, q]) => itemFromFood(foodById(id), q)));
  const scale = Math.max(0.75, Math.min(1.5, Math.round((target / base) * 4) / 4));
  const items = combo.foods.map(([id, q]) => itemFromFood(foodById(id), Math.round(q * scale * 4) / 4));
  return { items, kcal: sumKcal(items) };
}

/**
 * The idea to show. `skip` lists combo ids already shown, so "Another idea" moves on; once
 * every combo has been shown it starts over. Liked foods come first, then the closest in calories.
 */
export function pickIdea({ kcalLeft, dailyKcal, proteinLeft, prefs = {}, skip = [], breaking = false } = {}) {
  let pool = allowed(prefs);
  if (!pool.length) return null;
  const fresh = pool.filter((p) => !skip.includes(p.combo.id));
  if (fresh.length) pool = fresh;
  const target = mealTarget(kcalLeft, dailyKcal, breaking);
  const budget = /budget|cheap|low/.test(fold(prefs.budget));
  const ranked = pool.map((p) => {
    const b = build(p.combo, target);
    const protein = macros(b.items).protein;
    let score = Math.abs(b.kcal - target) / 100;
    score -= p.liked.length * 2;
    if (budget && p.combo.tags.includes('budget')) score -= 1;
    if (proteinLeft > 60 && p.combo.tags.includes('high-protein')) score -= 1;
    // A meal that breaks a fast should be a real meal with some protein, not just fruit and sugar.
    if (breaking && protein < 25) score += 3;
    return { ...p, ...b, protein, score };
  }).sort((a, b) => a.score - b.score);
  const best = ranked[0];
  return {
    id: best.combo.id,
    name: best.combo.name,
    emoji: best.combo.emoji,
    why: whyLine(best, target),
    items: best.items,
    groceries: best.combo.groceries.map((x) => ({ ...x })),
    source: 'builtin',
  };
}

function whyLine(p, target) {
  const parts = [`About ${p.kcal} kcal and ${Math.round(p.protein)} g protein`];
  if (p.liked.length) parts.push(`with ${p.liked.slice(0, 2).join(' and ')}, which you like`);
  else if (Math.abs(p.kcal - target) <= 120) parts.push('which fits what you have left today');
  return `${parts.join(', ')}.`;
}

/** A short summary of preferences for the card and the AI: "Likes fish · No pork · Budget-friendly". */
export function prefsSummary(prefs = {}) {
  const out = [];
  if (words(prefs.likes).length) out.push(`Likes ${words(prefs.likes).slice(0, 3).join(', ')}`);
  if (words(prefs.dislikes).length) out.push(`Not ${words(prefs.dislikes).slice(0, 2).join(', ')}`);
  if (words(prefs.allergies).length) out.push(`Avoid ${words(prefs.allergies).slice(0, 2).join(', ')}`);
  if (prefs.budget && prefs.budget !== 'any') out.push(BUDGETS.find((b) => b.key === prefs.budget)?.label ?? prefs.budget);
  return out;
}

export const BUDGETS = [
  { key: 'any', label: 'Any budget' },
  { key: 'budget', label: 'Budget-friendly' },
  { key: 'mid', label: 'Everyday' },
  { key: 'treat', label: 'Treat yourself' },
];

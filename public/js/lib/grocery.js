// Grocery list helpers: sorting items into aisles, reading "2 kg rice", merging repeats.
// The list itself is the synced setting groceryList: [{ id, name, qty, aisle, done, from, addedAt }].

export const AISLES = [
  { key: 'produce', label: 'Vegetables & fruit' },
  { key: 'protein', label: 'Fish, meat & eggs' },
  { key: 'dairy', label: 'Milk & dairy' },
  { key: 'grains', label: 'Grains, bread & pasta' },
  { key: 'pantry', label: 'Pantry' },
  { key: 'drinks', label: 'Drinks' },
  { key: 'other', label: 'Other' },
];
const KEYS = new Set(AISLES.map((a) => a.key));

const WORDS = {
  produce: ['tomato', 'onion', 'garlic', 'ginger', 'sukuma', 'kale', 'spinach', 'mchicha', 'cabbage', 'carrot', 'pepper', 'chili', 'lettuce', 'cucumber',
    'avocado', 'banana', 'mango', 'orange', 'lemon', 'lime', 'apple', 'pineapple', 'watermelon', 'potato', 'cassava', 'matoke', 'plantain', 'ndizi',
    'coriander', 'dhania', 'herb', 'vegetable', 'fruit', 'beans, green', 'okra', 'pumpkin', 'eggplant', 'biringanya', 'berries', 'dates'],
  protein: ['fish', 'tilapia', 'samaki', 'dagaa', 'chicken', 'kuku', 'beef', 'nyama', 'goat', 'mbuzi', 'meat', 'egg', 'mayai', 'tuna', 'sardine',
    'prawn', 'shrimp', 'liver', 'mince', 'sausage', 'turkey', 'lamb'],
  dairy: ['milk', 'maziwa', 'yoghurt', 'yogurt', 'mtindi', 'cheese', 'butter', 'cream', 'ghee'],
  grains: ['rice', 'mchele', 'flour', 'unga', 'maize', 'bread', 'mkate', 'chapati', 'pasta', 'spaghetti', 'oats', 'noodle', 'tortilla', 'wrap', 'millet', 'sorghum'],
  pantry: ['oil', 'salt', 'sugar', 'honey', 'spice', 'pilau masala', 'curry', 'sauce', 'coconut', 'nazi', 'lentil', 'dengu', 'ndengu', 'beans',
    'maharage', 'peanut', 'karanga', 'nuts', 'tomato paste', 'stock', 'vinegar', 'tea leaves', 'coffee'],
  drinks: ['juice', 'water', 'soda', 'tea', 'chai', 'kahawa'],
};

/** Best guess at the aisle for an item name. */
export function guessAisle(name) {
  const n = ` ${String(name ?? '').toLowerCase()} `;
  // Longer words first, so "tomato paste" beats "tomato" and "coconut milk" isn't dairy.
  const all = Object.entries(WORDS).flatMap(([aisle, words]) => words.map((w) => [aisle, w])).sort((a, b) => b[1].length - a[1].length);
  if (/coconut milk|tui la nazi/.test(n)) return 'pantry';
  for (const [aisle, w] of all) if (n.includes(w)) return aisle;
  return 'other';
}

/** "2 kg rice" -> { qty: '2 kg', name: 'Rice' }; "eggs x12" -> { qty: '12', name: 'Eggs' }. */
export function parseEntry(text) {
  let s = String(text ?? '').trim().replace(/\s+/g, ' ');
  let qty = '';
  const front = s.match(/^(\d+(?:[.,]\d+)?\s*(?:kg|g|l|ml|pcs|pieces|packs?|bunch(?:es)?|cups?|dozen|tins?|cans?|bottles?)?)\s+(.+)$/i);
  const back = s.match(/^(.+?)\s*[x×]\s*(\d+)$/i);
  if (front) { qty = front[1]; s = front[2]; } else if (back) { s = back[1]; qty = back[2]; }
  const name = s.charAt(0).toUpperCase() + s.slice(1);
  return { name: name.slice(0, 60), qty: qty.slice(0, 20) };
}

// Singular, lower case: "Tomatoes" and "tomato" are the same item.
const one = (w) => w.replace(/ies$/, 'y').replace(/oes$/, 'o').replace(/([^s])s$/, '$1');
const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9 ]/g, '').trim().split(/\s+/).map(one).join(' ');

/**
 * Add items to the list. An item already on it (not ticked) is not added twice; its quantity is
 * kept and the new "from" is noted. Returns the new list.
 */
export function addItems(list, items, { now = Date.now(), newId } = {}) {
  const out = [...(list ?? [])];
  for (const raw of items) {
    if (!raw?.name?.trim()) continue;
    const same = out.find((x) => !x.done && norm(x.name) === norm(raw.name));
    if (same) {
      if (!same.qty && raw.qty) same.qty = raw.qty;
      if (raw.from && !same.from) same.from = raw.from;
      continue;
    }
    out.push({
      id: newId ? newId() : `${now}-${out.length}`,
      name: raw.name.trim().slice(0, 60),
      qty: String(raw.qty ?? '').slice(0, 20),
      aisle: KEYS.has(raw.aisle) ? raw.aisle : guessAisle(raw.name),
      done: false,
      from: raw.from ? String(raw.from).slice(0, 80) : '',
      addedAt: now,
    });
  }
  return out;
}

/** Aisles in shop order, each with its items: not-ticked first. Empty aisles are left out. */
export function byAisle(list) {
  return AISLES.map((a) => ({
    ...a,
    items: (list ?? []).filter((x) => (KEYS.has(x.aisle) ? x.aisle : 'other') === a.key)
      .sort((x, y) => Number(x.done) - Number(y.done) || x.addedAt - y.addedAt),
  })).filter((a) => a.items.length);
}

/** Checklist lines for TickTick: "Rice · 2 kg". */
export const checklistLines = (list) => (list ?? []).filter((x) => !x.done).map((x) => (x.qty ? `${x.name} · ${x.qty}` : x.name));

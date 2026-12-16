// A small built-in food list, so calories can be filled in by hand with no server and no network.
// Values are rough averages for one typical portion as served; cooking oil, sugar and portion size
// change them a lot, so the app always calls them approximate. Swahili names are listed as aliases.
// Each entry: id, name, portion, kcal, protein, carbs, fat (grams), aliases.

const F = (id, name, portion, kcal, protein, carbs, fat, aliases = []) => ({ id, name, portion, kcal, protein, carbs, fat, aliases });

export const FOODS = [
  // East African staples
  F('ugali', 'Ugali', '1 plate (about 250 g)', 300, 6, 64, 2, ['sima', 'posho', 'maize meal', 'nshima']),
  F('chapati', 'Chapati', '1 piece', 180, 4, 27, 6, ['chapo']),
  F('pilau', 'Pilau', '1 cup', 330, 10, 50, 10, ['pilaf', 'spiced rice']),
  F('wali', 'Rice, white', '1 cup cooked', 205, 4, 45, 0, ['wali', 'plain rice']),
  F('wali-nazi', 'Rice with coconut', '1 cup', 300, 5, 48, 10, ['wali wa nazi', 'coconut rice']),
  F('biryani', 'Biryani', '1 cup', 350, 14, 45, 13, []),
  F('maharage', 'Beans stew', '1 cup', 250, 14, 38, 5, ['maharage', 'bean stew', 'beans']),
  F('maharage-nazi', 'Beans in coconut', '1 cup', 320, 13, 35, 15, ['maharage ya nazi', 'coconut beans']),
  F('githeri', 'Githeri', '1 cup', 260, 10, 45, 4, ['makande', 'maize and beans']),
  F('ndengu', 'Green grams stew', '1 cup', 220, 14, 38, 2, ['ndengu', 'pojo', 'mung beans']),
  F('dengu', 'Lentils, cooked', '1 cup', 230, 18, 40, 1, ['dengu', 'dal', 'dhal']),
  F('mchicha', 'Mchicha (amaranth greens)', '1 cup cooked', 90, 4, 6, 6, ['mchicha', 'amaranth', 'spinach']),
  F('sukuma', 'Sukuma wiki', '1 cup cooked', 80, 4, 8, 4, ['sukuma', 'kale', 'collards']),
  F('cabbage', 'Cabbage, cooked', '1 cup', 60, 2, 8, 3, ['kabichi']),
  F('kachumbari', 'Kachumbari', '1/2 cup', 25, 1, 5, 0, ['tomato onion salad']),
  F('nyama-choma', 'Nyama choma', '150 g', 330, 40, 0, 18, ['grilled meat', 'roast goat', 'roast beef']),
  F('mshikaki', 'Mshikaki', '1 skewer', 170, 20, 1, 10, ['skewer', 'kebab']),
  F('beef-stew', 'Beef stew', '1 cup', 300, 26, 10, 17, ['nyama ya ng\'ombe', 'beef curry', 'rosti']),
  F('goat-stew', 'Goat stew', '1 cup', 260, 27, 6, 14, ['mbuzi', 'goat']),
  F('chicken-stew', 'Chicken stew', '1 cup', 280, 28, 8, 15, ['kuku', 'chicken curry', 'kuku wa kupaka']),
  F('chicken-breast', 'Chicken breast, grilled', '150 g', 250, 46, 0, 5, ['kuku wa kuchoma', 'grilled chicken']),
  F('fried-fish', 'Fish, fried', '1 fillet (about 150 g)', 300, 32, 4, 17, ['samaki wa kukaanga', 'fried tilapia']),
  F('grilled-fish', 'Fish, grilled', '1 fillet (about 150 g)', 190, 39, 0, 4, ['samaki wa kuchoma', 'tilapia', 'sato']),
  F('fish-curry', 'Fish curry', '1 cup', 260, 25, 8, 14, ['samaki wa kupaka', 'samaki wa nazi']),
  F('dagaa', 'Dagaa, fried', '1/2 cup', 200, 25, 2, 10, ['omena', 'silver fish', 'sardines']),
  F('matoke', 'Matoke (banana stew)', '1 cup', 220, 3, 45, 5, ['ndizi', 'ndizi nyama', 'plantain stew', 'matooke']),
  F('cassava', 'Cassava, boiled', '1 cup', 210, 2, 50, 0, ['mihogo', 'muhogo']),
  F('sweet-potato', 'Sweet potato, boiled', '1 medium', 130, 2, 30, 0, ['viazi vitamu']),
  F('potato', 'Potato, boiled', '1 medium', 130, 3, 30, 0, ['viazi', 'irish potato']),
  F('chips', 'Chips (fries)', '1 portion (about 120 g)', 365, 4, 48, 17, ['fries', 'french fries']),
  F('chips-mayai', 'Chips mayai', '1 plate', 600, 18, 50, 36, ['zege', 'chipsi mayai']),
  F('mandazi', 'Mandazi', '1 piece', 190, 3, 24, 9, ['maandazi']),
  F('vitumbua', 'Vitumbua', '1 piece', 110, 2, 16, 4, ['kitumbua', 'rice cake']),
  F('kaimati', 'Kaimati', '5 pieces', 250, 3, 32, 12, ['kalimati']),
  F('samosa', 'Samosa', '1 piece', 200, 6, 20, 11, ['sambusa']),
  F('rolex', 'Rolex (chapati and omelette)', '1 roll', 400, 15, 35, 22, []),
  F('uji', 'Uji (porridge)', '1 cup with sugar', 160, 3, 32, 1, ['porridge', 'millet porridge']),
  F('oats', 'Oat porridge', '1 cup cooked', 150, 5, 27, 3, ['oatmeal', 'oats']),
  F('spaghetti', 'Spaghetti, cooked', '1 cup', 220, 8, 43, 1, ['pasta', 'tambi']),

  // Eggs, dairy, bread
  F('egg-boiled', 'Egg, boiled', '1 large', 78, 6, 1, 5, ['yai', 'mayai', 'boiled egg']),
  F('egg-fried', 'Egg, fried', '1 large', 90, 6, 0, 7, ['fried egg']),
  F('omelette', 'Omelette', '2 eggs', 190, 13, 1, 15, ['omelet', 'mayai ya kukaanga']),
  F('bread-white', 'Bread, white', '1 slice', 75, 3, 14, 1, ['mkate', 'toast']),
  F('bread-brown', 'Bread, brown', '1 slice', 80, 4, 13, 1, ['whole wheat bread']),
  F('milk', 'Milk, whole', '1 cup', 150, 8, 12, 8, ['maziwa']),
  F('yoghurt', 'Yoghurt, plain', '1 cup', 150, 8, 11, 8, ['yogurt', 'mtindi', 'maziwa lala', 'mala']),
  F('cheese', 'Cheese', '1 slice', 110, 7, 0, 9, ['jibini']),
  F('peanut-butter', 'Peanut butter', '1 tablespoon', 95, 4, 3, 8, []),

  // Drinks
  F('chai', 'Chai with milk and sugar', '1 cup', 90, 3, 13, 3, ['tea', 'chai ya maziwa']),
  F('tea-black', 'Tea, black, no sugar', '1 cup', 2, 0, 0, 0, ['chai ya rangi', 'black tea']),
  F('coffee-black', 'Coffee, black', '1 cup', 2, 0, 0, 0, ['kahawa', 'espresso']),
  F('coffee-milk', 'Coffee with milk', '1 cup', 40, 2, 3, 2, ['latte', 'white coffee']),
  F('juice', 'Fruit juice', '1 glass (250 ml)', 115, 1, 27, 0, ['juisi', 'passion juice', 'orange juice']),
  F('soda', 'Soda', '1 bottle (330 ml)', 140, 0, 35, 0, ['soft drink', 'cola']),

  // Fruit and snacks
  F('banana', 'Banana', '1 medium', 105, 1, 27, 0, ['ndizi mbivu']),
  F('mango', 'Mango', '1 cup sliced', 100, 1, 25, 1, ['embe']),
  F('pineapple', 'Pineapple', '1 cup', 82, 1, 22, 0, ['nanasi']),
  F('watermelon', 'Watermelon', '1 cup', 46, 1, 12, 0, ['tikiti maji']),
  F('orange', 'Orange', '1 medium', 62, 1, 15, 0, ['chungwa']),
  F('apple', 'Apple', '1 medium', 95, 0, 25, 0, ['tufaha']),
  F('avocado', 'Avocado', '1/2 fruit', 160, 2, 9, 15, ['parachichi']),
  F('dates', 'Dates', '3 dates', 200, 1, 54, 0, ['tende']),
  F('peanuts', 'Peanuts', '1 handful (30 g)', 170, 7, 5, 14, ['karanga', 'groundnuts']),
  F('salad', 'Green salad', '1 bowl', 30, 2, 5, 0, ['saladi']),

  // Takeaway
  F('pizza', 'Pizza', '1 slice', 285, 12, 36, 10, []),
  F('burger', 'Burger', '1 burger', 500, 25, 40, 26, ['hamburger']),

  // Extras people forget to count
  F('oil', 'Cooking oil', '1 tablespoon', 120, 0, 0, 14, ['mafuta']),
  F('sugar', 'Sugar', '1 teaspoon', 16, 0, 4, 0, ['sukari']),
  F('honey', 'Honey', '1 tablespoon', 64, 0, 17, 0, ['asali']),
];

// Fiber (g), sugar (g) and sodium (mg) for one portion, rough averages like the rest of the list.
// Sodium assumes usual home salting; sugar counts what the food holds, including added sugar.
const MICROS = {
  ugali: [4, 1, 10], chapati: [2, 1, 250], pilau: [2, 2, 550], wali: [1, 0, 5], 'wali-nazi': [1, 1, 250],
  biryani: [2, 3, 600], maharage: [12, 3, 450], 'maharage-nazi': [11, 3, 450], githeri: [10, 3, 400],
  ndengu: [13, 4, 400], dengu: [16, 4, 400], mchicha: [3, 1, 250], sukuma: [3, 1, 250], cabbage: [3, 4, 250],
  kachumbari: [1, 3, 150], 'nyama-choma': [0, 0, 450], mshikaki: [0, 1, 300], 'beef-stew': [2, 4, 600],
  'goat-stew': [1, 3, 550], 'chicken-stew': [2, 4, 600], 'chicken-breast': [0, 0, 400], 'fried-fish': [0, 0, 450],
  'grilled-fish': [0, 0, 400], 'fish-curry': [1, 3, 600], dagaa: [0, 0, 500], matoke: [3, 8, 400],
  cassava: [2, 2, 20], 'sweet-potato': [4, 9, 70], potato: [3, 2, 10], chips: [4, 0, 300], 'chips-mayai': [4, 1, 550],
  mandazi: [1, 6, 150], vitumbua: [1, 5, 40], kaimati: [1, 12, 80], samosa: [2, 1, 300], rolex: [2, 3, 650],
  uji: [2, 14, 20], oats: [4, 1, 115], spaghetti: [3, 1, 5], 'egg-boiled': [0, 1, 62], 'egg-fried': [0, 0, 95],
  omelette: [0, 1, 320], 'bread-white': [1, 2, 140], 'bread-brown': [2, 2, 140], milk: [0, 12, 105],
  yoghurt: [0, 11, 115], cheese: [0, 0, 180], 'peanut-butter': [1, 1, 75], chai: [0, 12, 30], 'tea-black': [0, 0, 5],
  'coffee-black': [0, 0, 5], 'coffee-milk': [0, 3, 25], juice: [0, 23, 10], soda: [0, 35, 40], banana: [3, 14, 1],
  mango: [3, 23, 2], pineapple: [2, 16, 2], watermelon: [1, 10, 2], orange: [3, 12, 0], apple: [4, 19, 2],
  avocado: [7, 1, 7], dates: [5, 48, 1], peanuts: [2, 1, 5], salad: [2, 2, 30], pizza: [2, 4, 640],
  burger: [2, 8, 900], oil: [0, 0, 0], sugar: [0, 4, 0], honey: [0, 17, 1],
};
for (const f of FOODS) [f.fiber, f.sugar, f.sodium] = MICROS[f.id] ?? [0, 0, 0];

const fold = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').trim();

/** Foods whose name or alias matches `query`, best first. Every word typed must start a word in the name. */
export function searchFoods(query, limit = 5) {
  const q = fold(query);
  if (q.length < 2) return [];
  const words = q.split(/\s+/);
  const scored = [];
  for (const food of FOODS) {
    let best = 0;
    for (const [i, label] of [food.name, ...food.aliases].entries()) {
      const text = fold(label);
      const tokens = text.split(/\s+/);
      if (!words.every((w) => tokens.some((t) => t.startsWith(w)))) continue;
      // Whole match beats a start match beats a word match; the main name beats an alias.
      const score = (text === q ? 3 : text.startsWith(q) ? 2 : 1) * 10 - (i ? 1 : 0);
      best = Math.max(best, score);
    }
    if (best) scored.push({ food, score: best });
  }
  return scored.sort((a, b) => b.score - a.score || a.food.name.localeCompare(b.food.name)).slice(0, limit).map((x) => x.food);
}

export const foodById = (id) => FOODS.find((f) => f.id === id);

const round1 = (n) => Math.round(n * 10) / 10;

/** One meal item for `qty` portions of `food`: the fields the calorie log stores. */
export function itemFromFood(food, qty = 1) {
  return {
    name: food.name,
    kcal: Math.round(food.kcal * qty),
    protein: round1(food.protein * qty),
    carbs: round1(food.carbs * qty),
    fat: round1(food.fat * qty),
    fiber: round1(food.fiber * qty),
    sugar: round1(food.sugar * qty),
    sodium: Math.round(food.sodium * qty),
    portion: `${qty === 1 ? '' : `${qty} × `}${food.portion}`,
    ref: food.id,
    qty,
    source: 'builtin',
  };
}

// Packaged foods from Open Food Facts (free, open database): search by name and look up barcodes.
// Requests go through the server so the phone needs no extra permissions and results are cached.
// Open Food Facts asks apps to name themselves in the User-Agent and to keep search light
// (about 10 searches a minute), so answers are cached for a day.

const UA = 'FastingApp/1.0 (personal food log; https://github.com/aj-mushi/fasting-app)';
const FIELDS = 'code,product_name,product_name_en,brands,serving_size,serving_quantity,nutriments';
const DAY = 86400;

const round1 = (n) => Math.round(n * 10) / 10;
const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

/**
 * One product -> a meal item, per serving when the label gives one, else per 100 g (or ml).
 * Null when the product has no calories listed.
 */
export function productToItem(p) {
  const n = p?.nutriments ?? {};
  const name = String(p?.product_name_en || p?.product_name || '').trim();
  if (!name) return null;
  const kcalFrom = (suffix) => num(n[`energy-kcal_${suffix}`]) ?? (num(n[`energy_${suffix}`]) != null ? num(n[`energy_${suffix}`]) / 4.184 : null);
  const serving = kcalFrom('serving') != null && p.serving_size ? 'serving' : kcalFrom('100g') != null ? '100g' : null;
  if (!serving) return null;
  const val = (key) => num(n[`${key}_${serving}`]);
  const sodiumG = val('sodium') ?? (val('salt') != null ? val('salt') / 2.5 : null);
  const brand = String(p.brands ?? '').split(',')[0].trim();
  const item = {
    name: (brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${name} (${brand})` : name).slice(0, 80),
    portion: serving === 'serving' ? String(p.serving_size).slice(0, 40) : '100 g',
    kcal: Math.round(kcalFrom(serving)),
    protein: round1(val('proteins') ?? 0),
    carbs: round1(val('carbohydrates') ?? 0),
    fat: round1(val('fat') ?? 0),
    source: 'off',
    code: String(p.code ?? ''),
    qty: 1,
  };
  if (val('fiber') != null) item.fiber = round1(val('fiber'));
  if (val('sugars') != null) item.sugar = round1(val('sugars'));
  if (sodiumG != null) item.sodium = Math.round(sodiumG * 1000);
  return item;
}

async function cachedJson(url, ctx) {
  const cache = globalThis.caches?.default;
  const key = new Request(url);
  const hit = await cache?.match(key);
  if (hit) return hit.json();
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Open Food Facts answered ${res.status}. Try again in a minute.`);
  const data = await res.json();
  const keep = new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${DAY}` } });
  const put = cache?.put(key, keep);
  if (put) ctx?.waitUntil ? ctx.waitUntil(put) : await put;
  return data;
}

export const validCode = (code) => /^\d{6,14}$/.test(String(code ?? ''));

export async function lookupBarcode(code, ctx) {
  const data = await cachedJson(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${FIELDS}`, ctx);
  const item = data?.status === 1 || data?.product ? productToItem(data.product) : null;
  return item ? { found: true, item } : { found: false };
}

export async function searchProducts(query, ctx) {
  const q = String(query ?? '').trim().slice(0, 80);
  if (q.length < 2) return { items: [] };
  let products;
  try {
    const data = await cachedJson(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&page_size=12&fields=${FIELDS}`, ctx);
    products = data?.hits;
  } catch (err) {
    console.warn('search-a-licious failed, trying the classic search', err?.message);
  }
  if (!Array.isArray(products)) {
    const data = await cachedJson(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=12&fields=${FIELDS}`, ctx);
    products = data?.products ?? [];
  }
  const seen = new Set();
  const items = [];
  for (const p of products) {
    const it = productToItem(p);
    if (!it || seen.has(it.name.toLowerCase())) continue;
    seen.add(it.name.toLowerCase());
    items.push(it);
    if (items.length === 8) break;
  }
  return { items };
}

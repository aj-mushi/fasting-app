import * as db from '../db.js';
import { h, icon, sheet, field, toast } from '../ui.js';
import { searchFoods, itemFromFood, portionLabel } from '../lib/foods.js';
import { mealItems, scaleItem } from '../lib/food.js';
import { serverStatus, searchProducts, lookupBarcode, describeMeal } from '../server.js';

// Ways to add food to a meal: search (built-in list, saved meals, recent foods, Open Food Facts,
// or an AI estimate from the words typed), scan a barcode, say what you ate, or edit an item by hand.

const fmt = (n) => Math.round(n).toLocaleString();
const SOURCE = { builtin: ['Built-in', ''], off: ['Open Food Facts', 'off'], ai: ['AI', 'ai'], saved: ['Saved', 'saved'], manual: ['By hand', ''], health: ['Health', ''] };

/** Small tag that says where an item's numbers came from. */
export function sourceTag(it) {
  const key = it.source ?? (it.ref ? 'builtin' : null);
  const s = SOURCE[key];
  return s ? h('span', { class: `food-src ${s[1]}` }, s[0]) : null;
}

/** "● 12g ● 40g ● 9g" in the macro colours. */
export const mini = (x) => h('span', { class: 'mini' },
  ['protein', 'carbs', 'fat'].map((k) => h('span', {}, h('i', { class: `m-${k}` }), `${fmt(Number(x[k]) || 0)}g`)));

const fold = (s) => String(s ?? '').toLowerCase().trim();

/** Foods logged before, newest first, one per name, for search. */
async function recentItems() {
  const meals = (await db.all('meals')).sort((a, b) => b.at - a.at).slice(0, 200);
  const seen = new Set();
  const out = [];
  for (const m of meals) {
    for (const it of mealItems(m)) {
      const key = fold(it.name);
      if (!key || seen.has(key) || !(it.kcal > 0)) continue;
      seen.add(key);
      const { per, ...rest } = it;
      out.push({ ...rest, qty: Number(rest.qty) || 1 });
    }
  }
  return out;
}

/**
 * A search box with results underneath. `onPick(items)` gets the items to add (a saved meal adds
 * all of its items). Online results come from Open Food Facts through the server.
 */
export function foodSearch({ onPick, onScan, placeholder = 'Search foods, e.g. chapati' }) {
  const input = h('input', { type: 'search', placeholder, autocomplete: 'off', enterkeyhint: 'search', 'aria-label': 'Search foods' });
  const results = h('div', { class: 'results' });
  let timer;
  let asked = '';
  const online = new Map();
  let recent = null;

  const row = (name, tag, sub, pick) => h('div', { class: 'irow' },
    h('button', { type: 'button', class: 'nm', onclick: pick }, name),
    h('button', { type: 'button', class: 'add-btn', 'aria-label': `Add ${name}`, onclick: pick }, '+'),
    h('span', { class: 'sub' }, tag, sub));

  const pickAndClear = (items) => { input.value = ''; results.replaceChildren(); onPick(items); };

  const draw = async () => {
    const q = input.value.trim();
    asked = q;
    if (q.length < 2) { results.replaceChildren(); return; }
    const s = await db.getSettings();
    recent ??= await recentItems();
    const words = fold(q).split(/\s+/);
    const hit = (name) => words.every((w) => fold(name).includes(w));
    const rows = [];
    for (const saved of (s.savedMeals ?? []).filter((m) => hit(m.name) || m.items.some((it) => hit(it.name))).slice(0, 3)) {
      rows.push(row(saved.name, sourceTag({ source: 'saved' }), `meal · ${fmt(saved.kcal)} kcal`, () => pickAndClear(saved.items.map((it) => ({ ...it })))));
    }
    const builtIn = searchFoods(q, 5);
    for (const food of builtIn) {
      rows.push(row(food.name, sourceTag({ source: 'builtin' }), `${portionLabel(food.portion)} · ${fmt(food.kcal)} kcal`, () => pickAndClear([itemFromFood(food, 1)])));
    }
    const builtNames = new Set(builtIn.map((f) => fold(f.name)));
    for (const it of recent.filter((it) => hit(it.name) && !builtNames.has(fold(it.name))).slice(0, 3)) {
      rows.push(row(it.name, h('span', { class: 'food-src' }, 'Recent'), `${it.portion ? `${it.portion} · ` : ''}${fmt(it.kcal)} kcal`, () => pickAndClear([{ ...it }])));
    }
    const off = online.get(fold(q));
    if (off === 'loading') rows.push(h('p', { class: 'muted small' }, 'Searching Open Food Facts…'));
    else if (Array.isArray(off)) {
      for (const it of off) rows.push(row(it.name, sourceTag(it), `${it.portion} · ${fmt(it.kcal)} kcal`, () => pickAndClear([{ ...it }])));
    } else if (typeof off === 'string') rows.push(h('p', { class: 'muted small' }, off));
    rows.push(row(`Estimate “${q}”`, sourceTag({ source: 'ai' }), 'AI works it out from the words', async () => {
      results.replaceChildren(h('p', { class: 'muted small' }, 'Working it out…'));
      try {
        const est = await describeMeal(q);
        if (!est.isFood) { toast('That didn’t sound like food. Try other words.'); draw(); return; }
        pickAndClear(est.items);
      } catch (err) { toast(err.message); draw(); }
    }));
    if (asked === q) results.replaceChildren(...rows);
  };

  const searchOnline = async (q) => {
    const key = fold(q);
    if (q.length < 3 || online.has(key)) return;
    const status = await serverStatus();
    if (!status.connected) { online.set(key, 'Connect the server on the You page to search packaged foods too.'); draw(); return; }
    online.set(key, 'loading'); draw();
    try {
      online.set(key, (await searchProducts(q)).items);
    } catch (err) {
      online.delete(key);
      online.set(key, err.message);
    }
    if (fold(input.value) === key) draw();
  };

  input.addEventListener('input', () => {
    draw();
    clearTimeout(timer);
    timer = setTimeout(() => searchOnline(input.value.trim()), 700);
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); searchOnline(input.value.trim()); } });

  const box = h('div', { class: 'food-search' }, icon('search'), input,
    onScan ? h('button', { type: 'button', class: 'scan-btn', 'aria-label': 'Scan a barcode', onclick: onScan }, icon('scan')) : null);
  return { el: h('div', { class: 'stack tight' }, box, results), input };
}

// ---------- One item by hand ----------

const NUM_FIELDS = [
  ['kcal', 'Calories (kcal)'], ['protein', 'Protein (g)'], ['carbs', 'Carbs (g)'], ['fat', 'Fat (g)'],
  ['fiber', 'Fiber (g)'], ['sugar', 'Sugar (g)'], ['sodium', 'Sodium (mg)'],
];

/** Edit one item's name, portion and numbers. Resolves to the new item, 'remove', or null. */
export function editItem(it = {}, { canRemove = false } = {}) {
  return new Promise((resolve) => {
    const name = h('input', { type: 'text', value: it.name ?? '', placeholder: 'e.g. Chapati' });
    const portion = h('input', { type: 'text', value: it.portion ?? '', placeholder: 'e.g. 1 piece' });
    const nums = Object.fromEntries(NUM_FIELDS.map(([k]) => [k, h('input', {
      type: 'number', inputmode: 'decimal', min: 0, value: it[k] == null || it[k] === '' ? '' : String(it[k]), placeholder: k === 'kcal' ? 'Required' : 'Optional',
    })]));
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const actions = [];
    if (canRemove) actions.push({ label: 'Remove', kind: 'danger', onClick: () => finish('remove') });
    else actions.push({ label: 'Cancel', onClick: () => finish(null) });
    actions.push({
      label: 'Done', kind: 'primary', onClick: () => {
        const kcal = Number(nums.kcal.value);
        if (!name.value.trim() || !(kcal >= 0) || nums.kcal.value === '') { toast('Add a name and calories.'); return false; }
        const out = { ...it, name: name.value.trim(), portion: portion.value.trim(), source: it.source && it.source !== 'builtin' ? it.source : 'manual' };
        delete out.per; delete out.ref;
        for (const [k] of NUM_FIELDS) {
          const v = nums[k].value;
          if (v === '') delete out[k]; else out[k] = k === 'kcal' || k === 'sodium' ? Math.round(Number(v)) : Math.round(Number(v) * 10) / 10;
        }
        out.qty = 1;
        finish(out);
      },
    });
    const s = sheet(it.name ? 'Edit food' : 'Add food by hand', h('div', { class: 'stack' },
      field('Food', name), field('Portion', portion),
      h('div', { class: 'grid-2' }, NUM_FIELDS.map(([k, label]) => field(label, nums[k])))), actions);
    // Closing with ✕ or a tap outside counts as cancel.
    const watch = setInterval(() => { if (!document.body.contains(name)) { clearInterval(watch); finish(null); } }, 300);
    void s;
  });
}

export const stepQty = (it, d) => scaleItem(it, Math.min(20, Math.max(0.5, (Number(it.qty) || 1) + d)));

// ---------- Scan a barcode ----------

let detectorPromise;
/** The browser's barcode reader, or the bundled one (iPhone Safari has none built in). */
function barcodeDetector() {
  detectorPromise ??= (async () => {
    const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
    if ('BarcodeDetector' in window) {
      try {
        const ok = await window.BarcodeDetector.getSupportedFormats();
        if (formats.some((f) => ok.includes(f))) return new window.BarcodeDetector({ formats });
      } catch { /* use the bundled one */ }
    }
    await new Promise((resolve, reject) => {
      const s = h('script', { src: './vendor/barcode/barcode-detector.js' });
      s.onload = resolve; s.onerror = () => reject(new Error('Could not load the barcode reader.'));
      document.head.append(s);
    });
    const api = window.BarcodeDetectionAPI;
    const wasm = new URL('./vendor/barcode/zxing_reader.wasm', location.href).href;
    api.setZXingModuleOverrides({ locateFile: (path, prefix) => (path.endsWith('.wasm') ? wasm : prefix + path) });
    return new api.BarcodeDetector({ formats });
  })().catch((err) => { detectorPromise = null; throw err; });
  return detectorPromise;
}

/** Opens the camera until a barcode is read, then looks it up. Resolves to an item or null. */
export function scanBarcode() {
  return new Promise((resolve) => {
    const video = h('video', { playsinline: true, muted: true, autoplay: true });
    video.setAttribute('playsinline', '');
    const status = h('p', { class: 'muted small center', role: 'status' }, 'Point the camera at the barcode.');
    const code = h('input', { type: 'text', inputmode: 'numeric', placeholder: 'Or type the barcode number' });
    let stream; let stopped = false; let busy = false;
    const stop = () => { stopped = true; stream?.getTracks().forEach((t) => t.stop()); };
    let settled = false;
    const finish = (v) => { if (!settled) { settled = true; stop(); s.close(); resolve(v); } };

    const lookup = async (value) => {
      if (busy) return;
      busy = true;
      status.textContent = `Looking up ${value}…`;
      try {
        if (!(await serverStatus()).connected) throw new Error('Connect the server on the You page to look up barcodes.');
        const r = await lookupBarcode(value);
        if (r.found) { toast(`Found ${r.item.name}.`); finish(r.item); return; }
        status.textContent = `${value} isn’t in Open Food Facts yet. Search by name instead, or add it by hand.`;
      } catch (err) {
        status.textContent = err.message;
      }
      busy = false;
    };

    const s = sheet('Scan a barcode', h('div', { class: 'stack' },
      h('div', { class: 'scanner' }, video, h('div', { class: 'frame' })),
      status,
      h('div', { class: 'food-search' }, icon('scan'), code,
        h('button', { type: 'button', class: 'pill-btn', onclick: () => { const v = code.value.replace(/\D/g, ''); if (v.length >= 6) lookup(v); else toast('Type the full number.'); } }, 'Look up')),
      h('p', { class: 'muted tiny center' }, 'Product data from Open Food Facts, a free database anyone can add to.')),
    [{ label: 'Cancel', onClick: () => finish(null) }]);
    const watch = setInterval(() => { if (!document.body.contains(video)) { clearInterval(watch); finish(null); } }, 300);

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
        if (stopped) { stop(); return; }
        video.srcObject = stream;
        await video.play().catch(() => {});
        const detector = await barcodeDetector();
        const tick = async () => {
          if (stopped) return;
          if (!busy && video.readyState >= 2) {
            try {
              const found = await detector.detect(video);
              const value = found.find((b) => /^\d{6,14}$/.test(b.rawValue))?.rawValue;
              if (value) { navigator.vibrate?.(30); await lookup(value); }
            } catch { /* keep trying */ }
          }
          setTimeout(tick, 250);
        };
        tick();
      } catch (err) {
        status.textContent = err.name === 'NotAllowedError'
          ? 'Camera access was blocked. Allow it in Settings, or type the number below.'
          : `The camera isn’t available here (${err.message}). Type the number below.`;
      }
    })();
  });
}

// ---------- Say what you ate ----------

/** Speech to text where the phone offers it, always with a text box (the keyboard mic works too). */
export function sayMeal() {
  return new Promise((resolve) => {
    const text = h('textarea', { class: 'say-text', placeholder: 'e.g. Two boiled eggs, a slice of toast and black coffee' });
    const status = h('p', { class: 'muted small center', role: 'status' });
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    let rec = null;
    const mic = h('button', { type: 'button', class: 'mic-big', 'aria-label': 'Start talking' }, icon('mic'));
    const stopRec = () => { try { rec?.stop(); } catch { /* already stopped */ } rec = null; mic.classList.remove('live'); };
    if (Rec) {
      mic.addEventListener('click', () => {
        if (rec) { stopRec(); return; }
        rec = new Rec();
        rec.lang = navigator.language || 'en-US';
        rec.interimResults = true;
        rec.continuous = false;
        const before = text.value ? `${text.value.trim()} ` : '';
        rec.onresult = (e) => { text.value = before + [...e.results].map((r) => r[0].transcript).join(' '); };
        rec.onerror = (e) => { status.textContent = e.error === 'not-allowed' ? 'Microphone access was blocked. Type instead, or use the keyboard’s mic.' : 'Didn’t catch that. Try again or type it.'; stopRec(); };
        rec.onend = () => stopRec();
        mic.classList.add('live');
        status.textContent = 'Listening…';
        rec.start();
      });
    } else {
      status.textContent = 'Type it, or tap the mic on your keyboard to dictate.';
    }
    let settled = false;
    const finish = (v) => { if (!settled) { settled = true; stopRec(); resolve(v); } };
    const go = h('button', { type: 'button', class: 'btn primary' }, 'Work out calories');
    const s = sheet('Say what you ate', h('div', { class: 'stack' }, Rec ? mic : null, status, text, go), []);
    go.addEventListener('click', async () => {
      const words = text.value.trim();
      if (!words) { toast('Say or type what you ate first.'); return; }
      stopRec();
      go.disabled = true; go.textContent = 'Working it out…';
      try {
        if (!(await serverStatus()).connected) throw new Error('Connect the server on the You page to use this.');
        const est = await describeMeal(words);
        if (!est.isFood) throw new Error('That didn’t sound like food. Try other words.');
        s.close();
        finish({ ...est, said: words });
      } catch (err) {
        status.textContent = err.message;
        go.disabled = false; go.textContent = 'Try again';
      }
    });
    const watch = setInterval(() => { if (!document.body.contains(text)) { clearInterval(watch); finish(null); } }, 300);
    if (!Rec) setTimeout(() => text.focus(), 50);
  });
}

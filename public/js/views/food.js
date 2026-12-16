import * as db from '../db.js';
import { h, ring, sheet, field, toast, confirmSheet, icon } from '../ui.js';
import { lastNDays, activeFast } from '../lib/stats.js';
import { sumKcal, macros, mealsOn, recentMeals, fitSize, MEAL_TYPES, mealTypeAt } from '../lib/food.js';
import { searchFoods, foodById, itemFromFood } from '../lib/foods.js';
import { formatTime, formatWhen, toLocalInput, fromLocalInput } from '../lib/time.js';
import { serverStatus, estimateMeal } from '../server.js';
import { viaHealth } from '../lib/health.js';

export const title = 'Food';

const fmt = (n) => Math.round(n).toLocaleString();

export async function render(root) {
  const [meals, settings] = await Promise.all([db.all('meals'), db.getSettings()]);
  const goal = settings.calorieGoalKcal;
  const todays = mealsOn(meals, Date.now());
  const total = sumKcal(todays);
  const m = macros(todays.flatMap((x) => x.items?.length ? x.items : [x]));

  const r = ring({ size: 220, stroke: 16, className: `food ${total > goal ? 'over' : ''}` });
  r.set(total / goal);

  // Two pickers: the camera one opens the camera straight away; the other picks an existing
  // photo (on iPhone it shows Photo Library, Take Photo or Choose File).
  const picked = (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) photoFlow(f); };
  const cameraInput = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onchange: picked });
  const uploadInput = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: picked });

  const week = lastNDays(meals, 'kcal', 7);
  const maxDay = Math.max(goal, ...week.map((d) => d.total));
  const recent = recentMeals(meals);

  // Optional parts are null; filter them out because append() would print "null".
  root.append(...[
    h('section', { class: 'hero' },
      h('div', { class: 'ring-wrap' }, r.el,
        h('div', { class: 'ring-center' },
          h('div', { class: 'ring-label' }, 'Today'),
          h('div', { class: 'ring-big' }, fmt(total)),
          h('div', { class: 'ring-sub' }, total > goal ? `${fmt(total - goal)} kcal over` : `of ${fmt(goal)} kcal`)))),
    (m.protein || m.carbs || m.fat) ? h('div', { class: 'stats-row' },
      stat('Protein', `${fmt(m.protein)} g`), stat('Carbs', `${fmt(m.carbs)} g`), stat('Fat', `${fmt(m.fat)} g`)) : null,
    h('div', { class: 'log-actions' },
      h('button', { class: 'round-btn primary', 'aria-label': 'Snap a meal', title: 'Snap a meal', onclick: () => cameraInput.click() }, icon('camera')),
      h('button', { class: 'round-btn primary', 'aria-label': 'Upload a meal photo', title: 'Upload a meal photo', onclick: () => uploadInput.click() }, icon('gallery')),
      h('button', { class: 'round-btn primary', 'aria-label': 'Add food by hand', title: 'Add food by hand', onclick: () => openEditor({ source: 'manual' }) }, icon('pencil'))),
    cameraInput, uploadInput,
    recent.length ? h('div', { class: 'stack tight' },
      h('span', { class: 'muted small' }, 'Log again'),
      h('div', { class: 'chips left' }, recent.map((x) =>
        h('button', { class: 'chip', onclick: () => relog(x) }, `${x.name} · ${fmt(x.kcal)}`)))) : null,
    h('div', { class: 'card' },
      h('div', { class: 'chart-head' }, h('span', { class: 'muted small' }, 'Last 7 days'), h('span', { class: 'muted small' }, `Goal ${fmt(goal)} kcal`)),
      h('div', { class: 'bars' }, week.map((d) =>
        h('div', { class: 'bar-col' },
          h('div', { class: 'bar-track' },
            h('div', { class: `bar food ${d.total > goal ? 'over' : ''}`, style: `height:${(d.total / maxDay) * 100}%` })),
          h('span', { class: 'muted tiny' }, new Date(d.ts).toLocaleDateString([], { weekday: 'narrow' })))))),
    h('h3', { class: 'section-title' }, 'Today'),
    todays.length
      ? h('ul', { class: 'list' }, todays.map((x) =>
          h('li', { class: 'row', onclick: () => openEditor({ meal: x }) },
            x.photo ? h('img', { class: 'thumb', src: x.photo, alt: '' }) : h('span', { class: 'thumb none' }, icon('plate')),
            h('div', { class: 'grow' }, h('strong', {}, x.name), h('div', { class: 'muted small' }, formatTime(x.at) + viaHealth(x))),
            h('strong', {}, `${fmt(x.kcal)}`), h('span', { class: 'muted small' }, 'kcal'))))
      : h('p', { class: 'empty' }, 'Snap or upload a photo of your meal to get a calorie estimate, or add one by hand.'),
  ].filter(Boolean));
}

const stat = (k, v) => h('div', { class: 'stat' }, h('strong', {}, v), h('span', {}, k));

// ---------- Photos ----------

async function loadImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function toJpeg(img, max, quality) {
  const { width, height } = fitSize(img.naturalWidth, img.naturalHeight, max);
  const canvas = h('canvas', { width, height });
  canvas.getContext('2d').drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', quality);
}

async function photoFlow(file) {
  let img;
  try { img = await loadImage(file); } catch { toast('Could not open that photo.'); return; }
  const forAi = toJpeg(img, 1024, 0.8);   // sent for the estimate, not stored
  const thumb = toJpeg(img, 240, 0.7);    // kept with the meal (small, so backups stay small)

  const status = await serverStatus();
  if (!status.connected || !status.ai) {
    toast(status.connected ? 'Photo estimates are not set up on the server yet.' : 'Connect the server in Settings to get photo estimates.');
    openEditor({ source: 'photo', photo: thumb });
    return;
  }

  const note = h('input', { type: 'text', placeholder: 'e.g. 2 chapati, large plate', enterkeyhint: 'go' });
  const msg = h('p', { class: 'muted small center', role: 'status' });
  const go = h('button', { type: 'button', class: 'btn primary' }, 'Estimate calories');
  const s = sheet('New meal', h('div', { class: 'stack' },
    h('img', { class: 'preview', src: thumb, alt: 'Your meal' }),
    field('Anything to add? (optional)', note),
    msg, go,
    h('button', { type: 'button', class: 'btn ghost', onclick: () => { s.close(); openEditor({ source: 'photo', photo: thumb }); } }, 'Skip, I’ll enter it myself')));

  const run = async () => {
    go.disabled = true;
    go.textContent = 'Looking at your meal…';
    msg.textContent = 'This takes a few seconds.';
    try {
      const est = await estimateMeal({ image: forAi.split(',')[1], note: note.value });
      s.close();
      if (!est.isFood) { toast('I couldn’t see any food in that photo.'); openEditor({ source: 'photo', photo: thumb }); return; }
      openEditor({ source: 'photo', photo: thumb, estimate: est });
    } catch (err) {
      go.disabled = false;
      go.textContent = 'Try again';
      msg.textContent = err.message;
    }
  };
  go.addEventListener('click', run);
  note.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); run(); } });
}

// ---------- Add / edit ----------

const STEP = 0.5;
const fmtQty = (q) => (q % 1 ? q.toFixed(1) : String(q));

/** One editable item: food name with suggestions from the built-in list, calories, and portions when it came from the list. */
function itemRow(it, i, { refresh, remove }) {
  const nameIn = h('input', { type: 'text', value: it.name, placeholder: 'Food', 'aria-label': 'Food', autocomplete: 'off' });
  const kcalIn = h('input', { type: 'number', inputmode: 'numeric', min: 0, value: it.kcal === '' ? '' : String(it.kcal), placeholder: 'kcal', 'aria-label': 'Calories' });
  const meta = h('div', { class: 'item-meta' });
  const hints = h('div', { class: 'food-hints', role: 'listbox' });

  const forgetFood = () => { for (const k of ['ref', 'qty', 'portion', 'protein', 'carbs', 'fat']) delete it[k]; };
  const drawMeta = () => {
    const food = it.ref && foodById(it.ref);
    if (food) {
      const step = (d) => {
        const qty = Math.min(10, Math.max(STEP, (it.qty ?? 1) + d));
        Object.assign(it, itemFromFood(food, qty));
        kcalIn.value = String(it.kcal);
        drawMeta(); refresh();
      };
      meta.replaceChildren(
        h('span', { class: 'muted tiny' }, `${food.portion} · about ${fmt(food.kcal)} kcal each`),
        h('span', { class: 'qty' },
          h('button', { type: 'button', class: 'qty-btn', 'aria-label': 'Fewer portions', onclick: () => step(-STEP) }, '−'),
          h('span', { class: 'qty-n', 'aria-label': 'Portions' }, `× ${fmtQty(it.qty ?? 1)}`),
          h('button', { type: 'button', class: 'qty-btn', 'aria-label': 'More portions', onclick: () => step(STEP) }, '+')));
    } else {
      meta.replaceChildren(it.portion ? h('span', { class: 'muted tiny' }, it.portion) : '');
    }
  };
  const drawHints = (query) => {
    const found = searchFoods(query);
    hints.replaceChildren(...found.map((food) => h('button', {
      type: 'button', class: 'food-hint', role: 'option',
      onclick: () => {
        Object.assign(it, itemFromFood(food, 1));
        nameIn.value = it.name;
        kcalIn.value = String(it.kcal);
        hints.replaceChildren();
        drawMeta(); refresh();
      },
    }, h('span', {}, h('strong', {}, food.name), h('span', { class: 'muted tiny' }, ` ${food.portion}`)), h('span', { class: 'muted small' }, `${fmt(food.kcal)} kcal`))));
  };

  nameIn.addEventListener('input', (e) => {
    it.name = e.target.value;
    const food = it.ref && foodById(it.ref);
    if (food && it.name.trim().toLowerCase() !== food.name.toLowerCase()) { forgetFood(); drawMeta(); }
    drawHints(it.name);
  });
  kcalIn.addEventListener('input', (e) => {
    it.kcal = e.target.value === '' ? '' : Math.max(0, Math.round(Number(e.target.value)));
    // Typed calories are the person's own number, so the list's portion and macros no longer apply.
    if (it.ref) { const kcal = it.kcal; forgetFood(); it.kcal = kcal; drawMeta(); }
    refresh();
  });
  drawMeta();

  return h('div', { class: 'item' },
    h('div', { class: 'item-row' }, nameIn, kcalIn,
      remove && h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Remove', onclick: remove }, '✕')),
    meta, hints);
}

function openEditor({ meal, source = meal?.source ?? 'manual', photo = meal?.photo, estimate }) {
  const items = (meal?.items ?? estimate?.items ?? []).map((it) => ({ ...it }));
  if (!items.length) items.push({ name: meal?.name ?? '', kcal: meal?.kcal ?? '' });

  const openedAt = meal?.at ?? Date.now();
  const when = h('input', { type: 'datetime-local', value: toLocalInput(openedAt) });
  // Meal type is picked from a list; "Other" lets you type your own name.
  const saved = meal?.name ?? '';
  const isOther = Boolean(meal) && !MEAL_TYPES.includes(saved);
  const mealType = h('select', { 'aria-label': 'Meal' },
    [...MEAL_TYPES, 'Other'].map((t) => h('option', { value: t }, t === 'Other' ? 'Other…' : t)));
  mealType.value = isOther ? 'Other' : (saved || mealTypeAt(openedAt));
  const name = h('input', { type: 'text', placeholder: 'Name this meal', value: isOther ? saved : '', hidden: !isOther });
  let picked = Boolean(meal);
  mealType.addEventListener('change', () => {
    picked = true;
    name.hidden = mealType.value !== 'Other';
    if (!name.hidden) name.focus();
  });
  // Until you pick one yourself, the type follows the time you set.
  when.addEventListener('change', () => {
    const at = fromLocalInput(when.value);
    if (!picked && Number.isFinite(at)) mealType.value = mealTypeAt(at);
  });
  const totalEl = h('strong', {});
  const list = h('div', { class: 'stack tight' });

  const refresh = () => { totalEl.textContent = `${fmt(sumKcal(items))} kcal`; };
  const drawItems = () => {
    list.replaceChildren(...items.map((it, i) => itemRow(it, i, { refresh, remove: items.length > 1 && (() => { items.splice(i, 1); drawItems(); }) })));
    refresh();
  };
  drawItems();

  const body = h('div', { class: 'stack' },
    photo && h('img', { class: 'preview', src: photo, alt: '' }),
    estimate && h('p', { class: 'muted small' },
      `Estimate confidence: ${estimate.confidence}.`, estimate.notes ? ` ${estimate.notes}` : '', ' Adjust anything that looks off.'),
    h('label', { class: 'field' }, h('span', {}, 'Meal'), h('div', { class: 'select-wrap' }, mealType), name),
    h('div', { class: 'stack tight' }, h('span', { class: 'muted small' }, 'Items and calories'),
      h('p', { class: 'muted tiny' }, 'Start typing a food to fill in its calories from the built-in list. Those values are approximate, so change them if your portion differs.'),
      list,
      h('button', { type: 'button', class: 'btn ghost small-btn', onclick: () => { items.push({ name: '', kcal: '' }); drawItems(); } }, '+ Add item')),
    h('div', { class: 'total-row' }, h('span', { class: 'muted' }, 'Total'), totalEl),
    field('When', when));

  const actions = [];
  if (meal) {
    actions.push({
      label: 'Delete', kind: 'danger',
      onClick: async () => {
        if (!(await confirmSheet('Delete this meal?', 'This cannot be undone.'))) return false;
        await db.remove('meals', meal.id);
      },
    });
  } else {
    actions.push({ label: 'Cancel' });
  }
  actions.push({
    label: 'Save', kind: 'primary',
    onClick: async () => {
      const clean = items.filter((it) => it.name.trim() || Number(it.kcal) > 0)
        .map((it) => ({ ...it, name: it.name.trim() || 'Food', kcal: Number(it.kcal) || 0 }));
      // The time field has no seconds; keep the exact time unless it was changed.
      const at = when.value === toLocalInput(openedAt) ? (meal?.at ?? Date.now()) : fromLocalInput(when.value);
      if (!clean.length || !(sumKcal(clean) > 0)) { toast('Add at least one item with calories.'); return false; }
      if (!Number.isFinite(at)) { toast('Pick a time.'); return false; }
      const record = {
        ...(meal ?? {}),
        at,
        name: mealType.value === 'Other' ? (name.value.trim() || clean.map((it) => it.name).join(', ').slice(0, 60)) : mealType.value,
        kcal: sumKcal(clean),
        items: clean,
        ...macros(clean),
        source,
        ...(photo ? { photo } : {}),
        ...(estimate ? { confidence: estimate.confidence } : {}),
      };
      await db.put('meals', record);
      if (!meal) afterLog(record);
    },
  });
  sheet(meal ? 'Edit meal' : 'Add meal', body, actions);
}

async function relog(x) {
  const { id, at, ...rest } = x;
  const rec = await db.put('meals', { ...rest, at: Date.now(), source: 'repeat' });
  toast(`Logged ${x.name}.`, { action: 'Undo', onAction: () => db.remove('meals', rec.id) });
  afterLog(rec, { quiet: true });
}

/** Eating during a fast usually means the fast is over, so offer to end it. */
async function afterLog(meal, { quiet = false } = {}) {
  const current = activeFast(await db.all('fasts'));
  if (current && meal.at > current.start) {
    toast('Meal logged. Your fast is still running.', {
      action: 'End fast', ms: 6000,
      onAction: () => db.put('fasts', { ...current, end: meal.at }).then(() => toast(`Fast ended ${formatWhen(meal.at)}.`)),
    });
  } else if (!quiet) {
    toast(`Logged ${fmt(meal.kcal)} kcal.`);
  }
}

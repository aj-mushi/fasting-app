import * as db from '../db.js';
import { h, ring, sheet, field, toast, confirmSheet, icon } from '../ui.js';
import { lastNDays, activeFast } from '../lib/stats.js';
import { sumKcal, macros, mealsOn, recentMeals, fitSize, MEAL_TYPES, mealTypeAt, mealItems, hasMicros, toSaved, savedMatch } from '../lib/food.js';
import { targetsFrom } from '../lib/nutrition.js';
import { iconSvg } from '../icons.js';
import { foodSearch, editItem, stepQty, scanBarcode, sayMeal, sourceTag, mini } from './food-add.js';
import { macroBar, macroLegend } from './targets.js';
import { formatTime, formatWhen, toLocalInput, fromLocalInput } from '../lib/time.js';
import { serverStatus, estimateMeal } from '../server.js';
import { viaHealth } from '../lib/health.js';

export const title = 'Food';

const fmt = (n) => Math.round(n).toLocaleString();

export async function render(root) {
  const [meals, settings] = await Promise.all([db.all('meals'), db.getSettings()]);
  const t = targetsFrom(settings);
  const goal = t.kcal;
  const todays = mealsOn(meals, Date.now());
  const total = sumKcal(todays);
  const m = macros(todays.flatMap(mealItems));
  const saved = settings.savedMeals ?? [];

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
  const act = (name, label, onclick) => h('button', { type: 'button', 'aria-label': label, onclick }, icon(name), h('span', {}, label));

  // Optional parts are null; filter them out because append() would print "null".
  root.append(...[
    h('section', { class: 'hero' },
      h('div', { class: 'ring-wrap' }, r.el,
        h('div', { class: 'ring-center' },
          h('div', { class: 'ring-label' }, 'Today'),
          h('div', { class: 'ring-big' }, fmt(total)),
          h('div', { class: 'ring-sub' }, total > goal ? `${fmt(total - goal)} kcal over` : `of ${fmt(goal)} kcal`)))),
    caloriesMacrosCard(total, m, t, todays.flatMap(mealItems)),
    // Search is the main way in; photo, barcode and voice sit beside it.
    h('div', { class: 'food-entry' },
      h('button', { type: 'button', class: 'food-search-btn', onclick: () => openEditor({ source: 'manual', focusSearch: true }) },
        icon('search'), h('span', {}, 'Search foods, e.g. ugali, chips mayai')),
      h('div', { class: 'action-bar' },
        act('camera', 'Photo', () => photoMenu(cameraInput, uploadInput)),
        act('scan', 'Scan', async () => { const it = await scanBarcode(); if (it) openEditor({ source: 'barcode', items: [it] }); }),
        act('mic', 'Say it', async () => { const est = await sayMeal(); if (est) openEditor({ source: 'voice', estimate: est }); }))),
    cameraInput, uploadInput,
    saved.length ? h('div', { class: 'sec-head' }, h('span', { class: 't' }, icon('bookmark'), 'Saved'),
      h('button', { class: 'link small', onclick: () => manageSaved(saved) }, 'Edit')) : null,
    saved.length ? h('div', { class: 'saved-row' }, saved.map((x) =>
      h('button', { class: 'saved-chip', onclick: () => logSaved(x) },
        h('span', { class: 't' }, icon('plate')), h('span', {}, h('strong', {}, x.name), h('small', {}, `${fmt(x.kcal)} kcal`))))) : null,
    !saved.length && recent.length ? h('div', { class: 'stack tight' },
      h('span', { class: 'muted small' }, 'Log again · tap the bookmark on a meal to keep it in Saved'),
      h('div', { class: 'chips left' }, recent.map((x) =>
        h('button', { class: 'chip', onclick: () => relog(x) }, `${x.name} · ${fmt(x.kcal)}`)))) : null,
    h('h3', { class: 'section-title' }, 'Today'),
    todays.length
      ? h('div', { class: 'list' }, todays.map((x) => mealRow(x, saved)))
      : h('p', { class: 'empty' }, 'Search, snap a photo, scan or say what you ate, and the calories and macros fill in for you.'),
    h('div', { class: 'card' },
      h('div', { class: 'chart-head' }, h('span', { class: 'muted small' }, 'Last 7 days'), h('span', { class: 'muted small' }, `Goal ${fmt(goal)} kcal`)),
      h('div', { class: 'bars' }, week.map((d) =>
        h('div', { class: 'bar-col' },
          h('div', { class: 'bar-track' },
            h('div', { class: `bar food ${d.total > goal ? 'over' : ''}`, style: `height:${(d.total / maxDay) * 100}%` })),
          h('span', { class: 'muted tiny' }, new Date(d.ts).toLocaleDateString([], { weekday: 'narrow' })))))),
  ].filter(Boolean));
}

/** Today against the targets: calories, protein, carbs, fat, then fiber, sugar and sodium. */
function caloriesMacrosCard(total, m, t, items) {
  const left = t.kcal - total;
  const macro = (k, label) => h('div', { class: 'm' },
    h('div', { class: 'track-bar' }, h('b', { class: `m-${k}`, style: `width:${Math.min(100, (m[k] / t[k]) * 100 || 0)}%` })),
    h('strong', { class: m[k] > t[k] * 1.1 ? 'over' : '' }, `${fmt(m[k])} / ${fmt(t[k])} g`), h('span', {}, label));
  const micro = (k, label, unit, max) => h('span', { class: max && m[k] > t[k] ? 'over' : '' }, `${label} `, h('b', {}, unit === 'mg' ? (m[k] / 1000).toFixed(1) : fmt(m[k])), `/${unit === 'mg' ? (t[k] / 1000).toFixed(1) : fmt(t[k])} g`);
  return h('a', { class: 'card cm-card plain', href: '#/targets' },
    h('div', { class: 'cm-head' }, h('span', { class: 'cm-ico' }, icon('flame')),
      h('div', { class: 'grow' }, h('strong', {}, 'Calories & Macros'),
        h('div', { class: 'muted small' }, `${fmt(total)} of ${fmt(t.kcal)} kcal · ${left >= 0 ? `${fmt(left)} left` : `${fmt(-left)} over`}`)),
      icon('forward', 'chev')),
    h('div', { class: 'macro3' }, macro('protein', 'Protein'), macro('carbs', 'Carbs'), macro('fat', 'Fat')),
    hasMicros(items) || !items.length
      ? h('div', { class: 'micro-line' }, micro('fiber', 'Fiber', 'g'), micro('sugar', 'Sugar', 'g', true), micro('sodium', 'Sodium', 'mg', true))
      : h('div', { class: 'micro-line' }, h('span', {}, 'Fiber, sugar and sodium show for foods that list them.')));
}

function mealRow(x, saved) {
  const items = mealItems(x);
  const isSaved = Boolean(savedMatch(saved, x));
  const toggle = h('button', { type: 'button', class: `save-ic ${isSaved ? 'on' : ''}`, 'aria-label': isSaved ? 'Remove from Saved' : 'Keep in Saved',
    onclick: (e) => { e.stopPropagation(); toggleSaved(x); } }, h('span', { class: 'ico', html: iconSvg(isSaved ? 'bookmarked' : 'bookmark') }));
  return h('div', { class: 'meal', onclick: () => openEditor({ meal: x }) },
    h('div', { class: 'meal-top' },
      x.photo ? h('img', { class: 'thumb', src: x.photo, alt: '' }) : h('span', { class: 'thumb none' }, icon('plate')),
      h('div', { class: 'grow' }, h('strong', {}, x.name),
        h('div', { class: 'muted small' }, `${formatTime(x.at)}${viaHealth(x)}`, (x.protein || x.carbs || x.fat) ? ' · ' : '', (x.protein || x.carbs || x.fat) ? mini(x) : '')),
      toggle, h('strong', {}, fmt(x.kcal))),
    items.length > 1 || (items[0] && items[0] !== x && items[0].name !== x.name)
      ? h('div', { class: 'meal-items' }, items.slice(0, 6).map((it) => h('span', {}, `${it.name}${Number(it.qty) > 1 ? ` ×${fmtQty(Number(it.qty))}` : ''}`)))
      : null);
}

async function toggleSaved(meal) {
  const s = await db.getSettings();
  const list = s.savedMeals ?? [];
  const found = savedMatch(list, meal);
  if (found) {
    await db.setSetting('savedMeals', list.filter((x) => x !== found));
    toast(`Removed ${found.name} from Saved.`);
    return;
  }
  const rec = toSaved(meal, db.newId());
  await db.setSetting('savedMeals', [rec, ...list].slice(0, 30));
  if (!meal.savedId) await db.put('meals', { ...meal, savedId: rec.id });
  toast(`Saved ${rec.name}. Tap it under Saved to log it again.`);
}

async function logSaved(x) {
  const items = x.items.map(({ per, ...it }) => it);
  const at = Date.now();
  const rec = await db.put('meals', { at, name: mealTypeAt(at), kcal: sumKcal(items), items, ...macros(items), source: 'saved', savedId: x.id });
  toast(`Logged ${x.name}.`, { action: 'Undo', onAction: () => db.remove('meals', rec.id) });
  afterLog(rec, { quiet: true });
}

function manageSaved(list) {
  const body = h('div', { class: 'list flat' });
  let items = [...list];
  const draw = () => body.replaceChildren(...items.map((x) =>
    h('div', { class: 'row' }, h('div', { class: 'grow' }, h('strong', {}, x.name), h('div', { class: 'muted small' }, `${fmt(x.kcal)} kcal · ${x.items.length} ${x.items.length === 1 ? 'food' : 'foods'}`)),
      h('button', { class: 'icon-btn', 'aria-label': `Remove ${x.name}`, onclick: () => { items = items.filter((y) => y !== x); draw(); } }, '✕'))));
  draw();
  sheet('Saved meals', body, [{ label: 'Cancel' }, { label: 'Done', kind: 'primary', onClick: () => db.setSetting('savedMeals', items) }]);
}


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

/**
 * Add or edit a meal: its foods one per line with portions, a search box to add more, and the
 * meal's total calories, macros and fiber/sugar/sodium.
 */
/** One camera button: take a photo now or pick one you already have. */
function photoMenu(cameraInput, uploadInput) {
  const pick = (input) => () => { dlg.close(); input.click(); };
  const dlg = sheet('Add a meal photo', h('div', { class: 'photo-menu' },
    h('button', { type: 'button', class: 'btn tile', onclick: pick(cameraInput) }, icon('camera'), h('span', {}, 'Take photo')),
    h('button', { type: 'button', class: 'btn tile', onclick: pick(uploadInput) }, icon('gallery'), h('span', {}, 'Choose from library'))));
}

export function openEditor({ meal, source = meal?.source ?? 'manual', photo = meal?.photo, estimate, items: given, focusSearch = false }) {
  const items = (meal ? mealItems(meal) : given ?? estimate?.items ?? []).map((it) => ({ ...it }));

  const openedAt = meal?.at ?? Date.now();
  const when = h('input', { type: 'datetime-local', value: toLocalInput(openedAt) });
  // Meal type is picked from a list; "Other" lets you type your own name.
  const savedName = meal?.name ?? '';
  const isOther = Boolean(meal) && !MEAL_TYPES.includes(savedName);
  const mealType = h('select', { 'aria-label': 'Meal' },
    [...MEAL_TYPES, 'Other'].map((t) => h('option', { value: t }, t === 'Other' ? 'Other…' : t)));
  mealType.value = isOther ? 'Other' : (savedName || mealTypeAt(openedAt));
  const name = h('input', { type: 'text', placeholder: 'Name this meal', value: isOther ? savedName : '', hidden: !isOther });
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

  const list = h('div', {});
  const totals = h('div', { class: 'card meal-total stack tight' });

  const drawTotals = () => {
    const sum = macros(items);
    const kcal = sumKcal(items);
    totals.replaceChildren(
      h('div', { class: 'chart-head' }, h('strong', {}, 'Meal total'), h('strong', {}, `${fmt(kcal)} kcal`)),
      macroBar(sum), macroLegend(sum),
      hasMicros(items) ? h('div', { class: 'micro-line' },
        h('span', {}, 'Fiber ', h('b', {}, fmt(sum.fiber)), ' g'), h('span', {}, 'Sugar ', h('b', {}, fmt(sum.sugar)), ' g'),
        h('span', {}, 'Sodium ', h('b', {}, (sum.sodium / 1000).toFixed(1)), ' g')) : '');
    totals.hidden = !items.length;
  };
  const drawItems = () => {
    list.replaceChildren(...(items.length ? items.map((it, i) => h('div', { class: 'irow' },
      h('button', { type: 'button', class: 'nm', onclick: async () => {
        const out = await editItem(it, { canRemove: true });
        if (out === 'remove') items.splice(i, 1); else if (out) items[i] = out;
        drawItems();
      } }, it.name),
      h('span', { class: 'kc' }, fmt(Number(it.kcal) || 0)),
      h('span', { class: 'sub' }, sourceTag(it) ?? '', it.portion ? h('span', {}, it.portion.replace(/^[\d.]+ × /, '')) : '', mini(it)),
      h('span', { class: 'qty' },
        h('button', { type: 'button', class: 'qty-btn', 'aria-label': 'Less', onclick: () => {
          if ((Number(it.qty) || 1) <= 0.5) { items.splice(i, 1); } else items[i] = stepQty(it, -STEP);
          drawItems();
        } }, '−'),
        h('span', { class: 'qty-n' }, fmtQty(Number(it.qty) || 1)),
        h('button', { type: 'button', class: 'qty-btn', 'aria-label': 'More', onclick: () => { items[i] = stepQty(it, STEP); drawItems(); } }, '+'))))
      : [h('p', { class: 'muted small' }, 'Search above, scan a barcode, or add a food by hand.')]));
    drawTotals();
    headTitle.textContent = items.length ? `${mealType.value === 'Other' ? (name.value || 'Meal') : mealType.value} · ${fmt(sumKcal(items))} kcal` : (meal ? 'Edit meal' : 'Add meal');
  };
  const addItems = (more) => { items.push(...more.map((it) => ({ ...it }))); drawItems(); };

  const search = foodSearch({
    onPick: addItems,
    onScan: async () => { const it = await scanBarcode(); if (it) addItems([it]); },
  });

  const body = h('div', { class: 'stack' },
    photo && h('img', { class: 'preview', src: photo, alt: '' }),
    estimate?.said && h('p', { class: 'quote-said' }, `“${estimate.said}”`),
    estimate && estimate.confidence && h('p', { class: 'muted small' },
      `Estimate confidence: ${estimate.confidence}.`, estimate.notes ? ` ${estimate.notes}` : '', ' Adjust anything that looks off.'),
    search.el,
    list,
    h('button', { type: 'button', class: 'btn ghost small-btn', onclick: async () => { const it = await editItem({}); if (it) addItems([it]); } }, '+ Add a food by hand'),
    totals,
    h('label', { class: 'field' }, h('span', {}, 'Meal'), h('div', { class: 'select-wrap' }, mealType), name),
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
      const clean = items.filter((it) => it.name?.trim() || Number(it.kcal) > 0)
        .map((it) => ({ ...it, name: it.name?.trim() || 'Food', kcal: Number(it.kcal) || 0 }));
      // The time field has no seconds; keep the exact time unless it was changed.
      const at = when.value === toLocalInput(openedAt) ? (meal?.at ?? Date.now()) : fromLocalInput(when.value);
      if (!clean.length || !(sumKcal(clean) > 0)) { toast('Add at least one food with calories.'); return false; }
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
        ...(estimate?.confidence ? { confidence: estimate.confidence } : {}),
      };
      await db.put('meals', record);
      if (!meal) afterLog(record);
    },
  });
  sheet(meal ? 'Edit meal' : 'Add meal', body, actions);
  const headTitle = body.closest('dialog').querySelector('header h2');
  mealType.addEventListener('change', drawItems);
  drawItems();
  if (focusSearch) setTimeout(() => search.input.focus(), 60);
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

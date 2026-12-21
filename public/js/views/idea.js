import * as db from '../db.js';
import { h, icon, sheet, field, toast } from '../ui.js';
import { pickIdea, mealTarget } from '../lib/ideas.js';
import { macros, sumKcal, mealsOn, mealTypeAt } from '../lib/food.js';
import { targetsFrom } from '../lib/nutrition.js';
import { mealIdea } from '../server.js';
import { HOUR } from '../lib/time.js';
import { mini } from './food-add.js';
import { openEditor } from './food.js';
import { editPrefs } from './prefs.js';
import { addToGroceries } from './grocery.js';

// "Break your fast with…" on the Fast tab: one meal idea that fits what is left of today's
// calories and your food preferences. A built-in idea shows at once with no server; Ask AI asks
// for one fitted more closely (and can take a request like "something with fish").

/** Show the card in the last 3 hours of a fast and between fasts, unless turned off. */
export const SHOW_BEFORE_GOAL = 3 * HOUR;

// The idea on screen survives re-renders until the day or your preferences change.
let state = { key: '', idea: null, skip: [] };

export function ideaCard({ settings, meals, current, lastEnd, now = Date.now() }) {
  if (settings.mealIdeaCard === false) return null;
  if (current && current.start + current.goalHours * HOUR - now > SHOW_BEFORE_GOAL) return null;

  const today = mealsOn(meals, now);
  const t = targetsFrom(settings);
  const eaten = macros(today.flatMap((m) => (m.items?.length ? m.items : [m])));
  const kcalLeft = Math.round(t.kcal - sumKcal(today));
  const left = { kcalLeft, proteinLeft: Math.round(t.protein - eaten.protein), carbsLeft: Math.round(t.carbs - eaten.carbs), fatLeft: Math.round(t.fat - eaten.fat) };
  // Breaking a fast: one is running, or one ended in the last 3 hours and nothing is logged since.
  const breaking = Boolean(current) || (lastEnd && now - lastEnd < 3 * HOUR && !meals.some((m) => m.at > lastEnd));
  const prefs = settings.foodPrefs ?? {};

  const key = `${new Date(now).toDateString()}|${JSON.stringify(prefs)}`;
  if (state.key !== key) state = { key, idea: null, skip: [] };
  if (!state.idea) {
    state.idea = pickIdea({ ...left, dailyKcal: t.kcal, prefs, breaking });
    if (state.idea) state.skip.push(state.idea.id);
  }
  if (!state.idea) return null; // preferences rule out every built-in idea and none was asked for

  const card = h('section', { class: 'card idea-card' });
  let busy = false;

  const another = () => {
    const next = pickIdea({ ...left, dailyKcal: t.kcal, prefs, breaking, skip: state.skip });
    if (next) {
      if (state.skip.includes(next.id)) state.skip = [next.id]; // came round to the start again
      else state.skip.push(next.id);
      state.idea = next;
    }
    draw();
  };

  const askAi = () => {
    const input = h('textarea', { rows: 2, placeholder: 'Optional, e.g. something warm with fish, ready in 20 minutes' });
    sheet('Ask for a meal idea', h('div', { class: 'stack' },
      field('What are you in the mood for?', input),
      h('p', { class: 'muted tiny' }, `Sends the calories and macros you have left (${kcalLeft} kcal), your food preferences and what you type. Nothing else.`)), [
      { label: 'Cancel' },
      { label: 'Get idea', kind: 'primary', onClick: () => { fetchAi(input.value); } },
    ]);
  };

  const fetchAi = async (ask = '') => {
    busy = true;
    draw();
    try {
      const idea = await mealIdea({
        ...left, target: mealTarget(kcalLeft, t.kcal, breaking), breaking, prefs, ask: ask.trim(),
        mealType: mealTypeAt(now), avoid: [state.idea?.name].filter(Boolean),
      });
      if (!idea?.items?.length) throw new Error('No idea came back. Try again.');
      state.idea = idea;
    } catch (err) {
      toast(err.status === 503 ? 'AI isn’t set up on the server yet. Here’s a built-in idea instead.' : (err.message || 'Could not get an idea. Try again.'));
    }
    busy = false;
    draw();
  };

  const logIt = () => openEditor({ items: state.idea.items, source: state.idea.source === 'ai' ? 'ai' : 'idea' });

  const groceries = async () => {
    const added = await addToGroceries(state.idea.groceries, state.idea.name);
    toast(added ? `Added ${added} item${added === 1 ? '' : 's'} to your grocery list.` : 'Everything is already on your grocery list.', {
      action: 'Open', onAction: () => { location.hash = '#/explore?tab=grocery'; },
    });
  };

  function draw() {
    const idea = state.idea;
    const kcal = sumKcal(idea.items);
    card.replaceChildren(
      h('div', { class: 'idea-head' },
        h('span', { class: 'idea-ico' }, icon('idea')),
        h('strong', { class: 'grow' }, breaking ? 'Break your fast with…' : 'Next meal idea'),
        h('button', { type: 'button', class: 'link small', onclick: () => editPrefs(settings) }, 'Preferences')),
      busy
        ? h('div', { class: 'idea-body loading' }, h('span', { class: 'idea-emoji' }, '…'), h('span', { class: 'muted' }, 'Thinking of something that fits…'))
        : h('div', { class: 'idea-body' },
          h('span', { class: 'idea-emoji', 'aria-hidden': 'true' }, idea.emoji),
          h('div', { class: 'grow stack tight' },
            h('strong', { class: 'idea-name' }, idea.name),
            h('div', { class: 'idea-meta' }, h('span', { class: 'idea-kcal' }, `${kcal} kcal`), mini(macros(idea.items)),
              idea.source === 'ai' ? h('span', { class: 'food-src ai' }, 'AI') : null),
            idea.why ? h('span', { class: 'muted small' }, idea.why) : null,
            h('div', { class: 'meal-items' }, idea.items.map((it) => h('span', {}, it.name))))),
      h('div', { class: 'idea-actions' },
        h('button', { class: 'btn primary', disabled: busy, onclick: logIt }, 'Log it'),
        h('button', { class: 'btn', disabled: busy, onclick: groceries }, icon('cart', 'btn-ico'), 'Groceries'),
        h('button', { class: 'btn icon-only', disabled: busy, 'aria-label': 'Another idea', title: 'Another idea', onclick: another }, icon('refresh')),
        h('button', { class: 'btn icon-only ai', disabled: busy, 'aria-label': 'Ask AI', title: 'Ask AI', onclick: askAi }, icon('sparkle'))),
      kcalLeft < 300 && !busy ? h('p', { class: 'muted tiny' }, kcalLeft > 0 ? `Only ${kcalLeft} kcal left today, so this is a small portion of your day’s target.` : 'You’ve reached today’s calorie target. This is for your next meal.') : '',
    );
  }
  draw();
  return card;
}

/** For tests and sign-out: forget the idea on screen. */
export const resetIdea = () => { state = { key: '', idea: null, skip: [] }; };

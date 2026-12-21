import * as db from '../db.js';
import { h, icon, sheet, field } from '../ui.js';
import { BUDGETS, prefsSummary, words } from '../lib/ideas.js';

// Food preferences (You page): what you like, what you don't, allergies and budget. Meal ideas on
// the Fast tab follow them, both the built-in ones and the AI's.

const LIKE_CHIPS = ['Fish', 'Chicken', 'Beef', 'Beans', 'Eggs', 'Vegetables', 'Rice', 'Ugali', 'Fruit'];
const AVOID_CHIPS = ['Pork', 'Nuts', 'Dairy', 'Gluten', 'Shellfish', 'Eggs'];

export function prefsSection(s) {
  const p = s.foodPrefs ?? {};
  const bits = prefsSummary(p);
  return [
    h('h3', { class: 'section-title' }, 'Food preferences'),
    h('button', { type: 'button', class: 'card cm-card plain prefs-card', onclick: () => editPrefs(s) },
      h('div', { class: 'cm-head' }, h('span', { class: 'cm-ico idea' }, icon('idea')),
        h('div', { class: 'grow' },
          h('strong', {}, 'What you like to eat'),
          h('div', { class: 'muted small' }, bits.length ? 'Meal ideas follow these' : 'Tell the app what you like, so meal ideas fit you')),
        icon('forward', 'chev')),
      bits.length ? h('div', { class: 'pref-chips' }, bits.map((b) => h('span', { class: 'pref-chip' }, b))) : null),
  ];
}

function textarea(placeholder, value) {
  const el = h('textarea', { rows: 2, placeholder });
  el.value = value ?? '';
  return el;
}

/** A text field with quick-pick chips under it that add a word to the list. */
function listField(label, value, placeholder, chips) {
  const input = textarea(placeholder, value);
  const row = h('div', { class: 'pref-picks' });
  const draw = () => {
    const have = words(input.value);
    row.replaceChildren(...chips.map((c) => {
      const on = have.includes(c.toLowerCase());
      return h('button', {
        type: 'button', class: `chip-sm ${on ? 'on' : ''}`,
        onclick: () => {
          const list = words(input.value).filter((w) => w !== c.toLowerCase());
          if (!on) list.push(c.toLowerCase());
          input.value = list.join(', ');
          draw();
        },
      }, on ? `✓ ${c}` : `+ ${c}`);
    }));
  };
  input.addEventListener('input', draw);
  draw();
  return { el: h('div', { class: 'stack tight' }, field(label, input), row), input };
}

export function editPrefs(s) {
  const p = s.foodPrefs ?? {};
  const likes = listField('Foods you like', p.likes, 'e.g. fish, beans, mango', LIKE_CHIPS);
  const dislikes = listField('Foods you don’t like', p.dislikes, 'e.g. liver, okra', []);
  const allergies = listField('Allergies or foods to avoid', p.allergies, 'e.g. peanuts, pork', AVOID_CHIPS);
  let budget = p.budget || 'any';
  const budgetRow = h('div', { class: 'chip-row' });
  const drawBudget = () => budgetRow.replaceChildren(...BUDGETS.map((b) =>
    h('button', { type: 'button', class: `chip-sm ${b.key === budget ? 'on' : ''}`, onclick: () => { budget = b.key; drawBudget(); } }, b.label)));
  drawBudget();
  const notes = textarea('e.g. vegetarian on Fridays, quick to cook, no fried food', p.notes);
  let show = s.mealIdeaCard !== false;
  const sw = h('button', { type: 'button', class: `switch ${show ? 'on' : ''}`, role: 'switch', 'aria-checked': String(show),
    onclick: () => { show = !show; sw.classList.toggle('on', show); sw.setAttribute('aria-checked', String(show)); } }, h('span', {}));

  sheet('Food preferences', h('div', { class: 'stack' },
    likes.el, dislikes.el, allergies.el,
    h('div', { class: 'field' }, h('span', {}, 'Budget'), budgetRow),
    field('Anything else', notes),
    h('div', { class: 'row-line' }, h('span', { class: 'grow' }, 'Meal ideas on the Today tab'), sw),
    h('p', { class: 'muted tiny' }, 'Ideas skip anything you don’t like or are allergic to. Always check labels if an allergy is serious.')), [
    { label: 'Cancel' },
    {
      label: 'Save', kind: 'primary',
      onClick: () => db.setSettings({
        foodPrefs: {
          likes: likes.input.value.trim().slice(0, 200),
          dislikes: dislikes.input.value.trim().slice(0, 200),
          allergies: allergies.input.value.trim().slice(0, 200),
          budget,
          notes: notes.value.trim().slice(0, 300),
        },
        mealIdeaCard: show,
      }),
    },
  ]);
}

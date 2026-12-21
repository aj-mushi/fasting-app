import * as db from '../db.js';
import { h, icon, toast, confirmSheet } from '../ui.js';
import { addItems, byAisle, parseEntry, checklistLines } from '../lib/grocery.js';
import * as ticktick from '../ticktick.js';
import { account } from '../sync.js';

// Explore > Grocery list. Add by typing ("2 kg rice") or from a meal idea; items are grouped by
// aisle, ticked off in the shop, and the open ones can go to TickTick as one checklist task.
export const title = 'Grocery list';

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/** Add items to the saved list (used by meal ideas too). Returns how many were new. */
export async function addToGroceries(items, from = '') {
  const list = (await db.getSettings()).groceryList ?? [];
  const next = addItems(list, items.map((x) => ({ ...x, from: x.from ?? from })), { newId });
  await db.setSetting('groceryList', next);
  return next.length - list.length;
}

export async function render(root) {
  const s = await db.getSettings();
  const list = s.groceryList ?? [];
  const save = (next) => db.setSetting('groceryList', next);
  const open = list.filter((x) => !x.done);
  const ticked = list.length - open.length;

  const input = h('input', { type: 'text', placeholder: 'Add an item, e.g. 2 kg rice', enterkeyhint: 'done', 'aria-label': 'Add an item' });
  const add = () => {
    const parts = input.value.split(/[,\n]+/).map(parseEntry).filter((x) => x.name);
    if (!parts.length) return;
    input.value = '';
    save(addItems(list, parts, { newId }));
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });

  const row = (x) => h('li', { class: `g-item ${x.done ? 'done' : ''}` },
    h('button', {
      type: 'button', class: 'g-check', role: 'checkbox', 'aria-checked': String(x.done), 'aria-label': x.done ? `Untick ${x.name}` : `Tick ${x.name}`,
      onclick: () => save(list.map((y) => (y.id === x.id ? { ...y, done: !y.done } : y))),
    }, x.done ? icon('check') : null),
    h('div', { class: 'grow' },
      h('span', { class: 'g-name' }, x.name, x.qty ? h('span', { class: 'g-qty' }, ` · ${x.qty}`) : null),
      x.from ? h('div', { class: 'muted tiny' }, `For ${x.from}`) : null),
    h('button', { type: 'button', class: 'icon-btn g-del', 'aria-label': `Remove ${x.name}`, onclick: () => save(list.filter((y) => y.id !== x.id)) }, icon('close')));

  const send = async (btn) => {
    const lines = checklistLines(list);
    btn.disabled = true;
    try {
      const r = await ticktick.sendGroceries(lines, `Groceries · ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`);
      await save(list.map((x) => (x.done ? x : { ...x, sentAt: Date.now() })));
      toast(`Sent ${r.count} item${r.count === 1 ? '' : 's'} to TickTick as one checklist.`);
    } catch (err) {
      toast(err.message || 'Could not reach TickTick.');
      btn.disabled = false;
    }
  };
  const share = async () => {
    const text = checklistLines(list).map((l) => `☐ ${l}`).join('\n');
    try {
      if (navigator.share) await navigator.share({ title: 'Groceries', text });
      else { await navigator.clipboard.writeText(text); toast('List copied.'); }
    } catch { /* cancelled */ }
  };

  const tickOn = ticktick.isOn() && account();
  const unsent = open.filter((x) => !x.sentAt).length;
  const sendBtn = h('button', { class: `btn ${unsent ? 'primary' : ''}`, disabled: !open.length, onclick: (e) => send(e.currentTarget) },
    icon('send', 'btn-ico'), !open.length ? 'Send to TickTick' : unsent ? `Send ${open.length} to TickTick` : 'Sent · send again');

  root.append(...[
    h('div', { class: 'card g-add' }, icon('cart', 'g-add-ico'), input, h('button', { class: 'btn small-pill', onclick: add }, 'Add')),
    list.length
      ? h('div', { class: 'g-head' },
        h('span', { class: 'muted small' }, `${open.length} to buy${ticked ? ` · ${ticked} in the basket` : ''}`),
        ticked ? h('button', { class: 'link small', onclick: async () => {
          if (await confirmSheet('Clear ticked items?', `${ticked} ticked item${ticked === 1 ? '' : 's'} will be removed.`, 'Clear')) save(list.filter((x) => !x.done));
        } }, 'Clear ticked') : null)
      : h('div', { class: 'card empty-card stack' },
        h('span', { class: 'empty-ico' }, icon('cart')),
        h('strong', {}, 'Your grocery list is empty'),
        h('span', { class: 'muted small' }, 'Type items above, or tap Groceries on a meal idea on the Today tab to add everything it needs.')),
    ...byAisle(list).map((a) => h('section', { class: 'g-aisle' },
      h('h3', { class: 'section-title' }, a.label),
      h('ul', { class: 'card g-list' }, a.items.map(row)))),
    list.length ? h('div', { class: 'g-actions' },
      tickOn ? sendBtn : h('a', { class: 'btn', href: '#/settings' }, icon('send', 'btn-ico'), 'Connect TickTick to send'),
      h('button', { class: 'btn', disabled: !open.length, onclick: share }, 'Share list')) : null,
    list.length ? h('p', { class: 'muted tiny center' }, 'TickTick gets one task with a checklist. Apple Reminders comes with the iPhone app; for now, Share list can send it there.') : null,
  ].filter(Boolean));
}

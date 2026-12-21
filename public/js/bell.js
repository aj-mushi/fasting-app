// The bell at the top right, just left of You: today's nudges (water, meals, weigh-in,
// planned fast) with what is done and what is still to do. A dot shows how many are due.
import * as db from './db.js';
import { h, sheet, icon } from './ui.js';
import { dayNudges, dueCount } from './lib/nudges.js';
import { formatTime, startOfDay, DAY } from './lib/time.js';

const KIND_ICON = { fast: 'fast', water: 'water', food: 'food', weight: 'weight' };

async function todayNudges() {
  const since = startOfDay(Date.now()) - DAY;
  const recent = async (store) => (await db.all(store)).filter((e) => e.at >= since);
  const [settings, fasts, water, meals, weights] = await Promise.all([
    db.getSettings(), db.all('fasts'), recent('water'), recent('meals'), recent('weights')]);
  return { settings, nudges: dayNudges(Date.now(), { fasts, water, meals, weights }, settings) };
}

export function bellButton() {
  const count = h('span', { class: 'bell-count', hidden: true });
  const btn = h('button', { class: 'top-btn bell-btn', 'aria-label': 'Today’s nudges' });
  btn.append(icon('bell'), count);
  btn.addEventListener('click', open);

  async function update() {
    const { nudges } = await todayNudges();
    const n = dueCount(nudges);
    count.hidden = n === 0;
    count.textContent = String(n);
    btn.setAttribute('aria-label', n ? `Today’s nudges, ${n} to do` : 'Today’s nudges');
  }

  async function open() {
    const { settings, nudges } = await todayNudges();
    const now = Date.now();
    let dlg;
    const go = (url) => () => { dlg.close(); location.hash = url.replace(/^\.\//, ''); };
    const list = nudges.length
      ? h('ul', { class: 'nudge-list' }, nudges.map((n) => {
        const state = n.done ? 'done' : n.skipped ? 'skipped' : n.at <= now ? 'due' : 'later';
        const right = n.done ? icon('check', 'nudge-ok')
          : n.skipped ? h('span', { class: 'muted small' }, 'Skip')
            : n.at <= now ? h('span', { class: 'nudge-due' }, 'To do') : h('span', { class: 'muted small' }, formatTime(n.at));
        return h('li', {},
          h('button', { class: `nudge-row ${state}`, onclick: go(n.url) },
            h('span', { class: `nudge-ico k-${n.kind}` }, icon(KIND_ICON[n.kind] ?? 'info')),
            h('span', { class: 'grow' }, h('strong', {}, n.title), h('span', { class: 'muted small' }, n.detail)),
            right));
      }))
      : h('p', { class: 'muted' }, 'No nudges set up. Turn some on in Reminders.');
    const hint = settings.remindersOn ? null
      : h('p', { class: 'muted small' }, 'Turn on reminders on the You page to also get these as notifications.');
    dlg = sheet('Today', h('div', { class: 'stack' }, list, hint), [
      { label: 'Reminder settings', onClick: () => { location.hash = '#/settings?section=reminders'; } },
      { label: 'Done', kind: 'primary' },
    ]);
  }

  setInterval(update, 60 * 1000); // nudges become due as the day goes on
  return { el: btn, update };
}

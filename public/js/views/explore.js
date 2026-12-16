import * as db from '../db.js';
import { h, icon, toast, confirmSheet } from '../ui.js';
import { CHALLENGES, DOCTOR_NOTE, byId, challengeProgress } from '../lib/challenges.js';

import * as grocery from './grocery.js';

// Explore has two parts, switched at the top: Challenges (join one at a time; progress comes from
// the fasts and water you already log) and the Grocery list. #/explore?tab=grocery opens the list.
export const title = 'Explore';

let last = 'challenges';

export async function render(root) {
  const asked = new URLSearchParams(location.hash.split('?')[1] ?? '').get('tab');
  const part = ['challenges', 'grocery'].includes(asked) ? asked : last;
  last = part;
  const count = ((await db.getSettings()).groceryList ?? []).filter((x) => !x.done).length;
  root.append(h('div', { class: 'seg wide log-seg' },
    h('a', { href: '#/explore?tab=challenges', class: part === 'challenges' ? 'on' : '' }, icon('trophy', 'seg-ico'), 'Challenges'),
    h('a', { href: '#/explore?tab=grocery', class: part === 'grocery' ? 'on' : '' }, icon('cart', 'seg-ico'), 'Grocery list',
      count ? h('span', { class: 'seg-count' }, String(count)) : null)));
  return part === 'grocery' ? grocery.render(root) : challenges(root);
}

async function challenges(root) {
  const [fasts, water, settings] = await Promise.all([db.all('fasts'), db.all('water'), db.getSettings()]);
  const active = settings.challenge && byId(settings.challenge.id);
  const data = { fasts, water, waterGoalMl: settings.waterGoalMl };

  const join = async (c) => {
    if (active && !(await confirmSheet('Switch challenge?', `This ends “${active.title}”. Your logged fasts stay as they are.`, 'Switch'))) return;
    await db.setSetting('challenge', { id: c.id, startedAt: Date.now() });
    toast(`Joined ${c.title}. Day 1 is today.`);
  };
  const leave = async () => {
    if (await confirmSheet('Leave this challenge?', 'Your logged fasts stay as they are.', 'Leave')) await db.setSetting('challenge', null);
  };

  root.append(...[
    active ? activeCard(active, challengeProgress(active, settings.challenge.startedAt, data), leave) : null,
    h('h3', { class: 'section-title' }, active ? 'More challenges' : 'Challenges'),
    ...CHALLENGES.filter((c) => c !== active).map((c) =>
      h('div', { class: 'card challenge' },
        h('div', { class: `challenge-badge ${c.kind}` }, icon(c.kind === 'water' ? 'water' : 'trophy'), h('strong', {}, String(c.days)), h('span', {}, 'days')),
        h('div', { class: 'grow stack tight' },
          h('strong', {}, c.title),
          h('span', { class: 'muted small' }, c.blurb),
          c.kind === 'fast' ? h('span', { class: 'muted tiny' }, `${c.hours}h a day · eat normally in between`) : null),
        h('button', { class: 'btn small-pill', onclick: () => join(c) }, 'Join'))),
    h('p', { class: 'safety-note small' }, icon('info', 'tiny-ico'),
      'Every challenge here is a run of daily fasts with an eating window each day, never one long fast. ', DOCTOR_NOTE),
  ].filter(Boolean));
}

function activeCard(c, p, leave) {
  const label = p.finished
    ? (p.done === c.days ? 'Challenge complete. Well done!' : `Finished: ${p.done} of ${c.days} days`)
    : `Day ${p.today} of ${c.days} · ${p.done} done`;
  return h('div', { class: 'card stack active-challenge' },
    h('div', { class: 'chart-head' },
      h('span', { class: 'small strong' }, 'Your challenge'),
      h('button', { class: 'link small', onclick: leave }, p.finished ? 'Clear' : 'Leave')),
    h('strong', { class: 'challenge-title' }, c.title),
    h('span', { class: 'muted small' }, label),
    h('div', { class: 'day-dots' }, p.days.map((d, i) =>
      h('span', { class: `day-dot ${d.state}`, title: d.day }, d.state === 'done' ? icon('check') : String(i + 1)))),
    c.kind === 'fast' && !p.finished ? h('span', { class: 'muted tiny' }, `Today counts once a fast of ${c.hours}h or more ends.`) : null);
}

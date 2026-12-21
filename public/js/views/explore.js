import * as db from '../db.js';
import { h, icon, toast, confirmSheet } from '../ui.js';
import { CHALLENGES, DOCTOR_NOTE, byId, challengeProgress } from '../lib/challenges.js';
import { badgeStatus, newBadges } from '../lib/badges.js';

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
  const [fasts, water, weights, moods, settings] = await Promise.all(
    [db.all('fasts'), db.all('water'), db.all('weights'), db.all('moods'), db.getSettings()]);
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
    badgesPart(badgeStatus({ fasts, water, weights, moods }, settings)),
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

// ---------- Badges (#14) ----------
// Earned ones first, then the rest with how close you are. The phone remembers which ones
// you've seen, so a new one gets a highlight and a message once.
const SEEN_KEY = 'badgesSeen';
let showAll = false;

function badgesPart(status) {
  const stored = localStorage.getItem(SEEN_KEY);
  const seen = stored ? JSON.parse(stored) : null;
  const fresh = seen ? newBadges(status, seen) : [];
  localStorage.setItem(SEEN_KEY, JSON.stringify(status.filter((b) => b.earned).map((b) => b.id)));
  if (fresh.length) toast(fresh.length === 1 ? `New badge: ${fresh[0].title} ${fresh[0].icon}` : `${fresh.length} new badges!`);
  const earned = status.filter((b) => b.earned).sort((a, b) => b.at - a.at);
  const locked = status.filter((b) => !b.earned).sort((a, b) => b.progress - a.progress);
  const list = showAll ? [...earned, ...locked] : [...earned, ...locked].slice(0, 6);
  const wrap = h('div', { class: 'stack tight' });
  const tile = (b) => h('div', { class: `badge-tile ${b.earned ? 'earned' : 'locked'} ${fresh.includes(b) ? 'new' : ''}`, title: b.blurb },
    h('span', { class: 'badge-ico', 'aria-hidden': 'true' }, b.icon),
    h('strong', {}, b.title),
    b.earned
      ? h('span', { class: 'muted tiny' }, new Date(b.at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }))
      : h('span', { class: 'badge-progress' }, h('i', { style: `width:${Math.round(b.progress * 100)}%` })),
    !b.earned ? h('span', { class: 'muted tiny' }, b.label) : null);
  wrap.append(
    h('div', { class: 'chart-head section-head' },
      h('h3', { class: 'section-title' }, 'Badges'),
      h('span', { class: 'muted small' }, `${earned.length} of ${status.length}`)),
    h('div', { class: 'badge-grid' }, list.map(tile)),
    h('button', { class: 'link small', onclick: (e) => { showAll = !showAll; wrap.replaceWith(badgesPart(status)); } }, showAll ? 'Show fewer' : `See all ${status.length} badges`));
  return wrap;
}

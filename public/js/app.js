import * as db from './db.js';
import { h, avatar } from './ui.js';
import { initials } from './lib/initials.js';
import { account } from './sync.js';
import * as fast from './views/fast.js';
import * as log from './views/log.js';
import * as explore from './views/explore.js';
import * as analytics from './views/analytics.js';
import * as settings from './views/settings.js';
import { scheduleSync } from './server.js';
import { scheduleCloudSync } from './sync.js';
import * as native from './native.js';
import * as ticktick from './ticktick.js';
import { scheduleHealthSync } from './health.js';
import { iconSvg } from './icons.js';

// To add a screen: write a view module exporting `title` and `render(root)`,
// then add it here and give it an icon in icons.js. TABS are the bottom bar, in order;
// Settings opens from the gear at the top right instead.
const ROUTES = { fast, log, explore, analytics, settings };
const TABS = ['fast', 'log', 'explore', 'analytics'];
// Old addresses (and notifications that link to them) open the matching part of Log.
const OLD = { food: 'food', water: 'water', weight: 'weight' };

const view = document.getElementById('view');
const heading = document.getElementById('title');
const nav = document.getElementById('tabs');
let cleanup;
let renderId = 0;

const currentRoute = () => {
  const name = location.hash.replace(/^#\/?/, '').split('?')[0];
  if (OLD[name]) { history.replaceState(null, '', `#/log?tab=${OLD[name]}`); return 'log'; }
  return ROUTES[name] ? name : 'fast';
};

async function show() {
  const name = currentRoute();
  const mod = ROUTES[name];
  const id = ++renderId;
  const scroll = view.scrollTop;
  const sameScreen = view.dataset.route === name;
  const next = h('div', { class: 'screen' });
  const nextCleanup = await mod.render(next);
  if (id !== renderId) { nextCleanup?.(); return; } // a newer render won
  cleanup?.();
  cleanup = nextCleanup;
  view.replaceChildren(next);
  view.dataset.route = name;
  view.scrollTop = sameScreen ? scroll : 0;
  // A screen can set its own heading (the Fast screen greets you); the tab keeps its short title.
  heading.textContent = mod.heading?.() ?? mod.title;
  heading.classList.toggle('greet', Boolean(mod.heading));
  for (const a of document.querySelectorAll('[data-route]')) a.classList.toggle('on', a.dataset.route === name);
  updateYouButton();
}

nav.append(...TABS.map((name) =>
  h('a', { href: `#/${name}`, 'data-route': name },
    h('span', { class: 'tab-icon', html: iconSvg(name) }),
    h('span', {}, ROUTES[name].title))));

// The You page (account, backup and settings) lives behind the gear at the top right.
// It shows your photo, or your initials when signed in without one, else a gear.
const youBtn = h('a', { href: '#/settings', 'data-route': 'settings', class: 'top-btn', 'aria-label': 'You and settings' });
document.querySelector('.topbar').append(youBtn);
let youKey;
async function updateYouButton() {
  const user = account();
  const { profilePhoto } = await db.getSettings();
  const letters = user ? initials(user.name, user.email) : '';
  const key = `${profilePhoto}|${letters}`;
  if (key === youKey) return;
  youKey = key;
  const show = Boolean(profilePhoto || letters);
  youBtn.classList.toggle('has-avatar', show);
  if (show) youBtn.replaceChildren(avatar({ photo: profilePhoto, initials: letters }));
  else youBtn.innerHTML = iconSvg('settings');
}

addEventListener('hashchange', show);
db.changes.addEventListener('change', (e) => {
  show();
  // Keep the server's reminder schedule in step with fasts and reminder settings.
  if (['fasts', 'settings', '*', 'remote'].includes(e.detail.store)) scheduleSync();
  // In the iPhone app, keep the Lock Screen timer and widget in step.
  if (['fasts', '*', 'remote'].includes(e.detail.store)) { native.pushState(); ticktick.scheduleSync(); }
  // In the iPhone app, send weigh-ins, water and meals to Apple Health (not ones that came from it).
  if (['weights', 'water', 'meals', '*', 'remote'].includes(e.detail.store)) scheduleHealthSync();
  // Back up local changes (not ones that just came from the backup).
  if (e.detail.store !== 'remote') scheduleCloudSync();
});
// Re-render when the app comes back to the foreground so timers and "today" stay correct.
// Also re-send the push subscription then, since iOS can drop it after a while.
// Also fetch changes made on other phones.
// And bring in what other apps saved to Apple Health meanwhile.
document.addEventListener('visibilitychange', () => { if (!document.hidden) { show(); scheduleSync(); scheduleCloudSync(300); scheduleHealthSync(800); } });

show();

// Ask iOS to keep our data (installed home-screen apps are usually granted this).
navigator.storage?.persist?.();

if ('serviceWorker' in navigator && !native.isNative()) navigator.serviceWorker.register('./sw.js');
native.start();
scheduleSync(2000);
scheduleCloudSync(1000);
scheduleHealthSync(1500);

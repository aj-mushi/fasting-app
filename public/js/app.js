import * as db from './db.js';
import { h } from './ui.js';
import * as fast from './views/fast.js';
import * as weight from './views/weight.js';
import * as water from './views/water.js';
import * as food from './views/food.js';
import * as analytics from './views/analytics.js';
import * as settings from './views/settings.js';
import { scheduleSync } from './server.js';
import { scheduleCloudSync } from './sync.js';
import * as native from './native.js';
import * as ticktick from './ticktick.js';

// To add a screen: write a view module exporting `title` and `render(root)`,
// then add it here and give it an icon. TABS are the bottom bar, in order;
// Settings opens from the button at the top right instead.
const ROUTES = { fast, food, water, weight, analytics, settings };
const TABS = ['fast', 'food', 'water', 'weight', 'analytics'];
const ICONS = {
  fast: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2h5"/>',
  weight: '<rect x="3" y="4" width="18" height="16" rx="4"/><path d="M8.5 10a5 5 0 0 1 7 0L12 13"/>',
  food: '<path d="M7 3v8a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2V3M9 13v8M17 3c-1.7 0-3 2.2-3 5s1.3 4 3 4v9"/>',
  analytics: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  water: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
};

const view = document.getElementById('view');
const heading = document.getElementById('title');
const nav = document.getElementById('tabs');
let cleanup;
let renderId = 0;

const currentRoute = () => {
  const name = location.hash.replace(/^#\/?/, '').split('?')[0];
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
  heading.textContent = mod.title;
  for (const a of document.querySelectorAll('[data-route]')) a.classList.toggle('on', a.dataset.route === name);
}

nav.append(...TABS.map((name) =>
  h('a', { href: `#/${name}`, 'data-route': name },
    h('span', { class: 'tab-icon', html: `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>` }),
    h('span', {}, ROUTES[name].title))));

// The You page (account, backup and settings) lives behind this top-right button.
document.querySelector('.topbar').append(
  h('a', { href: '#/settings', 'data-route': 'settings', class: 'top-btn', 'aria-label': 'You and settings',
    html: `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.settings}</svg>` }));

addEventListener('hashchange', show);
db.changes.addEventListener('change', (e) => {
  show();
  // Keep the server's reminder schedule in step with fasts and reminder settings.
  if (['fasts', 'settings', '*', 'remote'].includes(e.detail.store)) scheduleSync();
  // In the iPhone app, keep the Lock Screen timer and widget in step.
  if (['fasts', '*', 'remote'].includes(e.detail.store)) { native.pushState(); ticktick.scheduleSync(); }
  // Back up local changes (not ones that just came from the backup).
  if (e.detail.store !== 'remote') scheduleCloudSync();
});
// Re-render when the app comes back to the foreground so timers and "today" stay correct.
// Also re-send the push subscription then, since iOS can drop it after a while.
// Also fetch changes made on other phones.
document.addEventListener('visibilitychange', () => { if (!document.hidden) { show(); scheduleSync(); scheduleCloudSync(300); } });

show();

// Ask iOS to keep our data (installed home-screen apps are usually granted this).
navigator.storage?.persist?.();

if ('serviceWorker' in navigator && !native.isNative()) navigator.serviceWorker.register('./sw.js');
native.start();
scheduleSync(2000);
scheduleCloudSync(1000);

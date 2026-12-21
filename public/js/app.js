import { brandRow } from './brand.js';
import { bellButton } from './bell.js';
import { themeButton } from './themebtn.js';
import * as db from './db.js';
import { h, avatar, toast } from './ui.js';
import { initials } from './lib/initials.js';
import { account, syncNow as cloudSyncNow } from './sync.js';
import * as fast from './views/fast.js';
import * as activity from './views/activity.js';
import * as log from './views/log.js';
import * as explore from './views/explore.js';
import * as analytics from './views/analytics.js';
import * as settings from './views/settings.js';
import * as targets from './views/targets.js';
import { scheduleSync, syncReminders } from './server.js';
import { scheduleCloudSync } from './sync.js';
import * as native from './native.js';
import * as ticktick from './ticktick.js';
import { scheduleHealthSync, syncNow as healthSyncNow } from './health.js';
import { setupPullToRefresh, checkForUpdate, rememberVersion } from './refresh.js';
import { iconSvg } from './icons.js';
import * as appLock from './lock.js';
import * as onboarding from './onboarding.js';

// To add a screen: write a view module exporting `title` and `render(root)`,
// then add it here and give it an icon in icons.js. TABS are the bottom bar, in order;
// Settings opens from the gear at the top right instead.
const ROUTES = { fast, activity, log, explore, analytics, settings, targets };
const TABS = ['fast', 'activity', 'log', 'explore', 'analytics'];
// Old addresses (and notifications that link to them) open the matching part of Log.
const OLD = { food: 'food', water: 'water', weight: 'weight' };

const view = document.getElementById('view');
const heading = document.getElementById('title');
const subheading = document.getElementById('subtitle');
const brand = document.getElementById('brand');
brand.append(brandRow());
const nav = document.getElementById('tabs');
let cleanup;
let placeActive = () => {};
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
  heading.textContent = mod.heading?.() ?? mod.pageTitle?.() ?? mod.title;
  heading.classList.toggle('greet', Boolean(mod.heading));
  heading.classList.toggle('sub', !mod.heading && Boolean(mod.pageTitle) && mod.pageTitle() !== mod.title);
  subheading.textContent = mod.subheading?.() ?? '';
  subheading.hidden = !subheading.textContent;
  brand.hidden = name !== 'fast'; // the Funga logo sits above the greeting on the Fast page
  for (const a of document.querySelectorAll('[data-route]')) a.classList.toggle('on', a.dataset.route === name);
  updateYouButton();
  bell.update();
  placeActive();
}

nav.append(h('span', { class: 'tab-pill', 'aria-hidden': 'true' }), ...TABS.map((name) =>
  h('a', { href: `#/${name}`, 'data-route': name, draggable: 'false' },
    h('span', { class: 'tab-icon', html: iconSvg(name) }),
    h('span', {}, ROUTES[name].title))));
setupDockGlide();

// ---------- Dock: press and slide across it, like Instagram ----------
// The highlight follows your finger and the tab under it opens when you let go.
// A plain tap works the same way. Keyboard users still get normal links.
function setupDockGlide() {
  const pill = nav.querySelector('.tab-pill');
  const tabs = [...nav.querySelectorAll('a')];
  const activeTab = () => tabs.find((a) => a.classList.contains('on'));
  let glide = null;

  const placePill = (a) => {
    if (!a) return;
    const icon = a.querySelector('.tab-icon');
    pill.style.width = `${icon.offsetWidth}px`;
    pill.style.height = `${icon.offsetHeight}px`;
    pill.style.left = `${a.offsetLeft + icon.offsetLeft}px`;
    pill.style.top = `${a.offsetTop + icon.offsetTop}px`;
  };
  const tabAt = (x) => {
    const box = nav.getBoundingClientRect();
    const cx = Math.min(Math.max(x, box.left + 1), box.right - 1); // past the ends picks the end tab
    return tabs.find((a) => { const r = a.getBoundingClientRect(); return cx >= r.left && cx < r.right; });
  };
  const hover = (a) => {
    for (const t of tabs) t.classList.toggle('hover', t === a);
    placePill(a);
  };
  const end = () => {
    glide = null;
    nav.classList.remove('gliding');
    for (const t of tabs) t.classList.remove('hover');
    placePill(activeTab());
  };

  nav.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const tab = tabAt(e.clientX);
    if (!tab) return;
    glide = { id: e.pointerId, tab };
    nav.setPointerCapture?.(e.pointerId);
    nav.classList.add('gliding');
    hover(tab);
  });
  nav.addEventListener('pointermove', (e) => {
    if (!glide || e.pointerId !== glide.id) return;
    const tab = tabAt(e.clientX);
    if (tab && tab !== glide.tab) {
      glide.tab = tab;
      hover(tab);
      native.send({ type: 'haptic' }); // a light tick in the iPhone app; nothing in the browser
    }
  });
  nav.addEventListener('pointerup', (e) => {
    if (!glide || e.pointerId !== glide.id) return;
    const target = glide.tab.getAttribute('href');
    end();
    if (location.hash !== target) location.hash = target;
  });
  nav.addEventListener('pointercancel', end);
  nav.addEventListener('lostpointercapture', () => { if (glide) end(); });
  // Pointer presses are handled above; only keyboard activation (detail 0) uses the link itself.
  nav.addEventListener('click', (e) => { if (e.detail !== 0) e.preventDefault(); });

  // Keep the pill on the open tab, and in place after rotation or resizing.
  placeActive = () => { if (!glide) placePill(activeTab()); };
  addEventListener('resize', placeActive);
  requestAnimationFrame(() => { placeActive(); requestAnimationFrame(() => pill.classList.add('ready')); });
}

// The You page (account, backup and settings) lives behind the gear at the top right.
// It shows your photo, or your initials when signed in without one, else a gear.
const youBtn = h('a', { href: '#/settings', 'data-route': 'settings', class: 'top-btn', 'aria-label': 'You and settings' });
// The bell (today's nudges) sits just left of You, and the theme button left of the bell.
const bell = bellButton();
document.querySelector('.topbar').append(h('div', { class: 'top-actions' }, themeButton(), bell.el, youBtn));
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
appLock.changes.addEventListener('change', show);
db.changes.addEventListener('change', (e) => {
  show();
  // Keep the server's reminder schedule in step with fasts, settings and what you log
  // (logging water or a meal cancels today's nudge).
  if (['fasts', 'settings', 'water', 'meals', 'weights', '*', 'remote'].includes(e.detail.store)) scheduleSync();
  // In the iPhone app, keep the Lock Screen timer and widget in step.
  if (['fasts', '*', 'remote'].includes(e.detail.store)) { native.pushState(); ticktick.scheduleSync(); }
  // And the Home Screen widgets (water, calories, weight, streak, meal idea).
  native.pushWidgets();
  // In the iPhone app, send weigh-ins, water and meals to Apple Health (not ones that came from it).
  if (['weights', 'water', 'meals', '*', 'remote'].includes(e.detail.store)) scheduleHealthSync();
  // Back up local changes (not ones that just came from the backup).
  if (e.detail.store !== 'remote') scheduleCloudSync();
});
// Re-render when the app comes back to the foreground so timers and "today" stay correct.
// Also re-send the push subscription then, since iOS can drop it after a while.
// Also fetch changes made on other phones.
// And bring in what other apps saved to Apple Health meanwhile.
document.addEventListener('visibilitychange', () => { if (!document.hidden) { show(); native.pushWidgets(); scheduleSync(); scheduleCloudSync(300); scheduleHealthSync(800); } });

// Ask for the PIN / Face ID on opening and after time away, before anything is shown.
appLock.start();
show();
// New phone: a short setup (health notice, goals, fasting plan). Existing users see the notice once.
onboarding.maybeStart();

// Pull down at the top of any tab: back up and fetch the account's data, bring in the newest
// Apple Health numbers (iPhone app), and load a new version of the app if there is one.
setupPullToRefresh(view, async () => {
  const [cloud] = await Promise.allSettled([
    cloudSyncNow(),
    healthSyncNow(),
    syncReminders(),
  ]);
  if (await checkForUpdate()) { location.reload(); return new Promise(() => {}); } // keep spinning until the reload
  await show();
  if (cloud.status === 'rejected') toast(`Couldn’t reach your backup. ${cloud.reason?.message ?? ''}`.trim());
});
rememberVersion();

// Ask iOS to keep our data (installed home-screen apps are usually granted this).
navigator.storage?.persist?.();

// The iPhone app's web view has no service worker; Android's has, and it keeps the app working offline.
if ('serviceWorker' in navigator && native.platform() !== 'ios') navigator.serviceWorker.register('./sw.js');
native.start();
scheduleSync(2000);
scheduleCloudSync(1000);
scheduleHealthSync(1500);

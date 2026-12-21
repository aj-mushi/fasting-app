// Pull to refresh. Home-screen apps on iPhone don't get Safari's own pull-down, so this adds one:
// at the top of any tab, drag down and let go to refresh. A teal spinner shows while it works.
//
// It only starts when the screen is already scrolled to the top and the drag is mostly downward,
// and never from controls that have their own drag (the period switcher, chart bars, sheets,
// text fields). The dock sits outside the scrolling area, so it is never involved.
import { h } from './ui.js';
import * as native from './native.js';
import { THRESHOLD, REST, pullDistance, direction, versionOf } from './lib/pull.js';

const NO_PULL = '.seg.glide, .scrub-area, input, textarea, select, dialog, [data-no-pull]';
const MIN_SPIN = 700; // ms; a very quick refresh still shows the spinner long enough to notice

/**
 * `scroller` is the scrolling area (#view). `onRefresh` does the work and may return a promise.
 * Returns the indicator element (for tests).
 */
export function setupPullToRefresh(scroller, onRefresh) {
  const arc = 2 * Math.PI * 9;
  const ind = h('div', { class: 'ptr', 'aria-hidden': 'true' });
  ind.innerHTML = `<svg viewBox="0 0 24 24"><circle class="ptr-track" cx="12" cy="12" r="9"/><circle class="ptr-arc" cx="12" cy="12" r="9" stroke-dasharray="0 ${arc}"/></svg>`;
  const arcEl = ind.querySelector('.ptr-arc');
  const live = h('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
  document.body.append(ind, live);

  let touch = null; // { id, x, y, dir, dist, armed }
  let busy = false;

  const place = (dist, progress) => {
    // The spinner rides down from under the title bar with the page.
    ind.style.top = `${scroller.offsetTop}px`; // offsetTop ignores the pull itself
    ind.style.transform = `translate(-50%, ${dist - 44}px) rotate(${progress * 270}deg)`;
    ind.style.opacity = String(Math.min(1, progress * 1.4));
    arcEl.setAttribute('stroke-dasharray', `${Math.min(0.8, progress * 0.8) * arc} ${arc}`);
    scroller.style.transform = dist ? `translateY(${dist}px)` : '';
  };
  const settle = (animate) => {
    ind.classList.toggle('settling', animate);
    scroller.classList.toggle('ptr-settling', animate);
  };
  const reset = () => {
    settle(true);
    ind.classList.remove('spinning', 'armed');
    place(0, 0);
  };

  scroller.addEventListener('touchstart', (e) => {
    if (busy || touch || e.touches.length !== 1) return;
    if (scroller.scrollTop > 0 || e.target.closest?.(NO_PULL)) return;
    const t = e.touches[0];
    touch = { id: t.identifier, x: t.clientX, y: t.clientY, dir: null, dist: 0, armed: false };
  }, { passive: true });

  scroller.addEventListener('touchmove', (e) => {
    if (!touch) return;
    const t = [...e.changedTouches].find((x) => x.identifier === touch.id);
    if (!t) return;
    const dx = t.clientX - touch.x;
    const dy = t.clientY - touch.y;
    touch.dir ??= direction(dx, dy);
    if (touch.dir === null) return;
    if (touch.dir === 'other' || scroller.scrollTop > 0) { if (!touch.dist) touch = null; return; }
    if (e.cancelable) e.preventDefault(); // stop the page bouncing while we pull it ourselves
    if (touch.dist === 0) settle(false);
    touch.dist = pullDistance(dy);
    const armed = touch.dist >= THRESHOLD;
    if (armed && !touch.armed) native.send({ type: 'haptic' }); // a tick in the iPhone app at the point of no return
    touch.armed = armed;
    ind.classList.toggle('armed', armed);
    place(touch.dist, Math.min(1, touch.dist / THRESHOLD));
  }, { passive: false });

  const finish = async (e) => {
    if (!touch || ![...e.changedTouches].some((x) => x.identifier === touch.id)) return;
    const { armed, dist } = touch;
    touch = null;
    if (!dist) return;
    if (!armed || e.type === 'touchcancel') { reset(); return; }
    busy = true;
    settle(true);
    ind.classList.add('spinning');
    place(REST, 1);
    live.textContent = 'Refreshing';
    const started = Date.now();
    try {
      await onRefresh();
    } finally {
      await new Promise((r) => setTimeout(r, Math.max(0, MIN_SPIN - (Date.now() - started))));
      live.textContent = '';
      reset();
      busy = false;
    }
  };
  scroller.addEventListener('touchend', finish);
  scroller.addEventListener('touchcancel', finish);
  ind.addEventListener('transitionend', () => { if (!touch && !busy) settle(false); });
  return ind;
}

// ---------- App updates ----------
// The version the app started with, read from sw.js (in the iPhone app there is no service worker;
// the Android app has one, so it updates like the browser).
let startVersion = null;
const fetchVersion = (cache) => fetch('./sw.js', { cache }).then((r) => (r.ok ? r.text() : null)).then(versionOf).catch(() => null);
export function rememberVersion() {
  if (native.platform() === 'ios') fetchVersion('default').then((v) => { startVersion = v; });
}

/** Looks for a newer version of the app and installs it. Resolves true if the page should reload. */
export async function checkForUpdate({ timeout = 10_000 } = {}) {
  if (native.platform() === 'ios') {
    const now = await fetchVersion('no-store');
    return Boolean(now && startVersion && now !== startVersion);
  }
  const reg = await navigator.serviceWorker?.getRegistration().catch(() => null);
  if (!reg) return false;
  await reg.update().catch(() => {});
  const worker = reg.installing ?? reg.waiting;
  if (!worker) return false;
  // sw.js skips waiting, so the new version takes over as soon as it has cached its files.
  return new Promise((resolve) => {
    const done = (ok) => { clearTimeout(timer); worker.removeEventListener('statechange', check); resolve(ok); };
    const check = () => {
      if (worker.state === 'activated') done(true);
      else if (worker.state === 'redundant') done(false);
    };
    const timer = setTimeout(() => done(false), timeout);
    worker.addEventListener('statechange', check);
    check();
  });
}

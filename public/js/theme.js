// Light / Dark / Match system. Loaded as a plain script in <head> so the right colours
// show on the very first paint. The choice is kept per device (localStorage).
// 'system' leaves <html> without data-theme, and app.css follows prefers-color-scheme.
(function () {
  var KEY = 'theme';
  var CHOICES = ['system', 'light', 'dark'];
  var media = window.matchMedia('(prefers-color-scheme: light)');

  function get() {
    var v = null;
    try { v = localStorage.getItem(KEY); } catch (e) {}
    return CHOICES.indexOf(v) >= 0 ? v : 'system';
  }

  /** 'light' or 'dark': what is on screen right now. */
  function resolved() {
    var c = get();
    return c === 'system' ? (media.matches ? 'light' : 'dark') : c;
  }

  function apply() {
    var c = get();
    var root = document.documentElement;
    if (c === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', c);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved() === 'light' ? '#f3f7f6' : '#0a1416');
    // iPhone app (ios/): match the status bar and the app around the web view.
    var native = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.native;
    if (native) {
      try { Promise.resolve(native.postMessage({ type: 'theme', value: c })).catch(function () {}); } catch (e) {}
    }
  }

  function set(choice) {
    if (CHOICES.indexOf(choice) < 0) return;
    try {
      if (choice === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, choice);
    } catch (e) {}
    apply();
  }

  if (media.addEventListener) media.addEventListener('change', apply);
  window.appTheme = { get: get, set: set, resolved: resolved, choices: CHOICES };
  apply();
})();

// TEMPORARY, preview only: ?lap=gold|indigo|fuchsia|darkgreen|red tries a colour for the past-goal lap. Remove before merge.
{
  const LAPS = { gold: ['#f5c400', '#d9a400'], indigo: ['#7c7cff', '#4f46e5'], fuchsia: ['#e879f9', '#c026d3'], darkgreen: ['#2a9567', '#0f704a'], red: ['#ff4757', '#e11d2e'] };
  const pick = new URLSearchParams(location.search).get('lap');
  if (pick) sessionStorage.setItem('lap', pick);
  const lap = LAPS[sessionStorage.getItem('lap')];
  if (lap) {
    const style = document.createElement('style');
    style.textContent = `:root{--lap:${lap[0]} !important}[data-theme=light]{--lap:${lap[1]} !important}@media (prefers-color-scheme: light){:root:not([data-theme=dark]){--lap:${lap[1]} !important}}`;
    document.head.append(style);
  }
}

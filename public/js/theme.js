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

// App lock (js/lock.js): hide the app before its first paint when a PIN is set, so nothing
// shows before the lock screen does.
(function () {
  try {
    var lock = JSON.parse(localStorage.getItem('appLock') || 'null');
    if (lock && lock.hash) document.documentElement.classList.add('app-locked');
  } catch (e) {}
})();

// App lock: a 4-digit PIN, plus Face ID / Touch ID in the iPhone app.
//
// Kept per phone in localStorage (not in the backup or your account), like the theme:
//   appLock      { salt, hash, iterations, biometrics, after }   PIN as a salted hash only
//   appLockLeft  when the app was last sent to the background (ms)
//   appLockTries { failures, until }                              wrong PINs and the wait
// The lock screen is a modal <dialog>, so it sits above everything, sheets included.
import { h, toast, confirmSheet, swipeToClose } from './ui.js';
import * as native from './native.js';
import * as db from './db.js';
import * as cloud from './sync.js';
import { PIN_LENGTH, hashPin, checkPin, shouldLock, lockoutMs } from './lib/lock.js';

const KEY = 'appLock';
const LEFT_KEY = 'appLockLeft';
const TRIES_KEY = 'appLockTries';

const read = (k) => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
const write = (k, v) => (v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)));

export const settings = () => read(KEY);
export const enabled = () => Boolean(settings()?.hash);
export const changes = new EventTarget();
function save(v) {
  write(KEY, v);
  native.send({ type: 'appLock', on: Boolean(v?.hash) }); // iPhone app hides the app switcher preview
  changes.dispatchEvent(new Event('change'));
}

// ---------- Face ID / Touch ID (iPhone app only) ----------

let bioCache;
/** { available, kind: 'Face ID' | 'Touch ID' | 'Optic ID' | null }. Always unavailable in a browser. */
export async function biometrics() {
  if (!native.isNative()) return { available: false, kind: null };
  bioCache ??= native.send({ type: 'biometrics', action: 'status' })
    .then((r) => ({ available: Boolean(r?.available), kind: r?.kind ?? null }))
    .catch(() => ({ available: false, kind: null }));
  return bioCache;
}

let bioPrompting = false;
async function askBiometrics() {
  if (bioPrompting) return false;
  bioPrompting = true;
  try {
    const r = await native.send({ type: 'biometrics', action: 'unlock', reason: 'Unlock Fasting' });
    return Boolean(r?.ok);
  } catch { return false; } finally {
    // The system prompt briefly sends the app to the background; ignore that.
    setTimeout(() => { bioPrompting = false; }, 800);
  }
}

// ---------- PIN pad ----------

/**
 * Full-screen-style PIN entry. `onPin(pin)` returns true when accepted, or an error message
 * to shake and show. `extras` are small buttons under the pad; `bio` adds a Face ID key.
 */
function pinPad({ title, note = '', onPin, extras = [], bio = null }) {
  let pin = '';
  let busy = false;
  const dots = h('div', { class: 'pin-dots', 'aria-hidden': 'true' },
    Array.from({ length: PIN_LENGTH }, () => h('span', {})));
  const heading = h('h2', { class: 'pin-title' }, title);
  const msg = h('p', { class: 'pin-note muted small', role: 'status', 'aria-live': 'polite' }, note);
  const paint = () => [...dots.children].forEach((d, i) => d.classList.toggle('on', i < pin.length));

  const press = async (digit) => {
    if (busy || pin.length >= PIN_LENGTH) return;
    native.send({ type: 'haptic' });
    pin += digit;
    paint();
    if (pin.length < PIN_LENGTH) return;
    busy = true;
    const result = await onPin(pin);
    busy = false;
    if (result === true) return;
    pin = '';
    paint();
    if (!result) return; // '' = just clear the dots (e.g. after the first of two entries)
    msg.textContent = result;
    dots.classList.remove('shake');
    void dots.offsetWidth; // restart the animation
    dots.classList.add('shake');
  };
  const back = () => { if (!busy && pin) { pin = pin.slice(0, -1); paint(); } };

  const key = (digit, letters = '') => h('button', { type: 'button', class: 'pin-key', 'aria-label': digit, onclick: () => press(digit) },
    h('span', { class: 'pin-digit' }, digit), h('span', { class: 'pin-letters' }, letters));
  const LETTERS = ['', 'ABC', 'DEF', 'GHI', 'JKL', 'MNO', 'PQRS', 'TUV', 'WXYZ'];
  const keys = h('div', { class: 'pin-keys' },
    LETTERS.map((l, i) => key(String(i + 1), l)),
    bio ? h('button', { type: 'button', class: 'pin-key pin-aux', 'aria-label': bio.label, onclick: bio.onClick, html: faceIdSvg })
      : h('span', {}),
    key('0'),
    h('button', { type: 'button', class: 'pin-key pin-aux', 'aria-label': 'Delete', onclick: back, html: deleteSvg }));

  const onKey = (e) => {
    if (/^\d$/.test(e.key)) press(e.key);
    else if (e.key === 'Backspace') back();
  };
  // Focus the pad itself, so no key shows a focus ring when it opens. Typing digits still works.
  const el = h('div', { class: 'pin-pad', tabindex: '-1', autofocus: true },
    h('div', { class: 'pin-lockicon', html: lockSvg }), heading, dots, msg, keys,
    extras.length ? h('div', { class: 'pin-extras' }, extras) : null);
  return {
    el,
    onKey,
    setTitle: (t, n = '') => { heading.textContent = t; msg.textContent = n; },
    setNote: (n) => { msg.textContent = n; },
    setBusy: (b) => { busy = b; el.classList.toggle('waiting', b); },
  };
}

function overlay(pad, { closable = false, onClose } = {}) {
  const dlg = h('dialog', { class: 'lock-screen' },
    closable ? h('button', { type: 'button', class: 'lock-close btn ghost', onclick: () => { close(); onClose?.(); } }, 'Cancel') : null,
    pad.el);
  const close = () => { removeEventListener('keydown', pad.onKey); dlg.close(); dlg.remove(); };
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); if (closable) { close(); onClose?.(); } });
  addEventListener('keydown', pad.onKey);
  document.body.append(dlg);
  dlg.showModal();
  return { close, dlg };
}

// ---------- Locking and unlocking ----------

let current = null; // the open lock screen
let locking = false;

/** Shows the lock screen (if the lock is on and not already showing). */
export async function lockNow() {
  const s = settings();
  if (!s?.hash || current || locking) return;
  locking = true;
  document.documentElement.classList.add('app-locked');
  const bio = s.biometrics ? await biometrics() : { available: false };
  locking = false;
  let tick;

  const finish = () => {
    clearInterval(tick);
    current?.close();
    current = null;
    write(TRIES_KEY, null);
    write(LEFT_KEY, null);
    document.documentElement.classList.remove('app-locked');
  };
  const tryBio = async () => { if (await askBiometrics()) finish(); };

  const waitNote = () => {
    const t = read(TRIES_KEY);
    const left = t?.until ? t.until - Date.now() : 0;
    if (left <= 0) { pad.setBusy(false); pad.setNote(t?.failures ? `${t.failures} wrong ${t.failures === 1 ? 'try' : 'tries'}` : ''); clearInterval(tick); return ''; }
    const secs = Math.ceil(left / 1000);
    const note = `Too many wrong PINs. Try again in ${secs >= 60 ? `${Math.ceil(secs / 60)} min` : `${secs} s`}.`;
    pad.setBusy(true);
    pad.setNote(note);
    return note;
  };

  const pad = pinPad({
    title: 'Enter your PIN',
    bio: bio.available ? { label: `Use ${bio.kind}`, onClick: tryBio } : null,
    extras: [h('button', { type: 'button', class: 'btn ghost small-btn', onclick: () => forgotPin(finish) }, 'Forgot PIN?')],
    onPin: async (pin) => {
      if (await checkPin(pin, settings())) { finish(); return true; }
      const failures = (read(TRIES_KEY)?.failures ?? 0) + 1;
      const wait = lockoutMs(failures);
      write(TRIES_KEY, { failures, until: wait ? Date.now() + wait : 0 });
      if (wait) { clearInterval(tick); tick = setInterval(waitNote, 1000); return waitNote(); }
      return `Wrong PIN. ${failures} wrong ${failures === 1 ? 'try' : 'tries'}.`;
    },
  });
  current = overlay(pad);
  current.tryBio = bio.available ? tryBio : null;
  if (waitNote()) tick = setInterval(waitNote, 1000);
  else if (!document.hidden) current.tryBio?.(); // ask for Face ID straight away
}

/** Forgot PIN: sign in with your account password, or erase this phone's data. */
function forgotPin(unlock) {
  const user = cloud.account();
  const body = h('div', { class: 'stack' });
  const dlg = h('dialog', { class: 'sheet lock-sheet' },
    h('form', { method: 'dialog', onsubmit: (e) => e.preventDefault() },
      h('span', { class: 'sheet-grabber', 'aria-hidden': 'true', tabindex: '-1', autofocus: '' }),
      h('header', {}, h('h2', {}, 'Forgot your PIN?')),
      h('div', { class: 'sheet-body' }, body)));
  const close = () => { dlg.close(); dlg.remove(); };
  swipeToClose(dlg, close);
  if (user) {
    const pw = h('input', { class: 'text-input', type: 'password', autocomplete: 'current-password', placeholder: 'Account password' });
    const go = h('button', { class: 'btn primary', type: 'submit' }, 'Unlock and turn off lock');
    go.addEventListener('click', async (e) => {
      e.preventDefault();
      go.disabled = true;
      try {
        await cloud.signIn({ email: user.email, password: pw.value });
        save(null);
        close();
        unlock();
        toast('App lock is off. Set a new PIN on the You page.');
      } catch (err) { toast(err.message || 'That password didn’t work.'); } finally { go.disabled = false; }
    });
    body.append(h('p', { class: 'muted' }, `Enter the password for ${user.email}. The app lock is then turned off, and you can set a new PIN.`), pw, go);
  } else {
    body.append(
      h('p', { class: 'muted' }, 'You aren’t signed in, so the only way back in is to erase everything this app has stored on this phone. Data in a backup file or Apple Health is not touched.'),
      h('button', { class: 'btn danger', type: 'button', onclick: async () => {
        if (!(await confirmSheet('Erase all data on this phone?', 'Your fasts, weigh-ins, water and meals here are deleted for good, and the lock is turned off.', 'Erase'))) return;
        await db.importAll({ app: 'fasting-app' });
        save(null);
        close();
        unlock();
        toast('Data erased and app lock turned off.');
      } }, 'Erase data and remove lock'));
  }
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  document.body.append(dlg);
  dlg.showModal();
}

// ---------- Setting up from the You page ----------

/** Pick and confirm a new PIN. Resolves true when saved. */
export function setUpPin({ change = false } = {}) {
  return new Promise((resolve) => {
    let first = null;
    let ui;
    const pad = pinPad({
      title: change ? 'Enter a new PIN' : 'Choose a 4-digit PIN',
      note: 'You’ll use it to open the app.',
      onPin: async (pin) => {
        if (!first) { first = pin; pad.setTitle('Enter it again', 'To make sure.'); return ''; }
        if (pin !== first) { first = null; pad.setTitle(change ? 'Enter a new PIN' : 'Choose a 4-digit PIN'); return 'The PINs didn’t match. Start again.'; }
        const bio = await biometrics();
        save({ ...settings(), ...(await hashPin(pin)), biometrics: settings()?.biometrics ?? bio.available, after: settings()?.after ?? 0 });
        ui.close();
        resolve(true);
        return true;
      },
    });
    ui = overlay(pad, { closable: true, onClose: () => resolve(false) });
  });
}

/** Ask for the current PIN (or Face ID) before turning the lock off or changing it. */
export function confirmPin(reason) {
  return new Promise(async (resolve) => {
    let ui;
    const bio = settings()?.biometrics ? await biometrics() : { available: false };
    const tryBio = async () => { if (await askBiometrics()) { ui.close(); resolve(true); } };
    const pad = pinPad({
      title: 'Enter your PIN',
      note: reason,
      bio: bio.available ? { label: `Use ${bio.kind}`, onClick: tryBio } : null,
      onPin: async (pin) => {
        if (await checkPin(pin, settings())) { ui.close(); resolve(true); return true; }
        return 'Wrong PIN.';
      },
    });
    ui = overlay(pad, { closable: true, onClose: () => resolve(false) });
  });
}

export async function turnOff() {
  if (!(await confirmPin('To turn off the app lock.'))) return false;
  save(null);
  return true;
}

export function update(values) {
  if (!enabled()) return;
  save({ ...settings(), ...values });
}

// ---------- Start-up and background ----------

export function start() {
  native.send({ type: 'appLock', on: enabled() });
  if (enabled()) lockNow();

  // iPhone Safari and Home Screen apps don't always say they were left (locking the phone,
  // or iOS pausing the page), so several signals are used, plus a heartbeat: if the page
  // wasn't running for longer than the chosen time, it was away and locks.
  let lastSeen = Date.now();
  setInterval(() => {
    const now = Date.now();
    if (!document.hidden && enabled() && !current && now - lastSeen > 4000) {
      write(LEFT_KEY, read(LEFT_KEY) ?? lastSeen); // the page was frozen meanwhile
      back();
    }
    lastSeen = now;
  }, 1000);

  const away = () => {
    const s = settings();
    if (!s?.hash || bioPrompting) return;
    if (!current && read(LEFT_KEY) == null) write(LEFT_KEY, Date.now());
    // "Immediately": cover the screen now, so the app switcher doesn't show your data.
    if (!s.after) lockNow();
  };
  const back = () => {
    lastSeen = Date.now();
    const s = settings();
    if (!s?.hash || bioPrompting || document.hidden) return;
    if (current) {
      if (!read(TRIES_KEY)?.until) current.tryBio?.(); // back to a locked app: ask for Face ID
    } else if (shouldLock(read(LEFT_KEY), Date.now(), s.after ?? 0)) {
      lockNow();
    } else {
      write(LEFT_KEY, null);
    }
  };
  document.addEventListener('visibilitychange', () => (document.hidden ? away() : back()));
  addEventListener('pagehide', away);
  document.addEventListener('freeze', away);
  addEventListener('pageshow', (e) => { if (e.persisted) back(); });
  addEventListener('focus', back);
}

/** Lock straight away (the "Lock now" button on the You page). */
export function lockImmediately() {
  if (!enabled()) return;
  write(LEFT_KEY, Date.now());
  lockNow();
}

const lockSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.5" r="1.2"/></svg>';
const deleteSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7z"/><path d="m11.5 9.5 5 5M16.5 9.5l-5 5"/></svg>';
const faceIdSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8V6a3 3 0 0 1 3-3h2M16 3h2a3 3 0 0 1 3 3v2M21 16v2a3 3 0 0 1-3 3h-2M8 21H6a3 3 0 0 1-3-3v-2"/><path d="M9 9v1.5M15 9v1.5M12 9v4h-1M9 16c1.7 1.3 4.3 1.3 6 0"/></svg>';

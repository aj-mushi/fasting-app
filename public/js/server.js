// Talks to the app's own small server (the Cloudflare Worker in worker/) for
// food-photo estimates, reminder notifications and (when signed in) cloud backup.
// Requests carry the account's session token when signed in, otherwise the server access code.
import * as db from './db.js';
import { planReminders } from './lib/reminders.js';
import * as native from './native.js';

const TOKEN_KEY = 'serverToken';
const DEVICE_KEY = 'deviceId';
const SESSION_KEY = 'account';

export const getToken = () => localStorage.getItem(TOKEN_KEY) ?? '';

/** { token, user: { id, email, name } } while signed in to an account, else null. */
export const getSession = () => JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null');
export function setSession(session) {
  if (session?.token) localStorage.setItem(SESSION_KEY, JSON.stringify({ token: session.token, user: session.user }));
  else localStorage.removeItem(SESSION_KEY);
  statusPromise = null;
}
const authToken = () => getSession()?.token || getToken();
export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token.trim());
  else localStorage.removeItem(TOKEN_KEY);
  statusPromise = null;
}

function deviceId() {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) { id = db.newId(); localStorage.setItem(DEVICE_KEY, id); }
  return id;
}

export async function api(path, { method = 'GET', body, token = authToken() } = {}) {
  let res;
  try {
    res = await fetch(`./api/${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('No connection to the server. Check your internet and try again.');
  }
  const data = await res.json().catch(() => null);
  if (data?.signedOut && getSession()) {
    setSession(null);
    db.setSetting('signedOutAt', Date.now()); // re-render
  }
  if (!res.ok || !data) {
    const err = new Error(data?.error ?? (res.status === 404 ? 'The server part of the app is not deployed yet.' : `Server error (${res.status}).`));
    err.status = res.status;
    throw err;
  }
  return data;
}

let statusPromise = null;
/** { connected, ai, push, vapidPublicKey, error } — cached until the access code changes. */
export function serverStatus({ refresh = false } = {}) {
  if (refresh) statusPromise = null;
  statusPromise ??= (authToken()
    ? api('status').then((s) => ({ connected: true, ...s }))
    : Promise.resolve({ connected: false, error: 'No access code yet.' })
  ).catch((err) => ({ connected: false, error: err.message }));
  return statusPromise;
}

// ---------- Food photo estimate ----------

export function estimateMeal({ image, note }) {
  return api('estimate', { method: 'POST', body: { image, mediaType: 'image/jpeg', note } });
}

// ---------- Reminders (Web Push) ----------

/** What the nudges need to know: today's water, meals and weigh-ins (see lib/nudges.js). */
async function nudgeData() {
  // Nine days covers today's nudges and this week's Sunday report; all weigh-ins, so the
  // report can compare with the last one before the week.
  const since = Date.now() - 9 * 24 * 3600 * 1000;
  const recent = async (store) => (await db.all(store)).filter((e) => e.at >= since);
  const [water, meals, weights] = await Promise.all([recent('water'), recent('meals'), db.all('weights')]);
  return { water, meals, weights };
}

export function pushSupport() {
  // The iPhone app uses its own local notifications instead of web push.
  if (native.isNative()) return { supported: true, standalone: true, native: true, permission: 'granted' };
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  return { supported, standalone, permission: supported ? Notification.permission : 'unsupported' };
}

const keyBytes = (b64url) => {
  const s = b64url.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
};

async function subscription(vapidPublicKey) {
  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  if (existing) return existing;
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidPublicKey) });
}

/** Call from a button tap: iPhone only shows the permission prompt in response to a tap. */
export async function enableReminders() {
  if (native.isNative()) {
    const settings = await db.getSettings();
    const res = await native.scheduleReminders(planReminders(await db.all('fasts'), { ...settings, remindersOn: true }, Date.now(), await nudgeData()), { ask: true });
    if (!res?.granted) throw new Error('Notifications are blocked. Allow them in iPhone Settings → Notifications → Fasting.');
    await db.setSetting('remindersOn', true);
    return res.scheduled;
  }
  const { supported, standalone } = pushSupport();
  if (!supported) {
    throw new Error(standalone
      ? 'This iPhone is too old for notifications. iOS 16.4 or newer is needed.'
      : 'Open the app from its Home Screen icon to turn on notifications.');
  }
  const status = await serverStatus({ refresh: true });
  if (!status.connected) throw new Error(status.error);
  if (!status.push) throw new Error('Reminders are not set up on the server yet (see docs/SERVER.md).');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notifications are blocked. Allow them in iPhone Settings → Notifications → Fasting.');
  await subscription(status.vapidPublicKey);
  await db.setSetting('remindersOn', true);
  return syncReminders();
}

export async function disableReminders() {
  await db.setSetting('remindersOn', false);
  if (native.isNative()) { await native.scheduleReminders([]); return; }
  await api('reminders', { method: 'DELETE', body: { deviceId: deviceId() } }).catch(() => {});
}

export function sendTestReminder() {
  if (native.isNative()) {
    return native.scheduleReminders([{ at: Date.now() + 5000, title: 'Test reminder', body: 'Notifications are working. 🎉', tag: 'test' }]
      .concat(lastJobs));
  }
  return api('reminders/test', { method: 'POST', body: { deviceId: deviceId() } });
}

/**
 * Re-send this phone's subscription and upcoming reminders to the server. Runs on launch and
 * whenever fasts or settings change. Returns the number of reminders scheduled, or null.
 */
let lastJobs = [];
export async function syncReminders() {
  const settings = await db.getSettings();
  if (native.isNative()) {
    lastJobs = settings.remindersOn ? planReminders(await db.all('fasts'), settings, Date.now(), await nudgeData()) : [];
    const res = await native.scheduleReminders(lastJobs);
    lastSync = { at: Date.now(), count: res?.scheduled ?? 0, error: null };
    return res?.scheduled ?? null;
  }
  if (!settings.remindersOn || !authToken() || pushSupport().permission !== 'granted') return null;
  const status = await serverStatus();
  if (!status.push) return null;
  const sub = await subscription(status.vapidPublicKey);
  const jobs = planReminders(await db.all('fasts'), settings, Date.now(), await nudgeData());
  const res = await api('reminders', { method: 'PUT', body: { deviceId: deviceId(), subscription: sub.toJSON(), jobs } });
  lastSync = { at: Date.now(), count: res.scheduled, error: null };
  return res.scheduled;
}

export let lastSync = null;
let timer;
export function scheduleSync(delay = 800) {
  clearTimeout(timer);
  timer = setTimeout(() => syncReminders().catch((err) => {
    lastSync = { at: Date.now(), count: 0, error: err.message };
    console.warn('Reminder sync failed:', err);
  }), delay);
}

// ---------- Food search, barcodes and spoken meals ----------

/** Words -> { isFood, name, items, kcal, confidence, notes }, like a photo estimate. */
export const describeMeal = (text) => api('describe', { method: 'POST', body: { text } });

/** Packaged foods from Open Food Facts -> { items }. */
export const searchProducts = (q) => api(`food/search?q=${encodeURIComponent(q)}`);

/** One product by barcode -> { found, item }. */
export const lookupBarcode = (code) => api(`food/barcode?code=${encodeURIComponent(code)}`);

/** One meal idea from the AI, fitted to what's left today and your food preferences. */
export const mealIdea = (body) => api('meal-idea', { method: 'POST', body });

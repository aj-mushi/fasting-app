// Bridge to the native iPhone app (ios/) and Android app (android/). In a normal browser nothing
// here does anything. The Android app adds the same window.webkit.messageHandlers.native object
// (android/.../MainActivity.kt), so both apps get the same messages.
//
// Web -> native (window.webkit.messageHandlers.native.postMessage, which returns a promise):
//   { type: 'state', activeFast: { id, start, goalHours } | null, lastEnd }  Live Activity + widget
//   { type: 'reminders', jobs: [{ at, title, body, tag }], ask }            local notifications
//   { type: 'widgets', data }                                                Home/Lock Screen widgets (lib/widgets.js)
//   { type: 'pendingActions' } -> [{ type, id, at, ml?, hours? }]            widget, Lock Screen and Control Center taps:
//        endFast, startFast (hours = goal), extendFast (hours to add), addWater (ml), addWeight (kg)
//   { type: 'health', action: 'status' | 'connect' | 'write' | 'read', ... }  Apple Health (js/health.js)
//   { type: 'haptic' }                                                       selection tick (dock glide)
//   { type: 'biometrics', action: 'status' | 'unlock', reason }              Face ID for the app lock (js/lock.js)
//   { type: 'appLock', on }                                                  hide the app switcher preview
//   { type: 'shareImage', png } -> { ok, shared }                            iOS share sheet for Share your day
//   { type: 'shareFile', name, text | html } -> { ok, shared }               share a CSV, or a PDF made from html
//   { type: 'shareText', title, text, url }                                  Android only: navigator.share() for text
// Native -> web: a 'native-action' event on window with the same action objects.
import * as db from './db.js';
import { activeFast, completedFasts } from './lib/stats.js';
import { widgetData } from './lib/widgets.js';

const handler = () => window.webkit?.messageHandlers?.native;
export const isNative = () => Boolean(handler());
/** 'ios', 'android' or 'web'. Android's bridge object is FungaNative (see android/). */
export const platform = () => (!handler() ? 'web' : window.FungaNative ? 'android' : 'ios');
/** Where health data syncs on this phone: Health Connect on Android, Apple Health elsewhere. */
export const healthName = () => (platform() === 'android' ? 'Health Connect' : 'Apple Health');

export function send(message) {
  const h = handler();
  return h ? Promise.resolve(h.postMessage(message)) : Promise.resolve(null);
}

/** Tell the app about the current fast so the Lock Screen timer and widget match. */
export async function pushState() {
  if (!isNative()) return;
  const fasts = await db.all('fasts');
  const current = activeFast(fasts);
  const last = completedFasts(fasts)[0];
  await send({
    type: 'state',
    activeFast: current ? { id: current.id, start: current.start, goalHours: current.goalHours } : null,
    lastEnd: last?.end ?? null,
  });
}

/** Schedule reminders as local notifications. `ask` shows the permission prompt if needed. Returns { granted, scheduled }. */
export function scheduleReminders(jobs, { ask = false } = {}) {
  return send({ type: 'reminders', ask, jobs: jobs.map(({ at, title, body, tag }) => ({ at, title, body, tag })) });
}

/** Send the numbers the Home and Lock Screen widgets show. Waits a moment so a burst of changes sends once. */
let widgetTimer = 0;
export function pushWidgets(delay = 400) {
  if (!isNative()) return;
  clearTimeout(widgetTimer);
  widgetTimer = setTimeout(async () => {
    const [fasts, weights, water, meals, settings] = await Promise.all(
      ['fasts', 'weights', 'water', 'meals'].map((s) => db.all(s)).concat(db.getSettings()));
    await send({ type: 'widgets', data: widgetData({ fasts, weights, water, meals, settings }) }).catch(() => {});
  }, delay);
}

/** Apply a tap made on a widget, the Lock Screen or Control Center (possibly while the app was closed). */
export async function apply(action) {
  const at = Math.round(action?.at ?? Date.now());
  switch (action?.type) {
    case 'endFast': {
      const fasts = await db.all('fasts');
      const f = fasts.find((x) => x.id === action.id) ?? activeFast(fasts);
      if (f && !f.end) await db.put('fasts', { ...f, end: Math.max(f.start, at) });
      return;
    }
    case 'startFast': {
      const fasts = await db.all('fasts');
      if (activeFast(fasts) || fasts.some((x) => x.id === action.id)) return;
      const goalHours = Number(action.hours) > 0 ? Number(action.hours) : (await db.getSettings()).fastGoalHours ?? 16;
      await db.put('fasts', { id: action.id, start: at, end: null, goalHours, note: '' });
      return;
    }
    case 'extendFast': {
      const fasts = await db.all('fasts');
      const f = fasts.find((x) => x.id === action.id);
      if (f && !f.end) await db.put('fasts', { ...f, goalHours: f.goalHours + (Number(action.hours) || 1) });
      return;
    }
    case 'addWeight': { // "Log my weight" from Siri or Shortcuts
      const kg = Number(action.kg);
      if (!(kg > 0) || (await db.all('weights')).some((x) => x.id === action.id)) return;
      await db.put('weights', { id: action.id, at, kg: Math.round(kg * 10) / 10, note: 'Siri' });
      return;
    }
    case 'addWater': {
      const ml = Number(action.ml);
      if (!(ml > 0) || (await db.all('water')).some((x) => x.id === action.id)) return;
      await db.put('water', { id: action.id, at, ml: Math.round(ml) });
      return;
    }
  }
}

export async function start() {
  if (!isNative()) return;
  addEventListener('native-action', (e) => apply(e.detail));
  const pending = await send({ type: 'pendingActions' }).catch(() => []);
  for (const a of pending ?? []) await apply(a);
  await pushState();
  pushWidgets(0);
}

// Bridge to the native iPhone app (ios/). In a normal browser nothing here does anything.
//
// Web -> native (window.webkit.messageHandlers.native.postMessage, which returns a promise):
//   { type: 'state', activeFast: { id, start, goalHours } | null, lastEnd }  Live Activity + widget
//   { type: 'reminders', jobs: [{ at, title, body, tag }], ask }            local notifications
//   { type: 'pendingActions' } -> [{ type: 'endFast', id, at }]               taps made while the app was closed
//   { type: 'health', action: 'status' | 'connect' | 'write' | 'read', ... }  Apple Health (js/health.js)
//   { type: 'haptic' }                                                       selection tick (dock glide)
//   { type: 'biometrics', action: 'status' | 'unlock', reason }              Face ID for the app lock (js/lock.js)
//   { type: 'appLock', on }                                                  hide the app switcher preview
//   { type: 'shareImage', png } -> { ok, shared }                            iOS share sheet for Share your day
// Native -> web: a 'native-action' event on window with the same action objects.
import * as db from './db.js';
import { activeFast, completedFasts } from './lib/stats.js';

const handler = () => window.webkit?.messageHandlers?.native;
export const isNative = () => Boolean(handler());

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

async function apply(action) {
  if (action?.type !== 'endFast') return;
  const fasts = await db.all('fasts');
  const f = fasts.find((x) => x.id === action.id) ?? activeFast(fasts);
  if (f && !f.end) await db.put('fasts', { ...f, end: Math.max(f.start, Math.round(action.at)) });
}

export async function start() {
  if (!isNative()) return;
  addEventListener('native-action', (e) => apply(e.detail));
  const pending = await send({ type: 'pendingActions' }).catch(() => []);
  for (const a of pending ?? []) await apply(a);
  await pushState();
}

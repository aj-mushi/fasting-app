// TickTick: when connected (on the You page), each fast becomes a TickTick task that is due when
// you reach the goal and gets ticked off when you end the fast. The server does the TickTick
// calls (worker/ticktick.js); this file just tells it about your recent fasts.
import * as db from './db.js';
import { api } from './server.js';
import { account } from './sync.js';

const ON_KEY = 'ticktickOn';
export const isOn = () => localStorage.getItem(ON_KEY) === '1';
const setOn = (on) => (on ? localStorage.setItem(ON_KEY, '1') : localStorage.removeItem(ON_KEY));

export async function status() {
  const s = await api('ticktick');
  setOn(s.connected);
  return s;
}

/** Opens TickTick's sign-in page; it sends you back to the You page afterwards. */
export async function connect() {
  const { url } = await api('ticktick/connect', { method: 'POST', body: {} });
  location.href = url;
}

export async function disconnect() {
  await api('ticktick', { method: 'DELETE' });
  setOn(false);
}

export async function syncNow() {
  if (!isOn() || !account()) return null;
  const fasts = (await db.all('fasts'))
    .sort((a, b) => b.start - a.start)
    .slice(0, 10)
    .map(({ id, start, end, goalHours }) => ({ id, start, end: end ?? null, goalHours }));
  try {
    return await api('ticktick/fasts', {
      method: 'POST',
      body: { fasts, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
    });
  } catch (err) {
    if (err.status === 409) setOn(false);
    throw err;
  }
}

let timer;
export function scheduleSync(delay = 2000) {
  if (!isOn() || !account()) return;
  clearTimeout(timer);
  timer = setTimeout(() => syncNow().catch((err) => console.warn('TickTick update failed:', err)), delay);
}

/** Send grocery lines to TickTick as one checklist task. */
export async function sendGroceries(items, title) {
  try {
    return await api('ticktick/groceries', {
      method: 'POST',
      body: { items, title, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
    });
  } catch (err) {
    if (err.status === 409) setOn(false);
    throw err;
  }
}

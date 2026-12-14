// Account sign-in and cloud backup. When signed in, every change on this phone is sent to the
// app's own server (worker/accounts.js) and changes made on other phones come back.
// The newest version of each record wins. Nothing is sent when signed out.
import * as db from './db.js';
import { api, setSession, getSession } from './server.js';

const CURSOR_KEY = 'syncCursor';
const PUSHED_KEY = 'syncPushedAt';
const LAST_KEY = 'syncLast';
const CHUNK = 200;

export const account = () => getSession()?.user ?? null;
export const lastSync = () => JSON.parse(localStorage.getItem(LAST_KEY) ?? 'null');
const setLast = (v) => localStorage.setItem(LAST_KEY, JSON.stringify(v));

function startFresh() {
  localStorage.removeItem(CURSOR_KEY);
  localStorage.removeItem(PUSHED_KEY);
  localStorage.removeItem(LAST_KEY);
}

export async function signUp({ name, email, password, accessCode }) {
  const res = await api('account/signup', { method: 'POST', body: { name, email, password }, token: accessCode });
  startFresh();
  setSession(res);
  await syncNow();
  return res.user;
}

export async function signIn({ email, password }) {
  const res = await api('account/login', { method: 'POST', body: { email, password }, token: '' });
  startFresh();
  setSession(res);
  await syncNow();
  return res.user;
}

/** Signs this phone out. Its data stays here; it just stops backing up. */
export async function signOut() {
  await api('account/logout', { method: 'POST', body: {} }).catch(() => {});
  setSession(null);
  startFresh();
}

export async function updateProfile(changes) {
  const { user } = await api('account', { method: 'PATCH', body: changes });
  setSession({ ...getSession(), user });
  return user;
}

/** Deletes the account and its cloud backup. Data on this phone stays. */
export async function deleteAccount(password) {
  await api('account', { method: 'DELETE', body: { password } });
  setSession(null);
  startFresh();
}

let running = null;
let again = false;

/** Send local changes and fetch remote ones. Safe to call often; overlapping calls are merged. */
export function syncNow() {
  if (!account()) return Promise.resolve(null);
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      do {
        again = false;
        await syncOnce();
      } while (again);
      return lastSync();
    } catch (err) {
      setLast({ ...(lastSync() ?? {}), error: err.message, failedAt: Date.now() });
      throw err;
    } finally {
      running = null;
    }
  })();
  return running;
}

async function syncOnce() {
  const startedAt = Date.now();
  const pushedAt = Number(localStorage.getItem(PUSHED_KEY) ?? 0);
  let cursor = Number(localStorage.getItem(CURSOR_KEY) ?? 0);
  const outgoing = await db.changesSince(pushedAt);
  let sent = 0;
  let received = 0;
  let more = true;
  while (sent < outgoing.length || more) {
    const chunk = outgoing.slice(sent, sent + CHUNK);
    const res = await api('sync', { method: 'POST', body: { cursor, changes: chunk } });
    sent += chunk.length;
    received += await db.applyRemote(res.changes);
    cursor = res.cursor;
    more = res.more;
    localStorage.setItem(CURSOR_KEY, String(cursor));
  }
  localStorage.setItem(PUSHED_KEY, String(startedAt));
  setLast({ at: Date.now(), sent, received, error: null });
}

let timer;
export function scheduleCloudSync(delay = 1500) {
  if (!account()) return;
  clearTimeout(timer);
  timer = setTimeout(() => syncNow().catch((err) => console.warn('Cloud backup failed:', err)), delay);
}

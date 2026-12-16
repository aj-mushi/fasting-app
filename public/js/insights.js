// Fetches AI insights from the app's server and keeps them on this phone, keyed by a hash of
// the numbers sent, so an answer is only asked for again when the numbers change.
import { api, serverStatus } from './server.js';

const PREFIX = 'insight:';
const KEEP = 40; // answers kept on the phone
const pending = new Map();

async function hash(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function remember(key, result) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), result }));
    const keys = Object.keys(localStorage).filter((k) => k.startsWith(PREFIX));
    if (keys.length > KEEP) {
      keys.map((k) => [k, JSON.parse(localStorage.getItem(k))?.at ?? 0]).sort((a, b) => a[1] - b[1])
        .slice(0, keys.length - KEEP).forEach(([k]) => localStorage.removeItem(k));
    }
  } catch { /* storage full: just don't keep it */ }
}

/** 'ready' when the server can answer, 'setup' when the AI key isn't set, 'offline' when there's no server. */
export async function aiState() {
  const s = await serverStatus();
  return !s.connected ? 'offline' : s.ai ? 'ready' : 'setup';
}

/** A cached answer for this request, without asking the server. */
export async function cached(request) {
  const key = await hash(request);
  return JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null')?.result ?? null;
}

/** { headline, points, tip } for { kind: 'summary'|'chart', chart?, help?, facts }. */
export async function getInsight(request) {
  const key = await hash(request);
  const hit = JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null');
  if (hit) return hit.result;
  if (!pending.has(key)) {
    pending.set(key, api('insights', { method: 'POST', body: request })
      .then((result) => { remember(key, result); return result; })
      .finally(() => pending.delete(key)));
  }
  return pending.get(key);
}

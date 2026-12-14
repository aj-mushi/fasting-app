// Local storage on the phone, using IndexedDB. Logged data stays on the device; only food photos
// (for estimates) and upcoming reminder times go to the app's own server (see js/server.js).
//
// Stores (all values metric, timestamps in ms):
//   fasts    { id, start, end|null, goalHours, note }
//   weights  { id, at, kg, note }
//   water    { id, at, ml }
//   meals    { id, at, kcal, name, items[{ name, kcal, portion?, protein?, carbs?, fat? }],
//              protein, carbs, fat, photo? (small JPEG data URL), source: photo|manual|repeat, confidence? }
//   settings { key, value }
//
// To add a store later, bump VERSION and add it to STORES; existing data is kept.

const DB_NAME = 'fasting-app';
const VERSION = 1;
const STORES = {
  fasts: { keyPath: 'id', indexes: ['start'] },
  weights: { keyPath: 'id', indexes: ['at'] },
  water: { keyPath: 'id', indexes: ['at'] },
  meals: { keyPath: 'id', indexes: ['at'] },
  settings: { keyPath: 'key', indexes: [] },
};
const DATA_STORES = Object.keys(STORES).filter((s) => s !== 'settings');

export const DEFAULT_SETTINGS = {
  weightUnit: 'kg',
  waterUnit: 'ml',
  waterGoalMl: 2500,
  fastGoalHours: 16,
  goalWeightKg: null,
  calorieGoalKcal: 2000,
  remindersOn: false,
  remindGoal: true,
  remindBeforeMin: 60,
  dailyStartTime: '',
};

let dbPromise;
function open() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [name, { keyPath, indexes }] of Object.entries(STORES)) {
        if (db.objectStoreNames.contains(name)) continue;
        const store = db.createObjectStore(name, { keyPath });
        for (const idx of indexes) store.createIndex(idx, idx);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function tx(storeNames, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(storeNames, mode);
    let result;
    Promise.resolve(fn(t)).then((r) => (result = r), reject);
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

const wrap = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

// Views subscribe to this to re-render after any write.
export const changes = new EventTarget();
const notify = (store) => changes.dispatchEvent(new CustomEvent('change', { detail: { store } }));

export const newId = () =>
  crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

export function all(store) {
  return tx(store, 'readonly', (t) => wrap(t.objectStore(store).getAll()));
}

export async function put(store, value) {
  const record = { id: newId(), ...value };
  await tx(store, 'readwrite', (t) => wrap(t.objectStore(store).put(record)));
  notify(store);
  return record;
}

export async function remove(store, id) {
  await tx(store, 'readwrite', (t) => wrap(t.objectStore(store).delete(id)));
  notify(store);
}

export async function getSettings() {
  const rows = await all('settings');
  const s = { ...DEFAULT_SETTINGS };
  for (const { key, value } of rows) s[key] = value;
  return s;
}

export async function setSetting(key, value) {
  await tx('settings', 'readwrite', (t) => wrap(t.objectStore('settings').put({ key, value })));
  notify('settings');
}

/** Whole database as plain JSON, for the backup file. */
export async function exportAll() {
  const out = { app: 'fasting-app', version: VERSION, exportedAt: new Date().toISOString() };
  for (const name of Object.keys(STORES)) out[name] = await all(name);
  return out;
}

/** Replace all data with a backup made by exportAll(). */
export async function importAll(data) {
  if (data?.app !== 'fasting-app') throw new Error('This file is not a Fasting App backup.');
  const names = Object.keys(STORES);
  await tx(names, 'readwrite', (t) => {
    for (const name of names) {
      const store = t.objectStore(name);
      store.clear();
      for (const row of data[name] ?? []) store.put(row);
    }
  });
  notify('*');
}

export async function counts() {
  const out = {};
  for (const name of DATA_STORES) out[name] = (await all(name)).length;
  return out;
}

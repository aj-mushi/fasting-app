// Local storage on the phone, using IndexedDB. Data lives on the device; when signed in to an
// account it is also backed up to the app's own server (see js/sync.js).
//
// Stores (all values metric, timestamps in ms):
//   fasts    { id, start, end|null, goalHours, note }
//   weights  { id, at, kg, note }
//   water    { id, at, ml, kind? }  (kind = a fasting extra, ml 0; see js/lib/extras.js)
//   meals    { id, at, kcal, name, items[{ name, kcal, portion?, protein?, carbs?, fat? }],
//              protein, carbs, fat, photo? (small JPEG data URL), source: photo|manual|repeat, confidence? }
//   moods    { id, at, mood 1-5|null, energy 1-5|null, when: start|end|anytime, fastId? }  (see js/lib/mood.js)
//   settings { key, value, updatedAt }
//   deletions { key: 'store:id', store, id, updatedAt }  (so deletes reach the cloud backup)
//
// Every record gets updatedAt (ms) when written; the cloud backup keeps the newest version.
//
// To add a store later, bump VERSION and add it to STORES; existing data is kept.

const DB_NAME = 'fasting-app';
const VERSION = 3;
const STORES = {
  fasts: { keyPath: 'id', indexes: ['start'] },
  weights: { keyPath: 'id', indexes: ['at'] },
  water: { keyPath: 'id', indexes: ['at'] },
  meals: { keyPath: 'id', indexes: ['at'] },
  moods: { keyPath: 'id', indexes: ['at'] },
  settings: { keyPath: 'key', indexes: [] },
  deletions: { keyPath: 'key', indexes: [] },
};
export const DATA_STORES = ['fasts', 'weights', 'water', 'meals', 'moods'];
/** Settings that follow you to other phones. The rest (like reminders on/off) stay per phone. */
export const SYNCED_SETTINGS = [
  'weightUnit', 'waterUnit', 'waterGoalMl', 'fastGoalHours', 'goalWeightKg', 'calorieGoalKcal',
  'remindGoal', 'remindBeforeMin', 'dailyStartTime', 'challenge', 'profilePhoto',
  'stepsGoal', 'distanceGoalM', 'activeKcalGoal', 'exerciseGoalMin', 'moodPrompt',
  'heightCm', 'waistCm', 'birthYear', 'sex', 'activityLevel', 'weightPace', 'bmiAdjusted',
  'macroPreset', 'macroGoals', 'microGoals', 'savedMeals', 'foodPrefs', 'groceryList', 'mealIdeaCard',
  'fastSchedule', 'goalPickedOn', 'waterNudges', 'mealNudgeTime', 'weighInDay', 'weighInTime',
  'weeklyReport', 'weeklyReportTime', 'weeklyReportTickTick', 'ramadan',
  'onboardedAt', 'healthNotice', 'healthNoticeAt',
];

export const DEFAULT_SETTINGS = {
  onboardedAt: null, // when the first-run setup was finished (js/onboarding.js)
  healthNotice: 0, // version of the health notice that was accepted, see js/lib/onboarding.js
  healthNoticeAt: null,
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
  ramadan: null, // Ramadan mode { on, city, method, ... }, see js/lib/ramadan.js
  fastSchedule: null, // weekly plan { on, days: [Sun..Sat] of { start, hours } | null }, see js/lib/schedule.js
  goalPickedOn: null, // start of the day you picked a goal by hand (overrides today's planned goal)
  // Daily nudges (bell + notifications), see js/lib/nudges.js.
  waterNudges: true,
  mealNudgeTime: '20:00',
  weighInDay: 1, // Monday; -1 = off
  weighInTime: '07:30',
  weeklyReport: true, // Sunday evening summary notification, see js/lib/review.js
  weeklyReportTime: '18:00',
  weeklyReportTickTick: true, // also add the Sunday report to TickTick when it's connected (js/ticktick.js)
  challenge: null, // { id, startedAt } of the Explore challenge in progress
  profilePhoto: '', // small square JPEG data URL, or '' to show initials
  moodPrompt: true, // ask for a mood and energy check-in when a fast starts or ends
  // Body and goal (You page), see js/lib/body.js.
  heightCm: null,
  waistCm: null,
  birthYear: null,
  sex: '', // 'male' or 'female', for the calorie equation
  activityLevel: 'light',
  weightPace: 0.5, // kg a week
  bmiAdjusted: false, // NICE's lower BMI cut-offs (23 / 27.5)
  // Nutrition targets, see js/lib/nutrition.js. Calories stay in calorieGoalKcal.
  macroPreset: 'balanced',
  macroGoals: null, // { protein, carbs, fat } in g, or null to follow the preset
  microGoals: null, // { fiber, sugar (g), sodium (mg) }, or null for defaults
  savedMeals: [], // [{ id, name, kcal, items, savedAt }] for one-tap logging
  foodPrefs: null, // { likes, dislikes, allergies, budget, notes } for meal ideas, see js/lib/ideas.js
  groceryList: [], // see js/lib/grocery.js
  mealIdeaCard: true, // show "Break your fast with…" on the Fast tab
  // Daily activity targets (Activity tab), see js/lib/activity.js.
  stepsGoal: 10000,
  distanceGoalM: 8000,
  activeKcalGoal: 500,
  exerciseGoalMin: 30,
  // Apple Health (iPhone app only, per phone): see js/health.js.
  healthOn: false,
  healthPushedAt: 0,
  healthImportFrom: 0,
  healthAnchors: {},
  healthActivity: {},
  healthWorkouts: [],
  healthActivityVersion: 0,
  healthLastSync: null, // { at, sent, received, error? }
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
  const record = { id: newId(), ...value, updatedAt: Date.now() };
  await tx(store, 'readwrite', (t) => wrap(t.objectStore(store).put(record)));
  notify(store);
  return record;
}

/** Write many records at once with one change event (named `source`, so listeners can tell where they came from). */
export async function putMany(store, values, source = store) {
  if (!values.length) return;
  const now = Date.now();
  await tx(store, 'readwrite', (t) => {
    for (const v of values) t.objectStore(store).put({ id: newId(), ...v, updatedAt: now });
  });
  notify(source);
}

/** Delete many records at once (keeping tombstones for the cloud backup), with one change event. */
export async function removeMany(store, ids, source = store) {
  if (!ids.length) return;
  const now = Date.now();
  await tx([store, 'deletions'], 'readwrite', (t) => {
    for (const id of ids) {
      t.objectStore(store).delete(id);
      t.objectStore('deletions').put({ key: `${store}:${id}`, store, id, updatedAt: now });
    }
  });
  notify(source);
}

export async function remove(store, id) {
  await tx([store, 'deletions'], 'readwrite', (t) => {
    t.objectStore(store).delete(id);
    t.objectStore('deletions').put({ key: `${store}:${id}`, store, id, updatedAt: Date.now() });
  });
  notify(store);
}

export async function getSettings() {
  const rows = await all('settings');
  const s = { ...DEFAULT_SETTINGS };
  for (const { key, value } of rows) s[key] = value;
  return s;
}

export async function setSetting(key, value) {
  await tx('settings', 'readwrite', (t) => wrap(t.objectStore('settings').put({ key, value, updatedAt: Date.now() })));
  notify('settings');
}

/** Several settings at once, with one change event. */
export async function setSettings(values) {
  const now = Date.now();
  await tx('settings', 'readwrite', (t) => {
    for (const [key, value] of Object.entries(values)) t.objectStore('settings').put({ key, value, updatedAt: now });
  });
  notify('settings');
}

/** Everything changed at or after `since` (ms), as cloud-backup changes. */
export async function changesSince(since) {
  const out = [];
  for (const store of DATA_STORES) {
    for (const r of await all(store)) if ((r.updatedAt ?? 0) >= since) out.push({ store, id: r.id, data: r, updatedAt: r.updatedAt ?? 0 });
  }
  for (const r of await all('settings')) {
    if (SYNCED_SETTINGS.includes(r.key) && (r.updatedAt ?? 0) >= since) {
      out.push({ store: 'settings', id: r.key, data: { key: r.key, value: r.value }, updatedAt: r.updatedAt ?? 0 });
    }
  }
  for (const d of await all('deletions')) if (d.updatedAt >= since) out.push({ store: d.store, id: d.id, deleted: true, updatedAt: d.updatedAt });
  return out;
}

/**
 * Apply changes from the cloud backup. A change wins only if it is at least as new as what is
 * on this phone. Returns the number of records that changed here.
 */
export async function applyRemote(changes) {
  if (!changes.length) return 0;
  const stores = [...new Set(changes.map((c) => c.store))].filter((s) => STORES[s]);
  let applied = 0;
  await tx([...stores, 'deletions'], 'readwrite', async (t) => {
    for (const c of changes) {
      if (!STORES[c.store]) continue;
      const store = t.objectStore(c.store);
      const [local, tomb] = await Promise.all([
        wrap(store.get(c.id)),
        wrap(t.objectStore('deletions').get(`${c.store}:${c.id}`)),
      ]);
      const localAt = Math.max(local?.updatedAt ?? -1, tomb?.updatedAt ?? -1);
      if (c.updatedAt <= localAt) continue;
      if (c.store === 'settings' && !SYNCED_SETTINGS.includes(c.id)) continue;
      if (c.deleted) {
        if (local) { store.delete(c.id); applied++; }
        t.objectStore('deletions').put({ key: `${c.store}:${c.id}`, store: c.store, id: c.id, updatedAt: c.updatedAt, receivedAt: Date.now() });
      } else {
        // receivedAt: when it reached this phone, so Apple Health sync (js/health.js) still sends it.
        store.put({ ...c.data, updatedAt: c.updatedAt, receivedAt: Date.now() });
        applied++;
      }
    }
  });
  if (applied) notify('remote');
  return applied;
}

/** Whole database as plain JSON, for the backup file. */
export async function exportAll() {
  const out = { app: 'fasting-app', version: VERSION, exportedAt: new Date().toISOString() };
  for (const name of Object.keys(STORES)) out[name] = await all(name);
  return out;
}

/** Replace all data with a backup made by exportAll(). */
export async function importAll(data) {
  if (data?.app !== 'fasting-app') throw new Error('This file is not a Funga backup.');
  const names = Object.keys(STORES);
  await tx(names, 'readwrite', (t) => {
    for (const name of names) {
      const store = t.objectStore(name);
      store.clear();
      // Stamp restored rows as new so they reach the cloud backup.
      for (const row of data[name] ?? []) store.put({ ...row, updatedAt: Date.now() });
    }
  });
  notify('*');
}

export async function counts() {
  const out = {};
  for (const name of DATA_STORES) out[name] = (await all(name)).length;
  return out;
}

// Apple Health sync in the iPhone app (ios/Fasting/Health.swift) and Health Connect sync in the
// Android app (android/.../Health.kt), with the same messages. Not available in the browser.
//
// - Weigh-ins, water and meals you log here are saved to Health; edits and deletes follow.
// - Weigh-ins, water and calories that other apps and devices save to Health (a smart scale,
//   a food diary) show up here, marked as from Health. They are not sent back.
// - Daily steps, distance, active energy, exercise minutes and workouts are kept for the
//   Activity and Analytics tabs.
// Health has no fasting type, so fasts stay in the app.
//
// Settings (per phone): healthOn, healthPushedAt (ms, everything changed since then is sent),
// healthImportFrom, healthAnchors (where the last read stopped), healthActivity (daily numbers),
// healthWorkouts, healthActivityVersion, healthLastSync.
import * as db from './db.js';
import { isNative, send, healthName } from './native.js';
import { HEALTH_STORES, healthChanges, fromHealth, fromHealthId, mergeActivity } from './lib/health.js';
import { mergeWorkouts } from './lib/activity.js';

// Bump when the iPhone app starts sending new activity fields, so past days are read again.
const ACTIVITY_VERSION = 2;

const IMPORT_DAYS = 730; // how far back the first import reaches
const DAY = 86_400_000;

export const supported = isNative;

async function call(action, extra = {}) {
  const res = await send({ type: 'health', action, ...extra });
  if (res?.error) throw new Error(res.error);
  if (res?.available === false) throw new Error(`${healthName()} isn’t available on this device.`);
  return res;
}

/** { available, asked, canWrite: { weights, water, meals } }, or null outside the iPhone app. */
export async function status() {
  if (!isNative()) return null;
  return send({ type: 'health', action: 'status' }).catch(() => null);
}

/** Show Apple's permission sheet, then turn sync on and run it. */
export async function connect() {
  await call('connect');
  await db.setSettings({
    healthImportFrom: Date.now() - IMPORT_DAYS * DAY,
    healthPushedAt: 0, // send everything logged so far
    healthAnchors: {},
    healthOn: true,
  });
  return syncNow();
}

/** Stop syncing. What is already in Health, and what came from it, stays. */
export async function disconnect() {
  await db.setSettings({ healthOn: false, healthLastSync: null });
}

let running = null;
let timer;

/** Sync soon (changes come in bursts). Does nothing unless Health sync is on. */
export function scheduleHealthSync(delay = 2000) {
  if (!isNative()) return;
  clearTimeout(timer);
  timer = setTimeout(() => syncNow().catch(() => {}), delay);
}

/** Send local changes to Health, then bring in what is new there. Returns { sent, received }. */
export function syncNow() {
  running ??= run().finally(() => { running = null; });
  return running;
}

async function run() {
  const s = await db.getSettings();
  if (!s.healthOn || !isNative()) return null;
  const startedAt = Date.now();
  try {
    // 1. This app -> Health.
    const data = {};
    for (const store of HEALTH_STORES) data[store] = await db.all(store);
    const { records, deleted } = healthChanges(data, await db.all('deletions'), s.healthPushedAt || 0);
    for (let i = 0; i < Math.max(records.length, deleted.length); i += 200) {
      await call('write', { records: records.slice(i, i + 200), deleted: deleted.slice(i, i + 200) });
    }

    // 2. Health -> this app. Anchors are saved only after the records are stored.
    const res = await call('read', {
      anchors: s.healthAnchors ?? {},
      since: s.healthImportFrom || startedAt - IMPORT_DAYS * DAY,
      activityDays: Object.keys(s.healthActivity ?? {}).length && s.healthActivityVersion === ACTIVITY_VERSION ? 14 : IMPORT_DAYS,
    });
    let received = 0;
    for (const store of HEALTH_STORES) {
      const rows = (res.added ?? []).filter((a) => a.store === store).map(fromHealth).filter(Boolean);
      await db.putMany(store, rows, 'health');
      received += rows.length;
    }
    if (res.deleted?.length) {
      const gone = new Set(res.deleted.map(fromHealthId));
      for (const store of HEALTH_STORES) {
        const ids = (await db.all(store)).filter((r) => gone.has(r.id)).map((r) => r.id);
        await db.removeMany(store, ids, 'health');
        received += ids.length;
      }
    }
    const result = { at: Date.now(), sent: records.length + deleted.length, received };
    await db.setSettings({
      healthAnchors: res.anchors ?? s.healthAnchors,
      healthActivity: mergeActivity(s.healthActivity, res.activity ?? []),
      healthWorkouts: mergeWorkouts(s.healthWorkouts, res.workouts ?? []),
      healthActivityVersion: ACTIVITY_VERSION,
      healthPushedAt: startedAt,
      healthLastSync: result,
    });
    return result;
  } catch (err) {
    await db.setSettings({ healthLastSync: { at: Date.now(), error: err.message } });
    throw err;
  }
}

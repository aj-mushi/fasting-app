// Pure helpers for Apple Health sync (see js/health.js and ios/Fasting/Health.swift).
import { dayKey } from './time.js';

export const HEALTH_STORES = ['weights', 'water', 'meals'];
/** Records brought in from Health get this id prefix and source, and are never sent back. */
export const fromHealthId = (uuid) => `hk-${uuid}`;
export const isFromHealth = (r) => r?.source === 'health' || String(r?.id ?? '').startsWith('hk-');

/** One app record as the iPhone app writes it to Health, or null if there is nothing to write. */
export function toHealth(store, r) {
  if (isFromHealth(r) || !(r.at > 0)) return null;
  const base = { store, id: r.id, at: r.at, version: r.updatedAt ?? r.at };
  if (store === 'weights' && r.kg > 0) return { ...base, kg: r.kg };
  if (store === 'water' && r.ml > 0) return { ...base, ml: r.ml };
  if (store === 'meals' && r.kcal > 0) {
    const name = r.name || (r.items ?? []).map((i) => i.name).filter(Boolean).join(', ');
    return { ...base, kcal: r.kcal, protein: r.protein || 0, carbs: r.carbs || 0, fat: r.fat || 0, name: name.slice(0, 120) };
  }
  return null;
}

/** What changed since `since` (ms) that Health should hear about: { records, deleted }. */
export function healthChanges(data, deletions, since) {
  const records = [];
  for (const store of HEALTH_STORES) {
    for (const r of data[store] ?? []) {
      // receivedAt: changes made on another phone arrive with their own (older) updatedAt.
      if (Math.max(r.updatedAt ?? 0, r.receivedAt ?? 0) < since) continue;
      const out = toHealth(store, r);
      if (out) records.push(out);
    }
  }
  const deleted = deletions
    .filter((d) => HEALTH_STORES.includes(d.store) && Math.max(d.updatedAt ?? 0, d.receivedAt ?? 0) >= since && !String(d.id).startsWith('hk-'))
    .map((d) => d.id);
  return { records, deleted };
}

/** A sample read from Health as an app record. */
export function fromHealth({ store, uuid, at, value, name, source }) {
  const base = { id: fromHealthId(uuid), at: Math.round(at), source: 'health', sourceName: source || 'Apple Health' };
  if (store === 'weights') return { ...base, kg: Math.round(value * 100) / 100, note: '' };
  if (store === 'water') return { ...base, ml: Math.round(value) };
  if (store === 'meals') {
    const kcal = Math.round(value);
    const label = name || `From ${base.sourceName}`;
    return { ...base, kcal, name: label, items: [{ name: label, kcal }], protein: 0, carbs: 0, fat: 0 };
  }
  return null;
}

/** Merge new daily activity into what is kept, dropping days older than `keepDays`. */
export function mergeActivity(kept = {}, days = [], now = Date.now(), keepDays = 800) {
  const out = { ...kept };
  for (const { day, ...v } of days) out[day] = { steps: 0, distanceM: 0, activeKcal: 0, exerciseMin: 0, workouts: 0, workoutMin: 0, ...v };
  const oldest = dayKey(now - keepDays * 86_400_000);
  for (const k of Object.keys(out)) if (k < oldest) delete out[k];
  return out;
}

/** Steps, active energy and workouts in a period (start/end in ms), from the merged daily map. */
export function activitySummary(activity = {}, r) {
  const start = dayKey(r.start);
  const end = dayKey(r.end - 1);
  const days = Object.entries(activity).filter(([k]) => k >= start && k <= end).map(([, v]) => v);
  const withSteps = days.filter((d) => d.steps > 0);
  const sum = (f) => days.reduce((s, d) => s + (d[f] || 0), 0);
  return {
    days: days.length,
    avgSteps: withSteps.length ? Math.round(sum('steps') / withSteps.length) : 0,
    activeKcal: Math.round(sum('activeKcal')),
    workouts: sum('workouts'),
    workoutMin: Math.round(sum('workoutMin')),
  };
}

/** Average steps per day in each bucket of a period (null where no steps were recorded). */
export function bucketSteps(activity = {}, r) {
  return r.buckets.map((b) => {
    const s = activitySummary(activity, b);
    return { ...b, value: s.avgSteps || null };
  });
}

/** " · from Withings" style suffix for list rows that came from Apple Health. */
export const viaHealth = (r) => (r?.source === 'health' ? ` · from ${r.sourceName || 'Apple Health'}` : '');

// Pure calculations over logged data. The Strava-style dashboard (step 3) will build on these.

import { HOUR, DAY, dayKey, startOfDay } from './time.js';

/** Progress of one fast at time `now`. Works for active (end == null) and finished fasts. */
export function fastProgress(fast, now = Date.now()) {
  const end = fast.end ?? now;
  const elapsed = Math.max(0, end - fast.start);
  const goalMs = fast.goalHours * HOUR;
  return {
    elapsed,
    goalMs,
    goalAt: fast.start + goalMs,
    progress: goalMs ? Math.min(1, elapsed / goalMs) : 0,
    remaining: Math.max(0, goalMs - elapsed),
    over: Math.max(0, elapsed - goalMs),
    reached: elapsed >= goalMs,
  };
}

export function activeFast(fasts) {
  return fasts.filter((f) => f.end == null).sort((a, b) => b.start - a.start)[0] ?? null;
}

export function completedFasts(fasts) {
  return fasts.filter((f) => f.end != null).sort((a, b) => b.start - a.start);
}

/**
 * Days in a row (ending today or yesterday) on which a fast that reached its goal ended.
 * Counting from yesterday keeps the streak alive while today's fast is still running.
 */
export function fastStreak(fasts, now = Date.now()) {
  const days = new Set(
    completedFasts(fasts)
      .filter((f) => fastProgress(f).reached)
      .map((f) => dayKey(f.end)),
  );
  let cursor = startOfDay(now);
  if (!days.has(dayKey(cursor))) cursor -= DAY;
  let streak = 0;
  // Step by noon to stay safe across daylight-saving changes.
  for (let t = cursor + 12 * HOUR; days.has(dayKey(t)); t -= DAY) streak++;
  return streak;
}

export function sumByDay(entries, field, keyOf = (e) => dayKey(e.at)) {
  const totals = new Map();
  for (const e of entries) totals.set(keyOf(e), (totals.get(keyOf(e)) ?? 0) + e[field]);
  return totals;
}

/** Totals for the last `n` days (oldest first), including days with nothing logged. */
export function lastNDays(entries, field, n, now = Date.now()) {
  const totals = sumByDay(entries, field);
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const t = startOfDay(now) - i * DAY + 12 * HOUR;
    out.push({ day: dayKey(t), ts: t, total: totals.get(dayKey(t)) ?? 0 });
  }
  return out;
}

export function weightSummary(weights) {
  const sorted = [...weights].sort((a, b) => a.at - b.at);
  if (!sorted.length) return null;
  const first = sorted[0];
  const latest = sorted[sorted.length - 1];
  const weekAgo = latest.at - 7 * DAY;
  const base7 = [...sorted].reverse().find((w) => w.at <= weekAgo) ?? first;
  return {
    sorted,
    first,
    latest,
    change: latest.kg - first.kg,
    change7: latest.kg - base7.kg,
    min: Math.min(...sorted.map((w) => w.kg)),
    max: Math.max(...sorted.map((w) => w.kg)),
  };
}

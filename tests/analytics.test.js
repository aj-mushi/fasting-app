import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOUR, DAY } from '../public/js/lib/time.js';
import { periodRange, summary, change, bucketHours, dailyHours, records, weightChange, elapsedDays } from '../public/js/lib/analytics.js';

const at = (y, m, d, hh = 12) => new Date(y, m - 1, d, hh).getTime();
const now = at(2026, 12, 14, 11); // Monday

// A 16h fast ending at 12:00 on each given day of December 2026, plus a short one.
const fasts = [3, 4, 5, 10, 12, 13].map((d) => ({ start: at(2026, 12, d) - 16 * HOUR, end: at(2026, 12, d), goalHours: 16 }));
fasts.push({ start: at(2026, 12, 11) - 10 * HOUR, end: at(2026, 12, 11), goalHours: 16 });
fasts.push({ start: now - HOUR, end: null, goalHours: 16 }); // running: ignored

test('period ranges', () => {
  const w = periodRange('week', 0, now);
  assert.equal(w.start, at(2026, 12, 14, 0));
  assert.equal(w.buckets.length, 7);
  assert.equal(periodRange('week', 1, now).start, at(2026, 12, 7, 0));
  const m = periodRange('month', 0, now);
  assert.equal(m.start, at(2026, 12, 1, 0));
  assert.equal(m.end, at(2027, 1, 1, 0));
  assert.equal(m.buckets.length, 5); // Dec 1 is a Tuesday: weeks starting 30 Nov, 7, 14, 21, 28
  assert.equal(m.buckets[0].start, m.start); // first week clipped to the month
  assert.equal(periodRange('month', 1, now).start, at(2026, 11, 1, 0));
  assert.equal(periodRange('quarter', 0, now).start, at(2026, 10, 1, 0));
  assert.equal(periodRange('quarter', 4, now).start, at(2025, 10, 1, 0));
  const y = periodRange('year', 0, now);
  assert.equal(y.buckets.length, 12);
  assert.equal(y.label, '2026');
  assert.equal(elapsedDays(m, now), 14);
});

test('summary and comparison', () => {
  const s = summary(fasts, periodRange('month', 0, now), now);
  assert.equal(s.count, 7);
  assert.equal(s.totalHours, 106);
  assert.equal(Math.round(s.goalRate * 100), 86);
  assert.equal(s.longestHours, 16);
  const lastWeek = summary(fasts, periodRange('week', 1, now), now);
  assert.equal(lastWeek.count, 4);
  assert.equal(change(6, 4), 0.5);
  assert.equal(change(3, 0), null);
});

test('buckets and days', () => {
  const r = periodRange('week', 1, now); // Dec 7-13
  const b = bucketHours(fasts, r, now);
  assert.deepEqual(b.map((x) => x.value), [0, 0, 0, 16, 10, 16, 16]);
  const thisWeek = bucketHours(fasts, periodRange('week', 0, now), now);
  assert.equal(thisWeek[0].value, 0);
  assert.equal(thisWeek[1].value, null); // tomorrow
  const days = dailyHours(fasts, periodRange('month', 0, now), now);
  assert.equal(days.length, 31);
  assert.equal(days[2].hours, 16);
  assert.equal(days[20].future, true);
});

test('records', () => {
  const r = records(fasts);
  assert.equal(r.bestStreak, 3); // Dec 3-5
  assert.equal(r.longest.hours, 16);
  assert.equal(r.bestWeek.start, at(2026, 12, 7, 0));
  assert.equal(r.bestWeek.hours, 58);
  assert.equal(r.bestMonth.count, 7);
});

test('weight change in a period', () => {
  const ws = [{ at: at(2026, 11, 28), kg: 90 }, { at: at(2026, 12, 5), kg: 89 }, { at: at(2026, 12, 12), kg: 88.2 }];
  assert.ok(Math.abs(weightChange(ws, periodRange('month', 0, now)) + 1.8) < 1e-9);
  assert.equal(weightChange(ws, periodRange('year', 1, now)), null);
});

test('comparison uses the same part of the previous period', async () => {
  const { comparable } = await import('../public/js/lib/analytics.js');
  const r = periodRange('month', 0, now);
  const c = comparable(r.prevRange(), r, now);
  assert.equal(c.start, at(2026, 11, 1, 0));
  assert.equal(c.end, at(2026, 11, 15, 0)); // Dec 1-14 so far -> Nov 1-14
  const past = periodRange('month', 1, now);
  assert.equal(comparable(past.prevRange(), past, now).end, at(2026, 11, 1, 0));
});

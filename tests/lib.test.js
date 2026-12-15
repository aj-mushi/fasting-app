import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatClock, formatHM, dayKey, toLocalInput, fromLocalInput, HOUR, DAY } from '../public/js/lib/time.js';
import { weightOut, weightIn, formatWeight, formatWater, waterIn, waterOut } from '../public/js/lib/units.js';
import { fastProgress, activeFast, fastStreak, lastNDays, weightSummary } from '../public/js/lib/stats.js';

test('time formatting', () => {
  assert.equal(formatClock(3723000), '01:02:03');
  assert.equal(formatClock(30 * HOUR), '30:00:00');
  assert.equal(formatClock(-5), '00:00:00');
  assert.equal(formatHM(16 * HOUR + 5 * 60000), '16h 05m');
  assert.equal(formatHM(42 * 60000), '42m');
});

test('datetime-local round trip', () => {
  const ts = new Date(2026, 11, 12, 20, 45).getTime();
  assert.equal(toLocalInput(ts), '2026-12-12T20:45');
  assert.equal(fromLocalInput('2026-12-12T20:45'), ts);
  assert.equal(dayKey(ts), '2026-12-12');
  assert.ok(Number.isNaN(fromLocalInput('')));
});

test('unit conversion', () => {
  assert.equal(weightOut(100, 'lb'), 220.5);
  assert.equal(weightOut(80.04, 'kg'), 80);
  assert.ok(Math.abs(weightIn(220.462, 'lb') - 100) < 0.001);
  assert.equal(formatWeight(-1.26, 'kg', { signed: true }), '-1.3 kg');
  assert.equal(formatWeight(2, 'kg', { signed: true }), '+2.0 kg');
  assert.equal(formatWater(2500, 'ml'), '2.5 L');
  assert.equal(formatWater(330, 'ml'), '330 ml');
  assert.equal(waterOut(waterIn(16, 'oz'), 'oz'), 16);
});

test('fast progress', () => {
  const start = 1_000_000;
  const f = { start, end: null, goalHours: 16 };
  const p = fastProgress(f, start + 8 * HOUR);
  assert.equal(p.progress, 0.5);
  assert.equal(p.remaining, 8 * HOUR);
  assert.equal(p.reached, false);
  const done = fastProgress({ ...f, end: start + 18 * HOUR });
  assert.equal(done.reached, true);
  assert.equal(done.over, 2 * HOUR);
  assert.equal(done.progress, 1);
});

test('active fast picks the open one', () => {
  const fasts = [{ start: 1, end: 5 }, { start: 10, end: null }, { start: 3, end: 9 }];
  assert.equal(activeFast(fasts).start, 10);
  assert.equal(activeFast([{ start: 1, end: 2 }]), null);
});

test('streak counts consecutive days with a goal-reached fast', () => {
  const now = new Date(2026, 11, 12, 15, 0).getTime();
  const fastEnding = (daysAgo, hours, goal = 16) => {
    const end = new Date(2026, 11, 12 - daysAgo, 12, 0).getTime();
    return { start: end - hours * HOUR, end, goalHours: goal };
  };
  // Today, yesterday, two days ago reached; three days ago missed.
  const fasts = [fastEnding(0, 16), fastEnding(1, 17), fastEnding(2, 16), fastEnding(3, 10)];
  assert.equal(fastStreak(fasts, now), 3);
  // No fast yet today: the streak still counts from yesterday.
  assert.equal(fastStreak(fasts.slice(1), now), 2);
  assert.equal(fastStreak([], now), 0);
});

test('streak allows one rest day in a row, not two', () => {
  const now = new Date(2026, 11, 12, 15, 0).getTime();
  const fastEnding = (daysAgo, hours, goal = 16) => {
    const end = new Date(2026, 11, 12 - daysAgo, 12, 0).getTime();
    return { start: end - hours * HOUR, end, goalHours: goal };
  };
  // Goal reached today, yesterday and 3 days ago (2 days ago was a rest day).
  assert.equal(fastStreak([fastEnding(0, 16), fastEnding(1, 16), fastEnding(3, 16)], now), 3);
  // Two days off in a row end the streak.
  assert.equal(fastStreak([fastEnding(0, 16), fastEnding(3, 16)], now), 1);
  // Yesterday off and no fast yet today: still alive.
  assert.equal(fastStreak([fastEnding(2, 16), fastEnding(3, 16)], now), 2);
});

test('lastNDays fills empty days', () => {
  const now = new Date(2026, 11, 12, 15, 0).getTime();
  const entries = [{ at: now, ml: 500 }, { at: now - HOUR, ml: 250 }, { at: now - 2 * DAY, ml: 300 }];
  const days = lastNDays(entries, 'ml', 3, now);
  assert.deepEqual(days.map((d) => d.total), [300, 0, 750]);
  assert.equal(days[2].day, '2026-12-12');
});

test('weight summary', () => {
  const t = 1_700_000_000_000;
  const s = weightSummary([
    { at: t + 10 * DAY, kg: 88 },
    { at: t, kg: 90 },
    { at: t + 2 * DAY, kg: 89.5 },
  ]);
  assert.equal(s.first.kg, 90);
  assert.equal(s.latest.kg, 88);
  assert.equal(s.change, -2);
  assert.equal(s.change7, 88 - 89.5);
  assert.equal(weightSummary([]), null);
});

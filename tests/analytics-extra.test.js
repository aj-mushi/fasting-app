import test from 'node:test';
import assert from 'node:assert/strict';
import { customRange, completeness, emptyDays, sampleHistory, periodRange } from '../public/js/lib/analytics.js';
import { dayKey } from '../public/js/lib/time.js';

const now = new Date(2026, 11, 21, 12).getTime();
const day = (d) => new Date(2026, 11, d, 12).getTime();

test('customRange picks daily, weekly or monthly bars by length', () => {
  const a = customRange(day(10), day(16), now);
  assert.equal(a.days, 7); assert.equal(a.as, 'week'); assert.equal(a.buckets.length, 7);
  const b = customRange(new Date(2026, 8, 1).getTime(), day(21), now);
  assert.equal(b.as, 'month');
  const c = customRange(new Date(2026, 0, 1).getTime(), day(21), now);
  assert.equal(c.as, 'year'); assert.equal(c.buckets.length, 12);
  const p = a.prevRange();
  assert.equal(p.days, 7); assert.equal(dayKey(p.end), dayKey(a.start));
});

test('customRange accepts dates in either order', () => {
  assert.equal(customRange(day(16), day(10), now).days, 7);
});

test('completeness counts days with logs, and weight by week', () => {
  const r = customRange(day(15), day(21), now); // 7 days
  const c = completeness({
    fasts: [{ start: day(14), end: day(15) }, { start: day(16), end: day(17) }],
    meals: [{ at: day(15) }, { at: day(15) }, { at: day(18) }],
    water: [{ at: day(15), ml: 500 }, { at: day(16), ml: 0, kind: 'coffee' }],
    weights: [{ at: day(20), kg: 80 }],
    moods: [],
  }, r, now);
  const by = Object.fromEntries(c.kinds.map((k) => [k.key, k]));
  assert.equal(c.days, 7);
  assert.equal(by.fasts.done, 2); assert.equal(by.meals.done, 2); assert.equal(by.water.done, 1);
  assert.equal(by.weight.done, 1); assert.equal(by.weight.of, 1); assert.equal(by.mood.done, 0);
  assert.ok(c.pct > 0 && c.pct < 1);
});

test('emptyDays lists days with nothing logged, up to today', () => {
  const r = periodRange('month', 0, now);
  const empty = emptyDays({ meals: [{ at: day(21) }] }, r, now);
  assert.ok(!empty.has(dayKey(day(21))));
  assert.ok(empty.has(dayKey(day(21) - 86400000)));
  assert.ok(!empty.has(dayKey(day(22)))); // the future is not "missing"
});

test('sampleHistory is made up but steady', () => {
  const a = sampleHistory(now), b = sampleHistory(now);
  assert.ok(a.fasts.length > 60);
  assert.deepEqual(a.fasts[0], b.fasts[0]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { zoneAt, nextZone, zoneBar } from '../public/js/lib/zones.js';
import { extrasSummary, extrasLine, isExtra } from '../public/js/lib/extras.js';
import { HOUR } from '../public/js/lib/time.js';

test('zone names follow the hours of the fast', () => {
  assert.equal(zoneAt(0).key, 'fed');
  assert.equal(zoneAt(5).key, 'settling');
  assert.equal(zoneAt(12).key, 'burn');
  assert.equal(zoneAt(20).key, 'ketosis');
  assert.equal(zoneAt(30).key, 'autophagy');
  assert.equal(nextZone(13).key, 'ketosis');
  assert.equal(nextZone(30), null);
});

test('zone bar spans 24 hours, or 36 once the goal passes a day', () => {
  const b = zoneBar(13 * HOUR, 16);
  assert.equal(b.scale, 24);
  assert.equal(b.current.key, 'burn');
  assert.equal(b.msToNext, 5 * HOUR);
  assert.equal(b.goalAt, 16 / 24);
  assert.equal(b.segments.length, 4);
  assert.equal(b.segments[1].fill, 1);
  assert.equal(b.segments[3].fill, 0);
  const long = zoneBar(2 * HOUR, 36);
  assert.equal(long.scale, 36);
  assert.equal(long.segments.length, 5);
  assert.equal(long.goalAt, 1);
});

test('extras count electrolytes and caffeine without water', () => {
  const day = new Date(2026, 11, 21, 9).getTime();
  const at = (h) => new Date(2026, 11, 21, h).getTime();
  const recs = [
    { at: at(8), ml: 0, kind: 'coffee' },
    { at: at(15), ml: 0, kind: 'tea' },
    { at: at(10), ml: 0, kind: 'salt' },
    { at: at(11), ml: 500 },
    { at: at(11) - 24 * HOUR, ml: 0, kind: 'coffee' },
  ];
  assert.equal(isExtra(recs[3]), false);
  const s = extrasSummary(recs, day);
  assert.deepEqual(s.counts, { coffee: 1, tea: 1, salt: 1 });
  assert.equal(s.caffeineMg, 142);
  assert.equal(s.lateCaffeine, true);
  assert.match(extrasLine(s), /1 electrolyte, about 142 mg caffeine\. Caffeine after 2 PM/);
  assert.equal(extrasLine(extrasSummary([], day)), '');
});

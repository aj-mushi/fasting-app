import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pullDistance, direction, versionOf, THRESHOLD, MAX_PULL } from '../public/js/lib/pull.js';

test('pull follows the finger less and less, and never past the maximum', () => {
  assert.equal(pullDistance(-20), 0);
  assert.equal(pullDistance(0), 0);
  assert.ok(pullDistance(40) > 30 && pullDistance(40) < 40);
  assert.ok(pullDistance(400) < MAX_PULL);
  assert.ok(pullDistance(2000) <= MAX_PULL);
  // A deliberate pull of about 110px of finger travel is enough to refresh.
  assert.ok(pullDistance(110) >= THRESHOLD);
  assert.ok(pullDistance(60) < THRESHOLD);
});

test('only a mostly downward drag counts as a pull', () => {
  assert.equal(direction(2, 3), null);
  assert.equal(direction(0, 20), 'down');
  assert.equal(direction(5, 20), 'down');
  assert.equal(direction(20, 20), 'other'); // diagonal: leave it to sideways controls
  assert.equal(direction(0, -20), 'other'); // scrolling up
  assert.equal(direction(30, 2), 'other');
});

test('reads the app version out of sw.js', () => {
  assert.equal(versionOf("const VERSION = 'v21';\nconst CACHE = 'x';"), 'v21');
  assert.equal(versionOf(''), null);
  assert.equal(versionOf(null), null);
});

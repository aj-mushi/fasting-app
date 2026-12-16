import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPin, checkPin, validPin, shouldLock, lockoutMs } from '../public/js/lib/lock.js';

test('PIN must be exactly 4 digits', () => {
  assert.ok(validPin('0420'));
  for (const bad of ['123', '12345', '12a4', '', null]) assert.equal(validPin(bad), false);
});

test('PIN is stored as a salted hash and checks out', async () => {
  const stored = await hashPin('2580');
  assert.equal(JSON.stringify(stored).includes('2580'), false);
  assert.match(stored.salt, /^[0-9a-f]{32}$/);
  assert.match(stored.hash, /^[0-9a-f]{64}$/);
  assert.equal(await checkPin('2580', stored), true);
  assert.equal(await checkPin('2581', stored), false);
  assert.equal(await checkPin('abcd', stored), false);
  const again = await hashPin('2580');
  assert.notEqual(again.salt, stored.salt); // same PIN, different salt and hash
  assert.notEqual(again.hash, stored.hash);
});

test('locks only once the chosen time has passed', () => {
  assert.equal(shouldLock(null, 1000, 0), false);
  assert.equal(shouldLock(1000, 1000, 0), true);
  assert.equal(shouldLock(0, 59_999, 60), false);
  assert.equal(shouldLock(0, 60_000, 60), true);
});

test('waits grow after five wrong PINs', () => {
  assert.equal(lockoutMs(4), 0);
  assert.equal(lockoutMs(5), 30_000);
  assert.equal(lockoutMs(6), 60_000);
  assert.equal(lockoutMs(20), 3_600_000);
});

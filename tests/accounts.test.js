import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword, verifyPassword, sameString, normalEmail, validEmail, passwordProblem, cleanChanges, newToken, sha256,
} from '../worker/accounts.js';

test('password hashing round-trips and uses a fresh salt', async () => {
  const a = await hashPassword('correct horse');
  const b = await hashPassword('correct horse');
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.hash, b.hash);
  assert.equal(a.hash.length, 64);
  assert.ok(await verifyPassword('correct horse', { pw_hash: a.hash, pw_salt: a.salt }));
  assert.ok(!(await verifyPassword('wrong horse', { pw_hash: a.hash, pw_salt: a.salt })));
});

test('email and password checks', () => {
  assert.equal(normalEmail('  Me@Example.COM '), 'me@example.com');
  assert.ok(validEmail('me@example.com'));
  assert.ok(!validEmail('me@example'));
  assert.ok(!validEmail('not an email'));
  assert.equal(passwordProblem('short'), 'Use a password of at least 8 characters.');
  assert.equal(passwordProblem('long enough'), null);
  assert.ok(sameString('abc', 'abc'));
  assert.ok(!sameString('abc', 'abd'));
  assert.ok(!sameString('abc', undefined));
});

test('tokens are random and hashed', async () => {
  const t = newToken();
  assert.match(t, /^[0-9a-f]{64}$/);
  assert.notEqual(t, newToken());
  assert.equal((await sha256(t)).length, 64);
});

test('cleanChanges keeps only well-formed records', () => {
  const out = cleanChanges([
    { store: 'fasts', id: 'a', data: { id: 'a', start: 1 }, updatedAt: 5 },
    { store: 'fasts', id: 'b', deleted: true, updatedAt: 6 },
    { store: 'secrets', id: 'c', data: {}, updatedAt: 1 },
    { store: 'weights', id: '', data: {}, updatedAt: 1 },
    { store: 'weights', id: 'd', data: {}, updatedAt: 'x' },
    { store: 'water', id: 'e', updatedAt: 1 },
    null,
  ]);
  assert.deepEqual(out, [
    { store: 'fasts', id: 'a', data: '{"id":"a","start":1}', updatedAt: 5, deleted: false },
    { store: 'fasts', id: 'b', data: null, updatedAt: 6, deleted: true },
  ]);
  assert.deepEqual(cleanChanges('nope'), []);
});

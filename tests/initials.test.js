import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initials } from '../public/js/lib/initials.js';

test('two names give two letters', () => {
  assert.equal(initials('Alvin Mushi'), 'AM');
  assert.equal(initials('  alvin   j   mushi '), 'AM');
});
test('one name gives one letter, no name falls back to email', () => {
  assert.equal(initials('Alvin'), 'A');
  assert.equal(initials('', 'zed@example.com'), 'Z');
  assert.equal(initials('', ''), '');
});

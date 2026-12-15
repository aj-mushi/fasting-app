import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHALLENGES, byId, challengeProgress } from '../public/js/lib/challenges.js';
import { HOUR } from '../public/js/lib/time.js';

const at = (day, hour) => new Date(2026, 11, day, hour, 0).getTime();

test('fasting challenges are daily fasts with moderate goals', () => {
  for (const c of CHALLENGES.filter((x) => x.kind === 'fast')) assert.ok(c.hours <= 16, c.id);
});

test('five-day challenge counts days with a long enough fast', () => {
  const ch = byId('five-16');
  const fasts = [
    { start: at(10, 20) - 0, end: at(11, 12) },        // 16h, ended day 1
    { start: at(11, 22), end: at(12, 10) },            // 12h, too short on day 2
    { start: at(12, 19), end: at(13, 12) },            // 17h, day 3
  ];
  const p = challengeProgress(ch, at(11, 8), { fasts }, at(14, 9));
  assert.deepEqual(p.days.map((d) => d.state), ['done', 'missed', 'done', 'today', 'future']);
  assert.equal(p.done, 2);
  assert.equal(p.today, 4);
  assert.equal(p.finished, false);
});

test('water challenge uses the daily goal', () => {
  const ch = byId('water-7');
  const water = [{ at: at(11, 9), ml: 1500 }, { at: at(11, 15), ml: 1000 }, { at: at(12, 9), ml: 800 }];
  const p = challengeProgress(ch, at(11, 8), { water, waterGoalMl: 2500 }, at(12, 20));
  assert.equal(p.days[0].state, 'done');
  assert.equal(p.days[1].state, 'today');
  assert.equal(p.done, 1);
});

test('challenge is finished once its last day has passed', () => {
  const p = challengeProgress(byId('starter-3'), at(1, 8), {}, at(10, 8));
  assert.equal(p.finished, true);
  assert.equal(p.today, 3);
  assert.ok(13 * HOUR > 0);
});

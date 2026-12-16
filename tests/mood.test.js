import { test } from 'node:test';
import assert from 'node:assert/strict';
import { latestToday, isLow, bucketMood, moodVsFasting, checkInRecord } from '../public/js/lib/mood.js';
import { personalLine } from '../public/js/lib/greetings.js';
import { HOUR, DAY } from '../public/js/lib/time.js';

const now = new Date(2026, 11, 16, 10, 0).getTime(); // a morning, so no water nudge
const at = (daysAgo, hour = 9) => new Date(2026, 11, 16 - daysAgo, hour, 0).getTime();
const fast = (startTs, hours, goalHours = 16, id = String(startTs)) => ({ id, start: startTs, end: hours == null ? null : startTs + hours * HOUR, goalHours });

test('check-in records are cleaned up', () => {
  assert.deepEqual(checkInRecord({ mood: 4, energy: 9, when: 'start', fastId: 'f1' }, 5), { at: 5, mood: 4, energy: null, when: 'start', fastId: 'f1' });
  assert.deepEqual(checkInRecord({ mood: 0, when: 'nope' }, 5), { at: 5, mood: null, energy: null, when: 'anytime' });
});

test('latest check-in today and low days', () => {
  const moods = [{ at: at(1), mood: 1 }, { at: at(0, 7), mood: 4, energy: 2 }, { at: at(0, 8), mood: 5, energy: 4 }];
  assert.equal(latestToday(moods, now).mood, 5);
  assert.equal(latestToday([{ at: at(1), mood: 1 }], now), null);
  assert.equal(isLow({ mood: 4, energy: 2 }), true);
  assert.equal(isLow({ mood: 3, energy: null }), false);
  assert.equal(isLow(null), false);
});

test('mood averages per bucket and on goal days', () => {
  const r = { start: at(1, 0), end: at(-1, 0), buckets: [{ start: at(1, 0), end: at(0, 0) }, { start: at(0, 0), end: at(-1, 0) }] };
  const moods = [{ at: at(1), mood: 2, energy: 3 }, { at: at(0, 8), mood: 4, energy: 5 }, { at: at(0, 9), mood: 5, energy: null }];
  const b = bucketMood(moods, r);
  assert.equal(b[0].mood, 2);
  assert.equal(b[1].mood, 4.5);
  assert.equal(b[1].energy, 5);
  // A goal-reached fast ended today at 7:00.
  const v = moodVsFasting(moods, [fast(at(1, 15), 16)], r);
  assert.equal(v.goalDays.mood, 4.5);
  assert.equal(v.otherDays.mood, 2);
});

test('personal line: low check-in is gentle', () => {
  const l = personalLine({ now, fasts: [fast(now - 5 * HOUR, null)], moods: [{ at: now - HOUR, mood: 4, energy: 1 }] });
  assert.equal(l.kind, 'gentle');
  assert.match(l.text, /stop early/);
});

test('personal line: milestones and fasting marks', () => {
  assert.match(personalLine({ now, fasts: [fast(now - 20 * HOUR, 18)] }).text, /First fast done: 18h 00m/);
  const fasts = [fast(now - 40 * HOUR, 16), fast(now - 21 * HOUR, 20)];
  assert.match(personalLine({ now, fasts }).text, /New longest fast: 20h 00m/);
  assert.match(personalLine({ now, fasts: [fast(now - 12.5 * HOUR, null)] }).text, /12h in/);
  assert.match(personalLine({ now, fasts: [fast(now - 15.5 * HOUR, null)] }).text, /Only 30m to your goal/);
  assert.match(personalLine({ now, fasts: [fast(now - 17 * HOUR, null)] }).text, /Goal reached/);
});

test('personal line: water, weight and streak', () => {
  const afternoon = new Date(2026, 11, 16, 15, 0).getTime();
  const w = personalLine({ now: afternoon, water: [{ at: afternoon - HOUR, ml: 500 }], settings: { waterGoalMl: 2500, waterUnit: 'ml' } });
  assert.equal(w.kind, 'water');
  assert.match(w.text, /500 ml/);
  const weights = [{ at: now - 31 * DAY, kg: 90 }, { at: now - 10 * DAY, kg: 89 }, { at: now - DAY, kg: 87.9 }];
  assert.equal(personalLine({ now, weights, settings: { weightUnit: 'kg' } }).text, 'Down 2.1 kg this month 🎉');
  const streakFasts = [2, 3, 4].map((d) => fast(at(d, 20), 16));
  assert.match(personalLine({ now, fasts: streakFasts }).text, /Day 3 of your streak/);
  assert.equal(personalLine({ now }).kind, 'welcome');
});

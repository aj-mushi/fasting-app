import test from 'node:test';
import assert from 'node:assert/strict';
import { badgeStatus, newBadges } from '../public/js/lib/badges.js';
import { weeklyReport, reportTimeFor, yearReview, reviewYearToShow } from '../public/js/lib/review.js';
import { reportData, reportCSV, reportHTML, reportStart } from '../public/js/lib/report.js';
import { planReminders } from '../public/js/lib/reminders.js';
import { HOUR, DAY } from '../public/js/lib/time.js';

const at = (y, m, d, h = 12) => new Date(y, m, d, h).getTime();
// A 17h fast ending at 1 PM on each of the given days of December 2026.
const fastsOn = (days, hours = 17) => days.map((d, i) => ({ id: `f${i}`, start: at(2026, 11, d, 13) - hours * HOUR, end: at(2026, 11, d, 13), goalHours: 16 }));

test('badges: streaks, counts and progress', () => {
  const fasts = fastsOn([1, 2, 3, 4, 5, 6, 7, 9]);
  const s = badgeStatus({ fasts, water: [], weights: [{ at: at(2026, 11, 1), kg: 90 }, { at: at(2026, 11, 20), kg: 84.5 }], moods: [] }, {});
  const get = (id) => s.find((b) => b.id === id);
  assert.equal(get('first-fast').at, fasts[0].end);
  assert.equal(get('fast-16').earned, true);
  assert.equal(get('fast-24').earned, false);
  assert.match(get('fast-24').label, /17h of 24h/);
  assert.equal(get('streak-7').at, at(2026, 11, 7));
  assert.equal(get('streak-30').label, '7 of 30 days');
  assert.equal(get('lost-5').earned, true);
  assert.equal(get('fasts-10').label, '8 of 10 fasts');
  assert.deepEqual(newBadges(s, ['first-fast']).map((b) => b.id).includes('first-fast'), false);
});

test('badges: water extras do not count toward the water goal', () => {
  const water = [{ at: at(2026, 11, 1), ml: 2500 }, { at: at(2026, 11, 2), ml: 0, kind: 'coffee' }];
  const s = badgeStatus({ water }, { waterGoalMl: 2500 });
  assert.equal(s.find((b) => b.id === 'water-30').label, '1 of 30 days');
});

test('weekly report sums the Monday-Sunday week and lands on Sunday evening', () => {
  const now = at(2026, 11, 26, 9); // Saturday
  const t = new Date(reportTimeFor(now, '18:30'));
  assert.equal(t.getDay(), 0);
  assert.equal(t.getDate(), 27);
  assert.equal(t.getHours(), 18);
  const rep = weeklyReport({ fasts: fastsOn([21, 22, 23]), weights: [{ at: at(2026, 11, 18), kg: 80 }, { at: at(2026, 11, 25), kg: 79.4 }], water: [] }, { weightUnit: 'kg' }, now);
  assert.equal(rep.stats.fasts, 3);
  assert.match(rep.body, /^3 fasts, 51h in total, goal reached 3 of 3\. Weight -0\.6 kg\./);
});

test('reminders plan the Sunday report unless it is turned off', () => {
  const now = at(2026, 11, 22, 9);
  const jobs = planReminders([], { weeklyReport: true, weeklyReportTime: '18:00' }, now, {});
  assert.equal(jobs.filter((j) => j.tag === 'weekly-report').length, 2);
  assert.equal(planReminders([], { weeklyReport: false }, now, {}).filter((j) => j.tag === 'weekly-report').length, 0);
});

test('year in review counts the year and shows in early January', () => {
  const fasts = fastsOn([1, 2, 3, 10]);
  const r = yearReview({ fasts, weights: [], water: [] }, {}, 2026, at(2027, 0, 3));
  assert.equal(r.fasts, 4);
  assert.equal(r.bestStreak, 3);
  assert.equal(r.daysFasted, 4);
  assert.equal(new Date(r.bestMonth.start).getMonth(), 11);
  assert.equal(reviewYearToShow(fasts, at(2027, 0, 3)), 2026);
  assert.equal(reviewYearToShow(fasts, at(2027, 1, 3)), null);
  assert.equal(yearReview({}, {}, 2025, at(2027, 0, 3)), null);
});

test('doctor export: one CSV row per day, and a summary page', () => {
  const now = at(2026, 11, 21, 20);
  const data = {
    fasts: fastsOn([19, 20]),
    weights: [{ at: at(2026, 11, 19, 7), kg: 82 }, { at: at(2026, 11, 20, 7), kg: 81.6 }],
    water: [{ at: at(2026, 11, 20), ml: 500 }, { at: at(2026, 11, 20), ml: 0, kind: 'tea' }],
    meals: [{ at: at(2026, 11, 20), kcal: 650 }],
  };
  const settings = { heightCm: 180, weightUnit: 'kg' };
  const rd = reportData(data, settings, reportStart(3, data, now), now);
  const csv = reportCSV(rd, settings).trim().split('\n');
  assert.equal(csv[0], 'date,weight_kg,bmi,fasts_ended,fasting_hours,water_ml,calories_kcal,meals_logged');
  assert.equal(csv[2], '2026-12-20,81.6,25.2,1,17,500,650,1');
  assert.equal(rd.summary.fasts, 2);
  const html = reportHTML(rd, settings, { name: 'A <b>' });
  assert.match(html, /Fasting and weight summary/);
  assert.match(html, /A &lt;b&gt;/);
  assert.match(html, /-0\.4 kg/);
});

test('dueWeekReport picks the last Sunday report once, and weekReportTask titles it', async () => {
  const { dueWeekReport, weekReportTask, weeklyReport } = await import('../public/js/lib/review.js');
  const sunEvening = new Date(2026, 11, 20, 19, 0).getTime(); // Sun Dec 20, after 18:00
  const due = dueWeekReport(sunEvening, {});
  assert.equal(due.key, '2026-12-20');
  assert.equal(dueWeekReport(sunEvening, {}, '2026-12-20'), null);
  const wed = new Date(2026, 11, 23, 9).getTime(); // still the Dec 20 report until next Sunday
  assert.equal(dueWeekReport(wed, {}).key, '2026-12-20');
  assert.equal(dueWeekReport(wed, { weeklyReportTickTick: false }), null);
  const t = weekReportTask(weeklyReport({}, {}, due.at), due.at);
  assert.match(t.title, /^Funga week: 14 Dec – 20 Dec$/);
  assert.match(t.content, /No fasts finished/);
});

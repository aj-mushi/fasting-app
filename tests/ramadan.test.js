// Times are for cities in East Africa, so run as a phone there would (each test file is its own process).
process.env.TZ = 'Africa/Dar_es_Salaam';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dayTimes, sunTimes, ramadanStatus, ramadanStart, todaysFast, inFastingHours, ramadanReminders, timetable, hijri, place,
} from '../public/js/lib/ramadan.js';
import { planReminders } from '../public/js/lib/reminders.js';
import { dayNudges } from '../public/js/lib/nudges.js';
import { everyDay } from '../public/js/lib/schedule.js';
import { HOUR, MINUTE, DAY } from '../public/js/lib/time.js';

// 15 Feb 2027, noon in Dar es Salaam (09:00 UTC), which is 15 Feb in any time zone from UTC-9 to UTC+14.
const FEB15 = Date.UTC(2027, 1, 15, 9);
const utcHM = (ts) => { const d = new Date(ts); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const near = (ts, h, m, tol = 3) => Math.abs(utcHM(ts) - (h * 60 + m)) <= tol;
const localKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

test('Dar es Salaam times in mid-February: Fajr about 5:16 AM, iftar about 6:47 PM (UTC+3)', () => {
  const t = dayTimes(FEB15, { city: 'dar-es-salaam', method: 'mwl', imsakMin: 10 });
  assert.ok(near(t.fajr, 2, 16), `fajr ${new Date(t.fajr).toISOString()}`);
  assert.ok(near(t.iftar, 15, 47), `iftar ${new Date(t.iftar).toISOString()}`);
  assert.equal(t.fajr - t.imsak, 10 * MINUTE);
});

test('a steeper Fajr angle means an earlier Fajr; adjustments move the times', () => {
  const p = place({ city: 'dar-es-salaam' });
  const egypt = sunTimes(FEB15, p, 19.5).fajr;
  const isna = sunTimes(FEB15, p, 15).fajr;
  assert.ok(egypt < isna);
  const base = dayTimes(FEB15, {});
  const moved = dayTimes(FEB15, { fajrAdj: 2, iftarAdj: -3, imsakMin: 0 });
  assert.equal(moved.fajr - base.fajr, 2 * MINUTE);
  assert.equal(moved.imsak, moved.fajr);
  assert.equal(moved.iftar - base.iftar, -3 * MINUTE);
});

test('custom coordinates are used, and far north in summer has no Fajr', () => {
  assert.equal(place({ city: 'custom', lat: '-3.4', lon: '36.7' }).lat, -3.4);
  assert.equal(place({ city: 'nowhere' }).name, 'Dar es Salaam');
  assert.equal(dayTimes(Date.UTC(2027, 5, 21, 12), { city: 'london' }), null);
});

test('day of Ramadan from a start date the person set', () => {
  const r = { on: true, start: localKey(FEB15 - 7 * DAY), days: 29 };
  assert.deepEqual({ day: ramadanStatus(FEB15, r).day, days: ramadanStatus(FEB15, r).days }, { day: 8, days: 29 });
  assert.equal(ramadanStatus(FEB15 - 10 * DAY, r).daysUntil, 3);
  assert.equal(ramadanStatus(FEB15 - 30 * DAY, r), null); // further away than the look-ahead
  assert.equal(ramadanStatus(FEB15 + 25 * DAY, r), null); // over
  assert.equal(timetable(FEB15, r).length, 29);
});

test('the Umm al-Qura calendar puts the start of Ramadan 2027 around 8 February', { skip: !hijri(FEB15) }, () => {
  const s = ramadanStart(Date.UTC(2027, 0, 10, 9), {});
  const days = Math.round((s - Date.UTC(2027, 1, 8, 9)) / DAY);
  assert.ok(Math.abs(days) <= 1, `starts ${new Date(s).toISOString()}`);
});

test('today’s fast runs from suhoor ending to iftar, and fasting hours match', () => {
  const r = { on: true, start: localKey(FEB15 - 2 * DAY) };
  const t = dayTimes(FEB15, r);
  const f = todaysFast(t.imsak + 3 * HOUR, r);
  assert.equal(f.start, t.imsak);
  assert.equal(f.iftar, t.iftar);
  assert.ok(Math.abs(f.start + f.goalHours * HOUR - t.iftar) < MINUTE);
  assert.equal(todaysFast(t.iftar + MINUTE, r), null);
  assert.equal(inFastingHours(t.imsak + HOUR, r), true);
  assert.equal(inFastingHours(t.iftar + HOUR, r), false);
  assert.equal(inFastingHours(t.imsak + HOUR, { ...r, on: false }), false);
});

test('suhoor and iftar reminders, only when the mode is on', () => {
  const r = { on: true, start: localKey(FEB15 - 2 * DAY), suhoorRemindMin: 45 };
  const t = dayTimes(FEB15, r);
  const jobs = ramadanReminders(t.imsak - 2 * HOUR, r, 1);
  const suhoor = jobs.filter((j) => j.tag === 'ramadan-suhoor');
  const iftar = jobs.filter((j) => j.tag === 'ramadan-iftar');
  assert.equal(suhoor[0].at, t.imsak - 45 * MINUTE);
  assert.equal(iftar[0].at, t.iftar);
  assert.match(suhoor[0].title, /day 3/);
  assert.equal(suhoor.length, 2);
  assert.deepEqual(ramadanReminders(t.imsak - 2 * HOUR, { ...r, on: false }), []);
  assert.equal(ramadanReminders(t.imsak - 2 * HOUR, { ...r, suhoorRemindMin: 0, iftarRemind: false }).length, 0);
});

test('planned reminders in Ramadan: no schedule start, no nudges to eat or drink while fasting', () => {
  const ramadan = { on: true, start: localKey(FEB15 - 2 * DAY) };
  const base = { remindersOn: true, fastSchedule: everyDay('20:00', 16), waterNudges: true, mealNudgeTime: '13:00' };
  const now = FEB15 - 8 * HOUR;
  const off = planReminders([], base, now);
  const on = planReminders([], { ...base, ramadan }, now);
  assert.ok(off.some((j) => j.tag === 'fast-start'));
  // Ramadan runs past the planning window's first days, so those starts are gone.
  assert.ok(!on.some((j) => j.tag === 'fast-start' && j.at < FEB15 + 3 * DAY));
  assert.ok(on.some((j) => j.tag === 'ramadan-iftar'));
  for (const j of on.filter((x) => x.tag?.startsWith('nudge-water') || x.tag === 'nudge-meals')) {
    assert.equal(inFastingHours(j.at, ramadan), false, `${j.tag} at ${new Date(j.at).toISOString()}`);
  }
  assert.ok(on.filter((j) => j.tag === 'nudge-water').length < off.filter((j) => j.tag === 'nudge-water').length);
  // The bell leaves out the planned fast on a day of Ramadan.
  assert.ok(dayNudges(FEB15, { fasts: [] }, base, now).some((n) => n.id === 'fast'));
  assert.ok(!dayNudges(FEB15, { fasts: [] }, { ...base, ramadan }, now).some((n) => n.id === 'fast'));
});

test('a goal reminder at iftar is left to the iftar reminder', () => {
  const ramadan = { on: true, start: localKey(FEB15 - 2 * DAY) };
  const t = dayTimes(FEB15, ramadan);
  const fast = { id: 1, start: t.imsak, end: null, goalHours: (t.iftar - t.imsak) / HOUR };
  const jobs = planReminders([fast], { remindGoal: true, ramadan }, t.imsak + HOUR);
  assert.ok(!jobs.some((j) => j.tag === 'fast-goal'));
  assert.ok(jobs.some((j) => j.tag === 'ramadan-iftar' && j.at === t.iftar));
  assert.ok(planReminders([fast], { remindGoal: true }, t.imsak + HOUR).some((j) => j.tag === 'fast-goal'));
});

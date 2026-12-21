import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCSV, parseWhen, parseHours, fastsFromCSV, withoutDuplicates } from '../public/js/lib/importer.js';

const H = 3600e3;

test('parseCSV handles quotes, semicolons and CRLF', () => {
  assert.deepEqual(parseCSV('a,b\r\n"x, y","say ""hi"""\r\n'), [['a', 'b'], ['x, y', 'say "hi"']]);
  assert.deepEqual(parseCSV('a;b\n1;2'), [['a', 'b'], ['1', '2']]);
});

test('parseWhen reads common date formats', () => {
  assert.equal(parseWhen('2026-03-05 20:15'), new Date(2026, 2, 5, 20, 15).getTime());
  assert.equal(parseWhen('03/05/2026 8:15 PM'), new Date(2026, 2, 5, 20, 15).getTime());
  assert.equal(parseWhen('05/03/2026 20:15', { dayFirst: true }), new Date(2026, 2, 5, 20, 15).getTime());
  assert.equal(parseWhen('5 Mar 2026 20:15'), new Date(2026, 2, 5, 20, 15).getTime());
  assert.equal(parseWhen('Mar 5, 2026 8:15 PM'), new Date(2026, 2, 5, 20, 15).getTime());
  assert.equal(parseWhen('2026-03-05T17:15:00Z'), Date.UTC(2026, 2, 5, 17, 15));
  assert.equal(parseWhen('1772730900'), 1772730900000);
  assert.equal(parseWhen(''), null);
});

test('parseHours reads lengths', () => {
  assert.equal(parseHours('16:30'), 16.5);
  assert.equal(parseHours('16h 30m'), 16.5);
  assert.equal(parseHours('990 min'), 16.5);
  assert.equal(parseHours('18'), 18);
  assert.equal(parseHours('16:8'), 16); // a 16:8 plan reads as 16 hours
});

test('Zero-style export with start, end and goal', () => {
  const csv = 'Start,End,Goal Hours,Notes\n2026-12-01 20:00,2026-12-02 12:30,16,good\n2026-12-02 21:00,2026-12-03 15:00,18,\nbad,row,,';
  const r = fastsFromCSV(csv);
  assert.equal(r.fasts.length, 2);
  assert.equal(r.skipped, 1);
  assert.equal(r.fasts[0].end - r.fasts[0].start, 16.5 * H);
  assert.equal(r.fasts[1].goalHours, 18);
});

test('start plus duration, and dd/mm dates detected', () => {
  const csv = 'Fast Start;Duration\n25/11/2026 19:30;17:15\n26/11/2026 20:00;16h';
  const r = fastsFromCSV(csv, { defaultGoal: 16 });
  assert.equal(r.fasts.length, 2);
  assert.equal(r.fasts[0].start, new Date(2026, 10, 25, 19, 30).getTime());
  assert.equal(r.fasts[0].end - r.fasts[0].start, 17.25 * H);
  assert.equal(r.fasts[1].goalHours, 16);
});

test('date column with start and end times of day', () => {
  const r = fastsFromCSV('Date,Start,End\n2026-12-01,20:00,12:00');
  assert.equal(r.fasts.length, 1);
  assert.equal(r.fasts[0].end - r.fasts[0].start, 16 * H);
});

test('missing columns give a clear error', () => {
  assert.match(fastsFromCSV('Name,Weight\nA,80').error, /start/);
});

test('withoutDuplicates skips fasts already logged', () => {
  const t = Date.now();
  const { fresh, dupes } = withoutDuplicates([{ start: t }, { start: t + 5 * H }], [{ start: t + 10 * 60e3 }]);
  assert.equal(fresh.length, 1); assert.equal(dupes, 1);
});

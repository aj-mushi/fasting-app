import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOUR, DAY } from '../public/js/lib/time.js';
import { periodRange, comparable } from '../public/js/lib/analytics.js';
import { buildFacts, enoughData, quickTakeaways, chartHelp } from '../public/js/lib/insights.js';
import { cleanInsight, validRequest, prompt, MAX_BODY } from '../worker/insights.js';

const at = (y, m, d, hh = 12) => new Date(y, m - 1, d, hh).getTime();
const now = at(2026, 12, 28, 20);
const settings = { weightUnit: 'kg', fastGoalHours: 16, waterGoalMl: 2500, calorieGoalKcal: 2000, stepsGoal: 10000, goalWeightKg: 80 };

// December: longer fasts in later weeks, weight easing down.
const fasts = [];
for (let d = 1; d <= 28; d++) {
  const len = d < 15 ? 14 : 18;
  fasts.push({ start: at(2026, 12, d) - len * HOUR, end: at(2026, 12, d), goalHours: 16 });
}
const weights = [1, 8, 15, 22, 28].map((d, i) => ({ at: at(2026, 12, d, 7), kg: 90 - i * 0.8 }));
const water = [{ at: at(2026, 12, 3), ml: 2000 }, { at: at(2026, 12, 3, 15), ml: 700 }];
const moods = [{ at: at(2026, 12, 22), mood: 4, energy: 3 }, { at: at(2026, 12, 23), mood: 5, energy: 4 }];

const r = periodRange('month', 0, now);
const prev = comparable(r.prevRange(), r, now);

test('facts are rounded totals, one row per week, in the person\'s unit', () => {
  const f = buildFacts({ fasts, weights, water, moods }, settings, r, prev, {}, now);
  assert.equal(f.period.kind, 'month');
  assert.equal(f.period.rowsAre, 'weeks');
  assert.equal(f.fasting.fasts, 28);
  assert.equal(f.fasting.goalReachedPct, 50);
  assert.equal(f.fasting.avgHours, 16);
  assert.equal(f.weight.change, -3.2);
  assert.equal(f.weight.unit, 'kg');
  assert.ok(f.rows.length >= 4);
  assert.equal(f.rows[0].weight_kg, 90);
  assert.equal(f.rows[0].waterMlPerLoggedDay, 2700);
  assert.ok(f.rows.some((row) => row.mood1to5 === 4.5 && row.energy1to5 === 3.5));
  assert.equal(f.tracked.mood, true);
  assert.equal(f.tracked.meals, false);
  assert.equal(f.activity, null);
  // Nothing identifying or raw goes out.
  assert.ok(!JSON.stringify(f).includes('"start"'));

  const lb = buildFacts({ fasts, weights }, { ...settings, weightUnit: 'lb' }, r, prev, {}, now);
  assert.equal(lb.weight.unit, 'lb');
  assert.equal(lb.rows[0].weight_lb, 198.4);
});

test('quick takeaways without the AI', () => {
  const f = buildFacts({ fasts, weights }, settings, r, prev, {}, now);
  const q = quickTakeaways(f);
  assert.match(q.points[0], /28 fasts/);
  assert.ok(q.points.some((p) => /weight went down 3.2 kg/.test(p)));
  assert.ok(q.points.some((p) => /fasted longer/.test(p)));
  const empty = buildFacts({}, settings, r, prev, {}, now);
  assert.equal(enoughData(empty), false);
  assert.equal(quickTakeaways(empty), null);
});

test('chart help matches headings that carry the period', () => {
  assert.match(chartHelp('Hours fasted per day'), /average hours/);
  assert.match(chartHelp('Average hours fasted per day, by week'), /average hours|average/i);
  assert.match(chartHelp('Goal reached, by week'), /share of fasts/);
  assert.match(chartHelp('Activity per week'), /target/);
  assert.equal(chartHelp('Something else'), '');
});

test('server checks requests and tidies answers', () => {
  const facts = buildFacts({ fasts, weights }, settings, r, prev, {}, now);
  assert.equal(validRequest({ kind: 'summary', facts }), null);
  assert.match(validRequest({ kind: 'poem', facts }), /kind/);
  assert.match(validRequest({ kind: 'summary' }), /data/);
  assert.match(validRequest({ kind: 'summary', facts: { fasting: {}, pad: 'x'.repeat(MAX_BODY) } }), /Too much/);
  assert.match(prompt({ kind: 'chart', chart: 'Fast lengths', help: 'bands', facts }), /"Fast lengths" chart/);
  assert.match(prompt({ kind: 'summary', facts }), /month/);
  const clean = cleanInsight({ headline: '  Nice\n work ', points: ['a', '', 'b', 'c', 'd', 'e'], tip: null });
  assert.deepEqual(clean, { headline: 'Nice work', points: ['a', 'b', 'c', 'd'], tip: '' });
  assert.equal(cleanInsight(null).headline, 'Your insights');
});

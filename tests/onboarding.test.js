import test from 'node:test';
import assert from 'node:assert/strict';
import { PLANS, planHours, eatingWindow, planSettings, checkGoals, firstRunStep, HEALTH_NOTICE_VERSION } from '../public/js/lib/onboarding.js';

test('plans: 16:8 is the default and custom hours are clamped', () => {
  assert.equal(planHours('16'), 16);
  assert.equal(planHours('custom', 30), 23);
  assert.equal(planHours('custom', 4), 10);
  assert.equal(planHours('custom', 'x'), 16);
  assert.ok(PLANS.every((p) => p.hours < 24));
});

test('eatingWindow works across midnight', () => {
  assert.deepEqual(eatingWindow('20:00', 16), { opens: '12:00', closes: '20:00', hours: 8 });
  assert.deepEqual(eatingWindow('19:30', 18), { opens: '13:30', closes: '19:30', hours: 6 });
  assert.equal(eatingWindow('nope', 16), null);
});

test('planSettings sets the goal and the same fast every day', () => {
  const s = planSettings(18, '21:00');
  assert.equal(s.fastGoalHours, 18);
  assert.equal(s.fastSchedule.on, true);
  assert.equal(s.fastSchedule.days.length, 7);
  assert.deepEqual(s.fastSchedule.days[3], { start: '21:00', hours: 18 });
  assert.equal(planSettings(16, 'bad').fastSchedule.days[0].start, '20:00');
});

test('checkGoals converts units, allows blanks and catches mistakes', () => {
  const r = checkGoals({ weight: '200', goal: '180', unit: 'lb', heightCm: '', waterMl: '2500' });
  assert.equal(r.ok, true);
  assert.equal(r.values.kg, 90.7);
  assert.equal(r.values.goalKg, 81.6);
  assert.equal(r.values.heightCm, null);
  assert.equal(checkGoals({}).ok, true);
  assert.equal(checkGoals({ weight: '8' }).ok, false);
  assert.equal(checkGoals({ heightCm: '5.9' }).ok, false);
  assert.equal(checkGoals({ weight: '82,5' }).values.kg, 82.5);
});

test('checkGoals warns about an underweight goal', () => {
  assert.match(checkGoals({ goal: '45', heightCm: '175' }).warning, /healthy weight/);
  assert.equal(checkGoals({ goal: '65', heightCm: '175' }).warning, undefined);
});

test('firstRunStep: setup for new people, notice only for existing ones', () => {
  assert.equal(firstRunStep({}, { fasts: 0 }), 'setup');
  assert.equal(firstRunStep({}, { fasts: 3 }), 'notice');
  assert.equal(firstRunStep({ onboardedAt: 1 }, {}), 'notice');
  assert.equal(firstRunStep({ onboardedAt: 1, healthNotice: HEALTH_NOTICE_VERSION }, {}), null);
  assert.equal(firstRunStep({ healthNotice: HEALTH_NOTICE_VERSION }, { weights: 1 }), null);
});

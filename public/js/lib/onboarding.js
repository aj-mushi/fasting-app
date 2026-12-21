// First-run setup and the health notice (pure helpers, tested in tests/onboarding.test.js).
// The screens themselves are in js/onboarding.js.
import { everyDay, parseTime } from './schedule.js';
import { bmi } from './body.js';
import { weightIn } from './units.js';

// Bump when the health notice text changes in a way people should read again.
export const HEALTH_NOTICE_VERSION = 1;

export const HEALTH_NOTICE = {
  title: 'Before you start',
  intro: 'Funga is a tracker, not medical advice. It doesn’t diagnose, treat or prevent any condition, and its calorie, AI and fasting-zone numbers are rough estimates.',
  askFirst: 'Talk to a doctor before fasting if you:',
  groups: [
    'are under 18',
    'are pregnant, trying to get pregnant or breastfeeding',
    'have or had an eating disorder',
    'have diabetes or low blood sugar, especially on insulin or other glucose-lowering medicine',
    'take medicine that must be taken with food, or for blood pressure or the heart',
    'have kidney, liver or heart disease, gout, or are underweight',
  ],
  stop: 'Stop fasting and eat if you feel faint, dizzy, confused, very weak, or your heart races. Get medical help if it doesn’t pass. Fasts longer than 24 hours should be planned with a doctor.',
};

/** Fasting plans offered at first run (and as one-tap presets). `hours` is the fast; the rest is the eating window. */
export const PLANS = [
  { id: '12', hours: 12, name: '12:12', note: 'Gentle start. Mostly overnight.' },
  { id: '14', hours: 14, name: '14:10', note: 'A step up. Skip the late snack.' },
  { id: '16', hours: 16, name: '16:8', note: 'The most popular plan.', popular: true },
  { id: '18', hours: 18, name: '18:6', note: 'For people used to fasting.' },
  { id: '20', hours: 20, name: '20:4', note: 'Advanced. One or two meals.' },
];
export const DEFAULT_PLAN = '16';
export const CUSTOM_HOURS = { min: 10, max: 23 };

/** Hours of fasting for a plan id, or a custom number of hours (clamped). */
export function planHours(id, custom) {
  const plan = PLANS.find((p) => p.id === id);
  if (plan) return plan.hours;
  const h = Math.round(Number(custom));
  return Number.isFinite(h) ? Math.min(CUSTOM_HOURS.max, Math.max(CUSTOM_HOURS.min, h)) : 16;
}

/** When the eating window opens, given the fast's start time and length: "20:00" + 16 h -> "12:00". */
export function eatingWindow(start, hours) {
  const t = parseTime(start);
  if (!t) return null;
  const mins = t[0] * 60 + t[1];
  const open = (mins + hours * 60) % (24 * 60);
  const close = mins % (24 * 60);
  const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return { opens: fmt(open), closes: fmt(close), hours: 24 - hours };
}

/** Settings for a picked plan: the default goal plus the same fast every day of the week. */
export function planSettings(hours, start = '20:00') {
  return { fastGoalHours: hours, fastSchedule: everyDay(parseTime(start) == null ? '20:00' : start, hours) };
}

/**
 * Check the "your goals" step. Weights are typed in the chosen unit; height in cm.
 * Returns { ok, error?, warning?, values } where values are kg/cm/ml ready to save.
 */
export function checkGoals({ weight, goal, unit = 'kg', heightCm, waterMl }) {
  const num = (v) => (v === '' || v == null ? null : Number(String(v).replace(',', '.')));
  const w = num(weight), g = num(goal), cm = num(heightCm), ml = num(waterMl);
  const kg = w == null ? null : weightIn(w, unit);
  const goalKg = g == null ? null : weightIn(g, unit);
  const bad = (v, lo, hi) => v != null && !(v >= lo && v <= hi);
  if (bad(kg, 25, 350)) return { ok: false, error: 'That weight looks off. Check the number and unit.' };
  if (bad(goalKg, 25, 350)) return { ok: false, error: 'That goal weight looks off. Check the number and unit.' };
  if (bad(cm, 100, 250)) return { ok: false, error: 'Height should be in centimetres, between 100 and 250.' };
  if (bad(ml, 500, 6000)) return { ok: false, error: 'Pick a water goal between 500 and 6,000 ml.' };
  let warning;
  if (goalKg != null && cm != null && bmi(goalKg, cm) < 18.5) {
    warning = 'That goal is below a healthy weight for your height (BMI under 18.5). Consider a higher goal, and talk to a doctor.';
  }
  return {
    ok: true,
    warning,
    values: {
      kg: kg == null ? null : Math.round(kg * 10) / 10,
      goalKg: goalKg == null ? null : Math.round(goalKg * 10) / 10,
      heightCm: cm == null ? null : Math.round(cm),
      waterMl: ml == null ? null : Math.round(ml),
    },
  };
}

/**
 * What to show when the app opens: the full setup for someone new, only the health notice for
 * someone who already uses the app (or a newer notice version), or nothing.
 */
export function firstRunStep(settings, counts = {}) {
  const hasData = Object.values(counts).some((n) => n > 0);
  const noticeOk = (settings.healthNotice ?? 0) >= HEALTH_NOTICE_VERSION;
  if (!settings.onboardedAt && !hasData) return 'setup';
  return noticeOk ? null : 'notice';
}

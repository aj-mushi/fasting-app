// Body measures and suggested targets for the You page. Pure functions, metric units.
//
// BMI = kg / m², the measure doctors use (WHO bands). NICE (NG246, 2025) adds waist-to-height
// ratio, which predicts health risk better, and lower BMI cut-offs for people of South Asian,
// Chinese, other Asian, Middle Eastern, Black African or African-Caribbean family background
// (overweight from 23, obesity from 27.5). That adjustment is a setting the person turns on.
// Calories use the Mifflin-St Jeor equation, the most accurate common equation for resting energy.

const round1 = (n) => Math.round(n * 10) / 10;

export function bmi(kg, cm) {
  if (!(kg > 0) || !(cm > 0)) return null;
  return round1(kg / (cm / 100) ** 2);
}

/** Overweight and obesity starts: WHO, or NICE's lower cut-offs when `adjusted`. */
const cutoffs = (adjusted) => (adjusted ? { over: 23, obese: 27.5 } : { over: 25, obese: 30 });

export function bmiBand(value, adjusted = false) {
  if (value == null) return null;
  const c = cutoffs(adjusted);
  if (value < 18.5) return { key: 'under', label: 'Underweight' };
  if (value < c.over) return { key: 'healthy', label: 'Healthy weight' };
  if (value < c.obese) return { key: 'over', label: 'Overweight' };
  return { key: 'obese', label: 'Obesity' };
}

/** The healthy weight range for a height, in kg (BMI 18.5 to just under the overweight cut-off). */
export function healthyRange(cm, adjusted = false) {
  if (!(cm > 0)) return null;
  const m2 = (cm / 100) ** 2;
  return { min: Math.round(18.5 * m2), max: Math.floor((cutoffs(adjusted).over - 0.1) * m2) };
}

export function waistToHeight(waistCm, cm) {
  if (!(waistCm > 0) || !(cm > 0)) return null;
  return Math.round((waistCm / cm) * 100) / 100;
}

/** NICE: under 0.5 healthy, 0.5 to 0.59 increased risk, 0.6 or more high risk. */
export function whtrBand(ratio) {
  if (ratio == null) return null;
  if (ratio < 0.5) return { key: 'healthy', label: 'Healthy' };
  if (ratio < 0.6) return { key: 'over', label: 'Increased risk' };
  return { key: 'obese', label: 'High risk' };
}

/** Where a BMI sits on a 15 to 40 scale, as 0 to 1, for the coloured bar. */
export const bmiPosition = (value) => Math.min(1, Math.max(0, (value - 15) / 25));

export const ageFrom = (birthYear, now = new Date()) =>
  birthYear > 1900 ? now.getFullYear() - birthYear : null;

/** Resting energy (kcal a day), Mifflin-St Jeor. */
export function bmr({ kg, cm, age, sex }) {
  if (!(kg > 0) || !(cm > 0) || !(age > 0) || !['male', 'female'].includes(sex)) return null;
  return 10 * kg + 6.25 * cm - 5 * age + (sex === 'male' ? 5 : -161);
}

export const ACTIVITY = [
  { key: 'sedentary', label: 'Mostly sitting', factor: 1.2 },
  { key: 'light', label: 'Light (walks, 1 to 3 workouts a week)', factor: 1.375 },
  { key: 'moderate', label: 'Moderate (3 to 5 workouts a week)', factor: 1.55 },
  { key: 'active', label: 'Very active (6 or more a week)', factor: 1.725 },
];

export const PACES = [
  { kgPerWeek: 0, label: 'Keep my weight' },
  { kgPerWeek: 0.25, label: 'Lose 0.25 kg a week' },
  { kgPerWeek: 0.5, label: 'Lose 0.5 kg a week' },
  { kgPerWeek: 0.75, label: 'Lose 0.75 kg a week' },
];

/** Lowest daily calories the app will suggest, so a target never becomes a crash diet. */
export const kcalFloor = (sex) => (sex === 'female' ? 1200 : 1500);

/**
 * Suggested daily calories: resting energy × activity, minus about 7,700 kcal per kg lost a week,
 * never below the floor, rounded to 50. Null until height, weight, age and sex are known.
 */
export function suggestKcal({ kg, cm, age, sex, activity = 'light', pace = 0.5 }) {
  const rest = bmr({ kg, cm, age, sex });
  if (rest == null) return null;
  const factor = ACTIVITY.find((a) => a.key === activity)?.factor ?? 1.375;
  const deficit = (Number(pace) || 0) * 7700 / 7;
  return Math.round(Math.max(kcalFloor(sex), rest * factor - deficit) / 50) * 50;
}

/**
 * A suggested goal weight: a first step of 10% (the amount doctors suggest aiming for first)
 * when that is still above the healthy range, then the top of the healthy range.
 * Weeks are at `pace` kg a week.
 */
export function suggestGoal({ kg, cm, adjusted = false, pace = 0.5 }) {
  const range = healthyRange(cm, adjusted);
  if (!range || !(kg > 0)) return null;
  if (kg <= range.max) return { inRange: kg >= range.min, range };
  const step = Math.round(kg * 0.9);
  const first = step > range.max ? step : range.max;
  const speed = pace > 0 ? pace : 0.5;
  return {
    inRange: false,
    range,
    first,
    final: range.max,
    weeksFirst: Math.ceil((kg - first) / speed),
    weeksFinal: Math.ceil((kg - range.max) / speed),
  };
}

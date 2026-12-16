// Daily nutrition targets: calories, macros (protein, carbs, fat) and fiber, sugar and sodium.
// Calories stay in the existing calorieGoalKcal setting; macro grams live in macroGoals,
// fiber/sugar/sodium in microGoals. Missing values fall back to the chosen preset.

export const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 };
export const MACROS = ['protein', 'carbs', 'fat'];

/** Shares of calories. "suggested" is worked out from body weight instead (see suggestMacros). */
export const PRESETS = {
  balanced: { label: 'Balanced', protein: 0.3, carbs: 0.4, fat: 0.3 },
  highProtein: { label: 'High protein', protein: 0.35, carbs: 0.35, fat: 0.3 },
  lowerCarb: { label: 'Lower carb', protein: 0.3, carbs: 0.25, fat: 0.45 },
};

export const macroKcal = (g) => MACROS.reduce((s, k) => s + (Number(g?.[k]) || 0) * KCAL_PER_G[k], 0);

/** Grams for a calorie target split by shares, rounded to whole grams. */
export function gramsFor(kcal, split) {
  return Object.fromEntries(MACROS.map((k) => [k, Math.round((kcal * split[k]) / KCAL_PER_G[k])]));
}

/**
 * Macros from body weight: protein 1.6 g per kg of the goal weight (or current weight), which
 * supports keeping muscle while losing fat, capped at 35% of calories; fat 30% of calories;
 * carbs the rest.
 */
export function suggestMacros(kcal, refKg) {
  const protein = Math.round(Math.min(refKg > 0 ? refKg * 1.6 : Infinity, (kcal * 0.35) / 4) || (kcal * 0.3) / 4);
  const fat = Math.round((kcal * 0.3) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { protein, carbs, fat };
}

/** Fiber 14 g per 1,000 kcal; added sugar under 10% of calories (WHO); sodium 2,300 mg. */
export function microDefaults(kcal) {
  return {
    fiber: Math.round((kcal / 1000) * 14),
    sugar: Math.round((kcal * 0.1) / 4 / 5) * 5,
    sodium: 2300,
  };
}

/** The targets to show and measure against, from settings. */
export function targetsFrom(s) {
  const kcal = Number(s.calorieGoalKcal) || 2000;
  const preset = PRESETS[s.macroPreset] ? s.macroPreset : (s.macroPreset === 'custom' || s.macroPreset === 'suggested' ? s.macroPreset : 'balanced');
  const fallback = gramsFor(kcal, PRESETS[preset] ?? PRESETS.balanced);
  const g = s.macroGoals ?? {};
  const macros = Object.fromEntries(MACROS.map((k) => [k, g[k] > 0 ? Math.round(g[k]) : fallback[k]]));
  const micro = { ...microDefaults(kcal), ...Object.fromEntries(Object.entries(s.microGoals ?? {}).filter(([, v]) => v > 0)) };
  return { kcal, ...macros, ...micro, preset };
}

/** Each macro's share of the calorie target, in whole percent. */
export const percentOf = (grams, key, kcal) => (kcal > 0 ? Math.round(((grams * KCAL_PER_G[key]) / kcal) * 100) : 0);

/** True when the macros add up to within 10 kcal of the calorie target (gram rounding moves it a little). */
export function macrosMatch(t) {
  return Math.abs(macroKcal(t) - t.kcal) <= 10;
}

/** Calorie target after "Match": the macros' own calories, rounded to 5. */
export const matchedKcal = (t) => Math.round(macroKcal(t) / 5) * 5;

// Everything is stored in metric (kg, ml). Conversion happens only for display and input.

const KG_PER_LB = 0.45359237;
const ML_PER_OZ = 29.5735295625;

export const kgToLb = (kg) => kg / KG_PER_LB;
export const lbToKg = (lb) => lb * KG_PER_LB;
export const mlToOz = (ml) => ml / ML_PER_OZ;
export const ozToMl = (oz) => oz * ML_PER_OZ;

const round = (n, dp) => Math.round(n * 10 ** dp) / 10 ** dp;

/** kg -> number in the user's unit, rounded to 1 decimal. */
export function weightOut(kg, unit) {
  return round(unit === 'lb' ? kgToLb(kg) : kg, 1);
}

/** Number typed in the user's unit -> kg. */
export function weightIn(value, unit) {
  return unit === 'lb' ? lbToKg(value) : value;
}

export function formatWeight(kg, unit, { signed = false } = {}) {
  const v = weightOut(kg, unit);
  const sign = signed && v > 0 ? '+' : '';
  return `${sign}${v.toFixed(1)} ${unit}`;
}

export function waterOut(ml, unit) {
  return unit === 'oz' ? round(mlToOz(ml), 0) : Math.round(ml);
}

export function waterIn(value, unit) {
  return unit === 'oz' ? ozToMl(value) : value;
}

export function formatWater(ml, unit) {
  if (unit === 'oz') return `${waterOut(ml, unit)} oz`;
  return ml >= 1000 ? `${round(ml / 1000, 2)} L` : `${Math.round(ml)} ml`;
}

/** Quick-add sizes shown on the water screen, in ml. */
export function waterPresets(unit) {
  return unit === 'oz' ? [8, 12, 16, 24].map(ozToMl) : [250, 330, 500, 750];
}

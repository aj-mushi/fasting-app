// Fasting extras logged from the Water tab: electrolytes and caffeine. They live in the water
// store with a `kind` and ml 0, so they sync and back up like water but never add to water totals.
// Caffeine amounts are typical values per cup, not exact. Pure.
import { dayKey } from './time.js';

export const EXTRAS = [
  { kind: 'salt', name: 'Pinch of salt', short: 'Salt', icon: '🧂', group: 'electrolytes' },
  { kind: 'electrolytes', name: 'Electrolyte drink', short: 'Electrolytes', icon: '⚡', group: 'electrolytes' },
  { kind: 'magnesium', name: 'Magnesium', short: 'Magnesium', icon: '💊', group: 'electrolytes' },
  { kind: 'potassium', name: 'Potassium', short: 'Potassium', icon: '🍌', group: 'electrolytes', note: 'supplement' },
  { kind: 'coffee', name: 'Black coffee', short: 'Coffee', icon: '☕', group: 'caffeine', mg: 95 },
  { kind: 'tea', name: 'Tea', short: 'Tea', icon: '🍵', group: 'caffeine', mg: 47 },
];

export const extraOf = (kind) => EXTRAS.find((x) => x.kind === kind) ?? null;
export const isExtra = (rec) => !!rec?.kind && !!extraOf(rec.kind);

/** Caffeine after this hour tends to hurt sleep. */
export const LATE_CAFFEINE_HOUR = 14;
/** A common upper guide for healthy adults, in mg a day. */
export const CAFFEINE_LIMIT_MG = 400;

/** Today's extras: { counts: { kind: n }, caffeineMg, electrolytes, lateCaffeine }. */
export function extrasSummary(records, dayTs) {
  const key = dayKey(dayTs);
  const counts = {};
  let caffeineMg = 0, electrolytes = 0, lateCaffeine = false;
  for (const r of records) {
    const x = isExtra(r) && dayKey(r.at) === key ? extraOf(r.kind) : null;
    if (!x) continue;
    counts[x.kind] = (counts[x.kind] ?? 0) + 1;
    if (x.group === 'electrolytes') electrolytes++;
    if (x.mg) {
      caffeineMg += x.mg;
      if (new Date(r.at).getHours() >= LATE_CAFFEINE_HOUR) lateCaffeine = true;
    }
  }
  return { counts, caffeineMg, electrolytes, lateCaffeine };
}

/** One line for under the buttons, or '' when nothing was logged today. */
export function extrasLine(sum) {
  const parts = [];
  if (sum.electrolytes) parts.push(`${sum.electrolytes} electrolyte${sum.electrolytes > 1 ? 's' : ''}`);
  if (sum.caffeineMg) parts.push(`about ${sum.caffeineMg} mg caffeine`);
  if (!parts.length) return '';
  let line = `Today: ${parts.join(', ')}.`;
  if (sum.caffeineMg > CAFFEINE_LIMIT_MG) line += ` That is over the usual ${CAFFEINE_LIMIT_MG} mg a day.`;
  else if (sum.lateCaffeine) line += ' Caffeine after 2 PM can make sleep harder.';
  return line;
}

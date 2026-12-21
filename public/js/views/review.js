// Year in review (#12): a card on Analytics when a year is shown, and a link on the Fast tab in
// early January. Numbers come from lib/review.js.
import { h } from '../ui.js';
import { formatWeight } from '../lib/units.js';
import { yearReview } from '../lib/review.js';

const monthName = (ts) => new Date(ts).toLocaleDateString([], { month: 'long' });
const n = (x) => x.toLocaleString();

export function reviewCard(data, settings, year, now = Date.now()) {
  const r = yearReview(data, settings, year, now);
  if (!r) return null;
  const done = now >= new Date(year + 1, 0, 1).getTime();
  const max = Math.max(1, ...r.monthHours.map((m) => m.value ?? 0));
  const tile = (value, label) => h('div', { class: 'yr-tile' }, h('strong', {}, value), h('span', {}, label));
  return h('section', { class: 'card year-review' },
    h('div', { class: 'yr-head' },
      h('span', { class: 'yr-kicker' }, done ? 'Year in review' : 'Your year so far'),
      h('strong', { class: 'yr-year' }, String(year))),
    h('p', { class: 'yr-lead' }, r.fasts
      ? `You finished ${n(r.fasts)} fasts and fasted ${n(r.hours)} hours, on ${r.daysFasted} different days.`
      : 'No fasts this year, but you kept tracking.'),
    h('div', { class: 'yr-grid' },
      tile(r.longestHours ? `${r.longestHours}h` : '–', 'Longest fast'),
      tile(r.bestStreak ? `${r.bestStreak} days` : '–', 'Best streak'),
      tile(r.fasts ? `${Math.round(r.goalRate * 100)}%` : '–', 'Goals reached'),
      tile(r.weightKg != null ? formatWeight(r.weightKg, settings.weightUnit, { signed: true }) : '–', 'Weight change'),
      tile(r.bestMonth ? monthName(r.bestMonth.start) : '–', r.bestMonth ? `Best month · ${r.bestMonth.count} fasts` : 'Best month'),
      tile(String(r.waterMet), 'Water goal days')),
    h('div', { class: 'yr-bars', 'aria-label': 'Average hours fasted per day, by month' },
      r.monthHours.map((m) => h('div', { class: 'yr-bar' },
        h('i', { style: `height:${((m.value ?? 0) / max) * 100}%` }),
        h('span', {}, m.label)))),
    h('p', { class: 'muted tiny' }, `${n(r.meals)} meals logged · ${n(r.weighIns)} weigh-ins · ${n(r.checkIns)} check-ins`));
}

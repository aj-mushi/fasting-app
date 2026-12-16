// Mood and energy check-ins: pure helpers, no DOM or storage, so they can be unit tested in Node.
//
// A check-in is { id, at, mood: 1-5 | null, energy: 1-5 | null, when: 'start' | 'end' | 'anytime', fastId? }.
// It is asked for when a fast starts or ends (can be turned off on the You page) and can be
// logged anytime from the Log tab.
import { dayKey } from './time.js';
import { completedFasts, fastProgress } from './stats.js';

export const MOODS = [
  { value: 1, emoji: '😞', label: 'Low' },
  { value: 2, emoji: '😕', label: 'Meh' },
  { value: 3, emoji: '😐', label: 'Okay' },
  { value: 4, emoji: '🙂', label: 'Good' },
  { value: 5, emoji: '😄', label: 'Great' },
];

export const ENERGY = [
  { value: 1, emoji: '🪫', label: 'Drained' },
  { value: 2, emoji: '🥱', label: 'Tired' },
  { value: 3, emoji: '😌', label: 'Steady' },
  { value: 4, emoji: '💪', label: 'Strong' },
  { value: 5, emoji: '⚡', label: 'Buzzing' },
];

export const WHEN_LABELS = { start: 'Start of fast', end: 'End of fast', anytime: 'Check-in' };

const valid = (v) => Number.isInteger(v) && v >= 1 && v <= 5;
export const moodOf = (v) => MOODS.find((m) => m.value === v) ?? null;
export const energyOf = (v) => ENERGY.find((m) => m.value === v) ?? null;

/** The newest check-in made on the same day as `now`, or null. */
export function latestToday(moods, now = Date.now()) {
  const today = dayKey(now);
  return moods.filter((m) => m.at <= now && dayKey(m.at) === today).sort((a, b) => b.at - a.at)[0] ?? null;
}

/** A check-in counts as low when mood or energy is 1 or 2. */
export const isLow = (m) => Boolean(m) && ((valid(m.mood) && m.mood <= 2) || (valid(m.energy) && m.energy <= 2));

const avg = (list) => (list.length ? list.reduce((s, v) => s + v, 0) / list.length : null);

/** Average mood and energy in each bucket of an Analytics period: [{ ...bucket, mood, energy, count }]. */
export function bucketMood(moods, r) {
  return r.buckets.map((b) => {
    const inB = moods.filter((m) => m.at >= b.start && m.at < b.end);
    return {
      ...b,
      mood: avg(inB.map((m) => m.mood).filter(valid)),
      energy: avg(inB.map((m) => m.energy).filter(valid)),
      count: inB.length,
    };
  });
}

/**
 * Mood and energy on days a fast reached its goal versus other days with a check-in, in the range.
 * Just averages, so the Analytics note can say what the numbers show without guessing why.
 */
export function moodVsFasting(moods, fasts, r) {
  const goalDays = new Set(completedFasts(fasts).filter((f) => fastProgress(f).reached).map((f) => dayKey(f.end)));
  const inR = moods.filter((m) => m.at >= r.start && m.at < r.end);
  const split = (pick) => {
    const on = inR.filter((m) => goalDays.has(dayKey(m.at)) === pick);
    return { mood: avg(on.map((m) => m.mood).filter(valid)), energy: avg(on.map((m) => m.energy).filter(valid)), days: new Set(on.map((m) => dayKey(m.at))).size };
  };
  return { goalDays: split(true), otherDays: split(false), count: inR.length };
}

/** Average mood and energy at the start and at the end of fasts, for a short note. */
export function startVsEnd(moods, r) {
  const inR = moods.filter((m) => m.at >= r.start && m.at < r.end);
  const of = (when) => {
    const list = inR.filter((m) => m.when === when);
    return { mood: avg(list.map((m) => m.mood).filter(valid)), energy: avg(list.map((m) => m.energy).filter(valid)), count: list.length };
  };
  return { start: of('start'), end: of('end') };
}

/** Clean up what the check-in sheet returns before it is saved. */
export function checkInRecord({ mood = null, energy = null, when = 'anytime', fastId = null }, at = Date.now()) {
  const rec = { at, mood: valid(mood) ? mood : null, energy: valid(energy) ? energy : null, when: WHEN_LABELS[when] ? when : 'anytime' };
  if (fastId) rec.fastId = fastId;
  return rec;
}

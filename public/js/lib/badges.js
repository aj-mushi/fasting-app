// Badges and streak milestones (#14), shown on Explore > Challenges. Worked out from what you log,
// so nothing extra is stored; the phone only remembers which ones you've already seen. Pure.
import { HOUR, DAY, dayKey, startOfDay } from './time.js';
import { completedFasts, fastProgress } from './stats.js';
import { isExtra } from './extras.js';

const hoursOf = (f) => (f.end - f.start) / HOUR;
const noon = (ts) => startOfDay(ts) + 12 * HOUR;

/** The day (noon) each run of `n` days in a row first finished, from a set of day timestamps. */
function firstRun(days, n) {
  const sorted = [...new Set(days.map(noon))].sort((a, b) => a - b);
  let run = 0, prev = null, best = 0;
  for (const t of sorted) {
    run = prev != null && Math.round((t - prev) / DAY) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    if (run === n) return { at: t, best: n };
    prev = t;
  }
  return { at: null, best };
}

/** The time the running total first reached `target`, from [{ at, value }]. */
function firstTotal(items, target) {
  let sum = 0;
  for (const x of [...items].sort((a, b) => a.at - b.at)) {
    sum += x.value;
    if (sum >= target) return { at: x.at, sum };
  }
  return { at: null, sum };
}

const count = (n, target, label) => ({ progress: Math.min(1, n / target), label: `${Math.min(n, target)} of ${target}${label ? ` ${label}` : ''}` });

export const BADGES = [
  { id: 'first-fast', group: 'Fasting', icon: '🌱', title: 'First fast', blurb: 'Finish your first fast.' },
  { id: 'fast-16', group: 'Fasting', icon: '⏱️', title: '16 hours', blurb: 'Fast for 16 hours in one go.', hours: 16 },
  { id: 'fast-18', group: 'Fasting', icon: '🔥', title: '18 hours', blurb: 'Fast for 18 hours in one go.', hours: 18 },
  { id: 'fast-24', group: 'Fasting', icon: '🌙', title: 'A full day', blurb: 'Fast for 24 hours in one go.', hours: 24 },
  { id: 'fasts-10', group: 'Fasting', icon: '🔟', title: '10 fasts', blurb: 'Finish 10 fasts.', fasts: 10 },
  { id: 'fasts-50', group: 'Fasting', icon: '🏅', title: '50 fasts', blurb: 'Finish 50 fasts.', fasts: 50 },
  { id: 'fasts-100', group: 'Fasting', icon: '💯', title: '100 fasts', blurb: 'Finish 100 fasts.', fasts: 100 },
  { id: 'hours-100', group: 'Fasting', icon: '⌛', title: '100 hours', blurb: 'Fast 100 hours in total.', total: 100 },
  { id: 'hours-1000', group: 'Fasting', icon: '🏆', title: '1,000 hours', blurb: 'Fast 1,000 hours in total.', total: 1000 },
  { id: 'streak-3', group: 'Streaks', icon: '✨', title: '3 days in a row', blurb: 'Reach your goal 3 days running.', streak: 3 },
  { id: 'streak-7', group: 'Streaks', icon: '📅', title: '7-day streak', blurb: 'Reach your goal 7 days running.', streak: 7 },
  { id: 'streak-30', group: 'Streaks', icon: '👑', title: '30-day streak', blurb: 'Reach your goal 30 days running.', streak: 30 },
  { id: 'water-7', group: 'Water', icon: '💧', title: 'Hydrated week', blurb: 'Meet your water goal 7 days running.', waterRun: 7 },
  { id: 'water-30', group: 'Water', icon: '🌊', title: '30 days of water', blurb: 'Meet your water goal on 30 days.', waterDays: 30 },
  { id: 'weigh-1', group: 'Body', icon: '⚖️', title: 'First weigh-in', blurb: 'Log your weight.' },
  { id: 'weigh-12', group: 'Body', icon: '📈', title: 'Steady tracker', blurb: 'Weigh in during 12 different weeks.', weeks: 12 },
  { id: 'lost-5', group: 'Body', icon: '🎯', title: '5 kg down', blurb: 'Weigh 5 kg less than your first weigh-in.', lostKg: 5 },
  { id: 'mood-10', group: 'Body', icon: '🙂', title: 'Checking in', blurb: 'Log 10 mood check-ins.', moods: 10 },
];

/**
 * Every badge with { ...badge, earned, at (when earned, or null), progress 0-1, label }.
 * `data` = { fasts, water, weights, moods }, settings needs waterGoalMl.
 */
export function badgeStatus({ fasts = [], water = [], weights = [], moods = [] }, settings = {}) {
  const done = completedFasts(fasts).sort((a, b) => a.end - b.end);
  const goalDays = done.filter((f) => fastProgress(f).reached).map((f) => f.end);
  const waterTotals = new Map();
  for (const w of water) if (!isExtra(w)) waterTotals.set(dayKey(w.at), { at: Math.max(w.at, waterTotals.get(dayKey(w.at))?.at ?? 0), ml: (waterTotals.get(dayKey(w.at))?.ml ?? 0) + (Number(w.ml) || 0) });
  const goalMl = Number(settings.waterGoalMl) || 2500;
  const waterMet = [...waterTotals.values()].filter((d) => d.ml >= goalMl).map((d) => d.at).sort((a, b) => a - b);
  const ws = [...weights].sort((a, b) => a.at - b.at);
  const ms = [...moods].sort((a, b) => a.at - b.at);

  return BADGES.map((b) => {
    let at = null, p;
    if (b.id === 'first-fast') { at = done[0]?.end ?? null; p = count(done.length, 1); }
    else if (b.hours) {
      const f = done.find((x) => hoursOf(x) >= b.hours);
      at = f?.end ?? null;
      const best = done.reduce((m, x) => Math.max(m, hoursOf(x)), 0);
      p = { progress: Math.min(1, best / b.hours), label: `Longest: ${Math.floor(best)}h of ${b.hours}h` };
    } else if (b.fasts) { at = done[b.fasts - 1]?.end ?? null; p = count(done.length, b.fasts, 'fasts'); }
    else if (b.total) {
      const t = firstTotal(done.map((f) => ({ at: f.end, value: hoursOf(f) })), b.total);
      at = t.at; p = count(Math.floor(t.sum), b.total, 'hours');
    } else if (b.streak) { const r = firstRun(goalDays, b.streak); at = r.at; p = count(r.best, b.streak, 'days'); }
    else if (b.waterRun) { const r = firstRun(waterMet, b.waterRun); at = r.at; p = count(r.best, b.waterRun, 'days'); }
    else if (b.waterDays) { at = waterMet[b.waterDays - 1] ?? null; p = count(waterMet.length, b.waterDays, 'days'); }
    else if (b.id === 'weigh-1') { at = ws[0]?.at ?? null; p = count(ws.length, 1); }
    else if (b.weeks) {
      const seen = new Set();
      for (const w of ws) { seen.add(Math.floor((startOfDay(w.at) + 4 * DAY) / (7 * DAY))); if (seen.size === b.weeks) { at = w.at; break; } }
      p = count(seen.size, b.weeks, 'weeks');
    } else if (b.lostKg) {
      const first = ws[0]?.kg;
      const hit = first != null ? ws.find((w) => first - w.kg >= b.lostKg) : null;
      at = hit?.at ?? null;
      const best = first != null ? Math.max(0, ...ws.map((w) => first - w.kg)) : 0;
      p = { progress: Math.min(1, best / b.lostKg), label: `${Math.round(best * 10) / 10} of ${b.lostKg} kg` };
    } else if (b.moods) { at = ms[b.moods - 1]?.at ?? null; p = count(ms.length, b.moods, 'check-ins'); }
    return { ...b, earned: at != null, at, progress: at != null ? 1 : p.progress, label: at != null ? '' : p.label };
  });
}

/** Earned badges not in `seenIds` (newest last), for the "New badge" message. */
export const newBadges = (status, seenIds) => status.filter((b) => b.earned && !seenIds.includes(b.id)).sort((a, b) => a.at - b.at);

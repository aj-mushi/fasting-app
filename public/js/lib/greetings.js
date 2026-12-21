// The personal line under the greeting on the Fast screen ("Day 5 of your streak 🔥").
// Pure: it gets everything it needs and picks the one line that matters most right now.
// Supportive and factual only: no health claims, and gentler when today's check-in was low.
import { HOUR, DAY, dayKey, formatHM } from './time.js';
import { activeFast, completedFasts, fastProgress, fastStreak } from './stats.js';
import { formatWeight, formatWater } from './units.js';
import { latestToday, isLow } from './mood.js';
import { inFastingHours } from './ramadan.js';

/**
 * ctx: { now, fasts, weights, water, moods, settings: { weightUnit, waterUnit, waterGoalMl, goalWeightKg } }
 * Returns { text, kind } where kind says which rule picked it (handy for tests and styling).
 */
export function personalLine(ctx) {
  const { now = Date.now(), fasts = [], weights = [], water = [], moods = [], settings = {} } = ctx;
  const current = activeFast(fasts);
  const done = completedFasts(fasts);
  const checkIn = latestToday(moods, now);
  const pick = (kind, text) => ({ kind, text });

  // 1. A low mood or energy today comes first, with a gentler tone.
  if (isLow(checkIn)) {
    const tired = checkIn.energy != null && checkIn.energy <= 2;
    if (current) return pick('gentle', tired ? 'Low energy? It’s fine to stop early 💙' : 'Go easy today. You can stop anytime 💙');
    return pick('gentle', tired ? 'Take it easy today. Rest counts too 💙' : 'Rough day? Small steps still count 💙');
  }

  // 2. Milestones from the last day: first fast, a new longest fast, goal weight.
  if (done[0] && now - done[0].end < DAY) {
    const f = done[0];
    const len = f.end - f.start;
    if (done.length === 1) return pick('milestone', `First fast done: ${formatHM(len)} 🎉`);
    const before = Math.max(...done.slice(1).map((x) => x.end - x.start));
    if (len > before && len >= 12 * HOUR) return pick('milestone', `New longest fast: ${formatHM(len)} 🏆`);
  }
  const sortedW = [...weights].sort((a, b) => a.at - b.at);
  const latestW = sortedW[sortedW.length - 1];
  const goalKg = settings.goalWeightKg;
  if (goalKg && latestW && now - latestW.at < 2 * DAY && sortedW.length > 1 && latestW.kg <= goalKg && sortedW[0].kg > goalKg) {
    return pick('milestone', 'You reached your goal weight 🎉');
  }

  // 3. While fasting: the goal, being close to it, and the 12h and 16h marks.
  if (current) {
    const p = fastProgress(current, now);
    const hrs = p.elapsed / HOUR;
    if (p.reached) return pick('fast', p.elapsed >= 2 * p.goalMs ? `${Math.floor(hrs)}h in. Twice your goal, keep sipping 💧` : 'Goal reached ⭐ End whenever you’re ready');
    if (p.remaining <= HOUR) return pick('fast', `Only ${formatHM(p.remaining)} to your goal ⏳`);
    if (hrs >= 16 && hrs < 18 && current.goalHours > 16) return pick('fast', '16h in. That’s the 16:8 mark 💪');
    if (hrs >= 12 && hrs < 14 && current.goalHours > 12) return pick('fast', '12h in. Past the overnight stretch 🌙');
  }

  // 4. Water: a nudge in the afternoon if little has been logged today (not while fasting in Ramadan).
  const hour = new Date(now).getHours();
  const goalMl = settings.waterGoalMl ?? 2500;
  const today = dayKey(now);
  const ml = water.filter((w) => dayKey(w.at) === today).reduce((s, w) => s + w.ml, 0);
  if (hour >= 13 && ml < goalMl * 0.4 && !inFastingHours(now, settings.ramadan)) {
    return pick('water', ml ? `Time for water. ${formatWater(ml, settings.waterUnit ?? 'ml')} so far today 💧` : 'No water yet today. Time for a glass 💧');
  }

  // 5. Weight trend over the last 30 days.
  if (latestW && now - latestW.at < 7 * DAY) {
    const base = [...sortedW].reverse().find((w) => w.at <= latestW.at - 30 * DAY) ?? sortedW.find((w) => w.at >= latestW.at - 30 * DAY);
    const diff = latestW.kg - base.kg;
    if (base !== latestW && diff <= -0.5) {
      const unit = settings.weightUnit ?? 'kg';
      return pick('weight', `Down ${formatWeight(-diff, unit)} this month 🎉`);
    }
  }

  // 6. The streak.
  const streak = fastStreak(fasts, now);
  if (streak >= 2) return pick('streak', `Day ${streak} of your streak 🔥`);

  // 7. Something kind for every other moment.
  if (current) return pick('fast', `${Math.floor((now - current.start) / HOUR)}h in. You’ve got this 💪`);
  if (!fasts.length) return pick('welcome', 'Start your first fast whenever you’re ready ✨');
  if (streak === 1) return pick('streak', 'Day 1 of a new streak 🔥');
  return pick('kind', 'One fast at a time ✨');
}

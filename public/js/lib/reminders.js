// Works out which reminder notifications to schedule. Pure, so it can be unit tested.
import { HOUR, MINUTE, DAY, startOfDay, formatHM } from './time.js';
import { activeFast, fastProgress } from './stats.js';

export const DAYS_AHEAD = 14;

/**
 * Returns [{ at, title, body, tag, url }] for every reminder after `now`.
 *   settings.remindGoal       notify when the active fast reaches its goal
 *   settings.remindBeforeMin  minutes before the goal for a heads-up (0 = off)
 *   settings.dailyStartTime   "HH:MM" to be reminded to start a fast each day ('' = off)
 */
export function planReminders(fasts, settings, now = Date.now()) {
  const jobs = [];
  const current = activeFast(fasts);
  let quietUntil = 0;

  if (current) {
    const { goalAt } = fastProgress(current, now);
    quietUntil = goalAt;
    const before = Number(settings.remindBeforeMin) || 0;
    if (before > 0 && goalAt - before * MINUTE > now) {
      jobs.push({
        at: goalAt - before * MINUTE,
        title: 'Almost there 💪',
        body: `${formatHM(before * MINUTE)} left of your ${current.goalHours}h fast.`,
        tag: 'fast-soon',
        url: './#/fast',
      });
    }
    if (settings.remindGoal && goalAt > now) {
      jobs.push({
        at: goalAt,
        title: 'Fasting goal reached 🎉',
        body: `You've fasted ${current.goalHours} hours. Open the app to end your fast.`,
        tag: 'fast-goal',
        url: './#/fast',
      });
    }
  }

  const time = /^(\d{1,2}):(\d{2})$/.exec(settings.dailyStartTime ?? '');
  if (time) {
    const [hh, mm] = [Number(time[1]), Number(time[2])];
    for (let i = 0; i <= DAYS_AHEAD; i++) {
      const d = new Date(startOfDay(now) + i * DAY + 12 * HOUR); // noon keeps us on the right day across DST
      d.setHours(hh, mm, 0, 0);
      const at = d.getTime();
      if (at <= now || at < quietUntil) continue;
      jobs.push({
        at,
        title: 'Time to start your fast ⏱️',
        body: `Your ${settings.fastGoalHours}h fast starts now. Tap to start the timer.`,
        tag: 'fast-start',
        url: './#/fast',
      });
    }
  }

  return jobs.sort((a, b) => a.at - b.at);
}

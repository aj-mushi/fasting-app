// Works out which reminder notifications to schedule. Pure, so it can be unit tested.
import { HOUR, MINUTE, DAY, startOfDay, formatHM, goalLabel } from './time.js';
import { activeFast, fastProgress } from './stats.js';
import { planFor } from './schedule.js';
import { dayNudges } from './nudges.js';
import { weeklyReport, reportTimeFor } from './review.js';
import { ramadanReminders, ramadanStatus, inFastingHours, withDefaults as ramadanSettings } from './ramadan.js';

export const DAYS_AHEAD = 14;
/** Nudges are planned a few days ahead only (the plan is refreshed whenever the app opens or you log),
 * which keeps the total well under iOS's limit of 64 pending notifications. */
export const NUDGE_DAYS_AHEAD = 3;

/**
 * Returns [{ at, title, body, tag, url }] for every reminder after `now`.
 *   settings.remindGoal       notify when the active fast reaches its goal
 *   settings.remindBeforeMin  minutes before the goal for a heads-up (0 = off)
 *   settings.dailyStartTime   "HH:MM" to be reminded to start a fast each day ('' = off)
 *   settings.fastSchedule     weekly schedule, used instead of dailyStartTime when on (schedule.js)
 *   settings.ramadan          Ramadan mode (ramadan.js): suhoor and iftar reminders replace the planned
 *                             fast start on days of Ramadan, and nudges to eat or drink are held back
 *                             during fasting hours
 *   plus the daily nudges (water, meals, weigh-in) from nudges.js, using `data`
 *   ({ water, meals, weights }) so today's nudges are dropped once you've logged.
 */
export function planReminders(fasts, settings, now = Date.now(), data = {}) {
  const jobs = [];
  const current = activeFast(fasts);
  const ramadan = ramadanSettings(settings.ramadan);
  const ramadanDay = (ts) => ramadan.on && Boolean(ramadanStatus(ts, ramadan, 0)?.day);
  const ramadanJobs = ramadanReminders(now, ramadan, NUDGE_DAYS_AHEAD);
  let quietUntil = 0;

  if (current) {
    const { goalAt } = fastProgress(current, now);
    quietUntil = goalAt;
    const before = Number(settings.remindBeforeMin) || 0;
    if (before > 0 && goalAt - before * MINUTE > now) {
      jobs.push({
        at: goalAt - before * MINUTE,
        title: 'Almost there 💪',
        body: `${formatHM(before * MINUTE)} left of your ${goalLabel(current.goalHours)} fast.`,
        tag: 'fast-soon',
        url: './#/fast',
      });
    }
    // In Ramadan the iftar reminder already says it; skip a goal reminder within a few minutes of it.
    const nearIftar = ramadanJobs.some((j) => j.tag === 'ramadan-iftar' && Math.abs(j.at - goalAt) <= 10 * MINUTE);
    if (settings.remindGoal && goalAt > now && !nearIftar) {
      jobs.push({
        at: goalAt,
        title: 'Fasting goal reached 🎉',
        body: `You've fasted ${goalLabel(current.goalHours)}. Open the app to end your fast.`,
        tag: 'fast-goal',
        url: './#/fast',
      });
    }
  }

  for (let i = 0; i <= DAYS_AHEAD; i++) {
    const dayTs = startOfDay(now) + i * DAY + 12 * HOUR; // noon keeps us on the right day across DST
    const plan = planFor(dayTs, settings);
    if (plan && plan.start > now && plan.start >= quietUntil && !ramadanDay(dayTs)) {
      jobs.push({
        at: plan.start,
        title: 'Time to start your fast ⏱️',
        body: `Your ${plan.hours}h fast starts now. Tap to start the timer.`,
        tag: 'fast-start',
        url: './#/fast',
      });
    }
    if (i > NUDGE_DAYS_AHEAD) continue;
    for (const n of dayNudges(dayTs, { ...data, fasts }, settings, now)) {
      for (const job of n.notify) {
        if (job.at <= now) continue;
        // No "drink water" or "log your meals" while you can't eat or drink.
        if (n.id !== 'weight' && inFastingHours(job.at, ramadan)) continue;
        jobs.push({ ...job, tag: `nudge-${n.id}`, url: n.url });
      }
    }
  }

  jobs.push(...ramadanJobs);

  // Sunday report: this week's with the numbers so far (re-planned whenever you log), next week's
  // with a general line in case the app isn't opened before then.
  if (settings.weeklyReport) {
    const thisWeek = reportTimeFor(now, settings.weeklyReportTime);
    if (thisWeek > now) {
      const rep = weeklyReport({ fasts, weights: data.weights ?? [], water: data.water ?? [] }, settings, now);
      jobs.push({ at: thisWeek, title: rep.title, body: rep.body, tag: 'weekly-report', url: './#/analytics?period=week' });
    }
    const nextWeek = reportTimeFor(now + 7 * DAY, settings.weeklyReportTime);
    jobs.push({ at: nextWeek, title: 'Your week in Funga 📊', body: 'Tap to see how your week went.', tag: 'weekly-report', url: './#/analytics?period=week' });
  }

  return jobs.sort((a, b) => a.at - b.at);
}

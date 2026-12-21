// Sunday weekly report (#11) and Year in review (#12). Pure, so both can be unit tested.
import { HOUR, DAY, startOfDay } from './time.js';
import { periodRange, summary, weightChange, waterDays, records, bucketHours } from './analytics.js';
import { completedFasts } from './stats.js';
import { formatWeight } from './units.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const round1 = (x) => Math.round(x * 10) / 10;

/** Settings: weeklyReport (on/off), weeklyReportTime "HH:MM" on Sundays. */
export const REPORT_DEFAULT_TIME = '18:00';

/** The Sunday report time for the week (Mon-Sun) that contains `ts`. */
export function reportTimeFor(ts, time = REPORT_DEFAULT_TIME) {
  const r = periodRange('week', 0, ts);
  const [hh, mm] = (time || REPORT_DEFAULT_TIME).split(':').map(Number);
  const d = new Date(r.end - 12 * HOUR); // Sunday noon
  d.setHours(hh || 0, mm || 0, 0, 0);
  return d.getTime();
}

/**
 * The week report for the Mon-Sun week containing `ts`:
 * { title, body, stats: { fasts, hours, avgHours, goalHit, weightKg, waterMet, waterDays } }.
 */
export function weeklyReport({ fasts = [], weights = [], water = [] }, settings = {}, ts = Date.now()) {
  const r = periodRange('week', 0, ts);
  const end = Math.min(r.end, Math.max(ts, r.start + DAY));
  const s = summary(fasts, r, end);
  const hit = Math.round(s.goalRate * s.count);
  const w = weightChange(weights, r);
  const wd = waterDays(water, r, settings.waterGoalMl || 2500, r.end - 1);
  const parts = [];
  if (s.count) parts.push(`${plural(s.count, 'fast')}, ${Math.round(s.totalHours)}h in total, goal reached ${hit} of ${s.count}.`);
  else parts.push('No fasts finished this week.');
  if (w != null && Math.abs(w) >= 0.05) parts.push(`Weight ${formatWeight(w, settings.weightUnit || 'kg', { signed: true })}.`);
  if (wd.logged) parts.push(`Water goal met on ${wd.met} of 7 days.`);
  return {
    title: s.count ? 'Your week in Funga 📊' : 'Your week in Funga',
    body: parts.join(' '),
    stats: { fasts: s.count, hours: s.totalHours, avgHours: s.avgHours, goalHit: hit, weightKg: w, waterMet: wd.met, waterDays: wd.logged },
  };
}

/** Whether to offer Year in review on the Fast tab: the first two weeks of January, if last year has fasts. */
export function reviewYearToShow(fasts, now = Date.now()) {
  const d = new Date(now);
  if (d.getMonth() !== 0 || d.getDate() > 14) return null;
  const year = d.getFullYear() - 1;
  return completedFasts(fasts).some((f) => new Date(f.end).getFullYear() === year) ? year : null;
}

/**
 * Year in review for `year`: totals, records and highlights.
 * Returns null when nothing was logged that year.
 */
export function yearReview({ fasts = [], weights = [], water = [], meals = [], moods = [] }, settings = {}, year, now = Date.now()) {
  const r = periodRange('year', new Date(now).getFullYear() - year, now);
  const inYear = (ts) => ts >= r.start && ts < r.end;
  const done = completedFasts(fasts).filter((f) => inYear(f.end));
  const yearWeights = weights.filter((w) => inYear(w.at));
  if (!done.length && !yearWeights.length) return null;
  const s = summary(fasts, r, Math.min(now, r.end));
  const rec = records(done);
  const months = bucketHours(fasts, r, Math.min(now, r.end));
  const monthCounts = r.buckets.map((b) => done.filter((f) => f.end >= b.start && f.end < b.end).length);
  const bestMonthIdx = monthCounts.reduce((bi, c, i) => (c > monthCounts[bi] ? i : bi), 0);
  const wd = waterDays(water, r, settings.waterGoalMl || 2500, Math.min(now, r.end - 1));
  const daysFasted = new Set(done.map((f) => startOfDay(f.end))).size;
  return {
    year,
    fasts: s.count,
    hours: Math.round(s.totalHours),
    daysFasted,
    goalRate: s.goalRate,
    avgHours: round1(s.avgHours),
    longestHours: rec.longest ? round1(rec.longest.hours) : 0,
    bestStreak: rec.bestStreak,
    bestMonth: monthCounts[bestMonthIdx] ? { start: r.buckets[bestMonthIdx].start, count: monthCounts[bestMonthIdx] } : null,
    monthHours: months.map((m) => ({ start: m.start, label: m.label, value: m.value })),
    weightKg: weightChange(weights, r),
    weighIns: yearWeights.length,
    waterMet: wd.met,
    meals: meals.filter((m) => inYear(m.at)).length,
    checkIns: moods.filter((m) => inYear(m.at)).length,
  };
}

/**
 * The Sunday report that is due to go to TickTick at `now`, or null: the most recent Sunday
 * report time that has passed, unless that week was already sent (`sentKey`). Sent from the
 * phone the next time the app opens, so a closed app sends it later rather than never.
 */
export function dueWeekReport(now, settings = {}, sentKey = null) {
  if (settings.weeklyReport === false || settings.weeklyReportTickTick === false) return null;
  let at = reportTimeFor(now, settings.weeklyReportTime);
  if (at > now) at = reportTimeFor(now - 7 * DAY, settings.weeklyReportTime);
  const d = new Date(at);
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return key === sentKey ? null : { key, at };
}

/** The TickTick task for a week's report: title with the dates, the summary and a link back. */
export function weekReportTask(report, weekEnd) {
  const r = periodRange('week', 0, weekEnd);
  const f = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const st = report.stats ?? {};
  const lines = [report.body];
  if (st.fasts) lines.push('', `Average fast: ${round1(st.avgHours)}h`, `Goal reached: ${st.goalHit} of ${st.fasts}`);
  lines.push('', 'Open Funga > Analytics > Week for the charts.');
  return { title: `Funga week: ${f(r.start)} – ${f(r.end - 1)}`, content: lines.join('\n') };
}

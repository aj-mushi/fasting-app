// Pure helpers for the reminder schedule kept on the server.

export const MINUTE = 60_000;
const MAX_JOBS = 100;

/** Keep only well-formed future jobs (up to 30 days ahead), trimmed to sane sizes. */
export function cleanJobs(jobs, now) {
  if (!Array.isArray(jobs)) return [];
  return jobs
    .filter((j) => Number.isFinite(j?.at) && j.at > now - MINUTE && j.at < now + 30 * 24 * 60 * MINUTE)
    .slice(0, MAX_JOBS)
    .map((j) => ({
      at: Math.round(j.at),
      title: String(j.title ?? 'Fasting').slice(0, 80),
      body: String(j.body ?? '').slice(0, 200),
      tag: String(j.tag ?? 'fast').slice(0, 40),
      url: typeof j.url === 'string' && j.url.startsWith('./') ? j.url.slice(0, 80) : './#/fast',
    }));
}

/**
 * Jobs to send on the cron run at `scheduledTime`: those whose time fell in the minute before it.
 * Using a fixed window (instead of marking jobs as sent) means a job is sent once even though
 * the cron never writes back, and KV's eventual consistency can't cause repeats.
 */
export function dueJobs(jobs, scheduledTime) {
  return (jobs ?? []).filter((j) => j.at <= scheduledTime && j.at > scheduledTime - MINUTE);
}

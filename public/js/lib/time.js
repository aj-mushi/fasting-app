// Pure time helpers. No DOM, no storage, so they can be unit tested in Node.

export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

const pad = (n) => String(n).padStart(2, '0');

/** 3723000 -> "01:02:03" (hours can exceed 24). */
export function formatClock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

/** 58_200_000 -> "16h 10m"; under an hour -> "42m". */
export function formatHM(ms) {
  const totalMin = Math.max(0, Math.floor(ms / MINUTE));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h ? `${h}h ${pad(m)}m` : `${m}m`;
}

/** A fast's goal for labels: 16 -> "16h", 13.68 (a Ramadan fast to iftar) -> "13h 40m". */
export function goalLabel(hours) {
  const n = Number(hours) || 0;
  return Number.isInteger(n) ? `${n}h` : formatHM(Math.round(n * 60) * MINUTE);
}

/** Local calendar day key, e.g. "2026-12-12". Used for grouping logs by day. */
export function dayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function startOfDay(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Value for <input type="datetime-local">, in local time. */
export function toLocalInput(ts) {
  const d = new Date(ts);
  return `${dayKey(ts)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Parse a datetime-local value back into a timestamp (local time). */
export function fromLocalInput(value) {
  if (!value) return NaN;
  const [date, time = '00:00'] = value.split('T');
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  return new Date(y, mo - 1, d, h, mi).getTime();
}

export function formatTime(ts) {
  return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function formatDate(ts) {
  return new Date(ts).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

/** "Tue 15 Dec": weekday, day and month, for the Started and Goal cards. */
export function formatDay(ts) {
  return new Date(ts).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
}

/** "Today 8:00 PM", "Yesterday 7:30 AM", or "Tue, Dec 8, 9:00 PM". */
export function formatWhen(ts, now = Date.now()) {
  const diffDays = Math.round((startOfDay(now) - startOfDay(ts)) / DAY);
  if (diffDays === 0) return `Today ${formatTime(ts)}`;
  if (diffDays === 1) return `Yesterday ${formatTime(ts)}`;
  if (diffDays === -1) return `Tomorrow ${formatTime(ts)}`;
  return `${formatDate(ts)}, ${formatTime(ts)}`;
}

/** "Good morning", "Good afternoon" or "Good evening", by the hour of `ts`, plus ", Name" when a name is given, and a waving hand. */
export function greeting(ts = Date.now(), name = '') {
  const hour = new Date(ts).getHours();
  const part = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const first = String(name ?? '').trim().split(/\s+/)[0];
  return `${first ? `${part}, ${first}` : part} 👋`;
}

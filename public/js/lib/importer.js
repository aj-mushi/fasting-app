// Import fasting history from other apps (Zero, Fastic, BodyFast, Life, a spreadsheet...).
// Most of them export a CSV with a start and an end (or a start and a length). Column names
// differ, so they are matched by meaning, and dates are read in the common formats. Pure, tested.

import { HOUR } from './time.js';

/** Split CSV text into rows of cells. Handles quotes, commas or semicolons, and CRLF. */
export function parseCSV(text) {
  const src = String(text ?? '').replace(/^\uFEFF/, '');
  const first = src.split(/\r?\n/, 1)[0] ?? '';
  const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';'
    : (first.match(/\t/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? '\t' : ',';
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some(Boolean));
}

const norm = (s) => String(s).toLowerCase().replace(/[^a-z]/g, '');
const FIND = {
  start: ['start', 'starttime', 'started', 'startdate', 'startdatetime', 'faststart', 'begin', 'from', 'fromdate'],
  end: ['end', 'endtime', 'ended', 'enddate', 'enddatetime', 'fastend', 'stop', 'finish', 'to', 'todate'],
  hours: ['hours', 'duration', 'durationhours', 'length', 'fastlength', 'totalhours', 'elapsed', 'fasthours', 'actualhours'],
  goal: ['goal', 'goalhours', 'target', 'targethours', 'plannedhours', 'planned', 'fasttype', 'type', 'plan'],
  date: ['date', 'day'],
  startClock: ['starttimeofday', 'startclock'],
};

/** Which column holds what: { start, end, hours, goal, date } as column indexes (or -1). */
export function detectColumns(header) {
  const h = header.map(norm);
  const pick = (names) => { for (const n of names) { const i = h.indexOf(n); if (i >= 0) return i; } return -1; };
  const loose = (word) => h.findIndex((x) => x.includes(word));
  const cols = {
    start: pick(FIND.start), end: pick(FIND.end), hours: pick(FIND.hours), goal: pick(FIND.goal), date: pick(FIND.date),
  };
  if (cols.start < 0) cols.start = loose('start');
  if (cols.end < 0) cols.end = loose('end');
  if (cols.hours < 0) {
    cols.hours = h.findIndex((x, i) => i !== cols.goal && !/goal|target|plan/.test(x) && (x.includes('hour') || x.includes('duration')));
  }
  if (cols.goal >= 0 && [cols.start, cols.end, cols.hours].includes(cols.goal)) cols.goal = -1;
  return cols;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * A date and time as ms, or null. Reads ISO (2026-03-05T20:15, with or without zone), unix
 * seconds or ms, "03/05/2026 8:15 PM" (dayFirst picks 5 March over 3 May), "5 Mar 2026 20:15"
 * and "Mar 5, 2026 8:15 PM".
 */
export function parseWhen(text, { dayFirst = false } = {}) {
  const s = String(text ?? '').trim();
  if (!s) return null;
  if (/^\d{10}(\.\d+)?$/.test(s)) return Math.round(Number(s) * 1000);
  if (/^\d{13}$/.test(s)) return Number(s);
  const time = (rest) => {
    const m = /(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([ap]\.?m\.?)?/i.exec(rest ?? '');
    if (!m) return [0, 0, 0];
    let hh = Number(m[1]);
    const ap = m[4]?.toLowerCase()[0];
    if (ap === 'p' && hh < 12) hh += 12;
    if (ap === 'a' && hh === 12) hh = 0;
    return [hh, Number(m[2]), Number(m[3] ?? 0)];
  };
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](.*))?$/.exec(s);
  if (m) {
    if (m[4] && /(Z|[+-]\d{2}:?\d{2})$/.test(m[4])) { const t = Date.parse(s.replace(' ', 'T')); return Number.isNaN(t) ? null : t; }
    return new Date(+m[1], m[2] - 1, +m[3], ...time(m[4])).getTime();
  }
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:[ ,T]+(.*))?$/.exec(s);
  if (m) {
    let [a, b] = [Number(m[1]), Number(m[2])];
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const [day, month] = dayFirst ? [a, b] : [b, a];
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return new Date(y, month - 1, day, ...time(m[4])).getTime();
  }
  m = /^(\d{1,2})\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})(.*)$/i.exec(s);
  if (m && MONTHS.includes(m[2].toLowerCase())) return new Date(+m[3], MONTHS.indexOf(m[2].toLowerCase()), +m[1], ...time(m[4])).getTime();
  m = /^(?:[a-z]+,?\s+)?([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})(.*)$/i.exec(s);
  if (m && MONTHS.includes(m[1].toLowerCase())) return new Date(+m[3], MONTHS.indexOf(m[1].toLowerCase()), +m[2], ...time(m[4])).getTime();
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : t;
}

/** "16:30", "16h 30m", "16.5", "990 min" -> hours, or null. */
export function parseHours(text) {
  const s = String(text ?? '').trim().toLowerCase();
  if (!s) return null;
  let m = /^(\d+):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (m) return Number(m[1]) + Number(m[2]) / 60 + Number(m[3] ?? 0) / 3600;
  m = /^(\d+)\s*h(?:ours?|rs?)?\s*(?:(\d+)\s*m(?:in(?:utes?)?)?)?$/.exec(s);
  if (m) return Number(m[1]) + Number(m[2] ?? 0) / 60;
  m = /^(\d+(?:\.\d+)?)\s*(?:min|mins|minutes|m)$/.exec(s);
  if (m) return Number(m[1]) / 60;
  m = /(\d+(?:[.,]\d+)?)/.exec(s); // "16", "16.5", "16:8 (16h)", "Circadian 13"
  return m ? Number(m[1].replace(',', '.')) : null;
}

/** dd/mm when any first number in the dates is over 12; mm/dd otherwise. */
function guessDayFirst(values) {
  let dayFirst = false;
  for (const v of values) {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/.exec(String(v).trim());
    if (m && Number(m[1]) > 12) dayFirst = true;
    if (m && Number(m[2]) > 12) return false;
  }
  return dayFirst;
}

/**
 * Fasts from a CSV export: { fasts: [{ start, end, goalHours }], skipped, columns, error? }.
 * Rows need a start plus an end or a length; fasts shorter than 1 hour or longer than 7 days
 * are skipped as likely mistakes. `defaultGoal` fills in when the file has no goal column.
 */
export function fastsFromCSV(text, { defaultGoal = 16 } = {}) {
  const rows = parseCSV(text);
  if (rows.length < 2) return { fasts: [], skipped: 0, error: 'The file has no rows.' };
  const [header, ...body] = rows;
  const cols = detectColumns(header);
  if (cols.start < 0 && cols.date < 0) return { fasts: [], skipped: body.length, columns: cols, error: 'Couldn’t find a start column.' };
  if (cols.end < 0 && cols.hours < 0) return { fasts: [], skipped: body.length, columns: cols, error: 'Couldn’t find an end or length column.' };
  const startCol = cols.start >= 0 ? cols.start : cols.date;
  const dayFirst = guessDayFirst(body.flatMap((r) => [r[startCol], r[cols.end]]).filter(Boolean));
  const fasts = [];
  let skipped = 0;
  for (const r of body) {
    let start = parseWhen(r[startCol], { dayFirst });
    // "Date" + "Start" as a time of day only
    if (start == null && cols.date >= 0 && cols.start >= 0 && /^\d{1,2}[:.]\d{2}/.test(r[cols.start] ?? '')) {
      start = parseWhen(`${r[cols.date]} ${r[cols.start]}`, { dayFirst });
    }
    let end = cols.end >= 0 ? parseWhen(r[cols.end], { dayFirst }) : null;
    if (end == null && cols.end >= 0 && start != null && /^\d{1,2}[:.]\d{2}/.test(r[cols.end] ?? '')) {
      // End is only a time: it's the next time that clock shows after the start.
      const t = parseWhen(`2000-01-01 ${r[cols.end]}`);
      const d = new Date(start); const e = new Date(t);
      d.setHours(e.getHours(), e.getMinutes(), 0, 0);
      end = d.getTime() <= start ? d.getTime() + 24 * HOUR : d.getTime();
    }
    if (end == null && cols.hours >= 0 && start != null) {
      const hrs = parseHours(r[cols.hours]);
      if (hrs != null) end = start + hrs * HOUR;
    }
    const len = start != null && end != null ? (end - start) / HOUR : NaN;
    if (!(len >= 1 && len <= 168)) { skipped++; continue; }
    const g = cols.goal >= 0 ? parseHours(r[cols.goal]) : null;
    fasts.push({ start, end, goalHours: g >= 8 && g <= 168 ? Math.round(g) : defaultGoal });
  }
  fasts.sort((a, b) => a.start - b.start);
  return { fasts, skipped, columns: cols };
}

/** Leave out fasts that start within 30 minutes of one you already have. */
export function withoutDuplicates(incoming, existing) {
  const starts = existing.map((f) => f.start).sort((a, b) => a - b);
  const near = (t) => starts.some((s) => Math.abs(s - t) < 30 * 60_000);
  const fresh = [];
  let dupes = 0;
  for (const f of incoming) {
    if (near(f.start)) dupes++;
    else { fresh.push(f); starts.push(f.start); }
  }
  return { fresh, dupes };
}

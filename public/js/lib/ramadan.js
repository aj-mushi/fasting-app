// Ramadan mode: suhoor and iftar times from the sun, the day of Ramadan, and the reminders.
// Pure, so it can be unit tested.
//
// settings.ramadan = {
//   on: true|false,
//   city: 'dar-es-salaam' | 'custom',  lat, lon (custom only)
//   method: 'mwl' | 'egypt' | 'umm' | 'isna' | 'karachi'   angle of the sun below the horizon at Fajr
//   imsakMin: 10      stop eating this many minutes before Fajr (0 = at Fajr)
//   fajrAdj, iftarAdj  minutes to add, to match a local mosque or calendar
//   suhoorRemindMin: 45   reminder this many minutes before suhoor ends (0 = off)
//   iftarRemind: true     reminder at iftar
//   start: 'YYYY-MM-DD' | null   first day of Ramadan where you are (null = the Umm al-Qura calendar)
//   days: 29 | 30
// }
//
// Times follow the usual astronomical method (as on praytimes.org): Fajr when the sun is a set angle
// below the horizon before sunrise, Maghrib (iftar) at sunset. Local calendars can differ by a few
// minutes, which is why there are adjustments.
import { DAY, HOUR, MINUTE, startOfDay, dayKey } from './time.js';

export const CITIES = [
  { id: 'dar-es-salaam', name: 'Dar es Salaam', lat: -6.7924, lon: 39.2083 },
  { id: 'zanzibar', name: 'Zanzibar City', lat: -6.1659, lon: 39.2026 },
  { id: 'dodoma', name: 'Dodoma', lat: -6.163, lon: 35.7516 },
  { id: 'arusha', name: 'Arusha', lat: -3.3869, lon: 36.683 },
  { id: 'mwanza', name: 'Mwanza', lat: -2.5164, lon: 32.9175 },
  { id: 'tanga', name: 'Tanga', lat: -5.0689, lon: 39.0988 },
  { id: 'morogoro', name: 'Morogoro', lat: -6.8278, lon: 37.6591 },
  { id: 'mbeya', name: 'Mbeya', lat: -8.9094, lon: 33.4608 },
  { id: 'moshi', name: 'Moshi', lat: -3.3348, lon: 37.3404 },
  { id: 'mtwara', name: 'Mtwara', lat: -10.2736, lon: 40.1828 },
  { id: 'kigoma', name: 'Kigoma', lat: -4.8769, lon: 29.6266 },
  { id: 'nairobi', name: 'Nairobi', lat: -1.2921, lon: 36.8219 },
  { id: 'mombasa', name: 'Mombasa', lat: -4.0435, lon: 39.6682 },
  { id: 'kampala', name: 'Kampala', lat: 0.3476, lon: 32.5825 },
  { id: 'kigali', name: 'Kigali', lat: -1.9441, lon: 30.0619 },
  { id: 'addis-ababa', name: 'Addis Ababa', lat: 9.032, lon: 38.7469 },
  { id: 'mogadishu', name: 'Mogadishu', lat: 2.0469, lon: 45.3182 },
  { id: 'cairo', name: 'Cairo', lat: 30.0444, lon: 31.2357 },
  { id: 'lagos', name: 'Lagos', lat: 6.5244, lon: 3.3792 },
  { id: 'johannesburg', name: 'Johannesburg', lat: -26.2041, lon: 28.0473 },
  { id: 'dubai', name: 'Dubai', lat: 25.2048, lon: 55.2708 },
  { id: 'mecca', name: 'Mecca', lat: 21.3891, lon: 39.8579 },
  { id: 'istanbul', name: 'Istanbul', lat: 41.0082, lon: 28.9784 },
  { id: 'karachi', name: 'Karachi', lat: 24.8607, lon: 67.0011 },
  { id: 'jakarta', name: 'Jakarta', lat: -6.2088, lon: 106.8456 },
  { id: 'london', name: 'London', lat: 51.5072, lon: -0.1276 },
  { id: 'new-york', name: 'New York', lat: 40.7128, lon: -74.006 },
];

/** Fajr angle below the horizon, by calculation method. */
export const METHODS = {
  mwl: { name: 'Muslim World League (18°)', fajr: 18 },
  egypt: { name: 'Egyptian authority (19.5°)', fajr: 19.5 },
  umm: { name: 'Umm al-Qura, Makkah (18.5°)', fajr: 18.5 },
  karachi: { name: 'Karachi (18°)', fajr: 18 },
  isna: { name: 'North America, ISNA (15°)', fajr: 15 },
};

export const DEFAULTS = { on: false, city: 'dar-es-salaam', method: 'mwl', imsakMin: 10, fajrAdj: 0, iftarAdj: 0, suhoorRemindMin: 45, iftarRemind: true, start: null, days: 30 };

export const withDefaults = (r) => ({ ...DEFAULTS, ...(r ?? {}) });

/** { lat, lon, name } for the chosen city or custom coordinates; Dar es Salaam if unknown. */
export function place(r) {
  const s = withDefaults(r);
  if (s.city === 'custom' && Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.lon))) {
    return { lat: Number(s.lat), lon: Number(s.lon), name: 'My location' };
  }
  return CITIES.find((c) => c.id === s.city) ?? CITIES[0];
}

// ---------- The sun ----------

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
const fix = (a, b) => { const x = a - b * Math.floor(a / b); return x < 0 ? x + b : x; };

function julian(y, m, d) {
  if (m <= 2) { y -= 1; m += 12; }
  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
}

/** Declination and equation of time (hours) for a Julian date. */
function sun(jd) {
  const D = jd - 2451545.0;
  const g = fix(357.529 + 0.98560028 * D, 360);
  const q = fix(280.459 + 0.98564736 * D, 360);
  const L = fix(q + 1.915 * Math.sin(rad(g)) + 0.02 * Math.sin(rad(2 * g)), 360);
  const e = 23.439 - 0.00000036 * D;
  const RA = fix(deg(Math.atan2(Math.cos(rad(e)) * Math.sin(rad(L)), Math.cos(rad(L)))) / 15, 24);
  return { decl: deg(Math.asin(Math.sin(rad(e)) * Math.sin(rad(L)))), eqt: q / 15 - RA };
}

/**
 * UTC hour of the moment the sun is `angle` degrees below the horizon, before noon (`morning`)
 * or after. `guess` is an hour to evaluate the sun's position at. NaN where it never happens.
 */
function sunAngleHour(jd, lat, lon, angle, guess, morning) {
  const { decl, eqt } = sun(jd + guess / 24);
  const noon = fix(12 - eqt, 24);
  const cos = (-Math.sin(rad(angle)) - Math.sin(rad(decl)) * Math.sin(rad(lat))) / (Math.cos(rad(decl)) * Math.cos(rad(lat)));
  if (cos < -1 || cos > 1) return NaN; // far north in summer: the sun doesn't go that low
  const t = deg(Math.acos(cos)) / 15;
  return (morning ? noon - t : noon + t) - lon / 15;
}

/**
 * Fajr and sunset (Maghrib) for the local day containing `dayTs`, as ms timestamps.
 * Two passes, each starting from the last answer, as praytimes.org does.
 */
export function sunTimes(dayTs, { lat, lon }, fajrAngle = 18) {
  const d = new Date(startOfDay(dayTs) + 12 * HOUR);
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
  const jd = julian(y, m, day) - lon / (15 * 24);
  let fajr = 5 - lon / 15, sunset = 18 - lon / 15;
  for (let i = 0; i < 2; i++) {
    fajr = sunAngleHour(jd, lat, lon, fajrAngle, fajr + lon / 15, true);
    sunset = sunAngleHour(jd, lat, lon, 0.833, sunset + lon / 15, false);
  }
  // Hours are UTC on that calendar date. Places far east or west of the phone's time zone can
  // land on the neighbouring local day; that is fine for the times we show.
  const utc0 = Date.UTC(y, m - 1, day);
  const at = (h) => (Number.isFinite(h) ? Math.round((utc0 + h * HOUR) / MINUTE) * MINUTE : null);
  return { fajr: at(fajr), sunset: at(sunset) };
}

/** Suhoor ends (imsak), Fajr and iftar for the day containing `dayTs`, with the person's adjustments. */
export function dayTimes(dayTs, ramadan) {
  const r = withDefaults(ramadan);
  const angle = (METHODS[r.method] ?? METHODS.mwl).fajr;
  const { fajr, sunset } = sunTimes(dayTs, place(r), angle);
  if (fajr == null || sunset == null) return null;
  const fajrAt = fajr + (Number(r.fajrAdj) || 0) * MINUTE;
  return {
    day: dayKey(dayTs),
    imsak: fajrAt - (Number(r.imsakMin) || 0) * MINUTE,
    fajr: fajrAt,
    iftar: sunset + (Number(r.iftarAdj) || 0) * MINUTE,
  };
}

// ---------- The calendar ----------

/** { year, month, day } in the Islamic (Umm al-Qura) calendar, or null where the browser lacks it. */
export function hijri(ts) {
  try {
    const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric' })
      .formatToParts(new Date(ts));
    const get = (t) => Number(parts.find((p) => p.type === t)?.value);
    const out = { year: get('year'), month: get('month'), day: get('day') };
    return Number.isFinite(out.month) && Number.isFinite(out.day) ? out : null;
  } catch {
    return null;
  }
}

const noonOf = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12).getTime(); };

/**
 * The first day of the Ramadan that is running now or comes next (noon, local), from the
 * person's own start date if they set one for this year, else from the Umm al-Qura calendar.
 */
export function ramadanStart(now, ramadan) {
  const r = withDefaults(ramadan);
  if (r.start && /^\d{4}-\d{2}-\d{2}$/.test(r.start)) {
    const s = noonOf(r.start);
    // A start date from last year no longer applies.
    if (s + (r.days + 2) * DAY >= now && s - 330 * DAY <= now) return s;
  }
  const today = startOfDay(now) + 12 * HOUR;
  for (let i = -31; i <= 360; i++) {
    const t = today + i * DAY;
    const h = hijri(t);
    if (h?.month === 9 && h.day === 1 && t + 30 * DAY > now) return t;
  }
  return null;
}

/**
 * Where `now` sits: { day: 1..30, start, end } during Ramadan, { daysUntil, start } before it
 * (within `lookAhead` days), or null.
 */
export function ramadanStatus(now, ramadan, lookAhead = 14) {
  const r = withDefaults(ramadan);
  const start = ramadanStart(now, r);
  if (start == null) return null;
  const days = Number(r.days) === 29 ? 29 : 30;
  const day = Math.floor((startOfDay(now) - startOfDay(start)) / DAY + 0.5) + 1;
  if (day >= 1 && day <= days) return { day, days, start, end: startOfDay(start) + days * DAY };
  if (day < 1 && 1 - day <= lookAhead) return { daysUntil: 1 - day, days, start };
  return null;
}

/** The 29 or 30 days of this Ramadan with their times, for the timetable. */
export function timetable(now, ramadan) {
  const st = ramadanStatus(now, ramadan, 60);
  if (!st) return [];
  return Array.from({ length: st.days }, (_, i) => ({ n: i + 1, ...dayTimes(st.start + i * DAY, ramadan) }));
}

/** True when `at` falls between suhoor ending and iftar on a day of Ramadan (mode on). */
export function inFastingHours(at, ramadan) {
  const r = withDefaults(ramadan);
  if (!r.on) return false;
  const st = ramadanStatus(at, r, 0);
  if (!st?.day) return false;
  const t = dayTimes(at, r);
  return Boolean(t && at >= t.imsak && at < t.iftar);
}

/**
 * Today's fast as the timer should hold it: from when suhoor ended (or now, if later) to iftar.
 * { start, goalHours, iftar } or null outside Ramadan or after iftar.
 */
export function todaysFast(now, ramadan) {
  const r = withDefaults(ramadan);
  const st = ramadanStatus(now, r, 0);
  if (!st?.day) return null;
  const t = dayTimes(now, r);
  if (!t || now >= t.iftar) return null;
  const start = Math.min(now, Math.max(t.imsak, now - 20 * HOUR));
  const goalHours = Math.round(((t.iftar - start) / HOUR) * 100) / 100;
  return { start, goalHours, iftar: t.iftar, imsak: t.imsak };
}

/** Suhoor and iftar reminders for the next `daysAhead` days of Ramadan: [{ at, title, body, tag, url }]. */
export function ramadanReminders(now, ramadan, daysAhead = 3) {
  const r = withDefaults(ramadan);
  if (!r.on) return [];
  const jobs = [];
  const fmt = (ts) => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  for (let i = 0; i <= daysAhead; i++) {
    const dayTs = startOfDay(now) + i * DAY + 12 * HOUR;
    const st = ramadanStatus(dayTs, r, 0);
    if (!st?.day) continue;
    const t = dayTimes(dayTs, r);
    if (!t) continue;
    const before = Number(r.suhoorRemindMin) || 0;
    if (before > 0 && t.imsak - before * MINUTE > now) {
      jobs.push({
        at: t.imsak - before * MINUTE,
        title: `Suhoor · Ramadan day ${st.day} 🌙`,
        body: `Suhoor ends at ${fmt(t.imsak)}. Eat something slow, like oats, eggs or beans, and drink two glasses of water.`,
        tag: 'ramadan-suhoor',
        url: './#/fast',
      });
    }
    if (r.iftarRemind !== false && t.iftar > now) {
      jobs.push({
        at: t.iftar,
        title: 'Iftar time 🌅',
        body: `Day ${st.day} done. Break your fast gently: water and dates first, then your meal.`,
        tag: 'ramadan-iftar',
        url: './#/fast',
      });
    }
  }
  return jobs;
}

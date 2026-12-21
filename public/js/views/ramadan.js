// Ramadan mode on screen: the card on the Today tab, the timetable sheet, and the settings card
// (You > Personal > Ramadan). The sums are in lib/ramadan.js.
import * as db from '../db.js';
import { h, sheet } from '../ui.js';
import { formatTime, formatHM, formatDay, startOfDay } from '../lib/time.js';
import {
  CITIES, METHODS, withDefaults, place, dayTimes, ramadanStatus, timetable, todaysFast, hijri,
} from '../lib/ramadan.js';

/** Today's fast for the main button, when Ramadan mode is on and it's a day of Ramadan before iftar. */
export function ramadanFast(settings, now = Date.now()) {
  const r = withDefaults(settings.ramadan);
  return r.on ? todaysFast(now, r) : null;
}

/**
 * The Today tab card: day N of 30 with suhoor and iftar times and a live countdown, or how many days
 * until Ramadan starts. Returns { el, tick } or null when there's nothing to show.
 */
export function ramadanCard(settings) {
  const r = withDefaults(settings.ramadan);
  const now = Date.now();
  if (!r.on) return offerCard(r, now);
  const st = ramadanStatus(now, r, 30);
  if (!st) return null;
  const where = place(r).name;
  const open = () => openTimetable(settings);

  if (!st.day) {
    const first = dayTimes(st.start, r);
    return {
      el: h('button', { class: 'ramadan-card soon', onclick: open },
        h('span', { class: 'rc-moon', 'aria-hidden': 'true' }, '🌙'),
        h('span', { class: 'grow' },
          h('strong', {}, st.daysUntil === 1 ? 'Ramadan starts tomorrow' : `Ramadan starts in ${st.daysUntil} days`),
          h('span', { class: 'muted small' }, first
            ? `${formatDay(st.start)} · first suhoor ends ${formatTime(first.imsak)}, iftar ${formatTime(first.iftar)} in ${where}`
            : formatDay(st.start))),
        h('span', { class: 'rc-link small' }, 'Timetable')),
      tick() {},
    };
  }

  const t = dayTimes(now, r);
  const countdown = h('span', { class: 'rc-count' });
  const suhoorEl = h('strong', {}, t ? formatTime(t.imsak) : '–');
  const iftarEl = h('strong', {}, t ? formatTime(t.iftar) : '–');
  const el = h('section', { class: 'ramadan-card' },
    h('div', { class: 'rc-head' },
      h('span', { class: 'rc-moon', 'aria-hidden': 'true' }, '🌙'),
      h('span', { class: 'grow' }, h('strong', {}, `Ramadan · day ${st.day} of ${st.days}`), h('span', { class: 'muted small' }, where)),
      h('button', { class: 'rc-link small', onclick: open }, 'Timetable')),
    h('div', { class: 'rc-times' },
      h('div', { class: 'rc-time' }, h('span', { class: 'muted tiny' }, 'Suhoor ends'), suhoorEl),
      h('div', { class: 'rc-time' }, h('span', { class: 'muted tiny' }, 'Iftar'), iftarEl)),
    countdown);

  function tick() {
    const at = Date.now();
    const today = dayTimes(at, r);
    if (!today) { countdown.textContent = ''; return; }
    if (at < today.imsak) countdown.textContent = `Suhoor ends in ${formatHM(today.imsak - at)}`;
    else if (at < today.iftar) countdown.textContent = `Iftar in ${formatHM(today.iftar - at)}`;
    else {
      const tomorrow = dayTimes(startOfDay(at) + 36 * 3600_000, r);
      const more = ramadanStatus(at + 24 * 3600_000, r, 0)?.day;
      countdown.textContent = more && tomorrow ? `Fast done 🌅 · tomorrow’s suhoor ends ${formatTime(tomorrow.imsak)}` : 'Fast done 🌅 · Eid Mubarak soon';
    }
  }
  return { el, tick };
}

const OFFER_KEY = 'ramadanOfferHidden';

/** Mode off: three weeks before and during Ramadan, a small card offers to turn it on (hidden once dismissed). */
function offerCard(r, now) {
  const st = ramadanStatus(now, r, 21);
  if (!st) return null;
  const year = String(new Date(st.start).getFullYear());
  try { if (localStorage.getItem(OFFER_KEY) === year) return null; } catch { /* private mode */ }
  const el = h('div', { class: 'ramadan-card offer' },
    h('span', { class: 'rc-moon', 'aria-hidden': 'true' }, '🌙'),
    h('a', { class: 'grow', href: '#/settings?section=ramadan' },
      h('strong', {}, st.day ? `Ramadan · day ${st.day}` : st.daysUntil === 1 ? 'Ramadan starts tomorrow' : `Ramadan starts in ${st.daysUntil} days`),
      h('span', { class: 'muted small' }, 'Turn on Ramadan mode for suhoor and iftar times and reminders')),
    h('button', { class: 'icon-btn', 'aria-label': 'Hide', onclick: () => { try { localStorage.setItem(OFFER_KEY, year); } catch { /* ignore */ } el.remove(); } }, '✕'));
  return { el, tick() {} };
}

/** Every day of this Ramadan with suhoor ending and iftar, today marked. */
export function openTimetable(settings) {
  const r = withDefaults(settings.ramadan);
  const rows = timetable(Date.now(), r);
  const today = startOfDay(Date.now());
  const dateFmt = new Intl.DateTimeFormat([], { weekday: 'short', day: 'numeric', month: 'short' });
  const body = rows.length
    ? h('div', { class: 'stack' },
      h('p', { class: 'muted small' }, `${place(r).name} · ${(METHODS[r.method] ?? METHODS.mwl).name}. Suhoor ends ${Number(r.imsakMin) || 0} minutes before Fajr. Check your local mosque, and adjust in You > Personalization > Ramadan.`),
      h('table', { class: 'rc-table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Day'), h('th', {}, 'Date'), h('th', {}, 'Suhoor ends'), h('th', {}, 'Iftar'))),
        h('tbody', {}, rows.map((d) => h('tr', { class: startOfDay(d.imsak ?? 0) === today ? 'on' : '' },
          h('td', {}, String(d.n)),
          h('td', {}, d.imsak ? dateFmt.format(new Date(d.imsak)) : '–'),
          h('td', {}, d.imsak ? formatTime(d.imsak) : '–'),
          h('td', {}, d.iftar ? formatTime(d.iftar) : '–'))))))
    : h('p', { class: 'muted' }, 'Ramadan isn’t coming up in the next two months.');
  sheet('Ramadan timetable', body, [{ label: 'Done', kind: 'primary' }]);
}

/** You > Personal > Ramadan. */
export function ramadanSettingsCard(settings) {
  const r = withDefaults(settings.ramadan);
  const save = (patch) => db.setSetting('ramadan', { ...r, ...patch });
  const row = (label, control) => h('div', { class: 'setting-row' }, h('span', {}, label), control);
  const sw = (on, onToggle, label) => h('button', { class: `switch ${on ? 'on' : ''}`, role: 'switch', 'aria-checked': String(on), 'aria-label': label, onclick: onToggle }, h('span', {}));
  const select = (label, value, options, onPick) => h('select', { 'aria-label': label, onchange: (e) => onPick(e.target.value) },
    options.map(([v, text]) => h('option', { value: String(v), selected: String(v) === String(value) }, text)));

  const card = h('div', { class: 'card settings' },
    row('Ramadan mode', sw(r.on, () => save({ on: !r.on }), 'Ramadan mode')));
  if (!r.on) {
    card.append(h('div', { class: 'stack pad' }, h('p', { class: 'muted small' },
      'Suhoor and iftar times for your city, a reminder before suhoor ends and at iftar, and one tap to start a fast that ends at iftar. Water and meal nudges pause while you fast.')));
    return card;
  }

  const lat = h('input', { type: 'text', inputmode: 'decimal', value: r.lat ?? '', placeholder: '-6.79', 'aria-label': 'Latitude' });
  const lon = h('input', { type: 'text', inputmode: 'decimal', value: r.lon ?? '', placeholder: '39.21', 'aria-label': 'Longitude' });
  const saveCoords = () => {
    const a = Number(lat.value), b = Number(lon.value);
    if (lat.value !== '' && lon.value !== '' && Math.abs(a) <= 90 && Math.abs(b) <= 180) save({ lat: a, lon: b });
  };
  lat.addEventListener('change', saveCoords);
  lon.addEventListener('change', saveCoords);
  const here = h('button', { class: 'btn ghost', onclick: () => navigator.geolocation?.getCurrentPosition(
    (p) => save({ city: 'custom', lat: Math.round(p.coords.latitude * 1e4) / 1e4, lon: Math.round(p.coords.longitude * 1e4) / 1e4 }),
    () => {}, { timeout: 10_000, maximumAge: 3600_000 }) }, 'Use my location');

  const start = h('input', { type: 'date', value: r.start ?? '', 'aria-label': 'First day of Ramadan' });
  start.addEventListener('change', () => save({ start: start.value || null }));

  const minutes = (vals, unit = 'min') => vals.map((v) => [v, v === 0 ? 'Off' : `${v} ${unit}`]);
  const adj = [-10, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 10].map((v) => [v, v === 0 ? 'None' : `${v > 0 ? '+' : ''}${v} min`]);

  const t = dayTimes(Date.now(), r);
  const st = ramadanStatus(Date.now(), r, 60);
  const hj = hijri(Date.now());
  card.append(...[
    row('City', select('City', r.city, [...CITIES.map((c) => [c.id, c.name]), ['custom', 'Other (map coordinates)']], (v) => save({ city: v }))),
    r.city === 'custom' ? row('Latitude, longitude', h('div', { class: 'inline' }, lat, lon)) : null,
    r.city === 'custom' ? h('div', { class: 'stack pad' }, here) : null,
    row('Fajr method', select('Fajr method', r.method, Object.entries(METHODS).map(([k, m]) => [k, m.name]), (v) => save({ method: v }))),
    row('Stop eating before Fajr', select('Stop eating before Fajr', r.imsakMin, [[0, 'At Fajr'], ...[5, 10, 15, 20].map((v) => [v, `${v} min before`])], (v) => save({ imsakMin: Number(v) }))),
    row('Adjust Fajr', select('Adjust Fajr', r.fajrAdj, adj, (v) => save({ fajrAdj: Number(v) }))),
    row('Adjust iftar', select('Adjust iftar', r.iftarAdj, adj, (v) => save({ iftarAdj: Number(v) }))),
    row('Remind before suhoor ends', select('Remind before suhoor ends', r.suhoorRemindMin, minutes([0, 15, 30, 45, 60, 90]), (v) => save({ suhoorRemindMin: Number(v) }))),
    row('Remind at iftar', sw(r.iftarRemind !== false, () => save({ iftarRemind: r.iftarRemind === false }), 'Remind at iftar')),
    row('First day of Ramadan', h('div', { class: 'inline' }, start,
      r.start && h('button', { class: 'icon-btn', 'aria-label': 'Use the calendar date', onclick: () => save({ start: null }) }, '✕'))),
    row('Days', select('Days', r.days, [[29, '29 days'], [30, '30 days']], (v) => save({ days: Number(v) }))),
    h('div', { class: 'stack pad' },
      h('p', { class: 'muted small' },
        (t ? `Today in ${place(r).name}: suhoor ends ${formatTime(t.imsak)}, iftar ${formatTime(t.iftar)}. ` : 'Times can’t be worked out this far north at this time of year. ') +
        (st?.day ? `Day ${st.day} of ${st.days}.` : st ? `Ramadan starts ${formatDay(st.start)}${r.start ? '' : ' (Umm al-Qura calendar; set your local first day once the moon is sighted)'}.` : '') +
        (hj ? '' : ' This phone can’t show the Islamic calendar, so set the first day yourself.')),
      h('button', { class: 'btn ghost', onclick: () => openTimetable({ ramadan: r }) }, 'See the timetable'),
      h('p', { class: 'muted tiny' }, 'If you’re unwell, pregnant, breastfeeding, diabetic or on medication, speak to a doctor before fasting.')),
  ].filter(Boolean));
  return card;
}

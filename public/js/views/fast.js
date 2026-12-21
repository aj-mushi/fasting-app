import * as db from '../db.js';
import { h, ring, sheet, field, toast, confirmSheet, icon } from '../ui.js';
import { fastProgress, activeFast, completedFasts, fastStreak } from '../lib/stats.js';
import { formatClock, formatHM, formatWhen, formatTime, formatDay, toLocalInput, fromLocalInput, greeting, startOfDay, HOUR, goalLabel } from '../lib/time.js';
import { account } from '../sync.js';
import { iconSvg } from '../icons.js';
import { formatWater, waterPresets } from '../lib/units.js';
import { DOCTOR_NOTE } from '../lib/challenges.js';
import { personalLine } from '../lib/greetings.js';
import { checkIn } from './mood.js';
import { ideaCard } from './idea.js';
import { goalForToday, nextPlanned } from '../lib/schedule.js';
import { zoneBar } from '../lib/zones.js';
import { reviewYearToShow } from '../lib/review.js';
import { dayOverview } from '../lib/today.js';
import { activityData } from '../lib/activity.js';
import { ramadanCard, ramadanFast } from './ramadan.js';

export const PRESETS = [13, 16, 18, 20, 24, 36];
const PRESET_NAMES = {
  13: 'Gentle start', 16: '16:8, the most popular', 18: '18:6', 20: '20:4', 24: 'A full day', 36: 'Extended',
};
/** Fasts this long or longer get a short note before they start. */
const LONG_FAST_HOURS = 24;

/** Marks on the ring, with a plain note once you pass each. No health claims. */
const MILESTONES = [
  { hours: 12, note: '12 hours. You’re past the overnight stretch.' },
  { hours: 16, note: '16 hours. That’s the classic 16:8 mark.' },
  { hours: 18, note: '18 hours. Keep drinking water, and stop if you feel unwell.' },
];

export const title = 'Today';

/** The top of the Fast screen greets you by the time of day, with your name when you are signed in. */
export const heading = () => greeting(Date.now(), account()?.name);

/** The line under the greeting: a streak, a milestone, a water nudge, or something gentler on a low day. */
let lineData = null;
export const subheading = () => (lineData ? personalLine({ now: Date.now(), ...lineData }).text : '');

export async function render(root) {
  const [fasts, settings, weights, waterLog, moods, meals] = await Promise.all([
    db.all('fasts'), db.getSettings(), db.all('weights'), db.all('water'), db.all('moods'), db.all('meals')]);
  lineData = { fasts, weights, water: waterLog, moods, settings };
  askMood = settings.moodPrompt !== false;
  const current = activeFast(fasts);
  const done = completedFasts(fasts);
  const streak = fastStreak(fasts);
  // Ramadan mode: from suhoor ending until iftar, today's fast is the one to start.
  const rFast = !current && ramadanFast(settings);
  const ramadanStart = rFast && Date.now() >= rFast.imsak ? rFast : null;
  const goalHours = current ? current.goalHours : ramadanStart ? ramadanStart.goalHours : goalForToday(settings);

  const r = ring({ size: 300, stroke: 20, className: 'fast-ring' });
  const big = h('div', { class: 'ring-big' });
  const sub = h('div', { class: 'ring-sub' });
  const label = h('div', { class: 'ring-label' });

  // Started and Goal: when the fast began, and when it reaches the chosen preset.
  const startedTime = h('strong', {});
  const startedDay = h('span', { class: 'muted small' });
  const goalTime = h('strong', {});
  const goalDay = h('span', { class: 'muted small' });
  const times = h('div', { class: 'fast-times' },
    h('button', { class: 'time-card', onclick: () => (current ? editFast(current, { startOnly: true }) : startEarlier(goalHours)) },
      h('span', { class: 'time-label' }, 'Started'), startedTime, startedDay),
    h('button', { class: 'time-card goal', onclick: () => pickGoal(current, goalHours) },
      h('span', { class: 'time-label' }, `Goal · ${goalLabel(goalHours)}`, icon('chevron', 'tiny-ico')), goalTime, goalDay));

  const milestone = h('p', { class: 'milestone muted small center' });
  const zones = current && zoneStrip();
  let tick;

  if (current) {
    r.el.classList.add('fasting');
    tick = () => {
      const now = Date.now();
      const p = fastProgress(current, now);
      r.set(p.progress);
      r.over(p.goalMs ? p.elapsed / p.goalMs : 0);
      r.ticks(MILESTONES.map((m) => m.hours / current.goalHours), p.elapsed / p.goalMs);
      r.el.classList.toggle('reached', p.reached);
      // From twice the goal the ring starts a third lap, so the label says how many goals you've done.
      const goalsDone = p.goalMs ? Math.floor(p.elapsed / p.goalMs) : 0;
      label.textContent = !p.reached ? 'Fasting' : goalsDone >= 2 ? `Goal reached · ${goalsDone}×` : 'Goal reached';
      big.textContent = formatClock(p.elapsed);
      // 100 hours and up adds a third hour digit, so the clock steps down a size to stay inside the ring.
      big.classList.toggle('long', big.textContent.length > 8);
      sub.textContent = p.reached ? `+${formatHM(p.over)} past goal` : `${formatHM(p.remaining)} to go`;
      startedTime.textContent = formatTime(current.start);
      startedDay.textContent = formatDay(current.start);
      goalTime.textContent = formatTime(p.goalAt);
      goalDay.textContent = formatDay(p.goalAt);
      const passed = MILESTONES.filter((m) => m.hours < current.goalHours && p.elapsed >= m.hours * HOUR).pop();
      const next = MILESTONES.find((m) => m.hours < current.goalHours && p.elapsed < m.hours * HOUR);
      milestone.textContent = passed?.note ?? (next ? `Next mark: ${next.hours} hours, in ${formatHM(next.hours * HOUR - p.elapsed)}` : '');
      zones.update(p.elapsed, current.goalHours);
    };
  } else if (ramadanStart) {
    // A day of Ramadan, after suhoor and before the fast is started here: the ring already counts
    // from when suhoor ended, and the button below records it.
    const { imsak, iftar } = ramadanStart;
    r.el.classList.add('fasting');
    tick = () => {
      const now = Date.now();
      r.set(Math.min(1, (now - imsak) / (iftar - imsak)));
      r.ticks([]);
      label.textContent = 'Since suhoor ended';
      big.textContent = formatClock(Math.max(0, now - imsak));
      sub.textContent = now < iftar ? `${formatHM(iftar - now)} to iftar` : 'Iftar time';
      startedTime.textContent = formatTime(imsak);
      startedDay.textContent = 'Suhoor ended';
      goalTime.textContent = formatTime(iftar);
      goalDay.textContent = 'Iftar';
      milestone.textContent = '';
    };
  } else {
    const last = done[0];
    // Between fasts the ring is the eating window, in amber.
    const windowMs = Math.max(1, 24 - goalHours) * HOUR;
    r.el.classList.add('eating');
    tick = () => {
      const now = Date.now();
      const since = last ? now - last.end : 0;
      r.set(last ? since / windowMs : 0);
      r.ticks([]);
      label.textContent = last ? 'Eating window' : 'Ready when you are';
      big.textContent = last ? formatClock(since) : '00:00:00';
      sub.textContent = last
        ? (since < windowMs ? `Next fast around ${formatTime(last.end + windowMs)}` : 'Ready for your next fast')
        : `${goalLabel(goalHours)} goal`;
      startedTime.textContent = 'Now';
      startedDay.textContent = `${formatTime(now)} · ${formatDay(now)}`;
      goalTime.textContent = formatTime(now + goalHours * HOUR);
      goalDay.textContent = formatDay(now + goalHours * HOUR);
      milestone.textContent = '';
    };
  }

  // Keep the greeting right if the screen stays open past noon or 5 PM.
  const titleEl = document.getElementById('title');
  const subEl = document.getElementById('subtitle');
  const keepGreeting = () => {
    if (!root.isConnected) return;
    if (titleEl && titleEl.textContent !== heading()) titleEl.textContent = heading();
    const line = subheading();
    if (subEl && subEl.textContent !== line) subEl.textContent = line;
  };
  // Ramadan mode: day N with suhoor and iftar, and the main button starts a fast that ends at iftar.
  const ramadan = ramadanCard(settings);
  ramadan?.tick();
  tick();
  const timer = setInterval(() => { tick(); ramadan?.tick(); keepGreeting(); }, 1000);

  const water = current && quickWater(settings.waterUnit);

  // The main button always sits in the same place, just above the tab bar.
  const dock = h('div', { class: 'action-dock' },
    current
      ? h('button', { class: 'btn primary big end', onclick: () => endFast(current) }, 'End fast')
      : ramadanStart
        ? h('button', { class: 'btn primary big', onclick: () => { const f = ramadanFast(settings) ?? ramadanStart; startFast(f.start, f.goalHours); } }, `Start today’s fast · iftar ${formatTime(ramadanStart.iftar)}`)
        : h('button', { class: 'btn primary big', onclick: () => startFast(Date.now(), goalHours) }, `Start ${goalLabel(goalHours)} fast`),
    !current && !ramadanStart && h('button', { class: 'link small', onclick: () => startEarlier(goalHours) }, 'I started earlier'));

  root.append(...[
    h('section', { class: 'hero' },
      h('div', { class: 'ring-wrap' }, r.el, h('div', { class: 'ring-center' }, label, big, sub))),
    zones?.el,
    milestone,
    ramadan?.el,
    times,
    overviewCard({ water: waterLog, meals, moods, activity: activityData(settings).activity, settings }),
    !current && !ramadan && planLine(settings),
    yearLink(fasts),
    ideaCard({ settings, meals, current, lastEnd: done[0]?.end }),
    water,
    h('div', { class: 'stats-row' },
      stat('Streak', `${streak} day${streak === 1 ? '' : 's'}`),
      stat('Fasts', String(done.length)),
      stat('Longest', done.length ? formatHM(Math.max(...done.map((f) => f.end - f.start))) : '–')),
    recentFold(done),
    dock,
  ].filter(Boolean));
  root.classList.add('has-dock');

  return () => clearInterval(timer);
}

/** Your day at a glance: water, meals, mood and steps. Each tile opens where you log it. */
function overviewCard(data) {
  const o = dayOverview(data);
  const tile = (cls, href, ico, value, label, pct) => h('a', { class: `ov-tile ${cls}`, href },
    ico.startsWith('<') ? h('span', { class: 'ov-ico', html: ico }) : h('span', { class: 'ov-ico' }, ico),
    h('strong', {}, value), h('span', { class: 'muted tiny' }, label),
    pct == null ? null : h('span', { class: 'ov-bar' }, h('span', { style: `width:${Math.round(pct * 100)}%` })));
  return h('div', { class: 'card overview' },
    h('div', { class: 'ov-grid' },
      tile('water', '#/log?tab=water', iconSvg('water'), formatWater(o.water.ml, data.settings.waterUnit), 'Water', o.water.pct),
      tile('meals', '#/log?tab=food', iconSvg('food'), o.meals.count ? `${Math.round(o.meals.kcal).toLocaleString()}` : '0', o.meals.count ? `kcal · ${o.meals.count} meal${o.meals.count === 1 ? '' : 's'}` : 'Meals', null),
      tile('mood', '#/log?tab=mood', o.mood ? o.mood.emoji : iconSvg('mood'), o.mood ? o.mood.label : 'Log', 'Mood', null),
      tile('steps', '#/activity', iconSvg('steps'), o.steps ? o.steps.count.toLocaleString() : '–', 'Steps', o.steps?.pct ?? null)));
}

/** Recent fasts start folded so they don't fill the screen; tap the heading to open them. */
function recentFold(done) {
  const el = h('details', { class: 'fold recent-fold', open: recentOpen },
    h('summary', { class: 'fold-head' },
      h('span', { class: 'section-title' }, 'Recent fasts'),
      h('span', { class: 'fold-meta' }, done.length ? h('span', { class: 'muted small' }, String(Math.min(done.length, 20))) : null,
        h('span', { class: 'fold-ico', html: iconSvg('chevron') }))),
    done.length
      ? h('ul', { class: 'list' }, done.slice(0, 20).map(historyRow))
      : h('p', { class: 'empty' }, 'Finished fasts will show up here.'));
  el.addEventListener('toggle', () => { recentOpen = el.open; });
  return el;
}
let recentOpen = false;

/** Water is what people log most while fasting, so it gets two buttons right here. */
function quickWater(unit) {
  const add = async (ml) => {
    const rec = await db.put('water', { at: Date.now(), ml: Math.round(ml) });
    toast(`Added ${formatWater(ml, unit)}.`, { action: 'Undo', onAction: () => db.remove('water', rec.id) });
  };
  const [a, , c] = waterPresets(unit);
  return h('div', { class: 'quick-row' },
    h('span', { class: 'muted small' }, icon('water', 'water-ico'), 'Water'),
    h('button', { class: 'chip', onclick: () => add(a) }, `+${formatWater(a, unit)}`),
    h('button', { class: 'chip', onclick: () => add(c) }, `+${formatWater(c, unit)}`));
}

const stat = (k, v) => h('div', { class: 'stat' }, h('strong', {}, v), h('span', {}, k));

function historyRow(f) {
  const p = fastProgress(f);
  return h('li', { class: 'row', onclick: () => editFast(f) },
    h('span', { class: `dot ${p.reached ? 'ok' : 'miss'}` }),
    h('div', { class: 'grow' }, h('strong', {}, formatHM(p.elapsed)), h('div', { class: 'muted small' }, `${formatWhen(f.start)} · ${goalLabel(f.goalHours)} goal`)),
    h('span', { class: 'muted small' }, `${Math.round(p.progress * 100)}%`));
}

let askMood = true;

/** Fasting zones (#9): the same stages as the iPhone widgets, under the ring while you fast. */
function zoneStrip() {
  const bar = h('div', { class: 'zone-bar' });
  const labels = h('div', { class: 'zone-labels' });
  const now = h('strong', {});
  const next = h('span', { class: 'muted' });
  const el = h('section', { class: 'zone-card' },
    h('div', { class: 'zone-head' }, now, next), bar, labels,
    h('p', { class: 'muted tiny' }, 'Typical stages. Everyone is a little different.'));
  let built = 0;
  function update(elapsedMs, goalHours) {
    const z = zoneBar(elapsedMs, goalHours);
    if (built !== z.scale) { // rebuild when the bar's span changes (24h -> 36h)
      built = z.scale;
      bar.replaceChildren(...z.segments.map((s) => h('span', { class: `zseg z-${s.key}`, style: `left:${s.a * 100}%;width:calc(${(s.b - s.a) * 100}% - 3px)` }, h('i', {}))),
        h('span', { class: 'zgoal' }), h('span', { class: 'zdot' }));
      labels.replaceChildren(...z.segments.map((s) => h('span', { class: `zlab z-${s.key}`, style: `left:${s.a * 100}%` }, s.short)));
    }
    bar.querySelectorAll('.zseg').forEach((el, i) => { el.firstChild.style.width = `${z.segments[i].fill * 100}%`; });
    bar.querySelector('.zgoal').style.left = `${z.goalAt * 100}%`;
    bar.querySelector('.zdot').style.left = `${z.at * 100}%`;
    labels.querySelectorAll('.zlab').forEach((el, i) => el.classList.toggle('on', z.segments[i].key === z.current.key));
    now.textContent = z.current.name;
    next.textContent = z.next ? `${z.next.name} in ${formatHM(z.msToNext)}` : 'Deepest stage';
  }
  return { el, update };
}

/** In the first two weeks of January: a link to last year's Year in review. */
function yearLink(fasts) {
  const year = reviewYearToShow(fasts);
  if (!year) return null;
  return h('a', { class: 'year-link', href: `#/analytics?period=year&offset=${new Date().getFullYear() - year}` },
    h('span', { class: 'yl-emoji', 'aria-hidden': 'true' }, '🎉'),
    h('span', { class: 'grow' }, h('strong', {}, `Your ${year} in review`), h('span', { class: 'muted small' }, 'Fasts, records and your best month')),
    icon('forward', 'tiny-ico'));
}

/** "Next planned: 16h at 8:00 PM today" under the time cards, when a schedule or daily time is set. */
function planLine(settings) {
  const next = nextPlanned(settings);
  if (!next) return null;
  const today = startOfDay(next.start) === startOfDay(Date.now());
  const when = today ? `today at ${formatTime(next.start)}` : `${formatDay(next.start)} at ${formatTime(next.start)}`;
  return h('a', { class: 'plan-line', href: '#/settings?section=schedule' },
    icon('fast'), h('span', {}, `Next planned fast: ${next.hours}h, ${when}`), icon('forward', 'tiny-ico'));
}

async function startFast(start, goalHours) {
  const rec = await db.put('fasts', { start, end: null, goalHours, note: '' });
  toast(`Fast started. Goal: ${formatTime(start + goalHours * HOUR)}, ${formatDay(start + goalHours * HOUR)}.`);
  if (askMood) checkIn({ when: 'start', fastId: rec.id });
}

function startEarlier(goalHours) {
  const input = h('input', { type: 'datetime-local', value: toLocalInput(Date.now() - 60 * 60 * 1000), max: toLocalInput(Date.now()) });
  sheet('When did you start?', field('Start time', input), [
    { label: 'Cancel' },
    {
      label: 'Start fast', kind: 'primary',
      onClick: () => {
        const ts = fromLocalInput(input.value);
        if (!Number.isFinite(ts) || ts > Date.now()) { toast('Pick a time in the past.'); return false; }
        return startFast(ts, goalHours);
      },
    },
  ]);
}

async function endFast(f) {
  const ended = { ...f, end: Date.now() };
  await db.put('fasts', ended);
  const p = fastProgress(ended);
  toast(p.reached ? `Nice! ${formatHM(p.elapsed)} fasted.` : `Fast ended at ${formatHM(p.elapsed)}.`, {
    action: 'Undo', onAction: () => db.put('fasts', f),
  });
  if (askMood) checkIn({ when: 'end', fastId: f.id });
}

/**
 * One sheet for the goal, before or during a fast. Long presets show a short note
 * first, and the app never suggests going longer than what you picked.
 */
export function pickGoal(f, current) {
  let goal = current;
  const custom = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 168, value: String(goal) });
  const note = h('p', { class: 'safety-note small' }, icon('info', 'tiny-ico'), DOCTOR_NOTE);
  const ends = h('p', { class: 'muted small center' });
  const list = h('div', { class: 'presets' }, PRESETS.map((hrs) =>
    h('button', {
      type: 'button', class: 'preset', 'data-h': hrs,
      onclick: () => { custom.value = hrs; sync(); },
    }, h('strong', {}, `${hrs}h`), h('span', { class: 'muted small' }, PRESET_NAMES[hrs]),
    hrs >= LONG_FAST_HOURS ? h('span', { class: 'tag' }, 'Check with a doctor') : null)));
  function sync() {
    const g = Number(custom.value);
    note.hidden = !(g >= LONG_FAST_HOURS);
    const start = f ? f.start : Date.now();
    ends.textContent = g >= 1 && g <= 168 ? `Goal: ${formatTime(start + g * HOUR)}, ${formatDay(start + g * HOUR)}` : '';
    list.querySelectorAll('.preset').forEach((b) => b.classList.toggle('on', Number(b.dataset.h) === g));
  }
  custom.addEventListener('input', sync);
  sync();
  sheet('Fasting goal', h('div', { class: 'stack' }, list, note, field('Or set hours', custom), ends), [
    { label: 'Cancel' },
    {
      label: 'Save', kind: 'primary',
      onClick: () => {
        goal = Number(custom.value);
        if (!(goal >= 1 && goal <= 168)) { toast('Goal must be 1 to 168 hours.'); return false; }
        // With a weekly schedule, a goal picked here counts for today only.
        return f ? db.put('fasts', { ...f, goalHours: goal }) : db.setSettings({ fastGoalHours: goal, goalPickedOn: startOfDay(Date.now()) });
      },
    },
  ]);
}

function editFast(f, { startOnly = false } = {}) {
  const start = h('input', { type: 'datetime-local', value: toLocalInput(f.start) });
  const end = h('input', { type: 'datetime-local', value: f.end ? toLocalInput(f.end) : '' });
  const goal = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 168, value: String(f.goalHours) });
  const body = h('div', { class: 'stack' }, field('Start', start), !startOnly && f.end && field('End', end), !startOnly && field('Goal (hours)', goal));
  const actions = [
    {
      label: 'Delete', kind: 'danger',
      onClick: async () => {
        if (!(await confirmSheet('Delete this fast?', 'This cannot be undone.'))) return;
        await db.remove('fasts', f.id);
      },
    },
    {
      label: 'Save', kind: 'primary',
      onClick: () => {
        const s = fromLocalInput(start.value);
        const e = f.end ? fromLocalInput(end.value) : null;
        const g = Number(goal.value);
        if (!Number.isFinite(s) || s > Date.now()) { toast('Start must be in the past.'); return false; }
        if (e != null && !(e > s)) { toast('End must be after start.'); return false; }
        if (!(g >= 1 && g <= 168)) { toast('Goal must be 1 to 168 hours.'); return false; }
        return db.put('fasts', { ...f, start: s, end: e, goalHours: g });
      },
    },
  ];
  sheet(startOnly ? 'Edit start time' : 'Edit fast', body, actions);
}

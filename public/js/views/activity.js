import * as db from '../db.js';
import { h, svg, icon } from '../ui.js';
import { isNative, healthName } from '../native.js';
import { activityData, sample, METRICS, dayActivity, progress, workoutsOn, workoutLabel, formatMetric, targetStreak } from '../lib/activity.js';
import { DAY, formatHM, startOfDay, dayKey } from '../lib/time.js';

// Today's movement from Apple Health against your four daily targets (set on the You page),
// the week at a glance, and the day's workouts. Health only works in the iPhone app.
export const title = 'Activity';

const ICON = { steps: 'steps', distanceM: 'distance', activeKcal: 'flame', exerciseMin: 'exercise' };
const LABEL = { steps: 'Steps', distanceM: 'Distance', activeKcal: 'Active calories', exerciseMin: 'Exercise' };

// Which day is shown (0 = today), kept between visits like Analytics' period.
const state = { back: 0 };

export async function render(root) {
  const s = await db.getSettings();
  const now = Date.now();
  const draw = () => {
    const { activity: act, workouts, real, isSample } = activityData(s, now);
    root.replaceChildren(...build(s, act, workouts, now, real || isSample, draw, isSample).filter(Boolean));
  };
  draw();
}

function build(s, act, workouts, now, hasData, redraw, isSample) {
  const day = startOfDay(now) - state.back * DAY + DAY / 2; // noon of the chosen day
  const p = progress(dayActivity(act, day), s);
  const hit = p.filter((x) => x.hit).length;
  const go = (back) => { state.back = Math.max(0, back); redraw(); };
  const name = state.back === 0 ? 'Today' : state.back === 1 ? 'Yesterday'
    : new Date(day).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
  const streak = targetStreak(act, s, now);

  return [
    !hasData ? connectNote(redraw) : null,
    isSample ? h('div', { class: 'card act-connect' }, icon('info'),
      h('p', { class: 'small' }, 'Showing sample data. ',
        h('button', { class: 'link', onclick: () => { sample.on = false; redraw(); } }, 'Hide it'))) : null,
    h('div', { class: 'period-nav' },
      h('button', { class: 'icon-btn big-arrow', 'aria-label': 'Previous day', onclick: () => go(state.back + 1) }, '‹'),
      h('strong', {}, name),
      h('button', { class: 'icon-btn big-arrow', 'aria-label': 'Next day', disabled: state.back === 0, onclick: () => go(state.back - 1) }, '›')),

    h('div', { class: 'card act-hero' },
      h('div', { class: 'act-rings' },
        rings(p, 200, 13),
        h('div', { class: 'act-center' },
          h('strong', {}, `${hit} of 4`),
          h('span', { class: 'muted tiny' }, 'targets'))),
      streak > 1 ? h('p', { class: 'act-streak small' }, icon('trophy'), `${streak} days in a row with every target hit`) : null),

    h('div', { class: 'act-tiles' }, p.map(tile)),

    h('h3', { class: 'section-title' }, 'This week'),
    weekStrip(act, s, day, now, go),

    h('h3', { class: 'section-title' }, state.back === 0 ? 'Today’s workouts' : 'Workouts'),
    workoutList(workoutsOn(workouts, day)),

    h('div', { class: 'act-links' },
      h('a', { class: 'link', href: '#/settings?focus=targets' }, 'Edit targets'),
      h('a', { class: 'link', href: '#/analytics' }, 'See trends in Analytics')),
    hasData && !isSample ? h('p', { class: 'muted tiny center' }, syncLine(s)) : null,
  ];
}

/** Four rings, one inside the other: steps outside, exercise inside (like Apple's Activity rings). */
function rings(p, size, stroke, gap = 3) {
  const c = size / 2;
  return svg('svg', { class: 'act-ring-svg', viewBox: `0 0 ${size} ${size}`, width: size, height: size },
    p.map((m, i) => {
      const r = c - stroke / 2 - i * (stroke + gap);
      const len = 2 * Math.PI * r;
      const f = Math.min(1, m.fraction);
      return svg('g', { class: `metric-${m.key}` },
        svg('circle', { class: 'act-track', cx: c, cy: c, r, 'stroke-width': stroke }),
        f > 0 ? svg('circle', {
          class: 'act-bar', cx: c, cy: c, r, 'stroke-width': stroke,
          'stroke-dasharray': `${len * f} ${len}`, transform: `rotate(-90 ${c} ${c})`,
        }) : null);
    }));
}

function tile(m) {
  const pct = Math.round(m.fraction * 100);
  return h('div', { class: `act-tile metric-${m.key} ${m.hit ? 'hit' : ''}` },
    h('div', { class: 'act-tile-head' }, icon(ICON[m.key], 'act-ico'), h('span', { class: 'small' }, LABEL[m.key]),
      m.hit ? icon('check', 'act-check') : null),
    h('strong', {}, formatMetric(m.key, m.value), m.short ? h('small', {}, ` ${m.short}`) : null),
    h('span', { class: 'muted tiny' }, `of ${formatMetric(m.key, m.goal)}${m.short ? ` ${m.short}` : ' steps'} · ${pct}%`),
    h('div', { class: 'tgt-track' }, h('i', { style: `width:${Math.min(100, pct)}%` })));
}

/** Monday to Sunday of the shown day's week, each with small rings. Tap a day to open it. */
function weekStrip(act, s, day, now, go) {
  const monday = startOfDay(day) - ((new Date(day).getDay() + 6) % 7) * DAY + DAY / 2;
  const today = dayKey(now);
  const cells = Array.from({ length: 7 }, (_, i) => {
    const t = monday + i * DAY;
    const key = dayKey(t);
    const future = key > today;
    const p = progress(dayActivity(act, t), s);
    const back = Math.round((startOfDay(now) - startOfDay(t)) / DAY);
    return h('button', {
      class: `act-day ${key === dayKey(day) ? 'on' : ''} ${future ? 'future' : ''}`, disabled: future,
      'aria-label': new Date(t).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' }),
      onclick: () => go(back),
    },
    h('span', { class: 'tiny muted' }, new Date(t).toLocaleDateString([], { weekday: 'narrow' })),
    rings(future ? p.map((x) => ({ ...x, fraction: 0 })) : p, 40, 4, 1),
    h('span', { class: 'tiny' }, new Date(t).getDate()));
  });
  return h('div', { class: 'card act-week' }, cells);
}

function workoutList(list) {
  if (!list.length) return h('div', { class: 'card' }, h('p', { class: 'muted small' }, 'No workouts recorded on this day.'));
  const time = (ts) => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return h('ul', { class: 'list' }, list.map((w) => h('li', { class: 'row' },
    h('span', { class: 'workout-badge' }, icon(w.type === 'walk' || w.type === 'run' || w.type === 'hike' ? 'steps' : 'activity')),
    h('div', { class: 'grow' },
      h('span', {}, workoutLabel(w.type)),
      h('div', { class: 'muted tiny' }, `${time(w.start)} – ${time(w.end)}${w.source ? ` · ${w.source}` : ''}`)),
    h('div', { class: 'workout-nums' },
      h('strong', {}, formatHM((w.min || 0) * 60_000)),
      h('span', { class: 'muted tiny' }, [
        w.distanceM ? `${formatMetric('distanceM', w.distanceM)} km` : null,
        w.kcal ? `${Math.round(w.kcal).toLocaleString()} kcal` : null,
      ].filter(Boolean).join(' · '))))));
}

function connectNote(redraw) {
  return h('div', { class: 'card act-connect' },
    icon('info'),
    h('p', { class: 'small' }, isNative()
      ? `Connect ${healthName()} on the You page to see your steps, distance, active calories, exercise and workouts here.`
      : 'Your steps, distance, active calories, exercise and workouts come from Apple Health or Health Connect, so they show up in the Funga app once it is connected there. ',
    h('button', { class: 'link', onclick: () => { sample.on = true; redraw(); } }, 'Try it with sample data')));
}

function syncLine(s) {
  const at = s.healthLastSync?.at;
  if (!at) return `From ${healthName()}`;
  return `From ${healthName()} · updated ${new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

import * as db from '../db.js';
import { h, ring, sheet, field, toast, confirmSheet } from '../ui.js';
import { fastProgress, activeFast, completedFasts, fastStreak } from '../lib/stats.js';
import { formatClock, formatHM, formatWhen, toLocalInput, fromLocalInput } from '../lib/time.js';

export const PRESETS = [13, 16, 18, 20, 24, 36];

export const title = 'Fast';

export async function render(root) {
  const [fasts, settings] = await Promise.all([db.all('fasts'), db.getSettings()]);
  const current = activeFast(fasts);
  const done = completedFasts(fasts);
  const streak = fastStreak(fasts);

  const r = ring({ size: 260, stroke: 18 });
  const big = h('div', { class: 'ring-big' });
  const sub = h('div', { class: 'ring-sub' });
  const label = h('div', { class: 'ring-label' });
  const meta = h('div', { class: 'fast-meta' });

  let tick = () => {};
  const controls = h('div', { class: 'stack' });

  if (current) {
    tick = () => {
      const p = fastProgress(current);
      r.set(p.progress);
      r.el.classList.toggle('reached', p.reached);
      label.textContent = p.reached ? 'Goal reached' : 'Fasting';
      big.textContent = formatClock(p.elapsed);
      sub.textContent = p.reached ? `+${formatHM(p.over)} past goal` : `${formatHM(p.remaining)} to go`;
    };
    const p = fastProgress(current);
    meta.append(
      metaItem('Started', formatWhen(current.start), () => editFast(current, { startOnly: true })),
      metaItem(`${current.goalHours}h goal`, formatWhen(p.goalAt), () => pickGoal(current)),
    );
    controls.append(h('button', { class: 'btn primary big', onclick: () => endFast(current) }, 'End fast'));
  } else {
    const last = done[0];
    tick = () => {
      r.set(0);
      label.textContent = last ? 'Eating window' : 'Ready';
      big.textContent = last ? formatClock(Date.now() - last.end) : '00:00:00';
      sub.textContent = last ? 'since your last fast' : `${settings.fastGoalHours}h goal`;
    };
    let goal = settings.fastGoalHours;
    const chips = h('div', { class: 'chips' }, PRESETS.map((hrs) =>
      h('button', {
        class: `chip ${hrs === goal ? 'on' : ''}`,
        onclick: (e) => {
          goal = hrs;
          chips.querySelectorAll('.chip').forEach((c) => c.classList.remove('on'));
          e.currentTarget.classList.add('on');
          db.setSetting('fastGoalHours', hrs);
        },
      }, `${hrs}h`)));
    controls.append(
      chips,
      h('button', { class: 'btn primary big', onclick: () => startFast(Date.now(), goal) }, 'Start fast'),
      h('button', { class: 'btn ghost', onclick: () => startEarlier(goal) }, 'I started earlier…'),
    );
  }

  tick();
  const timer = setInterval(tick, 1000);

  root.append(
    h('section', { class: 'hero' },
      h('div', { class: 'ring-wrap' }, r.el, h('div', { class: 'ring-center' }, label, big, sub))),
    meta,
    controls,
    h('div', { class: 'stats-row' },
      stat('Streak', `${streak} day${streak === 1 ? '' : 's'}`),
      stat('Fasts', String(done.length)),
      stat('Longest', done.length ? formatHM(Math.max(...done.map((f) => f.end - f.start))) : '–')),
    h('h3', { class: 'section-title' }, 'Recent fasts'),
    done.length
      ? h('ul', { class: 'list' }, done.slice(0, 20).map(historyRow))
      : h('p', { class: 'empty' }, 'Finished fasts will show up here.'),
  );

  return () => clearInterval(timer);
}

const metaItem = (k, v, onclick) =>
  h('button', { class: 'meta-item', onclick }, h('span', { class: 'muted' }, k), h('strong', {}, v), h('span', { class: 'edit' }, 'Edit'));

const stat = (k, v) => h('div', { class: 'stat' }, h('strong', {}, v), h('span', {}, k));

function historyRow(f) {
  const p = fastProgress(f);
  return h('li', { class: 'row', onclick: () => editFast(f) },
    h('span', { class: `dot ${p.reached ? 'ok' : 'miss'}` }),
    h('div', { class: 'grow' }, h('strong', {}, formatHM(p.elapsed)), h('div', { class: 'muted small' }, `${formatWhen(f.start)} · ${f.goalHours}h goal`)),
    h('span', { class: 'muted small' }, `${Math.round(p.progress * 100)}%`));
}

async function startFast(start, goalHours) {
  await db.put('fasts', { start, end: null, goalHours, note: '' });
  toast(`Fast started. Goal: ${goalHours} hours.`);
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
}

function pickGoal(f) {
  let goal = f.goalHours;
  const custom = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 168, value: String(goal) });
  const chips = h('div', { class: 'chips' }, PRESETS.map((hrs) =>
    h('button', { type: 'button', class: `chip ${hrs === goal ? 'on' : ''}`, onclick: () => { custom.value = hrs; } }, `${hrs}h`)));
  sheet('Fasting goal', h('div', { class: 'stack' }, chips, field('Hours', custom)), [
    { label: 'Cancel' },
    {
      label: 'Save', kind: 'primary',
      onClick: () => {
        goal = Number(custom.value);
        if (!(goal >= 1 && goal <= 168)) { toast('Goal must be 1 to 168 hours.'); return false; }
        return db.put('fasts', { ...f, goalHours: goal });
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

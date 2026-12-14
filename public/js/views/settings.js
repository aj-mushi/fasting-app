import * as db from '../db.js';
import { h, toast, confirmSheet } from '../ui.js';
import * as server from '../server.js';
import { weightOut, weightIn, waterOut, waterIn } from '../lib/units.js';

export const title = 'Settings';

export async function render(root) {
  const s = await db.getSettings();
  const n = await db.counts();

  const seg = (key, options) =>
    h('div', { class: 'seg' }, options.map((o) =>
      h('button', { class: s[key] === o ? 'on' : '', onclick: () => db.setSetting(key, o) }, o)));

  const waterGoal = h('input', { type: 'number', inputmode: 'numeric', value: String(waterOut(s.waterGoalMl, s.waterUnit)) });
  waterGoal.addEventListener('change', () => {
    const v = Number(waterGoal.value);
    if (v > 0) db.setSetting('waterGoalMl', Math.round(waterIn(v, s.waterUnit)));
  });

  const goalWeight = h('input', {
    type: 'number', inputmode: 'decimal', step: '0.1', placeholder: 'Optional',
    value: s.goalWeightKg ? String(weightOut(s.goalWeightKg, s.weightUnit)) : '',
  });
  goalWeight.addEventListener('change', () => {
    const v = Number(goalWeight.value);
    db.setSetting('goalWeightKg', v > 0 ? weightIn(v, s.weightUnit) : null);
  });

  const calorieGoal = h('input', { type: 'number', inputmode: 'numeric', value: String(s.calorieGoalKcal) });
  calorieGoal.addEventListener('change', () => {
    const v = Math.round(Number(calorieGoal.value));
    if (v >= 500 && v <= 10000) db.setSetting('calorieGoalKcal', v);
    else { toast('Pick a goal between 500 and 10,000 kcal.'); calorieGoal.value = String(s.calorieGoalKcal); }
  });

  const fileInput = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: importBackup });

  root.append(
    h('div', { class: 'card settings' },
      row('Weight unit', seg('weightUnit', ['kg', 'lb'])),
      row(`Goal weight (${s.weightUnit})`, goalWeight),
      row('Water unit', seg('waterUnit', ['ml', 'oz'])),
      row(`Daily water goal (${s.waterUnit})`, waterGoal),
      row('Daily calorie goal (kcal)', calorieGoal)),
    h('h3', { class: 'section-title' }, 'Reminders'),
    await remindersCard(s),
    h('h3', { class: 'section-title' }, 'Server'),
    await serverCard(),
    h('h3', { class: 'section-title' }, 'Your data'),
    h('div', { class: 'card stack' },
      h('p', { class: 'muted small' },
        `Everything is stored on this phone only: ${plural(n.fasts, 'fast')}, ${plural(n.weights, 'weigh-in')}, ${plural(n.water, 'water log')}, ${plural(n.meals, 'meal')}. ` +
        'Save a backup now and then, because deleting the app from your home screen deletes its data.'),
      h('button', { class: 'btn', onclick: exportBackup }, 'Save backup file'),
      h('button', { class: 'btn ghost', onclick: () => fileInput.click() }, 'Restore from backup…'),
      fileInput),
    h('h3', { class: 'section-title' }, 'Coming next'),
    h('ul', { class: 'card soon' },
      h('li', {}, 'Weekly, monthly, quarterly and yearly dashboard'),
      h('li', {}, 'TickTick, automatic backup and a native iPhone app with a Lock Screen timer')),
    h('p', { class: 'muted tiny center' }, 'Fasting App · v0.2'),
  );
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const row = (label, control) => h('div', { class: 'setting-row' }, h('span', {}, label), control);

async function exportBackup() {
  const data = await db.exportAll();
  const name = `fasting-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([JSON.stringify(data, null, 2)], name, { type: 'application/json' });
  // On iPhone the share sheet lets you save to Files or send it somewhere.
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Fasting App backup' }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = h('a', { href: URL.createObjectURL(file), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

async function importBackup(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!(await confirmSheet('Restore backup?', 'This replaces all data on this phone with the backup.', 'Restore'))) return;
    await db.importAll(data);
    toast('Backup restored.');
  } catch (err) {
    toast(err.message || 'Could not read that file.');
  }
}

const toggle = (key, on) =>
  h('button', { class: `switch ${on ? 'on' : ''}`, role: 'switch', 'aria-checked': String(on), onclick: () => db.setSetting(key, !on) },
    h('span', {}));

async function remindersCard(s) {
  const card = h('div', { class: 'card settings' });
  const support = server.pushSupport();
  const busy = (btn, label, fn) => async () => {
    const old = btn.textContent;
    btn.disabled = true; btn.textContent = label;
    try { await fn(); } catch (err) { toast(err.message); } finally { btn.disabled = false; btn.textContent = old; }
  };

  if (!s.remindersOn) {
    const on = h('button', { class: 'btn primary' }, 'Turn on reminders');
    on.addEventListener('click', busy(on, 'Turning on…', async () => {
      const n = await server.enableReminders();
      toast(n ? `Reminders on. ${plural(n, 'reminder')} scheduled.` : 'Reminders on.');
    }));
    card.append(h('div', { class: 'stack pad' },
      h('p', { class: 'muted small' }, 'Get a notification when your fast reaches its goal, a heads-up before that, and a daily nudge to start your fast.'),
      !support.standalone && h('p', { class: 'warn small' }, 'On iPhone, notifications only work when the app is opened from its Home Screen icon (iOS 16.4 or newer).'),
      on));
    return card;
  }

  const before = h('select', { onchange: (e) => db.setSetting('remindBeforeMin', Number(e.target.value)) },
    [[0, 'Off'], [15, '15 min'], [30, '30 min'], [60, '1 hour'], [120, '2 hours']].map(([v, label]) =>
      h('option', { value: String(v), selected: v === Number(s.remindBeforeMin) }, label)));
  const daily = h('input', { type: 'time', value: s.dailyStartTime, 'aria-label': 'Daily start time' });
  daily.addEventListener('change', () => db.setSetting('dailyStartTime', daily.value));
  const test = h('button', { class: 'btn' }, 'Send a test notification');
  test.addEventListener('click', busy(test, 'Sending…', async () => {
    await server.syncReminders();
    await server.sendTestReminder();
    toast('Sent. It should arrive in a few seconds.');
  }));
  const sync = server.lastSync;

  card.append(
    row('When the fast reaches its goal', toggle('remindGoal', s.remindGoal)),
    row('Heads-up before the goal', before),
    row('Daily “start your fast” time', h('div', { class: 'inline' }, daily,
      s.dailyStartTime && h('button', { class: 'icon-btn', 'aria-label': 'Clear time', onclick: () => db.setSetting('dailyStartTime', '') }, '✕'))),
    h('div', { class: 'stack pad' },
      sync?.error ? h('p', { class: 'warn small' }, `Last update failed: ${sync.error}`) : null,
      test,
      h('button', { class: 'btn ghost', onclick: () => server.disableReminders().then(() => toast('Reminders off.')) }, 'Turn off reminders')),
  );
  return card;
}

async function serverCard() {
  const status = await server.serverStatus();
  const code = h('input', { type: 'password', autocomplete: 'off', placeholder: 'Access code', value: server.getToken() });
  const save = h('button', { class: 'btn' }, 'Connect');
  save.addEventListener('click', async () => {
    server.setToken(code.value);
    const st = await server.serverStatus({ refresh: true });
    toast(st.connected ? 'Connected.' : st.error);
    db.setSetting('serverCheckedAt', Date.now()); // re-render
  });
  const tick = (ok, label) => h('li', { class: ok ? 'ok' : 'off' }, `${ok ? '✓' : '–'} ${label}`);
  return h('div', { class: 'card stack' },
    h('p', { class: 'muted small' },
      'Photo estimates and reminders use the app’s own small server. Enter the access code you set when deploying it (docs/SERVER.md).'),
    h('div', { class: 'inline' }, code, save),
    status.connected
      ? h('ul', { class: 'checks' }, tick(true, 'Connected'), tick(status.ai, 'Food photo estimates'), tick(status.push, 'Reminder notifications'))
      : h('p', { class: 'muted small' }, status.error));
}

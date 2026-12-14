import * as db from '../db.js';
import { h, toast, confirmSheet } from '../ui.js';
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

  const fileInput = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: importBackup });

  root.append(
    h('div', { class: 'card settings' },
      row('Weight unit', seg('weightUnit', ['kg', 'lb'])),
      row(`Goal weight (${s.weightUnit})`, goalWeight),
      row('Water unit', seg('waterUnit', ['ml', 'oz'])),
      row(`Daily water goal (${s.waterUnit})`, waterGoal)),
    h('h3', { class: 'section-title' }, 'Your data'),
    h('div', { class: 'card stack' },
      h('p', { class: 'muted small' },
        `Everything is stored on this phone only: ${plural(n.fasts, 'fast')}, ${plural(n.weights, 'weigh-in')}, ${plural(n.water, 'water log')}. ` +
        'Save a backup now and then, because deleting the app from your home screen deletes its data.'),
      h('button', { class: 'btn', onclick: exportBackup }, 'Save backup file'),
      h('button', { class: 'btn ghost', onclick: () => fileInput.click() }, 'Restore from backup…'),
      fileInput),
    h('h3', { class: 'section-title' }, 'Coming next'),
    h('ul', { class: 'card soon' },
      h('li', {}, 'Reminders when a fast starts and ends'),
      h('li', {}, 'Calorie log with food-photo estimates'),
      h('li', {}, 'Weekly, monthly, quarterly and yearly dashboard')),
    h('p', { class: 'muted tiny center' }, 'Fasting App · v0.1'),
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

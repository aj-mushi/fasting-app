// Import fasting history from another app's CSV export (Zero, Fastic, BodyFast, a spreadsheet...).
import * as db from '../db.js';
import { h, sheet, toast } from '../ui.js';
import { fastsFromCSV, withoutDuplicates } from '../lib/importer.js';

const day = (ms) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** Opens the file picker, then a preview sheet; calls done() after an import. */
export function pickImportFile(done) {
  const input = h('input', { type: 'file', accept: '.csv,.txt,.tsv,text/csv,text/plain', hidden: '' });
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.remove();
    if (file) showPreview(file.name, await file.text(), done);
  });
  document.body.append(input);
  input.click();
}

export async function showPreview(name, text, done) {
  const s = await db.getSettings();
  const r = fastsFromCSV(text, { defaultGoal: s.fastGoalHours ?? 16 });
  if (r.error || !r.fasts.length) {
    sheet('Nothing to import', h('div', { class: 'stack' },
      h('p', {}, r.error ?? `No fasts found in ${name}.`),
      h('p', { class: 'muted small' }, 'Funga needs a CSV with a start time and either an end time or a length. Most fasting apps export one under Settings > Export data.')),
      [{ label: 'OK', kind: 'primary' }]);
    return;
  }
  const existing = await db.all('fasts');
  const { fresh, dupes } = withoutDuplicates(r.fasts, existing);
  const hours = fresh.reduce((t, f) => t + (f.end - f.start) / 3_600_000, 0);
  const first = r.fasts[0].start; const last = r.fasts[r.fasts.length - 1].start;
  const body = h('div', { class: 'stack import-preview' },
    h('p', { class: 'import-count' }, h('strong', {}, String(fresh.length)), fresh.length === 1 ? ' new fast' : ' new fasts'),
    h('p', { class: 'muted small' }, `From ${name}: ${day(first)} to ${day(last)}.`),
    h('ul', { class: 'import-facts small' },
      h('li', {}, `${Math.round(hours)} hours of fasting in total`),
      dupes ? h('li', {}, `${dupes} already in Funga, left out`) : null,
      r.skipped ? h('li', {}, `${r.skipped} row${r.skipped === 1 ? '' : 's'} skipped (no times, or shorter than 1 h)`) : null,
      h('li', {}, 'Fasts with no goal get your usual goal')));
  sheet('Import fasts', body, fresh.length ? [
    { label: 'Cancel' },
    {
      label: `Import ${fresh.length}`, kind: 'primary',
      onClick: async () => {
        await db.putMany('fasts', fresh.map((f) => ({ ...f, note: '', source: 'import' })));
        toast(`Imported ${fresh.length} ${fresh.length === 1 ? 'fast' : 'fasts'}`);
        done?.();
      },
    },
  ] : [{ label: 'OK', kind: 'primary' }]);
}

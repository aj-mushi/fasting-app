import * as db from '../db.js';
import { h, ring, sheet, field, toast } from '../ui.js';
import { lastNDays } from '../lib/stats.js';
import { formatWater, waterPresets, waterIn } from '../lib/units.js';
import { dayKey, formatTime } from '../lib/time.js';
import { viaHealth } from '../lib/health.js';

export const title = 'Water';

export async function render(root) {
  const [entries, settings] = await Promise.all([db.all('water'), db.getSettings()]);
  const unit = settings.waterUnit;
  const goal = settings.waterGoalMl;
  const today = dayKey(Date.now());
  const todays = entries.filter((e) => dayKey(e.at) === today).sort((a, b) => b.at - a.at);
  const total = todays.reduce((s, e) => s + e.ml, 0);

  const r = ring({ size: 220, stroke: 16, className: 'water' });
  r.set(total / goal);

  const add = async (ml) => {
    const rec = await db.put('water', { at: Date.now(), ml: Math.round(ml) });
    toast(`Added ${formatWater(ml, unit)}.`, { action: 'Undo', onAction: () => db.remove('water', rec.id) });
  };

  const week = lastNDays(entries, 'ml', 7);
  const maxDay = Math.max(goal, ...week.map((d) => d.total));

  root.append(
    h('section', { class: 'hero' },
      h('div', { class: 'ring-wrap' }, r.el,
        h('div', { class: 'ring-center' },
          h('div', { class: 'ring-label' }, 'Today'),
          h('div', { class: 'ring-big' }, formatWater(total, unit)),
          h('div', { class: 'ring-sub' }, total >= goal ? 'Goal reached' : `of ${formatWater(goal, unit)}`)))),
    h('div', { class: 'grid-4' }, waterPresets(unit).map((ml) =>
      h('button', { class: 'btn tile', onclick: () => add(ml) }, h('span', { class: 'plus' }, '+'), formatWater(ml, unit)))),
    h('button', { class: 'btn ghost', onclick: () => custom(unit, add) }, 'Custom amount…'),
    h('div', { class: 'card' },
      h('div', { class: 'chart-head' }, h('span', { class: 'muted small' }, 'Last 7 days')),
      h('div', { class: 'bars' }, week.map((d) =>
        h('div', { class: 'bar-col' },
          h('div', { class: 'bar-track' },
            h('div', { class: `bar ${d.total >= goal ? 'ok' : ''}`, style: `height:${(d.total / maxDay) * 100}%` })),
          h('span', { class: 'muted tiny' }, new Date(d.ts).toLocaleDateString([], { weekday: 'narrow' })))))),
    h('h3', { class: 'section-title' }, 'Today'),
    todays.length
      ? h('ul', { class: 'list' }, todays.map((e) =>
          h('li', { class: 'row' },
            h('div', { class: 'grow' }, h('strong', {}, formatWater(e.ml, unit)), h('div', { class: 'muted small' }, formatTime(e.at) + viaHealth(e))),
            h('button', { class: 'icon-btn', 'aria-label': 'Remove', onclick: () => db.remove('water', e.id) }, '✕'))))
      : h('p', { class: 'empty' }, 'Tap a glass above to log water.'),
  );
}

function custom(unit, add) {
  const input = h('input', { type: 'number', inputmode: 'decimal', min: 1, placeholder: unit === 'oz' ? '10' : '400' });
  sheet('Add water', field(`Amount (${unit})`, input), [
    { label: 'Cancel' },
    {
      label: 'Add', kind: 'primary',
      onClick: () => {
        const v = Number(input.value);
        if (!(v > 0)) { toast('Enter an amount.'); return false; }
        return add(waterIn(v, unit));
      },
    },
  ]);
  setTimeout(() => input.focus(), 50);
}

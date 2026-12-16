import * as db from '../db.js';
import { h, sheet, toast, confirmSheet } from '../ui.js';
import { MOODS, ENERGY, WHEN_LABELS, moodOf, energyOf, checkInRecord } from '../lib/mood.js';
import { formatWhen, dayKey, DAY } from '../lib/time.js';

// Mood and energy, the fourth part of the Log tab. Also the quick check-in sheet that opens
// when a fast starts or ends (js/views/fast.js), unless it is turned off on the You page.
export const title = 'Mood';

/** Two rows of five emoji: how you feel and how much energy you have. Returns { el, value() }. */
function picker(initial = {}) {
  const value = { mood: initial.mood ?? null, energy: initial.energy ?? null };
  const rowOf = (key, scale, question) => {
    const buttons = scale.map((o) => h('button', {
      type: 'button', class: `mood-btn ${value[key] === o.value ? 'on' : ''}`, 'aria-pressed': String(value[key] === o.value),
      'aria-label': `${question} ${o.label}`,
      onclick: () => {
        value[key] = value[key] === o.value ? null : o.value; // tap again to clear
        buttons.forEach((b, i) => { const on = scale[i].value === value[key]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
        hint.textContent = value[key] ? scale.find((s) => s.value === value[key]).label : ' ';
      },
    }, h('span', { class: 'mood-emoji' }, o.emoji)));
    const hint = h('span', { class: 'mood-hint muted small' }, value[key] ? scale.find((s) => s.value === value[key]).label : ' ');
    return h('div', { class: 'mood-row' },
      h('div', { class: 'mood-q' }, h('span', { class: 'small strong' }, question), hint),
      h('div', { class: 'mood-scale' }, buttons));
  };
  const el = h('div', { class: 'mood-picker' }, rowOf('mood', MOODS, 'Mood'), rowOf('energy', ENERGY, 'Energy'));
  return { el, value: () => ({ ...value }) };
}

async function save(v, extra) {
  if (v.mood == null && v.energy == null) { toast('Pick a mood or an energy level.'); return false; }
  await db.put('moods', checkInRecord({ ...v, ...extra }));
  toast('Check-in saved.');
  return true;
}

/**
 * The quick check-in sheet. `when` is 'start', 'end' or 'anytime'; `fastId` links it to a fast.
 * Skipping is always fine and saves nothing.
 */
export function checkIn({ when = 'anytime', fastId = null } = {}) {
  const p = picker();
  const ask = when === 'start' ? 'How do you feel as you start?' : when === 'end' ? 'How do you feel now it’s done?' : 'How are you feeling?';
  sheet(ask, h('div', { class: 'stack' }, p.el,
    h('p', { class: 'muted tiny center' }, 'Shows up in Analytics next to your fasting.')), [
    { label: 'Skip' },
    { label: 'Save', kind: 'primary', onClick: () => save(p.value(), { when, fastId }) },
  ]);
}

export async function render(root) {
  const moods = (await db.all('moods')).sort((a, b) => b.at - a.at);
  const p = picker();
  const recent = moods.filter((m) => m.at >= Date.now() - 14 * DAY);

  root.append(
    h('div', { class: 'card stack' },
      h('strong', {}, 'How are you feeling?'),
      p.el,
      h('button', { class: 'btn primary', onclick: () => save(p.value(), { when: 'anytime' }) }, 'Save check-in')),
    week(moods),
    h('h3', { class: 'section-title' }, 'Last 2 weeks'),
    recent.length
      ? h('ul', { class: 'list' }, recent.map(row))
      : h('p', { class: 'empty' }, 'Your check-ins will show up here. You’ll also be asked when you start or end a fast.'),
  );
}

/** Seven days of emoji: the day's newest mood on top, energy below. */
function week(moods) {
  const days = [];
  const now = Date.now();
  for (let i = 6; i >= 0; i--) {
    const t = now - i * DAY;
    const k = dayKey(t);
    const m = moods.find((x) => dayKey(x.at) === k);
    days.push(h('div', { class: 'mood-day' },
      h('span', { class: 'mood-emoji' }, moodOf(m?.mood)?.emoji ?? '·'),
      h('span', { class: 'mood-emoji small' }, energyOf(m?.energy)?.emoji ?? '·'),
      h('span', { class: 'muted tiny' }, new Date(t).toLocaleDateString([], { weekday: 'narrow' }))));
  }
  return h('div', { class: 'card' },
    h('div', { class: 'chart-head' }, h('span', { class: 'muted small' }, 'Last 7 days')),
    h('div', { class: 'mood-week' }, days));
}

function row(m) {
  const mood = moodOf(m.mood);
  const energy = energyOf(m.energy);
  const text = [mood && `${mood.label} mood`, energy && `${energy.label} energy`].filter(Boolean).join(' · ');
  return h('li', { class: 'row' },
    h('span', { class: 'mood-pair' }, mood?.emoji ?? '', energy?.emoji ?? ''),
    h('div', { class: 'grow' }, h('strong', {}, text), h('div', { class: 'muted small' }, `${formatWhen(m.at)} · ${WHEN_LABELS[m.when] ?? WHEN_LABELS.anytime}`)),
    h('button', {
      class: 'icon-btn', 'aria-label': 'Remove',
      onclick: async () => { if (await confirmSheet('Delete this check-in?', 'This cannot be undone.')) db.remove('moods', m.id); },
    }, '✕'));
}

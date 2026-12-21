import { WEEKDAYS, SHORT_DAYS, everyDay } from '../lib/schedule.js';
import * as db from '../db.js';
import { h, toast, confirmSheet, sheet, field, avatar } from '../ui.js';
import { initials } from '../lib/initials.js';
import { iconSvg } from '../icons.js';
import * as server from '../server.js';
import * as cloud from '../sync.js';
import * as ticktick from '../ticktick.js';
import * as health from '../health.js';
import * as native from '../native.js';
import { openDoctorExport } from './export.js';
import { pickImportFile } from './import.js';
import { weightOut, weightIn, waterOut, waterIn } from '../lib/units.js';
import { formatWhen } from '../lib/time.js';
import * as appLock from '../lock.js';
import { LOCK_AFTER } from '../lib/lock.js';
import { bodySection, nutritionSection } from './targets.js';
import { prefsSection } from './prefs.js';
import { healthNoticeBody } from '../onboarding.js';
import { ramadanSettingsCard } from './ramadan.js';

// The "You" page: account and cloud backup, then preferences, reminders, server and data.
export const title = 'You';

// Whole-number goals show thousands separators (2,000). A text field is used because number
// fields can't show them; it still brings up the number pad and ignores the commas when read.
const groupDigits = (n) => Math.round(Number(n)).toLocaleString('en-US');
const parseNumber = (text) => Number(String(text).replace(/[^\d.]/g, ''));
function numberInput(value) {
  const el = h('input', { type: 'text', inputmode: 'numeric', value: groupDigits(value) });
  el.addEventListener('focus', () => { el.value = String(parseNumber(el.value) || ''); });
  el.addEventListener('blur', () => { const v = parseNumber(el.value); if (v > 0) el.value = groupDigits(v); });
  return el;
}

export async function render(root) {
  const s = await db.getSettings();
  const n = await db.counts();

  const seg = (key, options) =>
    h('div', { class: 'seg' }, options.map((o) =>
      h('button', { class: s[key] === o ? 'on' : '', onclick: () => db.setSetting(key, o) }, o)));

  const waterGoal = numberInput(waterOut(s.waterGoalMl, s.waterUnit));
  waterGoal.addEventListener('change', () => {
    const v = parseNumber(waterGoal.value);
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


  // Daily activity targets for the Activity tab. Distance is entered in km and kept in metres.
  const target = (key, { min, max, label, toInput = (v) => v, fromInput = (v) => v, decimal = false }) => {
    const input = decimal
      ? h('input', { type: 'text', inputmode: 'decimal', value: String(toInput(s[key])) })
      : numberInput(toInput(s[key]));
    input.addEventListener('change', () => {
      const v = parseNumber(input.value);
      if (v >= min && v <= max) db.setSetting(key, Math.round(fromInput(v)));
      else {
        toast(`Pick a ${label} target between ${min.toLocaleString()} and ${max.toLocaleString()}.`);
        input.value = decimal ? String(toInput(s[key])) : groupDigits(toInput(s[key]));
      }
    });
    return input;
  };
  const targets = h('div', { class: 'card settings', id: 'activity-targets' },
    row('Steps a day', target('stepsGoal', { min: 500, max: 100000, label: 'steps' })),
    row('Distance a day (km)', target('distanceGoalM', { min: 0.5, max: 100, label: 'distance', decimal: true, toInput: (m) => Math.round(m / 100) / 10, fromInput: (km) => km * 1000 })),
    row('Active calories a day (kcal)', target('activeKcalGoal', { min: 50, max: 5000, label: 'calorie' })),
    row('Exercise a day (min)', target('exerciseGoalMin', { min: 5, max: 600, label: 'exercise' })));

  const fileInput = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: importBackup });

  const user = cloud.account();
  // The You page is a short menu; each group opens as its own page (#/settings?page=...).
  // Old links (?section=..., ?focus=targets) land on the page that now holds that part.
  const q = new URLSearchParams(location.hash.split('?')[1] ?? '');
  const jump = q.get('section') ?? (q.get('focus') === 'targets' ? 'targets' : null);
  const page = PAGES[q.get('page')] ? q.get('page') : (jump && SECTION_PAGE[jump]) || null;
  pageName = page;

  const parts = {
    account: async () => [await accountCard(user, s),
      h('h3', { class: 'section-title' }, 'Server'), await serverCard()],
    personal: async () => [
      ...(await bodySection(s)),
      ...nutritionSection(s),
      ...prefsSection(s),
      h('h3', { class: 'section-title' }, 'Units and goals'),
      h('div', { class: 'card settings' },
        row('Weight unit', seg('weightUnit', ['kg', 'lb'])),
        row(`Goal weight (${s.weightUnit})`, goalWeight),
        row('Water unit', seg('waterUnit', ['ml', 'oz'])),
        row(`Daily water goal (${s.waterUnit})`, waterGoal)),
      h('h3', { class: 'section-title', id: 'section-schedule' }, 'Fasting schedule'),
      h('p', { class: 'muted small section-note' }, 'Your usual fast for each day. The Today tab offers that day’s goal, and reminders tell you when to start.'),
      scheduleCard(s),
      h('h3', { class: 'section-title', id: 'section-ramadan' }, 'Ramadan'),
      ramadanSettingsCard(s),
      h('h3', { class: 'section-title', id: 'section-targets' }, 'Activity targets'),
      h('p', { class: 'muted small section-note' }, `What the Activity tab measures your day against. Numbers come from ${native.platform() === 'android' ? 'Health Connect in the Android app' : 'Apple Health in the iPhone app'}.`),
      targets],
    notifications: async () => [
      h('h3', { class: 'section-title', id: 'section-reminders' }, 'Reminders'),
      await remindersCard(s),
      h('h3', { class: 'section-title', id: 'section-nudges' }, 'Daily nudges'),
      h('p', { class: 'muted small section-note' }, 'Shown under the bell at the top, and sent as notifications when reminders are on. Water nudges come at 11 AM, 3 PM and 7 PM only when you’re behind. Each nudge goes away once you log. The Sunday report sums up your week.'),
      nudgesCard(s),
      h('h3', { class: 'section-title' }, 'Check-ins'),
      h('div', { class: 'card settings' },
        row('Ask how I feel when a fast starts or ends', toggle('moodPrompt', s.moodPrompt !== false)))],
    integrations: async () => [
      h('h3', { class: 'section-title' }, native.healthName()), await healthCard(s),
      h('h3', { class: 'section-title' }, native.platform() === 'android' ? 'App shortcuts' : 'Siri and Shortcuts'), siriCard(),
      h('h3', { class: 'section-title' }, 'TickTick'), await tickTickCard(user)],
    privacy: async () => [
      h('h3', { class: 'section-title' }, 'App lock'),
      await lockCard(),
      h('h3', { class: 'section-title' }, 'Your data'),
      h('div', { class: 'card stack' },
        h('p', { class: 'muted small' },
          `On this phone: ${plural(n.fasts, 'fast')}, ${plural(n.weights, 'weigh-in')}, ${plural(n.water, 'water log')}, ${plural(n.meals, 'meal')}, ${plural(n.moods, 'check-in')}. ` +
          (user
            ? 'It is also backed up to your account, so you can sign in on another phone to get it back.'
            : 'It is stored on this phone only. Sign in under Account for automatic backup, or save a backup file now and then, because deleting the app from your home screen deletes its data.')),
        h('button', { class: 'btn', onclick: openDoctorExport }, 'Export for your doctor'),
        h('button', { class: 'btn', onclick: exportBackup }, 'Save backup file'),
        h('button', { class: 'btn ghost', onclick: () => fileInput.click() }, 'Restore from backup…'),
        fileInput),
      h('h3', { class: 'section-title' }, 'Bring your history'),
      h('div', { class: 'card stack' },
        h('p', { class: 'muted small' }, 'Moving from Zero, Fastic, BodyFast or a spreadsheet? Export your fasts as a CSV file there, then pick it here. You see what was found before anything is added, and fasts you already have are left out.'),
        h('button', { class: 'btn', onclick: () => pickImportFile(() => location.reload()) }, 'Import from another app…')),
      h('h3', { class: 'section-title', id: 'section-delete' }, user ? 'Delete your account' : 'Erase your data'),
      h('div', { class: 'card stack' },
        h('p', { class: 'muted small' }, user
          ? 'Deletes your account and everything backed up to it, including your TickTick link, for good. You can also erase what’s on this phone at the same time.'
          : `Deletes everything Funga has stored on this phone, for good. Data in ${native.healthName()} and in backup files you saved is not touched.`),
        h('button', { class: 'btn danger', onclick: user ? deleteAccount : erasePhone }, user ? 'Delete account…' : 'Erase all data on this phone…')),
      legalLinks()],
    appearance: async () => [
      h('h3', { class: 'section-title' }, 'Theme'),
      h('div', { class: 'card' }, h('p', { class: 'muted small' },
        'Dark, Dim, Light or match your phone: tap the theme button at the top of any page, beside the bell.')),
      h('h3', { class: 'section-title' }, 'Accent colour'),
      h('p', { class: 'muted small section-note' }, 'Buttons, rings and highlights. Saved on this phone.'),
      accentPicker()],
    help: async () => [
      h('h3', { class: 'section-title' }, 'Questions'),
      h('div', { class: 'card faq' }, FAQ.map(([q, a]) => h('details', {}, h('summary', {}, q), h('p', { class: 'muted small' }, a)))),
      h('h3', { class: 'section-title', id: 'section-health' }, 'Health and safety'),
      h('div', { class: 'card' }, healthNoticeBody()),
      h('h3', { class: 'section-title' }, 'Feedback'),
      h('div', { class: 'card stack' },
        h('p', { class: 'muted small' }, 'Found a bug or have an idea? Share a note with the app version attached, to yourself, a chat or wherever you keep your to-do list.'),
        h('button', { class: 'btn', onclick: shareFeedback }, 'Share feedback')),
      h('h3', { class: 'section-title' }, 'Support and policies'),
      legalLinks()],
    about: async () => [
      h('div', { class: 'card stack about-card' },
        h('strong', {}, 'Funga'),
        h('p', { class: 'muted small' }, 'Version 0.5. Funga means “to fast” in Swahili. A personal fasting, food, water and weight tracker.'),
        h('p', { class: 'muted small' }, 'Your data stays on this phone unless you sign in for backup. Food photos are sent to an AI service only when you ask for an estimate.'),
        h('p', { class: 'muted small' }, 'Funga is not a medical device and doesn’t give medical advice.')),
      legalLinks()],
  };

  if (page) {
    root.append(h('a', { class: 'back-link', href: '#/settings' }, '‹ You'), ...(await parts[page]()));
  } else {
    root.append(...[
      // Signed in, your profile heads the page; signed out, sign-in lives under Account.
      user ? await accountCard(user, s) : null,
      h('nav', { class: 'card settings-menu' }, ORDER.map((k) => [k, PAGES[k]]).map(([k, p]) =>
        h('a', { class: 'menu-row', href: `#/settings?page=${k}` },
          h('span', { class: `menu-ico ${k}`, html: iconSvg(p.icon) }),
          h('span', { class: 'grow menu-text' }, h('strong', {}, p.title), h('small', { class: 'muted' }, k === 'account' && !user ? 'Sign in to back up and sync' : p.sub)),
          h('span', { class: 'menu-chev', 'aria-hidden': 'true', html: iconSvg('forward') })))),
      h('p', { class: 'muted tiny center' }, 'Funga · v0.5'),
    ].filter(Boolean));
  }
  // Scroll to the part a link asked for, then tidy the address.
  const anchor = jump && root.querySelector(`#section-${jump}`);
  if (anchor) requestAnimationFrame(() => anchor.scrollIntoView({ block: 'start' }));
  if (jump && page) history.replaceState(null, '', `#/settings?page=${page}`);
}

const PAGES = {
  account: { title: 'Account', sub: 'Profile, sign-in, backup and server', icon: 'user' },
  personal: { title: 'Personalization', sub: 'Body, nutrition, food, units, schedule, Ramadan and targets', icon: 'sliders' },
  notifications: { title: 'Notifications', sub: 'Reminders, nudges and check-ins', icon: 'bell' },
  integrations: { title: 'Integrations', sub: 'Health, shortcuts and TickTick', icon: 'link' },
  privacy: { title: 'Privacy & Data', sub: 'App lock, export, backup, delete account', icon: 'lock' },
  appearance: { title: 'Appearance', sub: 'Theme and accent colour', icon: 'palette' },
  help: { title: 'Help & Support', sub: 'Questions, health and safety, feedback', icon: 'help' },
  about: { title: 'About', sub: 'Version and how your data is used', icon: 'info' },
};
// Menu order follows the list the user picked: Account, Personalization, Appearance, Notifications,
// Integrations, Privacy & Data, Help & Support, About.
const ORDER = ['account', 'personal', 'appearance', 'notifications', 'integrations', 'privacy', 'help', 'about'];
const FAQ = [
  ['Why do the calories look rough?', 'Photo and voice estimates and the built-in food list are averages. Oil, sugar and portion size change them a lot, so edit an item if you know better.'],
  ['Can I search in Swahili?', 'Yes. Try wali maharage, chipsi kuku, kisamvu or urojo. Portions show the local serving too, like sahani 1 or kikombe 1.'],
  ['Do coffee, tea and electrolytes count as water?', 'No. Log them under Fasting extras on the Water page. They show with their own icon and never add to your water total.'],
  ['Where is my data kept?', 'On this phone. Sign in under Account to back it up and get it back on another phone. Save a backup file under Privacy & Data now and then if you don’t sign in.'],
  ['Why didn’t a reminder come?', 'On iPhone, web notifications only work when the app is opened from its Home Screen icon. In the iPhone app, check Notifications in the phone’s Settings.'],
  ['Can I bring my history from Zero or another app?', 'Yes. Export your fasts as a CSV file in that app, then go to Privacy & Data > Import from another app. Funga shows what it found first and skips fasts you already have.'],
  ['Can the Sunday report go to TickTick?', 'Yes. Connect TickTick under Integrations, then turn on Also add it to TickTick under Notifications. The task is added the next time Funga opens after your report time.'],
  ['How do I change the theme?', 'Tap the round button beside the bell at the top. Each tap moves to the next theme. Accent colours are under Appearance.'],
];

async function shareFeedback() {
  const text = `Funga feedback\n\nVersion 0.5 · ${navigator.userAgent}\n\nWhat happened or what would help:\n`;
  if (navigator.share) { try { await navigator.share({ title: 'Funga feedback', text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(text); toast('Copied. Paste it wherever you keep notes.'); } catch { toast('Sharing isn’t available here.'); }
}

/** Five accent colours as round swatches. */
function accentPicker() {
  const theme = window.appTheme;
  const NAMES = { teal: 'Teal', ocean: 'Ocean', emerald: 'Emerald', violet: 'Violet', rose: 'Rose' };
  const SWATCH = { teal: '#14b8a6', ocean: '#3b8fe8', emerald: '#22c55e', violet: '#8b5cf6', rose: '#f43f5e' };
  const row = h('div', { class: 'card accent-row', role: 'radiogroup', 'aria-label': 'Accent colour' });
  const paint = () => {
    for (const b of row.children) {
      const on = b.dataset.value === theme.accent();
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    }
  };
  row.append(...theme.accents.map((a) => h('button', { type: 'button', class: 'accent-swatch', role: 'radio', 'data-value': a, onclick: () => { theme.setAccent(a); paint(); } },
    h('i', { style: `background:${SWATCH[a]}` }), NAMES[a])));
  paint();
  return row;
}

const SECTION_PAGE = { schedule: 'personal', ramadan: 'personal', targets: 'personal', nudges: 'notifications', reminders: 'notifications', delete: 'privacy', health: 'help' };
let pageName = null;
/** Sub-pages put their own name in the header. */
export const pageTitle = () => (pageName ? PAGES[pageName].title : title);

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const row = (label, control) => h('div', { class: 'setting-row' }, h('span', {}, label), control);

async function exportBackup() {
  const data = await db.exportAll();
  const name = `fasting-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([JSON.stringify(data, null, 2)], name, { type: 'application/json' });
  // Android app: its share sheet saves to Files or Drive, or sends it somewhere.
  if (native.platform() === 'android') { await native.send({ type: 'shareFile', name, text: JSON.stringify(data, null, 2) }); return; }
  // On iPhone the share sheet lets you save to Files or send it somewhere.
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Funga backup' }); return; } catch (e) { if (e.name === 'AbortError') return; }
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

const GOAL_CHOICES = [12, 13, 14, 16, 18, 20, 24, 36];

/** Weekly fasting schedule (lib/schedule.js): a start time and goal for each day, or a day off. */
function scheduleCard(s) {
  const card = h('div', { class: 'card settings' });
  const sched = s.fastSchedule;
  if (!sched?.on) {
    card.append(h('div', { class: 'stack pad' },
      h('p', { class: 'muted small' }, s.dailyStartTime
        ? `Right now you have one start time for every day (${s.dailyStartTime}). A schedule lets each day differ, like 16:8 on weekdays and 20:4 on Sunday.`
        : 'For example 16:8 on weekdays and 20:4 on Sunday. Start from the same plan every day, then change any day.'),
      h('button', { class: 'btn primary', onclick: () => db.setSetting('fastSchedule', everyDay(s.dailyStartTime || '20:00', Number(s.fastGoalHours) || 16)) }, 'Set up my schedule')));
    return card;
  }
  const save = (days) => db.setSetting('fastSchedule', { on: true, days });
  const days = sched.days.map((d) => (d ? { ...d } : null));
  // Monday first, like a calendar week.
  for (const i of [1, 2, 3, 4, 5, 6, 0]) {
    const d = days[i];
    const onOff = h('button', {
      class: `switch ${d ? 'on' : ''}`, role: 'switch', 'aria-checked': String(Boolean(d)), 'aria-label': `${WEEKDAYS[i]} fast`,
      onclick: () => { days[i] = d ? null : { ...(days.find(Boolean) ?? { start: '20:00', hours: 16 }) }; save(days); },
    }, h('span', {}));
    const time = d && h('input', { type: 'time', value: d.start, 'aria-label': `${WEEKDAYS[i]} start time` });
    time?.addEventListener('change', () => { if (time.value) { days[i] = { ...d, start: time.value }; save(days); } });
    const hours = d && h('select', { 'aria-label': `${WEEKDAYS[i]} goal`, onchange: (e) => { days[i] = { ...d, hours: Number(e.target.value) }; save(days); } },
      [...new Set([...GOAL_CHOICES, Number(d.hours)])].sort((a, b) => a - b).map((g) => h('option', { value: String(g), selected: g === Number(d.hours) }, `${g}h`)));
    card.append(h('div', { class: 'setting-row sched-row' },
      h('span', { class: 'sched-day' }, SHORT_DAYS[i]),
      d ? h('div', { class: 'inline' }, time, hours) : h('span', { class: 'muted small grow' }, 'No fast'),
      onOff));
  }
  card.append(h('div', { class: 'stack pad' },
    h('button', { class: 'btn ghost', onclick: () => {
      const mon = days[1] ?? days.find(Boolean) ?? { start: '20:00', hours: 16 };
      save(days.map(() => ({ ...mon })));
    } }, 'Copy Monday to every day'),
    h('button', { class: 'btn ghost', onclick: () => db.setSetting('fastSchedule', { ...sched, on: false }) }, 'Turn off schedule')));
  return card;
}

/** Water, meal-logging and weigh-in nudges (lib/nudges.js). */
function nudgesCard(s) {
  const mealTime = h('input', { type: 'time', value: s.mealNudgeTime || '', 'aria-label': 'Meal logging nudge time' });
  mealTime.addEventListener('change', () => db.setSetting('mealNudgeTime', mealTime.value));
  const weighDay = h('select', { 'aria-label': 'Weigh-in day', onchange: (e) => db.setSetting('weighInDay', Number(e.target.value)) },
    [[-1, 'Off'], ...[1, 2, 3, 4, 5, 6, 0].map((i) => [i, WEEKDAYS[i]])].map(([v, label]) =>
      h('option', { value: String(v), selected: v === Number(s.weighInDay) }, label)));
  const weighTime = h('input', { type: 'time', value: s.weighInTime || '07:30', 'aria-label': 'Weigh-in time' });
  const reportTime = h('input', { type: 'time', value: s.weeklyReportTime || '18:00', 'aria-label': 'Sunday report time' });
  reportTime.addEventListener('change', () => { if (reportTime.value) db.setSetting('weeklyReportTime', reportTime.value); });
  weighTime.addEventListener('change', () => { if (weighTime.value) db.setSetting('weighInTime', weighTime.value); });
  return h('div', { class: 'card settings' },
    row('Water nudges', toggle('waterNudges', Boolean(s.waterNudges))),
    row('Meals by', h('div', { class: 'inline' }, mealTime,
      s.mealNudgeTime && h('button', { class: 'icon-btn', 'aria-label': 'Turn off meal nudge', onclick: () => db.setSetting('mealNudgeTime', '') }, '✕'))),
    row('Weigh-in', h('div', { class: 'inline' }, weighDay, Number(s.weighInDay) >= 0 && weighTime)),
    row('Sunday report', h('div', { class: 'inline' }, s.weeklyReport !== false && reportTime, toggle('weeklyReport', s.weeklyReport !== false))),
    s.weeklyReport !== false && ticktick.isOn() ? row('Also add it to TickTick', toggle('weeklyReportTickTick', s.weeklyReportTickTick !== false)) : null);
}

function siriCard() {
  if (native.platform() === 'android') {
    return h('div', { class: 'card' },
      h('p', { class: 'muted small', style: 'margin-top:0' }, 'Touch and hold the Funga icon on your Home screen for these. Drag one out to make its own icon.'),
      h('ul', { class: 'siri-list' }, ['Start a fast (or end the one running)', 'Log a glass of water', 'Log my weight'].map((p) => h('li', {}, p))),
      h('p', { class: 'muted tiny' }, 'Quick Settings has Fast, Water and Log weight tiles too: pull down twice, tap the pencil and drag them in.'));
  }
  const phrases = ['Start a fast in Funga', 'End my fast in Funga', 'How is my fast going in Funga', 'Log water in Funga', 'Log my weight in Funga'];
  return h('div', { class: 'card' },
    h('p', { class: 'muted small', style: 'margin-top:0' }, native.isNative()
      ? 'Say these to Siri, or find Funga in the Shortcuts app to add them to the Action button or an automation.'
      : 'Works in the Funga iPhone app. Say these to Siri, or use them in the Shortcuts app.'),
    h('ul', { class: 'siri-list' }, phrases.map((p) => h('li', {}, `“${p}”`))));
}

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
    s.fastSchedule?.on
      ? row('“Start your fast” reminder', h('a', { class: 'link small', href: '#/settings?section=schedule' }, 'From your schedule'))
      : row('Daily “start your fast” time', h('div', { class: 'inline' }, daily,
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
  const tick = (ok, label) => h('li', { class: ok ? 'ok' : 'off' }, `${ok ? '✓' : '–'} ${label}`);
  if (cloud.account() && status.connected) {
    return h('div', { class: 'card stack' },
      h('ul', { class: 'checks' }, tick(true, 'Connected with your account'), tick(status.ai, 'Food photo estimates'), tick(status.push, 'Reminder notifications')));
  }
  const code = h('input', { type: 'password', autocomplete: 'off', placeholder: 'Access code', value: server.getToken() });
  const save = h('button', { class: 'btn' }, 'Connect');
  save.addEventListener('click', async () => {
    server.setToken(code.value);
    const st = await server.serverStatus({ refresh: true });
    toast(st.connected ? 'Connected.' : st.error);
    db.setSetting('serverCheckedAt', Date.now()); // re-render
  });
  return h('div', { class: 'card stack' },
    h('p', { class: 'muted small' },
      'Photo estimates and reminders use the app’s own small server. Enter the access code you set when deploying it (docs/SERVER.md).'),
    h('div', { class: 'inline' }, code, save),
    status.connected
      ? h('ul', { class: 'checks' }, tick(true, 'Connected'), tick(status.ai, 'Food photo estimates'), tick(status.push, 'Reminder notifications'))
      : h('p', { class: 'muted small' }, status.error));
}

// ---------- App lock (kept on this phone only; js/lock.js) ----------

async function lockCard() {
  const bio = await appLock.biometrics();
  const s = appLock.settings();
  if (!s?.hash) {
    const on = h('button', { class: 'btn primary' }, 'Turn on app lock');
    on.addEventListener('click', async () => {
      if (await appLock.setUpPin()) toast(bio.available ? `App lock on. Unlock with ${bio.kind} or your PIN.` : 'App lock on.');
    });
    return h('div', { class: 'card stack' },
      h('p', { class: 'muted small' }, bio.available
        ? `Ask for ${bio.kind} or a 4-digit PIN when you open the app, so nobody else can see your fasts, weight and meals.`
        : 'Ask for a 4-digit PIN when you open the app, so nobody else can see your fasts, weight and meals.'),
      on,
      !bio.available && h('p', { class: 'muted tiny' }, native.platform() === 'android'
        ? 'Fingerprint or face unlock isn’t set up on this phone, so the app will use your PIN.'
        : native.isNative()
          ? 'Face ID isn’t set up on this iPhone, so the app will use your PIN.'
          : 'Face ID and fingerprint unlock work in the Funga app. Here you’ll use your PIN.'));
  }
  const after = h('select', { 'aria-label': 'Lock', onchange: (e) => appLock.update({ after: Number(e.target.value) }) },
    LOCK_AFTER.map(([v, label]) => h('option', { value: String(v), selected: v === Number(s.after ?? 0) }, label)));
  const bioOn = Boolean(s.biometrics);
  return h('div', { class: 'card settings' },
    bio.available && row(`Unlock with ${bio.kind}`,
      h('button', { class: `switch ${bioOn ? 'on' : ''}`, role: 'switch', 'aria-checked': String(bioOn), onclick: () => appLock.update({ biometrics: !bioOn }) }, h('span', {}))),
    row('Lock the app', after),
    h('div', { class: 'stack pad' },
      h('p', { class: 'muted tiny' }, 'The PIN is kept on this phone only, as a scrambled code that can’t be read back.'),
      h('button', { class: 'btn primary', onclick: () => appLock.lockImmediately() }, 'Lock now'),
      h('button', { class: 'btn', onclick: async () => {
        if (await appLock.confirmPin('Enter your current PIN first.') && await appLock.setUpPin({ change: true })) toast('PIN changed.');
      } }, 'Change PIN'),
      h('button', { class: 'btn ghost', onclick: async () => { if (await appLock.turnOff()) toast('App lock off.'); } }, 'Turn off app lock')));
}

// ---------- Account and cloud backup ----------

const rerender = () => db.setSetting('accountCheckedAt', Date.now());

const input = (attrs) => h('input', { class: 'text-input', ...attrs });

/** Runs fn with the button showing a busy label; shows the error as a toast. */
async function withBusy(btn, label, fn) {
  const old = btn.textContent;
  btn.disabled = true; btn.textContent = label;
  try { return await fn(); } catch (err) { toast(err.message); return false; } finally { btn.disabled = false; btn.textContent = old; }
}

async function accountCard(user, s) {
  return user ? signedInCard(user, s) : signedOutCard();
}

function signedOutCard() {
  let mode = 'signin';
  const name = input({ autocomplete: 'name', placeholder: 'Your name' });
  const email = input({ type: 'email', autocomplete: 'email', inputmode: 'email', autocapitalize: 'off', placeholder: 'you@example.com' });
  const password = input({ type: 'password', autocomplete: 'current-password', placeholder: 'At least 8 characters' });
  const code = input({ type: 'password', autocomplete: 'off', placeholder: 'From docs/SERVER.md', value: server.getToken() });
  const nameField = field('Name', name);
  const codeField = field('Server access code', code);
  const go = h('button', { class: 'btn primary', type: 'submit' });
  const tabs = h('div', { class: 'seg wide' });

  const setMode = (m) => {
    mode = m;
    tabs.replaceChildren(
      h('button', { type: 'button', class: m === 'signin' ? 'on' : '', onclick: () => setMode('signin') }, 'Sign in'),
      h('button', { type: 'button', class: m === 'signup' ? 'on' : '', onclick: () => setMode('signup') }, 'Create account'));
    nameField.hidden = m !== 'signup';
    // The access code is only asked for once; it is remembered after connecting.
    codeField.hidden = m !== 'signup' || Boolean(server.getToken());
    password.autocomplete = m === 'signup' ? 'new-password' : 'current-password';
    go.textContent = m === 'signup' ? 'Create account' : 'Sign in';
  };
  setMode('signin');

  const form = h('form', { class: 'card stack account-form' },
    h('p', { class: 'muted small' }, 'Sign in to back up your fasts, food, water and weight to your own server and keep them in step across phones.'),
    tabs, nameField, field('Email', email), field('Password', password), codeField, go);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = await withBusy(go, mode === 'signup' ? 'Creating…' : 'Signing in…', async () => {
      if (mode === 'signup') {
        const accessCode = code.value.trim() || server.getToken();
        const user = await cloud.signUp({ name: name.value, email: email.value, password: password.value, accessCode });
        server.setToken(accessCode);
        return user;
      }
      return cloud.signIn({ email: email.value, password: password.value });
    });
    if (ok) {
      const last = cloud.lastSync();
      toast(last?.received ? `Signed in. ${plural(last.received, 'item')} restored from your backup.` : 'Signed in. Your data is backed up.');
      rerender();
    }
  });
  return form;
}

function signedInCard(user, s) {
  const last = cloud.lastSync();
  const status = last?.error
    ? h('p', { class: 'warn small' }, `Last backup failed: ${last.error}`)
    : h('p', { class: 'muted small' }, last?.at ? `Last backup: ${formatWhen(last.at)}` : 'Not backed up yet');
  const now = h('button', { class: 'btn' }, 'Back up now');
  now.addEventListener('click', () => withBusy(now, 'Backing up…', async () => {
    const r = await cloud.syncNow();
    toast(r?.received ? `Backed up. ${plural(r.received, 'change')} from your other phones.` : 'Backed up.');
    rerender();
  }));
  return h('div', { class: 'card stack' },
    h('div', { class: 'profile' },
      h('button', { class: 'avatar-btn', 'aria-label': s.profilePhoto ? 'Change profile photo' : 'Add profile photo', onclick: () => photoMenu(s.profilePhoto) },
        avatar({ photo: s.profilePhoto, initials: initials(user.name, user.email) }),
        h('span', { class: 'avatar-edit', html: iconSvg('camera') })),
      h('div', { class: 'grow' },
        h('strong', {}, user.name || 'No name yet'),
        h('div', { class: 'muted small' }, user.email))),
    status,
    now,
    h('div', { class: 'grid-2' },
      h('button', { class: 'btn', onclick: () => editProfile(user) }, 'Edit profile'),
      h('button', { class: 'btn', onclick: changePassword }, 'Password')),
    h('button', { class: 'btn ghost', onclick: signOut }, 'Sign out'),
    h('button', { class: 'btn danger', onclick: deleteAccount }, 'Delete account'));
}

// ---------- Profile photo (optional; initials show without one) ----------

function photoMenu(current) {
  if (!current) { pickPhoto(); return; }
  sheet('Profile photo', h('p', { class: 'muted' }, 'Pick a new photo or go back to your initials.'), [
    { label: 'Remove', onClick: () => { db.setSetting('profilePhoto', ''); toast('Photo removed.'); } },
    { label: 'Choose photo', kind: 'primary', onClick: pickPhoto },
  ]);
}

function pickPhoto() {
  const picker = h('input', { type: 'file', accept: 'image/*', hidden: true });
  picker.addEventListener('change', async () => {
    const file = picker.files?.[0];
    picker.remove();
    if (!file) return;
    try {
      await db.setSetting('profilePhoto', await squarePhoto(file, 256));
      toast('Profile photo saved.');
    } catch { toast('Could not open that photo.'); }
  });
  document.body.append(picker);
  picker.click();
}

/** Crops the middle square of a photo and shrinks it, so it stays small in backups. */
async function squarePhoto(file, size) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = h('canvas', { width: size, height: size });
    canvas.getContext('2d').drawImage(img,
      (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function editProfile(user) {
  const name = input({ value: user.name, autocomplete: 'name' });
  const email = input({ type: 'email', value: user.email, autocomplete: 'email', autocapitalize: 'off' });
  const password = input({ type: 'password', autocomplete: 'current-password', placeholder: 'Only needed to change email' });
  sheet('Edit profile', h('div', { class: 'stack' }, field('Name', name), field('Email', email), field('Current password', password)), [
    { label: 'Cancel' },
    { label: 'Save', kind: 'primary', onClick: async () => {
      const changes = { name: name.value };
      if (email.value.trim().toLowerCase() !== user.email) Object.assign(changes, { email: email.value, password: password.value });
      try { await cloud.updateProfile(changes); } catch (err) { toast(err.message); return false; }
      toast('Profile saved.');
      rerender();
    } },
  ]);
}

function changePassword() {
  const current = input({ type: 'password', autocomplete: 'current-password' });
  const next = input({ type: 'password', autocomplete: 'new-password', placeholder: 'At least 8 characters' });
  sheet('Change password', h('div', { class: 'stack' },
    field('Current password', current), field('New password', next),
    h('p', { class: 'muted small' }, 'Other phones signed in to this account will be signed out.')), [
    { label: 'Cancel' },
    { label: 'Change', kind: 'primary', onClick: async () => {
      try { await cloud.updateProfile({ password: current.value, newPassword: next.value }); } catch (err) { toast(err.message); return false; }
      toast('Password changed.');
    } },
  ]);
}

async function signOut() {
  if (!(await confirmSheet('Sign out?', 'Your data stays on this phone but stops backing up until you sign in again.', 'Sign out'))) return;
  await cloud.signOut();
  toast('Signed out.');
  rerender();
}

function deleteAccount() {
  const password = input({ type: 'password', autocomplete: 'current-password' });
  const wipe = h('input', { type: 'checkbox' });
  sheet('Delete account?', h('div', { class: 'stack' },
    h('p', { class: 'muted' }, 'This deletes your account, its cloud backup and your TickTick link for good. It can’t be undone.'),
    field('Password', password),
    h('label', { class: 'check-row' }, wipe, h('span', {}, 'Also erase Funga’s data on this phone'))), [
    { label: 'Cancel' },
    { label: 'Delete', kind: 'danger', onClick: async () => {
      try { await cloud.deleteAccount(password.value); } catch (err) { toast(err.message); return false; }
      if (wipe.checked) { await eraseLocal(); return; }
      toast('Account deleted. Your data on this phone stays.');
      rerender();
    } },
  ]);
}

/** Signed out: erase everything stored on this phone (after a confirm). */
async function erasePhone() {
  if (!(await confirmSheet('Erase all data on this phone?', 'Your fasts, weigh-ins, water, meals, check-ins and settings here are deleted for good.', 'Erase'))) return;
  await eraseLocal();
}

// Clear the database and this phone's saved keys (lock, session, theme), cancel reminders,
// then reload so the first-run setup starts again.
async function eraseLocal() {
  await server.disableReminders().catch(() => {});
  await db.importAll({ app: 'fasting-app' });
  try { localStorage.clear(); } catch { /* private mode */ }
  location.hash = '#/fast';
  location.reload();
}

/** Links to the pages the server hosts: privacy policy, support, health and safety. */
const legalLinks = () => h('nav', { class: 'card legal-links', 'aria-label': 'Policies' },
  h('a', { href: '/privacy', target: '_blank', rel: 'noopener' }, 'Privacy policy'),
  h('a', { href: '/support', target: '_blank', rel: 'noopener' }, 'Support'),
  h('a', { href: '/health', target: '_blank', rel: 'noopener' }, 'Health and safety'));

// ---------- TickTick ----------

// Coming back from TickTick's sign-in page: #/settings?ticktick=connected (or an error word).
function tickTickResult() {
  const result = new URLSearchParams(location.hash.split('?')[1] ?? '').get('ticktick');
  if (!result) return;
  history.replaceState(null, '', '#/settings');
  toast({
    connected: 'TickTick connected. Your fasts will show up there.',
    cancelled: 'TickTick was not connected.',
    expired: 'That took too long. Try connecting TickTick again.',
  }[result] ?? 'Could not connect TickTick. Try again.');
}

async function tickTickCard(user) {
  tickTickResult();
  const card = h('div', { class: 'card stack' });
  if (!user) {
    card.append(h('p', { class: 'muted small' }, 'Sign in above to connect TickTick. Each fast then shows up as a task that is due when you reach your goal and is ticked off when you end the fast.'));
    return card;
  }
  let s;
  try { s = await ticktick.status(); } catch (err) { card.append(h('p', { class: 'muted small' }, err.message)); return card; }
  if (!s.configured) {
    card.append(h('p', { class: 'muted small' }, 'TickTick needs a one-time setup on your server first. See docs/TICKTICK.md in the repository.'));
    return card;
  }
  if (!s.connected) {
    const go = h('button', { class: 'btn primary' }, 'Connect TickTick');
    go.addEventListener('click', () => withBusy(go, 'Opening TickTick…', ticktick.connect));
    card.append(
      h('p', { class: 'muted small' }, 'Each fast shows up in TickTick as a task that is due when you reach your goal, with a reminder then, and is ticked off when you end the fast.'),
      go);
    return card;
  }
  const now = h('button', { class: 'btn' }, 'Update TickTick now');
  now.addEventListener('click', () => withBusy(now, 'Updating…', async () => {
    const r = await ticktick.syncNow();
    toast(r && (r.created || r.updated || r.completed)
      ? `TickTick updated: ${[r.created && `${r.created} added`, r.updated && `${r.updated} changed`, r.completed && `${r.completed} ticked off`].filter(Boolean).join(', ')}.`
      : 'TickTick is up to date.');
  }));
  card.append(
    h('ul', { class: 'checks' }, h('li', { class: 'ok' }, '✓ Connected to TickTick')),
    h('p', { class: 'muted small' }, 'New fasts appear in your TickTick Inbox, due at your goal time. Ending a fast ticks the task off.'),
    now,
    h('button', { class: 'btn ghost', onclick: async () => {
      if (!(await confirmSheet('Disconnect TickTick?', 'Tasks already in TickTick stay there.', 'Disconnect'))) return;
      await ticktick.disconnect().catch((err) => toast(err.message));
      toast('TickTick disconnected.');
      rerender();
    } }, 'Disconnect'));
  return card;
}

// ---------- Apple Health / Health Connect (Funga app only) ----------

async function healthCard(s) {
  const card = h('div', { class: 'card stack' });
  const name = native.healthName();
  const android = native.platform() === 'android';
  const what = `Weigh-ins, water and meals you log are saved to ${name}, and ones from other apps and devices (like a smart scale) show up here. Steps and workouts appear in Analytics.`;
  if (!health.supported()) {
    card.append(h('p', { class: 'muted small' }, `${what} This works in the Funga app (Apple Health on iPhone, Health Connect on Android), not in the browser.`));
    return card;
  }
  const st = await health.status();
  if (!st?.available) {
    card.append(h('p', { class: 'muted small' }, android
      ? 'Health Connect isn’t available on this phone. On Android 13 and older, install Health Connect from Google Play, then come back here.'
      : 'Apple Health isn’t available on this device.'));
    return card;
  }
  if (!s.healthOn) {
    const go = h('button', { class: 'btn primary' }, `Connect ${name}`);
    go.addEventListener('click', () => withBusy(go, 'Connecting…', async () => {
      const r = await health.connect();
      toast(r ? `${name} connected. ${plural(r.sent, 'item')} sent, ${plural(r.received, 'item')} brought in.` : `${name} connected.`);
    }));
    card.append(h('p', { class: 'muted small' }, what), go,
      h('p', { class: 'muted tiny' }, `${android ? 'Android' : 'iPhone'} asks which data to share. Fasts stay in this app, since ${name} has no place for them.`));
    return card;
  }
  const last = s.healthLastSync;
  const blocked = Object.entries(st.canWrite ?? {}).filter(([, ok]) => !ok).map(([k]) => ({ weights: 'weight', water: 'water', meals: 'calories' })[k]);
  const now = h('button', { class: 'btn' }, 'Sync now');
  now.addEventListener('click', () => withBusy(now, 'Syncing…', async () => {
    const r = await health.syncNow();
    toast(r ? `Synced. ${plural(r.sent, 'item')} sent, ${plural(r.received, 'item')} brought in.` : 'Synced.');
  }));
  card.append(
    h('ul', { class: 'checks' }, h('li', { class: 'ok' }, `✓ Connected to ${name}`)),
    last?.error
      ? h('p', { class: 'warn small' }, `Last sync failed: ${last.error}`)
      : h('p', { class: 'muted small' }, last?.at ? `Last sync: ${formatWhen(last.at)}` : 'Not synced yet'),
    blocked.length ? h('p', { class: 'warn small' },
      `Not allowed to save ${blocked.join(', ')}. To change that, ${android ? 'open Health Connect → App permissions → Funga' : 'open the Health app → your picture → Apps → Fasting'}.`) : null,
    now,
    h('button', { class: 'btn ghost', onclick: async () => {
      if (!(await confirmSheet(`Stop syncing with ${name}?`, `What is already in ${name} and in this app stays.`, 'Stop syncing'))) return;
      await health.disconnect();
      toast(`${name} sync off.`);
    } }, 'Stop syncing'));
  return card;
}

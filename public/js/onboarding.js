// First run: a short setup (health notice, goals, fasting plan), shown once on a new phone with
// no data. People who already use the app only see the health notice, once (and again if its
// text changes, see HEALTH_NOTICE_VERSION). The notice can be read again in Help & Support.
//
// It's a full-screen modal <dialog> like the app lock, and waits for the lock to be opened first.
import { h, toast } from './ui.js';
import { brandRow } from './brand.js';
import * as db from './db.js';
import * as server from './server.js';
import { weightOut } from './lib/units.js';
import {
  HEALTH_NOTICE, HEALTH_NOTICE_VERSION, PLANS, DEFAULT_PLAN, CUSTOM_HOURS,
  planHours, eatingWindow, planSettings, checkGoals, firstRunStep,
} from './lib/onboarding.js';

/** The health notice as page content (used here and on the Help & Support page). */
export function healthNoticeBody() {
  return h('div', { class: 'stack health-notice' },
    h('p', {}, HEALTH_NOTICE.intro),
    h('p', { class: 'hn-ask' }, HEALTH_NOTICE.askFirst),
    h('ul', { class: 'hn-list' }, HEALTH_NOTICE.groups.map((g) => h('li', {}, g))),
    h('p', { class: 'hn-stop' }, HEALTH_NOTICE.stop),
    h('p', { class: 'muted small' }, 'Read more: ',
      h('a', { href: '/health', target: '_blank', rel: 'noopener' }, 'Health and safety'), ' · ',
      h('a', { href: '/privacy', target: '_blank', rel: 'noopener' }, 'Privacy policy')));
}

/** Show the setup or the health notice if this phone needs it. Call once at start-up. */
export async function maybeStart() {
  const [s, counts] = await Promise.all([db.getSettings(), db.counts()]);
  const step = firstRunStep(s, counts);
  if (!step) return;
  await unlocked();
  open(step === 'setup' ? ['welcome', 'health', 'goals', 'plan', 'done'] : ['health'], s);
}

// Wait until the app lock (if any) has been opened, so the two screens don't stack.
function unlocked() {
  const root = document.documentElement;
  if (!root.classList.contains('app-locked')) return Promise.resolve();
  return new Promise((resolve) => {
    const obs = new MutationObserver(() => {
      if (!root.classList.contains('app-locked')) { obs.disconnect(); resolve(); }
    });
    obs.observe(root, { attributes: true, attributeFilter: ['class'] });
  });
}

// "13:30" -> "1:30 PM" (or "13:30"), in the phone's own clock style.
const clock = (hhmm) => {
  const [hh, mm] = hhmm.split(':').map(Number);
  return new Date(2000, 0, 1, hh, mm).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};

function open(steps, settings) {
  const state = {
    unit: settings.weightUnit === 'lb' ? 'lb' : 'kg',
    weight: '', goal: settings.goalWeightKg ? String(weightOut(settings.goalWeightKg, settings.weightUnit)) : '',
    height: settings.heightCm ? String(settings.heightCm) : '',
    water: String(settings.waterGoalMl || 2500),
    plan: DEFAULT_PLAN, custom: 16, start: '20:00',
    saved: {},
  };
  let index = 0;
  const body = h('div', { class: 'onboard-body' });
  const dots = h('div', { class: 'onboard-dots', 'aria-hidden': 'true' });
  const dlg = h('dialog', { class: 'onboard', 'aria-label': 'Set up Funga' }, dots, body);
  dlg.addEventListener('cancel', (e) => e.preventDefault()); // Escape doesn't skip the notice

  const go = (delta) => { index = Math.max(0, Math.min(steps.length - 1, index + delta)); draw(); };
  const finish = async (route) => {
    const now = Date.now();
    await db.setSettings({ ...state.saved, healthNotice: HEALTH_NOTICE_VERSION, healthNoticeAt: now, onboardedAt: settings.onboardedAt || now });
    dlg.close();
    dlg.remove();
    if (route && location.hash !== route) location.hash = route;
  };

  const screens = {
    welcome: () => [
      h('div', { class: 'onboard-hero' }, brandRow(),
        h('h1', {}, 'Fasting, food and water in one place'),
        h('p', { class: 'muted' }, 'Funga means “to fast” in Swahili. Track your fasts, meals, water and weight, and see how it all adds up. Setup takes about a minute.')),
      h('div', { class: 'onboard-actions' },
        h('button', { class: 'btn primary big', onclick: () => go(1) }, 'Get started'))],

    health: () => {
      const ok = h('input', { type: 'checkbox', id: 'hn-ok' });
      const next = h('button', { class: 'btn primary big', disabled: true }, steps.length > 1 ? 'Continue' : 'I understand');
      ok.addEventListener('change', () => { next.disabled = !ok.checked; });
      next.addEventListener('click', () => (index === steps.length - 1 ? finish() : go(1)));
      return [
        h('h1', {}, HEALTH_NOTICE.title),
        healthNoticeBody(),
        h('label', { class: 'hn-check', for: 'hn-ok' }, ok,
          h('span', {}, 'I’ve read this. I’ll check with a doctor first if any of it applies to me.')),
        h('div', { class: 'onboard-actions' }, next)];
    },

    goals: () => {
      const num = (value, attrs) => h('input', { type: 'text', inputmode: 'decimal', value, ...attrs });
      const weight = num(state.weight, { placeholder: state.unit === 'lb' ? 'e.g. 190' : 'e.g. 86' });
      const goal = num(state.goal, { placeholder: 'Optional' });
      const height = num(state.height, { inputmode: 'numeric', placeholder: 'Optional, e.g. 175' });
      const water = num(state.water, { inputmode: 'numeric' });
      const warn = h('p', { class: 'warn small', hidden: true });
      const unitSeg = h('div', { class: 'seg wide' });
      const drawUnit = () => unitSeg.replaceChildren(...['kg', 'lb'].map((u) =>
        h('button', { type: 'button', class: state.unit === u ? 'on' : '', onclick: () => { keep(); state.unit = u; draw(); } }, u)));
      const keep = () => Object.assign(state, { weight: weight.value, goal: goal.value, height: height.value, water: water.value });
      drawUnit();
      const next = h('button', { class: 'btn primary big' }, 'Continue');
      next.addEventListener('click', () => {
        keep();
        const r = checkGoals({ weight: state.weight, goal: state.goal, unit: state.unit, heightCm: state.height, waterMl: state.water });
        if (!r.ok) { toast(r.error); return; }
        if (r.warning && warn.hidden) { warn.textContent = r.warning; warn.hidden = false; next.textContent = 'Keep this goal'; return; }
        const v = r.values;
        Object.assign(state.saved, { weightUnit: state.unit },
          v.goalKg != null ? { goalWeightKg: v.goalKg } : {},
          v.heightCm != null ? { heightCm: v.heightCm } : {},
          v.waterMl != null ? { waterGoalMl: v.waterMl } : {});
        state.firstWeightKg = v.kg;
        go(1);
      });
      return [
        h('h1', {}, 'Your goals'),
        h('p', { class: 'muted' }, 'All optional, and you can change them any time on the You page.'),
        h('div', { class: 'card stack' },
          h('label', { class: 'field' }, h('span', {}, 'Weight unit'), unitSeg),
          h('label', { class: 'field' }, h('span', {}, `Weight today (${state.unit})`), weight),
          h('label', { class: 'field' }, h('span', {}, `Goal weight (${state.unit})`), goal),
          h('label', { class: 'field' }, h('span', {}, 'Height (cm), for a healthy-goal check'), height),
          h('label', { class: 'field' }, h('span', {}, 'Water a day (ml)'), water)),
        warn,
        h('div', { class: 'onboard-actions' }, next,
          h('button', { class: 'btn ghost', onclick: () => go(1) }, 'Skip for now'))];
    },

    plan: () => {
      const hours = () => planHours(state.plan, state.custom);
      const windowNote = h('p', { class: 'muted small center' });
      const showWindow = () => {
        const w = eatingWindow(state.start, hours());
        windowNote.textContent = w ? `You’d eat between ${clock(w.opens)} and ${clock(w.closes)} (${w.hours} h), and fast the rest.` : '';
      };
      const customSel = h('select', { 'aria-label': 'Hours of fasting' },
        Array.from({ length: CUSTOM_HOURS.max - CUSTOM_HOURS.min + 1 }, (_, i) => CUSTOM_HOURS.min + i)
          .map((n) => h('option', { value: String(n), selected: n === state.custom }, `${n}:${24 - n}`)));
      customSel.addEventListener('change', () => { state.custom = Number(customSel.value); showWindow(); });
      const cards = h('div', { class: 'plan-list', role: 'radiogroup', 'aria-label': 'Fasting plan' });
      const drawCards = () => cards.replaceChildren(...[...PLANS, { id: 'custom', name: 'Custom', note: 'Pick your own hours.' }].map((p) =>
        h('button', {
          type: 'button', role: 'radio', 'aria-checked': String(state.plan === p.id),
          class: `plan-card${state.plan === p.id ? ' on' : ''}`,
          onclick: () => { state.plan = p.id; drawCards(); customRow.hidden = p.id !== 'custom'; showWindow(); },
        },
        h('strong', {}, p.name), p.popular ? h('span', { class: 'plan-tag' }, 'Popular') : null,
        h('small', { class: 'muted' }, p.note))));
      const customRow = h('label', { class: 'field', hidden: state.plan !== 'custom' }, h('span', {}, 'Fast : eat'), customSel);
      const start = h('input', { type: 'time', value: state.start });
      start.addEventListener('change', () => { state.start = start.value || '20:00'; showWindow(); });
      drawCards();
      showWindow();
      const next = h('button', { class: 'btn primary big', onclick: () => {
        Object.assign(state.saved, planSettings(hours(), state.start));
        go(1);
      } }, 'Continue');
      return [
        h('h1', {}, 'Your fasting plan'),
        h('p', { class: 'muted' }, 'New to fasting? Start with 12:12 or 14:10 for a week or two, then step up.'),
        cards, customRow,
        h('label', { class: 'field' }, h('span', {}, 'Usual time your fast starts (after your last meal)'), start),
        windowNote,
        h('div', { class: 'onboard-actions' }, next,
          h('button', { class: 'btn ghost', onclick: () => go(1) }, 'Skip, I’ll fast when I like'))];
    },

    done: () => {
      const remind = h('button', { class: 'btn' }, 'Remind me when to start and stop');
      remind.addEventListener('click', async () => {
        remind.disabled = true;
        try {
          await saveSoFar();
          await server.enableReminders();
          remind.textContent = 'Reminders are on ✓';
        } catch (err) {
          toast(err.message || 'Couldn’t turn on reminders. Try again from You > Notifications.');
          remind.disabled = false;
        }
      });
      const plan = state.saved.fastGoalHours;
      return [
        h('div', { class: 'onboard-hero' },
          h('div', { class: 'onboard-check', 'aria-hidden': 'true' }, '✓'),
          h('h1', {}, 'You’re all set'),
          h('p', { class: 'muted' }, plan
            ? `Your plan is ${plan}:${24 - plan}. Start a fast from the Today tab whenever you’re ready, and log food, water and weight under Log.`
            : 'Start a fast from the Today tab whenever you’re ready, and log food, water and weight under Log.')),
        h('div', { class: 'onboard-actions' },
          h('button', { class: 'btn primary big', onclick: () => saveSoFar().then(() => finish('#/fast')) }, 'Start using Funga'),
          remind,
          h('button', { class: 'btn ghost', onclick: () => saveSoFar().then(() => finish('#/settings?page=account')) }, 'I use Funga on another phone: sign in'))];
    },
  };

  // Save goals and plan (and today's weight) as soon as they're known, so nothing is lost.
  let weightSaved = false;
  async function saveSoFar() {
    if (Object.keys(state.saved).length) await db.setSettings(state.saved);
    if (state.firstWeightKg && !weightSaved) {
      weightSaved = true;
      await db.put('weights', { at: Date.now(), kg: state.firstWeightKg, note: '' });
    }
  }

  function draw() {
    const name = steps[index];
    dots.hidden = steps.length < 3;
    dots.replaceChildren(...steps.map((_, i) => h('span', { class: i === index ? 'on' : i < index ? 'done' : '' })));
    const back = index > 0 && name !== 'done'
      ? h('button', { class: 'onboard-back btn ghost', 'aria-label': 'Back', onclick: () => go(-1) }, '‹ Back') : null;
    body.replaceChildren(...[back, ...screens[name]()].filter(Boolean));
    body.dataset.step = name;
    body.scrollTop = 0;
  }

  draw();
  document.body.append(dlg);
  dlg.showModal();
}

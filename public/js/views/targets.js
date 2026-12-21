import * as db from '../db.js';
import { h, icon, sheet, field, toast } from '../ui.js';
import { bmi, bmiBand, bmiPosition, healthyRange, waistToHeight, whtrBand, ageFrom, suggestKcal, suggestGoal, ACTIVITY, PACES } from '../lib/body.js';
import { PRESETS, MACROS, targetsFrom, gramsFor, suggestMacros, microDefaults, percentOf, macroKcal, macrosMatch, matchedKcal } from '../lib/nutrition.js';
import { weightOut, weightIn, formatWeight } from '../lib/units.js';

// Nutrition targets (#/targets): daily calories, macros and fiber/sugar/sodium, with a suggestion
// worked out from height, weight, age, sex, activity and pace. Also the "Body & goal" and
// "Calories & Macros" cards that the You page shows.
export const title = 'Nutrition targets';

const fmt = (n) => Math.round(n).toLocaleString();
/** Whole kg or lb for targets and ranges (the log itself keeps one decimal). */
const wt = (kg, unit) => `${Math.round(weightOut(kg, unit))} ${unit}`;
const MACRO_LABEL = { protein: 'Protein', carbs: 'Carbs', fat: 'Fat' };
const MICRO = [
  { key: 'fiber', label: 'Fiber', unit: 'g', note: 'at least' },
  { key: 'sugar', label: 'Sugar', unit: 'g', note: 'at most' },
  { key: 'sodium', label: 'Sodium', unit: 'mg', note: 'at most' },
];

async function latestKg() {
  const weights = await db.all('weights');
  return weights.sort((a, b) => b.at - a.at)[0]?.kg ?? null;
}

/** What the suggestion needs, and what is still missing. */
function bodyFacts(s, kg) {
  const age = ageFrom(s.birthYear);
  const missing = [!s.heightCm && 'height', !kg && 'weight', !age && 'birth year', !s.sex && 'sex'].filter(Boolean);
  return { kg, cm: s.heightCm, age, sex: s.sex, activity: s.activityLevel, pace: s.weightPace, missing };
}

/** The full suggested set of targets, or null until the body facts are filled in. */
export function suggestion(s, kg) {
  const f = bodyFacts(s, kg);
  const kcal = suggestKcal(f);
  if (kcal == null) return null;
  const goal = suggestGoal({ kg, cm: s.heightCm, adjusted: s.bmiAdjusted, pace: s.weightPace });
  const refKg = s.goalWeightKg || goal?.final || kg;
  return { kcal, ...suggestMacros(kcal, refKg), ...microDefaults(kcal) };
}

/** Three-colour bar of how the calories split between protein, carbs and fat. */
export const macroBar = (t) =>
  h('div', { class: 'mbar' }, MACROS.map((k) => h('i', { class: `m-${k}`, style: `flex:${Math.max(1, t[k] * (k === 'fat' ? 9 : 4))}` })));

export const macroLegend = (t) =>
  h('div', { class: 'legend' }, MACROS.map((k) => h('span', {}, h('i', { class: `d m-${k}` }), `${k[0].toUpperCase()} ${fmt(t[k])}g`)));

// ---------- You page: Body & goal ----------

export async function bodySection(s) {
  const kg = await latestKg();
  const unit = s.weightUnit;
  const value = bmi(kg, s.heightCm);
  const band = bmiBand(value, s.bmiAdjusted);
  const ratio = waistToHeight(s.waistCm, s.heightCm);
  const ratioBand = whtrBand(ratio);
  const range = healthyRange(s.heightCm, s.bmiAdjusted);
  const goal = suggestGoal({ kg, cm: s.heightCm, adjusted: s.bmiAdjusted, pace: s.weightPace });
  const edit = () => editBody(s);

  const tile = (v, label) => h('button', { type: 'button', class: 'kv-tile', onclick: edit }, h('strong', {}, v), h('span', {}, label));
  const card = h('div', { class: 'card stack' },
    h('div', { class: 'kv' },
      tile(s.heightCm ? `${s.heightCm} cm` : 'Add', 'Height'),
      tile(kg ? formatWeight(kg, unit) : '—', 'Weight'),
      tile(s.waistCm ? `${s.waistCm} cm` : 'Add', 'Waist')));

  if (value == null) {
    card.append(h('p', { class: 'muted small' }, kg
      ? 'Add your height to see your BMI, a healthy weight range for you and a suggested target.'
      : 'Log your weight (Log > Weight) and add your height to see your BMI and a suggested target.'));
  } else {
    // Cut-off labels follow the chosen bands.
    const cuts = s.bmiAdjusted ? [18.5, 23, 27.5, 35] : [18.5, 25, 30, 35];
    card.append(
      h('div', { class: 'head-row' }, h('strong', { class: 'bmi-num' }, `BMI ${value.toFixed(1)}`), h('span', { class: `bmi-badge b-${band.key}` }, band.label)),
      h('div', { class: `bmi-scale ${s.bmiAdjusted ? 'adjusted' : ''}` }, h('span', { class: 'pin', style: `left:${bmiPosition(value) * 100}%` })),
      h('div', { class: 'bmi-labels' }, cuts.map((c) => h('span', { style: `left:${bmiPosition(c) * 100}%` }, String(c)))),
      ratio != null
        ? h('div', { class: 'head-row' }, h('span', { class: 'small' }, 'Waist to height ', h('strong', {}, ratio.toFixed(2))), h('span', { class: `bmi-badge b-${ratioBand.key}` }, ratio < 0.5 ? 'Under 0.5' : ratioBand.label))
        : h('button', { type: 'button', class: 'link small left', onclick: edit }, 'Add your waist for a better health check'),
      h('div', { class: 'micro-line' }, h('span', {}, 'Healthy weight for your height'), h('b', {}, `${Math.round(weightOut(range.min, unit))} to ${wt(range.max, unit)}`)));
  }
  const parts = [h('h3', { class: 'section-title' }, 'Body & goal'), card];

  if (goal && !goal.inRange && goal.first) {
    const firstOut = wt(goal.first, unit);
    const isSet = s.goalWeightKg && Math.abs(s.goalWeightKg - goal.first) < 0.5;
    parts.push(h('div', { class: 'card stack' },
      h('span', { class: 'small strong' }, 'Suggested target'),
      h('div', { class: 'target-line' },
        h('span', { class: 'wnum' }, String(Math.round(weightOut(kg, unit)))), h('span', { class: 'muted' }, '→'),
        h('span', { class: 'wnum accent' }, firstOut),
        h('span', { class: 'muted small' }, goal.first === goal.final ? 'top of your healthy range' : 'first step (about −10%)')),
      h('p', { class: 'muted small' },
        goal.first === goal.final
          ? `About ${goal.weeksFinal} weeks at ${s.weightPace || 0.5} kg a week.`
          : `Then ${wt(goal.final, unit)}, the top of your healthy range. About ${goal.weeksFirst} weeks to the first step and ${goal.weeksFinal} in all, at ${s.weightPace || 0.5} kg a week.`),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn primary', disabled: isSet, onclick: () => db.setSetting('goalWeightKg', goal.first).then(() => toast(`Goal weight set to ${firstOut}.`)) },
          isSet ? 'This is your goal' : `Use ${firstOut}`),
        h('button', { class: 'btn', onclick: () => location.hash = '#/log?tab=weight' }, 'See weight'))));
  } else if (goal?.inRange) {
    parts.push(h('p', { class: 'muted small section-note' }, 'You are in the healthy range for your height. Keeping your weight steady is a good goal.'));
  }
  parts.push(h('p', { class: 'safety-note small' }, icon('info', 'tiny-ico'),
    'A guide, not medical advice. BMI can mislead for very muscular people, in pregnancy and for older adults; your doctor can tell you more.'));
  return parts;
}

function editBody(s) {
  const height = h('input', { type: 'number', inputmode: 'decimal', min: 100, max: 250, value: s.heightCm ?? '', placeholder: 'e.g. 175' });
  const waist = h('input', { type: 'number', inputmode: 'decimal', min: 40, max: 250, value: s.waistCm ?? '', placeholder: 'Optional, around the belly button' });
  const year = h('input', { type: 'number', inputmode: 'numeric', min: 1920, max: new Date().getFullYear() - 13, value: s.birthYear ?? '', placeholder: 'e.g. 1990' });
  const select = (options, value) => {
    const el = h('select', {}, options.map(([v, l]) => h('option', { value: v }, l)));
    el.value = value;
    return h('div', { class: 'select-wrap' }, el);
  };
  const sex = select([['', 'Choose…'], ['male', 'Male'], ['female', 'Female']], s.sex ?? '');
  const activity = select(ACTIVITY.map((a) => [a.key, a.label]), s.activityLevel ?? 'light');
  const pace = select(PACES.map((p) => [String(p.kgPerWeek), p.label]), String(s.weightPace ?? 0.5));
  let adjusted = Boolean(s.bmiAdjusted);
  const adj = h('button', { type: 'button', class: `switch ${adjusted ? 'on' : ''}`, role: 'switch', 'aria-checked': String(adjusted),
    onclick: () => { adjusted = !adjusted; adj.classList.toggle('on', adjusted); adj.setAttribute('aria-checked', String(adjusted)); } }, h('span', {}));
  sheet('Body & goal', h('div', { class: 'stack' },
    field('Height (cm)', height),
    field('Waist (cm)', waist),
    field('Year of birth', year),
    h('label', { class: 'field' }, h('span', {}, 'Sex (for the calorie equation)'), sex),
    h('label', { class: 'field' }, h('span', {}, 'How active you are'), activity),
    h('label', { class: 'field' }, h('span', {}, 'Pace'), pace),
    h('div', { class: 'setting-row flat' },
      h('span', { class: 'small' }, 'Use the lower BMI ranges for Asian, Middle Eastern, Black African or African-Caribbean family background (NICE)'), adj)),
  [{ label: 'Cancel' }, {
    label: 'Save', kind: 'primary', onClick: async () => {
      const n = (el, min, max) => { const v = Number(el.value); return v >= min && v <= max ? Math.round(v * 10) / 10 : null; };
      const cm = n(height, 100, 250);
      if (height.value && cm == null) { toast('Enter your height in cm, between 100 and 250.'); return false; }
      await db.setSettings({
        heightCm: cm, waistCm: n(waist, 40, 250), birthYear: n(year, 1920, new Date().getFullYear() - 13),
        sex: sex.firstChild.value, activityLevel: activity.firstChild.value, weightPace: Number(pace.firstChild.value), bmiAdjusted: adjusted,
      });
    },
  }]);
}

// ---------- You page: Calories & Macros ----------

export function nutritionSection(s) {
  const t = targetsFrom(s);
  return [
    h('h3', { class: 'section-title' }, 'Nutrition'),
    h('a', { class: 'card cm-card plain', href: '#/targets' },
      h('div', { class: 'cm-head' }, h('span', { class: 'cm-ico' }, icon('flame')),
        h('div', { class: 'grow' }, h('strong', {}, 'Calories & Macros'), h('div', { class: 'muted small' }, `${fmt(t.kcal)} kcal daily`)),
        icon('forward', 'chev')),
      macroBar(t), macroLegend(t)),
  ];
}

// ---------- Targets page ----------

export async function render(root) {
  const s = await db.getSettings();
  const kg = await latestKg();
  const t = targetsFrom(s);
  const sug = suggestion(s, kg);
  const facts = bodyFacts(s, kg);

  const saveMacros = (g, preset = 'custom') => db.setSettings({ macroGoals: g, macroPreset: preset });

  const useSuggestion = async () => {
    await db.setSettings({
      calorieGoalKcal: sug.kcal, macroPreset: 'suggested',
      macroGoals: { protein: sug.protein, carbs: sug.carbs, fat: sug.fat },
      microGoals: { fiber: sug.fiber, sugar: sug.sugar, sodium: sug.sodium },
    });
    toast(`Targets set to ${fmt(sug.kcal)} kcal a day.`);
  };
  const isSuggested = sug && sug.kcal === t.kcal && MACROS.every((k) => sug[k] === t[k]);

  const aiCard = h('div', { class: 'ai-card' },
    h('span', { class: 'cm-ico teal' }, icon('sparkle')),
    h('div', { class: 'grow stack tight' },
      h('div', { class: 'lbl' }, sug ? 'SUGGESTED FOR YOU' : 'GET A SUGGESTION', sug ? h('i', {}) : null),
      h('p', {}, sug
        ? `${fmt(sug.kcal)} kcal, ${sug.protein} g protein, ${sug.carbs} g carbs, ${sug.fat} g fat. Worked out from your height, weight, age, activity and pace (${PACES.find((p) => p.kgPerWeek === Number(s.weightPace))?.label.toLowerCase() ?? 'lose 0.5 kg a week'}).`
        : `Add your ${facts.missing.join(', ')} on the You page and I’ll suggest calories and macros for you.`),
      sug
        ? (isSuggested ? h('span', { class: 'small strong accent' }, 'You’re using these targets.') : h('button', { class: 'pill-btn self-start', onclick: useSuggestion }, 'Use these targets'))
        : h('a', { class: 'pill-btn self-start', href: '#/settings' }, 'Add details')));

  const kcalIn = h('input', { class: 'big-kcal-in', type: 'text', inputmode: 'numeric', value: fmt(t.kcal), 'aria-label': 'Daily calories' });
  const measure = h('canvas').getContext('2d');
  const fit = () => {
    measure.font = '700 42px Manrope, "Open Sans", sans-serif';
    kcalIn.style.width = `${Math.ceil(measure.measureText(kcalIn.value || '0000').width) + 6}px`;
  };
  document.fonts?.ready.then(fit);
  kcalIn.addEventListener('input', fit);
  fit();
  kcalIn.addEventListener('focus', () => { kcalIn.value = String(t.kcal); fit(); kcalIn.select(); });
  kcalIn.addEventListener('change', async () => {
    const v = Math.round(Number(kcalIn.value.replace(/[^\d]/g, '')));
    if (!(v >= 800 && v <= 10000)) { toast('Pick between 800 and 10,000 kcal.'); kcalIn.value = fmt(t.kcal); return; }
    // Changing calories keeps the same split, so the macros follow.
    const split = Object.fromEntries(MACROS.map((k) => [k, percentOf(t[k], k, t.kcal) / 100]));
    await db.setSettings({ calorieGoalKcal: v, macroGoals: gramsFor(v, split), microGoals: { ...s.microGoals, fiber: microDefaults(v).fiber, sugar: microDefaults(v).sugar } });
  });

  const matches = macrosMatch(t);
  const kcalCard = h('div', { class: 'card stack' },
    h('div', { class: 'big-kcal' }, kcalIn, h('span', {}, 'kcal a day')),
    macroBar(t),
    h('div', { class: 'match-row' },
      h('span', {}, matches ? 'Your macros add up to your calories.' : `Your macros add up to ${fmt(macroKcal(t))} kcal.`),
      matches ? icon('check', 'accent') : h('button', { class: 'pill-btn', onclick: () => db.setSetting('calorieGoalKcal', matchedKcal(t)) }, 'Match')));

  const presets = h('div', { class: 'split-chips' },
    ...(sug ? [['suggested', 'For you']] : []).concat(Object.entries(PRESETS).map(([k, p]) => [k, p.label])).map(([k, label]) =>
      h('button', {
        class: `chip-sm ${t.preset === k ? 'on' : ''}`,
        onclick: () => (k === 'suggested' ? saveMacros(suggestMacros(t.kcal, s.goalWeightKg || kg), 'suggested') : saveMacros(gramsFor(t.kcal, PRESETS[k]), k)),
      }, label)),
    t.preset === 'custom' ? h('span', { class: 'chip-sm on' }, 'Custom') : null);

  const numIn = (value, onSave, { min, max, label }) => {
    const el = h('input', { class: 'val-in', type: 'text', inputmode: 'numeric', value: fmt(value), 'aria-label': label });
    el.addEventListener('focus', () => { el.value = String(value); el.select(); });
    el.addEventListener('change', () => {
      const v = Math.round(Number(el.value.replace(/[^\d]/g, '')));
      if (v >= min && v <= max) onSave(v);
      else { toast(`Pick ${label.toLowerCase()} between ${min} and ${fmt(max)}.`); el.value = fmt(value); }
    });
    return el;
  };

  const macroRows = h('div', { class: 'list' }, MACROS.map((k) =>
    h('label', { class: 'trow' },
      h('span', { class: `stripe m-${k}` }),
      h('div', { class: 'grow' }, h('strong', {}, MACRO_LABEL[k]), h('div', { class: 'muted small' }, `${percentOf(t[k], k, t.kcal)}% of calories`)),
      h('span', { class: 'val' }, numIn(t[k], (v) => saveMacros({ protein: t.protein, carbs: t.carbs, fat: t.fat, [k]: v }), { min: 0, max: 1000, label: MACRO_LABEL[k] }), h('span', { class: 'u' }, 'g')))));

  const microRows = h('div', { class: 'list' }, MICRO.map((m) =>
    h('label', { class: 'trow' },
      h('span', { class: `stripe m-${m.key}` }),
      h('div', { class: 'grow' }, h('strong', {}, m.label), h('div', { class: 'muted small' }, m.note)),
      h('span', { class: 'val' }, numIn(t[m.key], (v) => db.setSetting('microGoals', { fiber: t.fiber, sugar: t.sugar, sodium: t.sodium, [m.key]: v }), { min: 0, max: m.key === 'sodium' ? 10000 : 500, label: m.label }), h('span', { class: 'u' }, m.unit)))));

  root.append(
    h('a', { class: 'back-link', href: '#/settings' }, '‹ You'),
    aiCard, kcalCard, presets,
    h('h3', { class: 'section-title' }, 'Daily macros'), macroRows,
    h('h3', { class: 'section-title' }, 'Fiber, sugar and sodium'), microRows,
    h('p', { class: 'muted small section-note' },
      'Calories use the Mifflin-St Jeor equation. Protein is 1.6 g per kg of your goal weight, fat 30% of calories and carbs the rest. Fiber is 14 g per 1,000 kcal, sugar under 10% of calories (WHO) and sodium under 2,300 mg.'),
  );
}

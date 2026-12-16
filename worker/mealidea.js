// "Break your fast with…": one meal idea from the AI, fitted to what is left of today's calories
// and macros and to the person's food preferences, with the shopping for it.
//
//   POST /api/meal-idea  { kcalLeft, proteinLeft, carbsLeft, fatLeft, mealType, breaking, prefs, avoid, ask }
//     -> { name, emoji, why, items: [meal items], groceries: [{ name, qty, aisle }], source: 'ai' }
//
// Only rounded numbers and the preference text are sent; no history, names or photos.
import Anthropic from '@anthropic-ai/sdk';
import { aiProvider, workersJson, WORKERS_TEXT_MODEL } from './ai.js';
import { cleanEstimate, DEFAULT_MODEL } from './estimate.js';

const AISLES = ['produce', 'protein', 'dairy', 'grains', 'pantry', 'drinks', 'other'];

export const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'emoji', 'why', 'items', 'groceries'],
  properties: {
    name: { type: 'string', description: 'Short dish name, e.g. "Grilled tilapia with ugali and sukuma".' },
    emoji: { type: 'string', description: 'One food emoji.' },
    why: { type: 'string', description: 'One short sentence on why it fits them, without numbers (the app shows calories and macros itself).' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'portion', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g', 'sugar_g', 'sodium_mg'],
        properties: {
          name: { type: 'string' }, portion: { type: 'string' }, kcal: { type: 'integer' },
          protein_g: { type: 'integer' }, carbs_g: { type: 'integer' }, fat_g: { type: 'integer' },
          fiber_g: { type: 'integer' }, sugar_g: { type: 'integer' }, sodium_mg: { type: 'integer' },
        },
      },
    },
    groceries: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'qty', 'aisle'],
        properties: { name: { type: 'string' }, qty: { type: 'string' }, aisle: { type: 'string', enum: AISLES } },
      },
    },
  },
};

const SYSTEM = `You suggest one realistic meal for a personal food log in a fasting app.
Fit the meal to the calories and macros the person has left today, and never go far over the calories left.
Respect every dislike and allergy strictly. Prefer foods they like, their budget and what is easy to buy and cook at home.
When they are breaking a fast, prefer a balanced meal with protein, vegetables and some fibre, and avoid very large, very greasy or very sugary meals. Do not give medical advice.
List each food in the meal with a typical portion and its calories, macros, fiber, sugar and sodium.
List the groceries to buy for it (raw ingredients, with a simple shop quantity) and pick the aisle for each.
Recognise regional dishes from anywhere in the world, including East African and Swahili names.`;

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v, max) => (Number.isFinite(Number(v)) ? Math.max(-5000, Math.min(max, Math.round(Number(v)))) : null);

/** The question for the AI, from the request body. Pure, for tests. */
export function ideaPrompt(body = {}) {
  const p = body.prefs ?? {};
  const lines = [
    `Meal: ${clip(body.mealType, 20) || 'next meal'}${body.breaking ? ', breaking a fast' : ''}.`,
    `Left today: ${num(body.kcalLeft, 6000) ?? 'unknown'} kcal, protein ${num(body.proteinLeft, 500) ?? '?'} g, carbs ${num(body.carbsLeft, 1000) ?? '?'} g, fat ${num(body.fatLeft, 500) ?? '?'} g.`,
    `Aim for about ${num(body.target, 2000) ?? 600} kcal.`,
  ];
  if (clip(p.likes, 200)) lines.push(`Likes: ${clip(p.likes, 200)}.`);
  if (clip(p.dislikes, 200)) lines.push(`Dislikes (never use): ${clip(p.dislikes, 200)}.`);
  if (clip(p.allergies, 200)) lines.push(`Allergies or foods to avoid completely: ${clip(p.allergies, 200)}.`);
  if (clip(p.budget, 20) && p.budget !== 'any') lines.push(`Budget: ${clip(p.budget, 20)}.`);
  if (clip(p.notes, 300)) lines.push(`Other notes: ${clip(p.notes, 300)}.`);
  const avoid = (Array.isArray(body.avoid) ? body.avoid : []).map((x) => clip(x, 60)).filter(Boolean).slice(0, 8);
  if (avoid.length) lines.push(`Suggest something different from: ${avoid.join('; ')}.`);
  if (clip(body.ask, 300)) lines.push(`They asked: "${clip(body.ask, 300)}"`);
  return lines.join('\n');
}

/** Make the AI reply safe to show. */
export function cleanIdea(raw) {
  const est = cleanEstimate({ items: raw?.items });
  const groceries = (Array.isArray(raw?.groceries) ? raw.groceries : []).slice(0, 15).map((x) => ({
    name: clip(x?.name, 60), qty: clip(x?.qty, 20), aisle: AISLES.includes(x?.aisle) ? x.aisle : 'other',
  })).filter((x) => x.name);
  const emoji = clip(raw?.emoji, 8);
  return {
    name: clip(raw?.name, 80) || 'Meal idea',
    emoji: /\p{Extended_Pictographic}/u.test(emoji) ? emoji : '🍽️',
    why: clip(raw?.why, 200),
    items: est.items,
    groceries,
    source: 'ai',
  };
}

export async function mealIdea(env, body) {
  const prompt = ideaPrompt(body);
  if (aiProvider(env) === 'workers-ai') {
    const raw = await workersJson(env, env.WORKERS_AI_MODEL || WORKERS_TEXT_MODEL, { system: SYSTEM, schema: SCHEMA, maxTokens: 1500, content: prompt });
    return cleanIdea(raw);
  }
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined });
  const response = await client.beta.messages.create({
    model: env.CLAUDE_MODEL || DEFAULT_MODEL,
    max_tokens: 8000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [{ role: 'user', content: prompt }],
  });
  const block = response.content.find((b) => b.type === 'text');
  if (!block) throw new Error('No idea came back. Try again.');
  return cleanIdea(JSON.parse(block.text));
}

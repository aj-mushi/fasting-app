// Food photo -> calorie estimate, using Workers AI's vision model (default) or Claude's.
import Anthropic from '@anthropic-ai/sdk';
import { aiProvider, workersJson, WORKERS_VISION_MODEL, WORKERS_TEXT_MODEL } from './ai.js';

export const DEFAULT_MODEL = 'claude-opus-5-5';

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['is_food', 'meal_name', 'items', 'confidence', 'notes'],
  properties: {
    is_food: { type: 'boolean', description: 'False if the photo shows no food or drink.' },
    meal_name: { type: 'string', description: 'Short name for the whole meal, e.g. "Chicken pilau with salad".' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'portion', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g', 'sugar_g', 'sodium_mg'],
        properties: {
          name: { type: 'string' },
          portion: { type: 'string', description: 'Estimated amount, e.g. "1 cup (200 g)".' },
          kcal: { type: 'integer' },
          protein_g: { type: 'integer' },
          carbs_g: { type: 'integer' },
          fat_g: { type: 'integer' },
          fiber_g: { type: 'integer' },
          sugar_g: { type: 'integer' },
          sodium_mg: { type: 'integer' },
        },
      },
    },
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
    notes: { type: 'string', description: 'One short sentence on what could change the estimate most, or empty.' },
  },
};

const SYSTEM = `You estimate calories from photos of meals for a personal food log.
List each distinct food or drink you can see, estimate its portion from visual cues (plate size, utensils, hands, packaging), and give calories, macros, fiber, sugar and sodium for that portion.
Count cooking oil, butter, sauces, sugar in drinks and other hidden calories that are typical for how the dish is usually prepared. Prefer realistic home or restaurant portions over idealised ones.
Recognise regional dishes from anywhere in the world by their usual names (for example ugali, chapati, pilau, mandazi, injera, biryani).
If the person adds a note, trust it over what you see for quantities and ingredients.
If there is no food or drink in the photo, set is_food to false and return no items.`;

/** Turn the model's JSON into a safe, rounded result the app can show. */
export function cleanEstimate(raw) {
  const num = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
  const items = (Array.isArray(raw?.items) ? raw.items : []).slice(0, 20).map((it) => ({
    name: String(it?.name ?? 'Food').slice(0, 80),
    portion: String(it?.portion ?? '').slice(0, 80),
    kcal: num(it?.kcal, 5000),
    protein: num(it?.protein_g, 500),
    carbs: num(it?.carbs_g, 1000),
    fat: num(it?.fat_g, 500),
    // Older replies (and some models) leave these out; keep them empty rather than a false 0.
    ...(it?.fiber_g != null ? { fiber: num(it.fiber_g, 200) } : {}),
    ...(it?.sugar_g != null ? { sugar: num(it.sugar_g, 1000) } : {}),
    ...(it?.sodium_mg != null ? { sodium: num(it.sodium_mg, 20000) } : {}),
    source: 'ai',
  }));
  return {
    isFood: raw?.is_food !== false && items.length > 0,
    name: String(raw?.meal_name ?? '').slice(0, 80) || items[0]?.name || 'Meal',
    items,
    kcal: items.reduce((s, it) => s + it.kcal, 0),
    confidence: ['low', 'medium', 'high'].includes(raw?.confidence) ? raw.confidence : 'low',
    notes: String(raw?.notes ?? '').slice(0, 300),
  };
}

export async function estimateMeal(env, { image, mediaType = 'image/jpeg', note = '' }) {
  const text = note.trim()
    ? `Estimate this meal. The person's note: ${note.trim().slice(0, 300)}`
    : 'Estimate this meal.';
  if (aiProvider(env) === 'workers-ai') {
    const raw = await workersJson(env, env.WORKERS_AI_VISION_MODEL || WORKERS_VISION_MODEL, {
      system: SYSTEM,
      schema: SCHEMA,
      maxTokens: 2000,
      content: [
        { type: 'text', text },
        { type: 'image_url', image_url: { url: `data:${mediaType};base64,${image}` } },
      ],
    });
    return cleanEstimate(raw);
  }
  return estimateWithClaude(env, { image, mediaType, text });
}

async function estimateWithClaude(env, { image, mediaType, text }) {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined });
  const response = await client.beta.messages.create({
    model: env.CLAUDE_MODEL || DEFAULT_MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default', // if the main model declines, the API retries on a fallback model
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: mediaType, data: image } },
        { type: 'text', text },
      ],
    }],
  });
  if (response.stop_reason === 'refusal') throw new Error('The photo could not be analysed. Try another photo or enter calories by hand.');
  const block = response.content.find((b) => b.type === 'text');
  if (!block) throw new Error('No estimate came back. Try again.');
  return cleanEstimate(JSON.parse(block.text));
}

const DESCRIBE_SYSTEM = `You turn a spoken or typed description of what someone ate into a food log entry.
Split it into separate foods and drinks, take quantities from the words ("two eggs", "a big plate", "half a cup"), and assume a typical portion when none is given.
Give calories, macros, fiber, sugar and sodium for each item as it is usually prepared, counting oil, sugar and sauces.
Recognise regional dishes from anywhere in the world by their usual names (for example ugali, chapati, pilau, mandazi, injera, biryani), including Swahili words.
If the text is not about food or drink, set is_food to false and return no items.`;

/** Text ("two boiled eggs and a slice of toast") -> the same shape as a photo estimate. */
export async function describeMeal(env, { text }) {
  const prompt = `What I ate: ${String(text).trim().slice(0, 500)}`;
  if (aiProvider(env) === 'workers-ai') {
    const raw = await workersJson(env, env.WORKERS_AI_MODEL || WORKERS_TEXT_MODEL, {
      system: DESCRIBE_SYSTEM, schema: SCHEMA, maxTokens: 1500, content: prompt,
    });
    return cleanEstimate(raw);
  }
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined });
  const response = await client.beta.messages.create({
    model: env.CLAUDE_MODEL || DEFAULT_MODEL,
    max_tokens: 8000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: DESCRIBE_SYSTEM,
    messages: [{ role: 'user', content: prompt }],
  });
  const block = response.content.find((b) => b.type === 'text');
  if (!block) throw new Error('No estimate came back. Try again.');
  return cleanEstimate(JSON.parse(block.text));
}

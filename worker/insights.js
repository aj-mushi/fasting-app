// AI insights: a plain-language summary of one Analytics period, or an explanation of one chart.
// The app sends only rounded totals (see public/js/lib/insights.js), never raw logs or photos.
// Answers are cached in KV for a week by a hash of the request, so the same numbers never cost twice.
import Anthropic from '@anthropic-ai/sdk';
import { DEFAULT_MODEL } from './estimate.js';
import { aiProvider, workersJson, WORKERS_TEXT_MODEL } from './ai.js';

export const MAX_BODY = 24_000;
const CACHE_TTL = 7 * 24 * 3600;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['headline', 'points', 'tip'],
  properties: {
    headline: { type: 'string', description: 'The single most useful finding, under 70 characters, no trailing full stop.' },
    points: {
      type: 'array',
      description: '2 to 4 short observations, each one sentence with a concrete number from the data.',
      items: { type: 'string' },
    },
    tip: { type: 'string', description: 'One small, specific thing to try next, or empty if nothing fits.' },
  },
};

const SYSTEM = `You are the insights coach inside a personal intermittent-fasting and weight-loss tracker.
You get rounded numbers for one period (a week, month, quarter or year): fasting totals, the same totals for the comparable stretch before, and one row per day, week or month with fasting hours, goal rate, weight, calories, water, steps and, when logged, mood and energy on a 1-5 scale.

Help the person understand what their numbers mean:
- Use plain, warm, everyday language, as a supportive friend would. Second person ("you"). No jargon, no markdown.
- Every point must rest on a number in the data. Quote it. Never invent data or assume something that wasn't tracked.
- Look for patterns across rows: which weeks went best and what they had in common (longer fasts, more steps, more water, steadier start times, better mood or energy). Say "tended to", "lined up with" — these are patterns, not proof of cause.
- Weight moves a lot day to day with water and food; don't overreact to small changes and say so when it matters.
- Celebrate real progress; for setbacks, be kind and practical.
- If there is too little data for a pattern, say what to log to get better insights.
- No medical advice, diagnoses or medication talk. Don't recommend fasts longer than their own goal, extreme calorie cuts, or pushing through feeling unwell. If the numbers show something worrying (very long fasts, very low calories, rapid weight loss, energy or mood consistently low), gently suggest checking in with a doctor.
- Use the person's weight unit and 24-hour clock times as given.`;

/** Keep the model's answer to the shape and size the app shows. */
export function cleanInsight(raw) {
  const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  return {
    headline: text(raw?.headline, 120) || 'Your insights',
    points: (Array.isArray(raw?.points) ? raw.points : []).map((p) => text(p, 280)).filter(Boolean).slice(0, 4),
    tip: text(raw?.tip, 240),
  };
}

/** What we ask the model, from the app's request. */
export function prompt({ kind, chart, help, facts }) {
  const data = JSON.stringify(facts);
  if (kind === 'chart') {
    return `Explain the "${String(chart).slice(0, 80)}" chart for this period in terms of the person's own numbers.
What the chart shows: ${String(help ?? '').slice(0, 400)}
Focus on that chart's data; mention other numbers only where they help explain it.

Data:
${data}`;
  }
  return `Write the summary card for this ${facts?.period?.kind ?? 'period'} (${facts?.period?.label ?? ''}): what went well, what changed from before, and any pattern between fasting, weight and the rest.

Data:
${data}`;
}

async function cacheKey(body) {
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return `insight:${[...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export function validRequest(body) {
  if (!body || typeof body !== 'object') return 'Expected a JSON body.';
  if (!['summary', 'chart'].includes(body.kind)) return 'Unknown insight kind.';
  if (!body.facts || typeof body.facts !== 'object' || !body.facts.fasting) return 'Missing data.';
  if (JSON.stringify(body).length > MAX_BODY) return 'Too much data.';
  return null;
}

export async function insight(env, body) {
  const workers = aiProvider(env) === 'workers-ai';
  const model = workers ? env.WORKERS_AI_MODEL || WORKERS_TEXT_MODEL : env.CLAUDE_MODEL || DEFAULT_MODEL;
  const request = { kind: body.kind, chart: body.chart ?? null, help: body.help ?? null, facts: body.facts, model };
  const key = env.REMINDERS ? await cacheKey(request) : null;
  if (key) {
    const hit = await env.REMINDERS.get(key, 'json').catch(() => null);
    if (hit) return { ...hit, cached: true };
  }
  const result = workers
    ? cleanInsight(await workersJson(env, model, { system: SYSTEM, schema: SCHEMA, content: prompt(request), maxTokens: 1200 }))
    : await insightWithClaude(env, request);
  if (key) await env.REMINDERS.put(key, JSON.stringify(result), { expirationTtl: CACHE_TTL }).catch(() => {});
  return result;
}

async function insightWithClaude(env, request) {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined });
  const response = await client.beta.messages.create({
    model: request.model,
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [{ role: 'user', content: prompt(request) }],
  });
  if (response.stop_reason === 'refusal') throw new Error('No insight for this one. Try another period.');
  const block = response.content.find((b) => b.type === 'text');
  if (!block) throw new Error('No insight came back. Try again.');
  return cleanInsight(JSON.parse(block.text));
}

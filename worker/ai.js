// Which AI the server uses, and a small helper for Cloudflare Workers AI.
//
// Default: Cloudflare Workers AI through the AI binding in wrangler.jsonc. No key or sign-up, and
// the free daily allowance (10,000 "neurons") covers roughly a hundred insights or photos a day.
// Claude is used instead when an ANTHROPIC_API_KEY secret is set. AI_PROVIDER ("workers-ai" or
// "claude") forces one or the other.

// Text model for AI insights. Supports Workers AI JSON mode.
export const WORKERS_TEXT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
// Vision model for food photos.
export const WORKERS_VISION_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';

/** 'claude', 'workers-ai' or null when no AI is available. */
export function aiProvider(env) {
  const forced = String(env.AI_PROVIDER ?? '').trim().toLowerCase();
  if (forced === 'claude' && env.ANTHROPIC_API_KEY) return 'claude';
  if (forced === 'workers-ai' && env.AI) return 'workers-ai';
  if (env.ANTHROPIC_API_KEY) return 'claude';
  if (env.AI) return 'workers-ai';
  return null;
}

/** Pull the first JSON object out of a model reply (which may be an object already, or text around JSON). */
export function parseJsonReply(reply) {
  if (reply && typeof reply === 'object') return reply;
  const text = String(reply ?? '').replace(/```(?:json)?/gi, '');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('The AI reply was not in the expected format. Try again.');
  return JSON.parse(text.slice(start, end + 1));
}

/**
 * Run a Workers AI chat model and return its reply as a parsed JSON object.
 * Asks for JSON mode first; if the model can't do it (or the schema can't be met), asks again
 * without it and relies on the prompt, which also spells out the JSON shape.
 */
export async function workersJson(env, model, { system, content, schema, maxTokens = 1500 }) {
  const messages = [
    { role: 'system', content: `${system}\n\nReply with only one JSON object, no other text, matching this JSON Schema:\n${JSON.stringify(schema)}` },
    { role: 'user', content },
  ];
  const base = { messages, max_tokens: maxTokens, temperature: 0.3 };
  let result;
  try {
    result = await env.AI.run(model, { ...base, response_format: { type: 'json_schema', json_schema: schema } });
  } catch (err) {
    console.warn('Workers AI JSON mode failed, retrying without it', err?.message);
    result = await env.AI.run(model, base);
  }
  return parseJsonReply(result?.response ?? result);
}

/** A friendly message for a failed AI call. */
export function aiError(err, fallback) {
  const msg = String(err?.message ?? '');
  if (err?.status === 429 || /\b429\b|rate.?limit|capacity/i.test(msg)) return 'Too many requests. Try again in a minute.';
  if (/neuron|daily free allocation|4006/i.test(msg)) return "Today's free AI allowance is used up. It resets at midnight UTC.";
  return msg || fallback;
}

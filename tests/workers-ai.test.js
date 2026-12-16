import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aiProvider, parseJsonReply, workersJson, aiError, WORKERS_TEXT_MODEL, WORKERS_VISION_MODEL } from '../worker/ai.js';
import { estimateMeal } from '../worker/estimate.js';
import { insight } from '../worker/insights.js';

const fakeAI = (replies) => {
  const calls = [];
  return {
    calls,
    async run(model, input) {
      calls.push({ model, input });
      const next = replies.shift();
      if (next instanceof Error) throw next;
      return next;
    },
  };
};

test('provider: Workers AI by default, Claude when a key is set, AI_PROVIDER forces', () => {
  assert.equal(aiProvider({}), null);
  assert.equal(aiProvider({ AI: {} }), 'workers-ai');
  assert.equal(aiProvider({ AI: {}, ANTHROPIC_API_KEY: 'k' }), 'claude');
  assert.equal(aiProvider({ AI: {}, ANTHROPIC_API_KEY: 'k', AI_PROVIDER: 'workers-ai' }), 'workers-ai');
  assert.equal(aiProvider({ AI: {}, AI_PROVIDER: 'claude' }), 'workers-ai'); // no key, so Claude can't be used
});

test('parseJsonReply takes objects, bare JSON and JSON wrapped in text or fences', () => {
  assert.deepEqual(parseJsonReply({ a: 1 }), { a: 1 });
  assert.deepEqual(parseJsonReply('{"a":1}'), { a: 1 });
  assert.deepEqual(parseJsonReply('Here you go:\n```json\n{"a":{"b":2}}\n```'), { a: { b: 2 } });
  assert.throws(() => parseJsonReply('sorry'), /expected format/);
});

test('workersJson retries without JSON mode when it fails', async () => {
  const AI = fakeAI([new Error('JSON Mode couldn\'t be met'), { response: 'x {"ok":true} y' }]);
  const out = await workersJson({ AI }, 'm', { system: 's', content: 'c', schema: { type: 'object' } });
  assert.deepEqual(out, { ok: true });
  assert.equal(AI.calls.length, 2);
  assert.equal(AI.calls[0].input.response_format.type, 'json_schema');
  assert.equal(AI.calls[1].input.response_format, undefined);
});

test('food photo goes to the vision model as a data URL and comes back cleaned', async () => {
  const AI = fakeAI([{ response: { is_food: true, meal_name: 'Pilau', confidence: 'medium', notes: '',
    items: [{ name: 'Pilau', portion: '1 plate', kcal: 640.4, protein_g: 20, carbs_g: 90, fat_g: 22 }] } }]);
  const out = await estimateMeal({ AI }, { image: 'QUJD', mediaType: 'image/jpeg', note: '1 plate' });
  assert.equal(AI.calls[0].model, WORKERS_VISION_MODEL);
  const parts = AI.calls[0].input.messages[1].content;
  assert.equal(parts[1].image_url.url, 'data:image/jpeg;base64,QUJD');
  assert.match(parts[0].text, /1 plate/);
  assert.equal(out.kcal, 640);
  assert.equal(out.name, 'Pilau');
});

test('insights use the text model and are cached in KV', async () => {
  const store = new Map();
  const REMINDERS = { get: async (k) => (store.has(k) ? JSON.parse(store.get(k)) : null), put: async (k, v) => store.set(k, v) };
  const AI = fakeAI([{ response: { headline: 'Good week', points: ['You fasted 5 of 7 days.'], tip: '' } }]);
  const body = { kind: 'summary', facts: { fasting: { count: 5 }, period: { kind: 'week', label: 'This week' } } };
  const first = await insight({ AI, REMINDERS }, body);
  assert.equal(first.headline, 'Good week');
  assert.equal(AI.calls[0].model, WORKERS_TEXT_MODEL);
  const second = await insight({ AI, REMINDERS }, body);
  assert.equal(second.cached, true);
  assert.equal(AI.calls.length, 1);
});

test('friendly errors for limits', () => {
  assert.match(aiError({ status: 429 }, 'x'), /Too many/);
  assert.match(aiError(new Error('4006: you have used up your daily free allocation of 10,000 neurons'), 'x'), /allowance/);
  assert.equal(aiError({}, 'fallback'), 'fallback');
});

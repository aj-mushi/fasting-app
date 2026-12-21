// Cloudflare Worker: serves the app's static files and a small private API.
//
//   GET    /api/status            which features are set up (also checks the access code)
//   POST   /api/estimate          { image (base64 JPEG), note? } -> calorie estimate
//   POST   /api/meal-idea         { kcalLeft, prefs, ask, ... } -> one meal idea with groceries, see mealidea.js
//   POST   /api/describe          { text } -> the same shape as /api/estimate, from words ("two eggs and toast")
//   GET    /api/food/search?q=    packaged foods from Open Food Facts -> { items }
//   GET    /api/food/barcode?code= one product by barcode -> { found, item }
//   POST   /api/insights          { kind: 'summary'|'chart', chart?, help?, facts } -> { headline, points, tip }
//   PUT    /api/reminders         { deviceId, subscription, jobs: [{ at, title, body, tag, url }] }
//   DELETE /api/reminders         { deviceId }
//   POST   /api/reminders/test    { deviceId } -> sends a test notification now
//   /api/account/* and /api/sync  accounts and cloud backup, see accounts.js
//   /api/ticktick/*               TickTick tasks for fasts, see ticktick.js
//
// Every route takes either the access code (APP_TOKEN) or a signed-in session token as
// "Authorization: Bearer ...", except sign-in, which needs neither, and sign-up, which needs the
// access code so strangers can't make accounts on your server.
//
// A cron trigger runs every minute and sends each job whose time fell in the last minute.
// Secrets (set in the Cloudflare dashboard): APP_TOKEN. AI uses the Workers AI binding (AI) by default;
// an ANTHROPIC_API_KEY secret switches it to Claude (see ai.js).
// Optional: AI_PROVIDER, WORKERS_AI_MODEL, WORKERS_AI_VISION_MODEL, CLAUDE_MODEL, VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY (made and kept in KV if not set), VAPID_SUBJECT.

import { estimateMeal, describeMeal } from './estimate.js';
import { mealIdea } from './mealidea.js';
import { searchProducts, lookupBarcode, validCode } from './foodfacts.js';
import { insight, validRequest } from './insights.js';
import { aiProvider, aiError } from './ai.js';
import { sendPush, generateVapidKeys } from './webpush.js';
import { dueJobs, cleanJobs } from './jobs.js';
import * as accounts from './accounts.js';
import * as ticktick from './ticktick.js';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

const MAX_IMAGE_B64 = 6_000_000;

const bearer = (request) => (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
const isAccessCode = (token, env) => Boolean(env.APP_TOKEN) && accounts.sameString(token, env.APP_TOKEN);

const pushReady = (env) => Boolean(env.REMINDERS);

/** VAPID keys identify this server to push services. Made once and kept in KV unless set as secrets. */
let vapidKeys;
async function vapidKeyPair(env) {
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) return { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY };
  vapidKeys ??= (async () => {
    const stored = await env.REMINDERS.get('vapid', 'json');
    if (stored?.publicKey) return stored;
    const fresh = await generateVapidKeys();
    await env.REMINDERS.put('vapid', JSON.stringify(fresh));
    return fresh;
  })().catch((err) => { vapidKeys = undefined; throw err; });
  return vapidKeys;
}
const vapid = async (env, origin) => ({
  ...(await vapidKeyPair(env)),
  // Apple rejects pushes unless the subject is an https URL or mailto: address.
  subject: env.VAPID_SUBJECT || origin,
});

const deviceKey = (id) => `device:${id}`;
const validId = (id) => typeof id === 'string' && /^[\w-]{8,64}$/.test(id);

async function readIndex(env) {
  return (await env.REMINDERS.get('index', 'json')) ?? [];
}
async function writeIndex(env, ids) {
  await env.REMINDERS.put('index', JSON.stringify([...new Set(ids)]));
}

async function handleApi(request, env, url, ctx) {
  if (!env.APP_TOKEN) return json({ error: 'The server is missing its APP_TOKEN secret.' }, 503);
  const route = `${request.method} ${url.pathname}`;
  const token = bearer(request);
  const accountsReady = Boolean(env.DB);

  // TickTick sends the browser back here after sign-in; the state value identifies the account.
  if (route === 'GET /api/ticktick/callback') return ticktick.callback(env, url);

  if (route.startsWith('POST /api/account/') && ['signup', 'login'].includes(url.pathname.slice(13))) {
    if (!accountsReady) return json({ error: 'Accounts are not set up on the server yet.' }, 503);
    const body = await request.json().catch(() => null);
    if (!body) return json({ error: 'Expected a JSON body.' }, 400);
    await accounts.ensureSchema(env.DB);
    if (url.pathname === '/api/account/signup') {
      if (!isAccessCode(token, env)) return json({ error: 'Enter your server access code to create an account.' }, 401);
      return json(...(await accounts.signup(env, body)).reverse());
    }
    return json(...(await accounts.login(env, body)).reverse());
  }

  const user = isAccessCode(token, env) ? null : await accounts.userForToken(env, token);
  if (!user && !isAccessCode(token, env)) {
    return json({ error: token.length === 64 ? 'You were signed out. Sign in again.' : 'Wrong access code.', signedOut: token.length === 64 }, 401);
  }

  if (url.pathname === '/api/account' || url.pathname.startsWith('/api/account/') || url.pathname === '/api/sync') {
    if (!user) return json({ error: 'Sign in first.' }, 401);
    if (route === 'GET /api/account') return json({ user: { id: user.id, email: user.email, name: user.name } });
    const body = await request.json().catch(() => null);
    if (!body) return json({ error: 'Expected a JSON body.' }, 400);
    const result =
      route === 'PATCH /api/account' ? await accounts.updateAccount(env, user, { ...body, token })
      : route === 'DELETE /api/account' ? await accounts.deleteAccount(env, user, body)
      : route === 'POST /api/account/logout' ? await accounts.logout(env, token)
      : route === 'POST /api/sync' ? await accounts.sync(env, user, body)
      : [404, { error: 'Not found.' }];
    return json(...result.reverse());
  }

  if (url.pathname === '/api/ticktick' || url.pathname.startsWith('/api/ticktick/')) {
    if (!user) return json({ error: 'Sign in to your account to connect TickTick.' }, 401);
    const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
    const result =
      route === 'GET /api/ticktick' ? await ticktick.status(env, user)
      : route === 'POST /api/ticktick/connect' ? await ticktick.connect(env, user, url.origin)
      : route === 'POST /api/ticktick/fasts' ? await ticktick.syncFasts(env, user, body)
      : route === 'POST /api/ticktick/groceries' ? await ticktick.sendGroceries(env, user, body)
      : route === 'POST /api/ticktick/weekly' ? await ticktick.sendWeekly(env, user, body)
      : route === 'DELETE /api/ticktick' ? await ticktick.disconnect(env, user)
      : [404, { error: 'Not found.' }];
    return json(...result.reverse());
  }

  if (route === 'GET /api/status') {
    return json({
      ok: true,
      accounts: accountsReady,
      ticktick: ticktick.configured(env),
      ai: Boolean(aiProvider(env)),
      aiProvider: aiProvider(env),
      push: pushReady(env),
      vapidPublicKey: pushReady(env) ? (await vapidKeyPair(env)).publicKey : null,
    });
  }

  if (route === 'GET /api/food/search' || route === 'GET /api/food/barcode') {
    try {
      if (route === 'GET /api/food/search') return json(await searchProducts(url.searchParams.get('q'), ctx));
      const code = url.searchParams.get('code');
      if (!validCode(code)) return json({ error: 'That barcode doesn’t look right.' }, 400);
      return json(await lookupBarcode(code, ctx));
    } catch (err) {
      console.error('food lookup failed', err);
      return json({ error: err.message || 'Food lookup failed.' }, 502);
    }
  }

  const body = await request.json().catch(() => null);
  if (!body) return json({ error: 'Expected a JSON body.' }, 400);

  if (route === 'POST /api/describe') {
    if (!aiProvider(env)) return json({ error: 'AI is not set up on the server yet.' }, 503);
    const text = String(body.text ?? '').trim();
    if (!text) return json({ error: 'Say or type what you ate first.' }, 400);
    try {
      return json(await describeMeal(env, { text }));
    } catch (err) {
      console.error('describe failed', err);
      return json({ error: aiError(err, 'Estimate failed.') }, 502);
    }
  }

  if (route === 'POST /api/meal-idea') {
    if (!aiProvider(env)) return json({ error: 'AI is not set up on the server yet.' }, 503);
    try {
      return json(await mealIdea(env, body));
    } catch (err) {
      console.error('meal idea failed', err);
      return json({ error: aiError(err, 'No idea came back. Try again.') }, 502);
    }
  }

  if (route === 'POST /api/estimate') {
    if (!aiProvider(env)) return json({ error: 'Photo estimates are not set up on the server yet.' }, 503);
    if (typeof body.image !== 'string' || !body.image || body.image.length > MAX_IMAGE_B64) {
      return json({ error: 'Photo missing or too large.' }, 400);
    }
    const mediaType = ['image/jpeg', 'image/png', 'image/webp'].includes(body.mediaType) ? body.mediaType : 'image/jpeg';
    try {
      return json(await estimateMeal(env, { image: body.image, mediaType, note: String(body.note ?? '') }));
    } catch (err) {
      console.error('estimate failed', err);
      return json({ error: aiError(err, 'Estimate failed.') }, 502);
    }
  }

  if (route === 'POST /api/insights') {
    if (!aiProvider(env)) return json({ error: 'AI insights are not set up on the server yet.', setup: true }, 503);
    const problem = validRequest(body);
    if (problem) return json({ error: problem }, 400);
    try {
      return json(await insight(env, body));
    } catch (err) {
      console.error('insight failed', err);
      return json({ error: aiError(err, 'Insight failed.') }, 502);
    }
  }

  if (!pushReady(env)) return json({ error: 'Reminders are not set up on the server yet.' }, 503);
  if (!validId(body.deviceId)) return json({ error: 'Bad device id.' }, 400);

  if (route === 'PUT /api/reminders') {
    const sub = body.subscription;
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth || !/^https:\/\//.test(sub.endpoint)) {
      return json({ error: 'Bad push subscription.' }, 400);
    }
    const record = {
      subscription: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } },
      jobs: cleanJobs(body.jobs, Date.now()),
      origin: url.origin,
      updatedAt: Date.now(),
    };
    await env.REMINDERS.put(deviceKey(body.deviceId), JSON.stringify(record));
    const ids = await readIndex(env);
    if (!ids.includes(body.deviceId)) await writeIndex(env, [...ids, body.deviceId]);
    return json({ ok: true, scheduled: record.jobs.length });
  }

  if (route === 'DELETE /api/reminders') {
    await env.REMINDERS.delete(deviceKey(body.deviceId));
    await writeIndex(env, (await readIndex(env)).filter((id) => id !== body.deviceId));
    return json({ ok: true });
  }

  if (route === 'POST /api/reminders/test') {
    const record = await env.REMINDERS.get(deviceKey(body.deviceId), 'json');
    if (!record) return json({ error: 'This phone is not registered for reminders yet.' }, 404);
    let res;
    try {
      res = await sendPush(record.subscription, {
        title: 'Test reminder', body: 'Notifications are working. 🎉', tag: 'test', url: './#/settings',
      }, await vapid(env, record.origin));
    } catch (err) {
      return json({ error: `Could not reach the push service: ${err.message}` }, 502);
    }
    if (res.gone) await env.REMINDERS.delete(deviceKey(body.deviceId));
    return res.ok ? json({ ok: true }) : json({ error: `Push service answered ${res.status}.` }, 502);
  }

  return json({ error: 'Not found.' }, 404);
}

async function runReminders(env, scheduledTime) {
  if (!pushReady(env)) return;
  const ids = await readIndex(env);
  const gone = [];
  await Promise.all(ids.map(async (id) => {
    const record = await env.REMINDERS.get(deviceKey(id), 'json');
    if (!record) { gone.push(id); return; }
    for (const job of dueJobs(record.jobs, scheduledTime)) {
      try {
        const res = await sendPush(record.subscription, job, await vapid(env, record.origin));
        if (res.gone) { gone.push(id); await env.REMINDERS.delete(deviceKey(id)); return; }
        if (!res.ok) console.warn('push failed', id, res.status);
      } catch (err) {
        console.error('push error', id, err);
      }
    }
  }));
  if (gone.length) await writeIndex(env, ids.filter((id) => !gone.includes(id)));
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return handleApi(request, env, url, ctx);
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runReminders(env, event.scheduledTime));
  },
};

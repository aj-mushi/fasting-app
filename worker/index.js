// Cloudflare Worker: serves the app's static files and a small private API.
//
//   GET    /api/status            which features are set up (also checks the access code)
//   POST   /api/estimate          { image (base64 JPEG), note? } -> calorie estimate
//   PUT    /api/reminders         { deviceId, subscription, jobs: [{ at, title, body, tag, url }] }
//   DELETE /api/reminders         { deviceId }
//   POST   /api/reminders/test    { deviceId } -> sends a test notification now
//
// A cron trigger runs every minute and sends each job whose time fell in the last minute.
// Secrets (set in the Cloudflare dashboard): APP_TOKEN, ANTHROPIC_API_KEY.
// Optional: CLAUDE_MODEL, VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY (made and kept in KV if not set), VAPID_SUBJECT.

import { estimateMeal } from './estimate.js';
import { sendPush, generateVapidKeys } from './webpush.js';
import { dueJobs, cleanJobs } from './jobs.js';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

const MAX_IMAGE_B64 = 6_000_000;

function authorized(request, env) {
  const given = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const want = env.APP_TOKEN ?? '';
  if (!want || given.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= given.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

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

async function handleApi(request, env, url) {
  if (!env.APP_TOKEN) return json({ error: 'The server is missing its APP_TOKEN secret.' }, 503);
  if (!authorized(request, env)) return json({ error: 'Wrong access code.' }, 401);
  const route = `${request.method} ${url.pathname}`;

  if (route === 'GET /api/status') {
    return json({
      ok: true,
      ai: Boolean(env.ANTHROPIC_API_KEY),
      push: pushReady(env),
      vapidPublicKey: pushReady(env) ? (await vapidKeyPair(env)).publicKey : null,
    });
  }

  const body = await request.json().catch(() => null);
  if (!body) return json({ error: 'Expected a JSON body.' }, 400);

  if (route === 'POST /api/estimate') {
    if (!env.ANTHROPIC_API_KEY) return json({ error: 'Photo estimates are not set up on the server yet.' }, 503);
    if (typeof body.image !== 'string' || !body.image || body.image.length > MAX_IMAGE_B64) {
      return json({ error: 'Photo missing or too large.' }, 400);
    }
    const mediaType = ['image/jpeg', 'image/png', 'image/webp'].includes(body.mediaType) ? body.mediaType : 'image/jpeg';
    try {
      return json(await estimateMeal(env, { image: body.image, mediaType, note: String(body.note ?? '') }));
    } catch (err) {
      console.error('estimate failed', err);
      return json({ error: err?.status === 429 ? 'Too many requests. Try again in a minute.' : (err?.message || 'Estimate failed.') }, 502);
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
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return handleApi(request, env, url);
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runReminders(env, event.scheduledTime));
  },
};

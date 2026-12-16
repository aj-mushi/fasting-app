import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOUR, MINUTE, DAY } from '../public/js/lib/time.js';
import { planReminders } from '../public/js/lib/reminders.js';
import { sumKcal, macros, recentMeals, fitSize, mealsOn } from '../public/js/lib/food.js';
import { cleanJobs, dueJobs } from '../worker/jobs.js';
import { cleanEstimate } from '../worker/estimate.js';
import { encryptPayload, vapidJwt, generateVapidKeys, b64urlDecode, b64urlEncode, sendPush } from '../worker/webpush.js';

const base = { remindGoal: true, remindBeforeMin: 60, dailyStartTime: '', fastGoalHours: 16 };

test('reminders for an active fast', () => {
  const now = new Date(2026, 11, 13, 9, 0).getTime();
  const start = now - 10 * HOUR;
  const jobs = planReminders([{ start, end: null, goalHours: 16 }], base, now);
  assert.deepEqual(jobs.map((j) => j.tag), ['fast-soon', 'fast-goal']);
  assert.equal(jobs[1].at, start + 16 * HOUR);
  assert.equal(jobs[0].at, start + 15 * HOUR);
  // Goal already passed: nothing left to remind about.
  assert.equal(planReminders([{ start: now - 17 * HOUR, end: null, goalHours: 16 }], base, now).length, 0);
  // Turned off.
  assert.equal(planReminders([{ start, end: null, goalHours: 16 }], { ...base, remindGoal: false, remindBeforeMin: 0 }, now).length, 0);
});

test('daily start reminders skip the active fast and the past', () => {
  const now = new Date(2026, 11, 13, 21, 0).getTime(); // 9 PM
  const settings = { ...base, dailyStartTime: '20:00' };
  const idle = planReminders([], settings, now);
  assert.equal(idle.length, 14); // today's 8 PM already passed
  assert.equal(new Date(idle[0].at).getHours(), 20);
  assert.equal(new Date(idle[0].at).getDate(), 14);
  // A 36h fast that started at 8 PM today hides tomorrow's 8 PM nudge.
  const fasting = planReminders([{ start: now - HOUR, end: null, goalHours: 36 }], settings, now)
    .filter((j) => j.tag === 'fast-start');
  assert.equal(fasting.length, 13);
  assert.equal(new Date(fasting[0].at).getDate(), 15);
});

test('food helpers', () => {
  const items = [{ kcal: 300, protein: 10, carbs: 40, fat: 9 }, { kcal: 150, protein: 2 }];
  assert.equal(sumKcal(items), 450);
  assert.deepEqual(macros(items), { protein: 12, carbs: 40, fat: 9, fiber: 0, sugar: 0, sodium: 0 });
  const meals = [
    { name: 'Chapati', at: 3, kcal: 300 }, { name: 'chapati ', at: 2, kcal: 280 }, { name: 'Tea', at: 1, kcal: 80 },
  ];
  assert.deepEqual(recentMeals(meals).map((m) => m.kcal), [300, 80]);
  assert.deepEqual(fitSize(4032, 3024, 1024), { width: 1024, height: 768 });
  assert.deepEqual(fitSize(200, 100, 1024), { width: 200, height: 100 });
  const day = new Date(2026, 11, 13, 12).getTime();
  assert.equal(mealsOn([{ at: day, name: 'a' }, { at: day - DAY, name: 'b' }], day).length, 1);
});

test('server keeps clean jobs and sends each once', () => {
  const now = 1_000_000_000_000;
  const jobs = cleanJobs([
    { at: now + 5 * MINUTE + 30_000, title: 'x', body: 'y', tag: 't', url: 'https://evil.example' },
    { at: now - 10 * MINUTE },
    { at: 'soon' },
  ], now);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].url, './#/fast');
  const minute = (m) => now + m * MINUTE;
  const sentAt = [4, 5, 6, 7].filter((m) => dueJobs(jobs, minute(m)).length);
  assert.deepEqual(sentAt, [6]);
});

test('estimate cleanup', () => {
  const r = cleanEstimate({
    is_food: true, meal_name: 'Pilau', confidence: 'medium', notes: '',
    items: [{ name: 'Pilau', portion: '1 plate', kcal: 612.4, protein_g: 20, carbs_g: 90, fat_g: 18 }, { name: 'Kachumbari', kcal: -5 }],
  });
  assert.equal(r.kcal, 612);
  assert.equal(r.items[1].kcal, 0);
  assert.equal(r.isFood, true);
  assert.equal(cleanEstimate({ is_food: false, items: [] }).isFood, false);
});

// Decrypt like a browser would (RFC 8291), to prove the worker's encryption is right.
async function decrypt(body, uaKeys, authSecret) {
  const salt = body.slice(0, 16);
  const idlen = body[20];
  const asPublic = body.slice(21, 21 + idlen);
  const ciphertext = body.slice(21 + idlen);
  const uaPublic = new Uint8Array(await crypto.subtle.exportKey('raw', uaKeys.publicKey));
  const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, uaKeys.privateKey, 256));
  const hk = async (s, ikm, info, n) => new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: s, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
  const te = new TextEncoder();
  const info = new Uint8Array([...te.encode('WebPush: info\0'), ...uaPublic, ...asPublic]);
  const ikm = await hk(authSecret, secret, info, 32);
  const cek = await hk(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hk(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ciphertext));
  assert.equal(plain.at(-1), 2);
  return new TextDecoder().decode(plain.slice(0, -1));
}

test('web push payload round trip and VAPID signature', async () => {
  const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const sub = {
    endpoint: 'https://web.push.apple.com/abc',
    keys: { p256dh: b64urlEncode(await crypto.subtle.exportKey('raw', ua.publicKey)), auth: b64urlEncode(auth) },
  };
  const body = await encryptPayload(sub, '{"title":"Hi"}');
  assert.equal(new DataView(body.buffer).getUint32(16), 4096);
  assert.equal(await decrypt(body, ua, auth), '{"title":"Hi"}');

  const vapid = await generateVapidKeys();
  assert.equal(b64urlDecode(vapid.publicKey).length, 65);
  const jwt = await vapidJwt({ audience: 'https://web.push.apple.com', subject: 'https://fasting.example', ...vapid });
  const [h, c, sig] = jwt.split('.');
  const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(c)));
  assert.equal(claims.aud, 'https://web.push.apple.com');
  const pub = await crypto.subtle.importKey('raw', b64urlDecode(vapid.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, b64urlDecode(sig), new TextEncoder().encode(`${h}.${c}`)));

  // Request shape sent to the push service.
  let seen;
  const res = await sendPush(sub, { title: 'Hi' }, { ...vapid, subject: 'https://fasting.example' }, {
    fetchImpl: async (url, init) => { seen = { url, init }; return new Response(null, { status: 201 }); },
  });
  assert.ok(res.ok);
  assert.equal(seen.init.headers['Content-Encoding'], 'aes128gcm');
  assert.match(seen.init.headers.Authorization, /^vapid t=.+, k=/);
  assert.equal(await decrypt(seen.init.body, ua, auth), '{"title":"Hi"}');
});

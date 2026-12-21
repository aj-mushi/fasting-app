import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { tickDate, formatHours, taskFor, plan, syncFasts, callback, connect } from '../worker/ticktick.js';

const H = 3600_000;

test('dates and titles in TickTick format', () => {
  assert.equal(tickDate(Date.UTC(2026, 11, 14, 3, 0, 0)), '2026-12-14T03:00:00+0000');
  assert.equal(formatHours(16 * H + 5 * 60_000), '16h 05m');
  const start = Date.UTC(2026, 11, 14, 20);
  const open = taskFor({ start, end: null, goalHours: 16 }, 'Africa/Dar_es_Salaam');
  assert.equal(open.title, 'Fast · 16h goal');
  assert.equal(open.dueDate, '2026-12-15T12:00:00+0000');
  assert.deepEqual(open.reminders, ['TRIGGER:PT0S']);
  assert.equal(open.timeZone, 'Africa/Dar_es_Salaam');
  const done = taskFor({ start, end: start + 17 * H + 30 * 60_000, goalHours: 16 }, 'UTC');
  assert.equal(done.title, 'Fasted 17h 30m (16h goal)');
});

test('plan creates, updates and completes the right tasks', () => {
  const now = Date.UTC(2026, 11, 14, 12);
  const fasts = [
    { id: 'new', start: now - H, end: null, goalHours: 16 },
    { id: 'old', start: now - 5 * 24 * H, end: null, goalHours: 16 },        // too old for a new task
    { id: 'endedNoTask', start: now - 20 * H, end: now - H, goalHours: 16 },  // ended before connecting
    { id: 'moved', start: now - 2 * H, end: null, goalHours: 18 },
    { id: 'ended', start: now - 18 * H, end: now, goalHours: 16 },
    { id: 'gone', start: now - 30 * H, end: now - 10 * H, goalHours: 16 },
  ];
  const tasks = [
    { fast_id: 'moved', start: now - 2 * H, goal_hours: 16, done: 0 },
    { fast_id: 'ended', start: now - 18 * H, goal_hours: 16, done: 0 },
    { fast_id: 'gone', start: now - 30 * H, goal_hours: 16, done: 1 },
  ];
  assert.deepEqual(plan(fasts, tasks, now).map((s) => `${s.action}:${s.fast.id}`), ['create:new', 'update:moved', 'complete:ended']);
});

// A tiny stand-in for Cloudflare D1 on top of Node's SQLite.
function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { db.prepare(sql).run(...args); return {}; },
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
  });
  return { prepare: (sql) => stmt(sql), batch: async (list) => Promise.all(list.map((s) => s.run())) };
}

test('connect, callback and sync against a fake TickTick', async () => {
  const env = { DB: fakeD1(), TICKTICK_CLIENT_ID: 'cid', TICKTICK_CLIENT_SECRET: 'secret' };
  const user = { id: 'u1' };
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    calls.push(`${init.method ?? 'GET'} ${url}`);
    if (url === 'https://ticktick.com/oauth/token') {
      assert.equal(init.headers.Authorization, `Basic ${btoa('cid:secret')}`);
      assert.equal(new URLSearchParams(init.body).get('code'), 'abc');
      return new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 });
    }
    assert.equal(init.headers.Authorization, 'Bearer tok');
    if (url.endsWith('/open/v1/task')) return new Response(JSON.stringify({ id: 't1', projectId: 'inbox1' }), { status: 200 });
    return new Response('', { status: 200 });
  };
  try {
    const [, { url }] = await connect(env, user, 'https://app.test');
    const state = new URL(url).searchParams.get('state');
    assert.equal(new URL(url).searchParams.get('redirect_uri'), 'https://app.test/api/ticktick/callback');

    const bad = await callback(env, new URL('https://app.test/api/ticktick/callback?code=abc&state=nope'));
    assert.match(bad.headers.get('Location'), /ticktick=expired/);
    const ok = await callback(env, new URL(`https://app.test/api/ticktick/callback?code=abc&state=${state}`));
    assert.equal(ok.headers.get('Location'), 'https://app.test/#/settings?ticktick=connected');

    const start = Date.now() - H;
    let [, r] = await syncFasts(env, user, { timeZone: 'UTC', fasts: [{ id: 'f1', start, end: null, goalHours: 16 }] });
    assert.deepEqual(r, { created: 1, updated: 0, completed: 0 });
    [, r] = await syncFasts(env, user, { fasts: [{ id: 'f1', start, end: null, goalHours: 16 }] });
    assert.deepEqual(r, { created: 0, updated: 0, completed: 0 });
    [, r] = await syncFasts(env, user, { fasts: [{ id: 'f1', start, end: Date.now(), goalHours: 16 }] });
    assert.deepEqual(r, { created: 0, updated: 0, completed: 1 });
    assert.ok(calls.includes('POST https://api.ticktick.com/open/v1/project/inbox1/task/t1/complete'));

    // TickTick revoking the token disconnects instead of failing forever.
    globalThis.fetch = async () => new Response('', { status: 401 });
    const [status, res] = await syncFasts(env, user, { fasts: [{ id: 'f2', start: Date.now(), end: null, goalHours: 16 }] });
    assert.equal(status, 409);
    assert.ok(res.disconnected);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('weekTask trims and defaults', async () => {
  const { weekTask } = await import('../worker/ticktick.js');
  assert.equal(weekTask({}).title, 'Funga week');
  assert.equal(weekTask({ timeZone: 'bad zone!' }).timeZone, 'UTC');
  assert.equal(weekTask({ title: 'x'.repeat(200) }).title.length, 80);
});

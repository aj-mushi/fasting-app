// TickTick: each fast becomes a task in TickTick ("Fast · 16h goal", due when the goal is reached,
// with a reminder then), and is completed there when you end the fast.
//
//   GET    /api/ticktick              -> { configured, connected, connectedAt }
//   POST   /api/ticktick/connect      -> { url }  (open it to sign in to TickTick)
//   GET    /api/ticktick/callback     TickTick sends the browser back here after sign-in
//   POST   /api/ticktick/fasts        { timeZone, fasts: [{ id, start, end, goalHours }] } -> { created, updated, completed }
//   POST   /api/ticktick/groceries    { items: ["Rice · 2 kg"], title?, timeZone? } -> { taskId, count } (one checklist task)
//   POST   /api/ticktick/weekly       { weekKey: '2026-12-20', title, content, timeZone? } -> { taskId } or { skipped }
//   DELETE /api/ticktick              disconnect
//
// Needs an app registered at developer.ticktick.com (secrets TICKTICK_CLIENT_ID and
// TICKTICK_CLIENT_SECRET) and a signed-in account. Tokens are kept in D1 next to the account.

const AUTH_URL = 'https://ticktick.com/oauth/authorize';
const TOKEN_URL = 'https://ticktick.com/oauth/token';
const API = 'https://api.ticktick.com/open/v1';
const SCOPE = 'tasks:write tasks:read';
const STATE_TTL = 15 * 60_000;
const NEW_FAST_WINDOW = 2 * 24 * 3600_000; // only fasts started in the last 2 days get a new task

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS ticktick (
     user_id TEXT PRIMARY KEY, access_token TEXT, state TEXT, state_at INTEGER, connected_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS ticktick_tasks (
     user_id TEXT NOT NULL, fast_id TEXT NOT NULL, task_id TEXT NOT NULL, project_id TEXT NOT NULL,
     start INTEGER NOT NULL, goal_hours REAL NOT NULL, done INTEGER NOT NULL DEFAULT 0,
     PRIMARY KEY (user_id, fast_id))`,
  `CREATE TABLE IF NOT EXISTS ticktick_weeks (
     user_id TEXT NOT NULL, week_key TEXT NOT NULL, task_id TEXT, sent_at INTEGER NOT NULL,
     PRIMARY KEY (user_id, week_key))`,
];

let schemaReady;
export function ensureSchema(db) {
  schemaReady ??= db.batch(SCHEMA.map((s) => db.prepare(s))).catch((err) => { schemaReady = undefined; throw err; });
  return schemaReady;
}

export const configured = (env) => Boolean(env.TICKTICK_CLIENT_ID && env.TICKTICK_CLIENT_SECRET && env.DB);
const redirectUri = (origin) => `${origin}/api/ticktick/callback`;

// ---------- Pure helpers (tests/ticktick.test.js) ----------

/** TickTick wants yyyy-MM-dd'T'HH:mm:ssZ, e.g. 2026-12-14T03:00:00+0000. */
export const tickDate = (ms) => `${new Date(ms).toISOString().slice(0, 19)}+0000`;

export function formatHours(ms) {
  const mins = Math.max(0, Math.round(ms / 60_000));
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`;
}

/** The TickTick task for a fast. */
export function taskFor(fast, timeZone) {
  const goalAt = fast.start + fast.goalHours * 3600_000;
  const ended = Number.isFinite(fast.end);
  return {
    title: ended
      ? `Fasted ${formatHours(fast.end - fast.start)} (${fast.goalHours}h goal)`
      : `Fast · ${fast.goalHours}h goal`,
    content: ended
      ? `Ended ${fast.end >= goalAt ? 'after reaching' : 'before'} the ${fast.goalHours}h goal.`
      : `Started your ${fast.goalHours}h fast. This is due when you reach the goal. Logged by Funga.`,
    startDate: tickDate(fast.start),
    dueDate: tickDate(goalAt),
    isAllDay: false,
    timeZone,
    reminders: ['TRIGGER:PT0S'],
  };
}

/**
 * What to do for each fast, given the tasks already made.
 * Returns [{ action: 'create' | 'update' | 'complete', fast, task? }].
 */
export function plan(fasts, tasks, now) {
  const byFast = new Map(tasks.map((t) => [t.fast_id, t]));
  const out = [];
  for (const f of fasts) {
    if (typeof f?.id !== 'string' || !Number.isFinite(f.start) || !(f.goalHours > 0)) continue;
    const task = byFast.get(f.id);
    const ended = Number.isFinite(f.end);
    if (!task) {
      if (!ended && now - f.start < NEW_FAST_WINDOW) out.push({ action: 'create', fast: f });
    } else if (!task.done) {
      if (ended) out.push({ action: 'complete', fast: f, task });
      else if (task.start !== f.start || task.goal_hours !== f.goalHours) out.push({ action: 'update', fast: f, task });
    }
  }
  return out;
}

// ---------- TickTick calls ----------

class TickTickError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function call(token, method, path, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new TickTickError(res.status, `TickTick answered ${res.status}.`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

// ---------- Handlers ----------

export async function status(env, user) {
  if (!configured(env)) return [200, { configured: false, connected: false }];
  await ensureSchema(env.DB);
  const row = await env.DB.prepare('SELECT connected_at FROM ticktick WHERE user_id = ? AND access_token IS NOT NULL')
    .bind(user.id).first();
  return [200, { configured: true, connected: Boolean(row), connectedAt: row?.connected_at ?? null }];
}

export async function connect(env, user, origin) {
  if (!configured(env)) return [503, { error: 'TickTick is not set up on the server yet (see docs/TICKTICK.md).' }];
  await ensureSchema(env.DB);
  const state = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO ticktick (user_id, state, state_at) VALUES (?1, ?2, ?3)
     ON CONFLICT (user_id) DO UPDATE SET state = ?2, state_at = ?3`,
  ).bind(user.id, state, Date.now()).run();
  const q = new URLSearchParams({
    client_id: env.TICKTICK_CLIENT_ID, scope: SCOPE, state, redirect_uri: redirectUri(origin), response_type: 'code',
  });
  return [200, { url: `${AUTH_URL}?${q}` }];
}

/** TickTick redirects the browser here. Answers with a redirect back into the app. */
export async function callback(env, url) {
  const back = (result) => Response.redirect(`${url.origin}/#/settings?ticktick=${result}`, 302);
  if (!configured(env)) return back('error');
  await ensureSchema(env.DB);
  const state = url.searchParams.get('state') ?? '';
  const code = url.searchParams.get('code');
  const row = state && await env.DB.prepare('SELECT user_id, state_at FROM ticktick WHERE state = ?').bind(state).first();
  if (!row || Date.now() - row.state_at > STATE_TTL) return back('expired');
  if (!code) return back('cancelled');

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${btoa(`${env.TICKTICK_CLIENT_ID}:${env.TICKTICK_CLIENT_SECRET}`)}`,
    },
    body: new URLSearchParams({ code, grant_type: 'authorization_code', scope: SCOPE, redirect_uri: redirectUri(url.origin) }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.access_token) {
    console.error('TickTick token exchange failed', res.status, data);
    return back('error');
  }
  await env.DB.prepare('UPDATE ticktick SET access_token = ?, state = NULL, connected_at = ? WHERE user_id = ?')
    .bind(data.access_token, Date.now(), row.user_id).run();
  return back('connected');
}

export async function disconnect(env, user) {
  if (env.DB) {
    await ensureSchema(env.DB);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM ticktick WHERE user_id = ?').bind(user.id),
      env.DB.prepare('DELETE FROM ticktick_tasks WHERE user_id = ?').bind(user.id),
    ]);
  }
  return [200, { ok: true }];
}

/** Bring TickTick in line with the phone's recent fasts. */
export async function syncFasts(env, user, body) {
  if (!configured(env)) return [200, { skipped: 'not configured' }];
  await ensureSchema(env.DB);
  const conn = await env.DB.prepare('SELECT access_token FROM ticktick WHERE user_id = ? AND access_token IS NOT NULL')
    .bind(user.id).first();
  if (!conn) return [200, { skipped: 'not connected' }];

  const fasts = Array.isArray(body.fasts) ? body.fasts.slice(0, 20) : [];
  const timeZone = typeof body.timeZone === 'string' && /^[\w+\-/]{1,64}$/.test(body.timeZone) ? body.timeZone : 'UTC';
  const ids = fasts.map((f) => String(f?.id ?? ''));
  const { results: tasks } = ids.length
    ? await env.DB.prepare(`SELECT * FROM ticktick_tasks WHERE user_id = ? AND fast_id IN (${ids.map(() => '?').join(',')})`)
      .bind(user.id, ...ids).all()
    : { results: [] };

  const counts = { created: 0, updated: 0, completed: 0 };
  try {
    for (const step of plan(fasts, tasks, Date.now())) {
      const { fast, task } = step;
      const fields = taskFor(fast, timeZone);
      if (step.action === 'create') {
        const made = await call(conn.access_token, 'POST', '/task', fields);
        await env.DB.prepare(
          `INSERT OR REPLACE INTO ticktick_tasks (user_id, fast_id, task_id, project_id, start, goal_hours, done)
           VALUES (?, ?, ?, ?, ?, ?, 0)`,
        ).bind(user.id, fast.id, made.id, made.projectId, fast.start, fast.goalHours).run();
        counts.created++;
      } else if (step.action === 'update') {
        await call(conn.access_token, 'POST', `/task/${task.task_id}`, { ...fields, id: task.task_id, projectId: task.project_id });
        await env.DB.prepare('UPDATE ticktick_tasks SET start = ?, goal_hours = ? WHERE user_id = ? AND fast_id = ?')
          .bind(fast.start, fast.goalHours, user.id, fast.id).run();
        counts.updated++;
      } else {
        // Rename it to the result, then tick it off.
        await call(conn.access_token, 'POST', `/task/${task.task_id}`, { ...fields, id: task.task_id, projectId: task.project_id })
          .catch(() => {});
        await call(conn.access_token, 'POST', `/project/${task.project_id}/task/${task.task_id}/complete`);
        await env.DB.prepare('UPDATE ticktick_tasks SET done = 1 WHERE user_id = ? AND fast_id = ?').bind(user.id, fast.id).run();
        counts.completed++;
      }
    }
  } catch (err) {
    if (err instanceof TickTickError && err.status === 401) {
      await env.DB.prepare('UPDATE ticktick SET access_token = NULL WHERE user_id = ?').bind(user.id).run();
      return [409, { error: 'TickTick signed you out. Connect it again on the You page.', disconnected: true }];
    }
    console.error('TickTick sync failed', err);
    return [502, { error: err.message || 'Could not reach TickTick.', ...counts }];
  }
  return [200, counts];
}

// ---------- Grocery list ----------

/** The TickTick checklist task for a grocery list. Pure, for tests. */
export function groceryTask(lines, { title, timeZone } = {}) {
  const items = (Array.isArray(lines) ? lines : [])
    .map((l) => String(l ?? '').replace(/\s+/g, ' ').trim().slice(0, 100)).filter(Boolean).slice(0, 60);
  return {
    title: String(title ?? '').trim().slice(0, 80) || 'Groceries',
    kind: 'CHECKLIST',
    content: 'From your Funga grocery list.',
    timeZone: timeZone || 'UTC',
    items: items.map((t, i) => ({ title: t, status: 0, sortOrder: i })),
  };
}

/** POST /api/ticktick/groceries { items: ["Rice · 2 kg", ...], title?, timeZone? } -> { taskId, count } */
export async function sendGroceries(env, user, body) {
  if (!configured(env)) return [503, { error: 'TickTick is not set up on the server yet.' }];
  await ensureSchema(env.DB);
  const conn = await env.DB.prepare('SELECT access_token FROM ticktick WHERE user_id = ? AND access_token IS NOT NULL')
    .bind(user.id).first();
  if (!conn) return [409, { error: 'Connect TickTick on the You page first.', disconnected: true }];
  const timeZone = typeof body.timeZone === 'string' && /^[\w+\-/]{1,64}$/.test(body.timeZone) ? body.timeZone : 'UTC';
  const task = groceryTask(body.items, { title: body.title, timeZone });
  if (!task.items.length) return [400, { error: 'The list is empty.' }];
  try {
    const made = await call(conn.access_token, 'POST', '/task', task);
    return [200, { taskId: made?.id ?? null, count: task.items.length }];
  } catch (err) {
    if (err instanceof TickTickError && err.status === 401) {
      await env.DB.prepare('UPDATE ticktick SET access_token = NULL WHERE user_id = ?').bind(user.id).run();
      return [409, { error: 'TickTick signed you out. Connect it again on the You page.', disconnected: true }];
    }
    console.error('TickTick groceries failed', err);
    return [502, { error: err.message || 'Could not reach TickTick.' }];
  }
}

// ---------- Sunday weekly report ----------

/** The TickTick task for a weekly report. Pure, for tests. */
export function weekTask({ title, content, timeZone } = {}) {
  return {
    title: String(title ?? '').trim().slice(0, 80) || 'Funga week',
    content: String(content ?? '').slice(0, 1500),
    timeZone: typeof timeZone === 'string' && /^[\w+\-/]{1,64}$/.test(timeZone) ? timeZone : 'UTC',
  };
}

/** POST /api/ticktick/weekly: one task per week; a week already sent is skipped. */
export async function sendWeekly(env, user, body) {
  if (!configured(env)) return [503, { error: 'TickTick is not set up on the server yet.' }];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.weekKey ?? ''))) return [400, { error: 'Bad week.' }];
  await ensureSchema(env.DB);
  const conn = await env.DB.prepare('SELECT access_token FROM ticktick WHERE user_id = ? AND access_token IS NOT NULL')
    .bind(user.id).first();
  if (!conn) return [409, { error: 'Connect TickTick on the You page first.', disconnected: true }];
  const seen = await env.DB.prepare('SELECT task_id FROM ticktick_weeks WHERE user_id = ? AND week_key = ?')
    .bind(user.id, body.weekKey).first();
  if (seen) return [200, { skipped: true, taskId: seen.task_id }];
  try {
    const made = await call(conn.access_token, 'POST', '/task', weekTask(body));
    await env.DB.prepare('INSERT OR IGNORE INTO ticktick_weeks (user_id, week_key, task_id, sent_at) VALUES (?, ?, ?, ?)')
      .bind(user.id, body.weekKey, made?.id ?? null, Date.now()).run();
    return [200, { taskId: made?.id ?? null }];
  } catch (err) {
    if (err instanceof TickTickError && err.status === 401) {
      await env.DB.prepare('UPDATE ticktick SET access_token = NULL WHERE user_id = ?').bind(user.id).run();
      return [409, { error: 'TickTick signed you out. Connect it again on the You page.', disconnected: true }];
    }
    console.error('TickTick weekly report failed', err);
    return [502, { error: err.message || 'Could not reach TickTick.' }];
  }
}

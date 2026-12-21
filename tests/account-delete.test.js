import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ensureSchema, signup, sync, deleteAccount } from '../worker/accounts.js';
import { ensureSchema as ensureTickTick } from '../worker/ticktick.js';

function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { db.prepare(sql).run(...args); return {}; },
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
  });
  return { raw: db, prepare: (sql) => stmt(sql), batch: async (list) => { for (const s of list) await s.run(); return []; } };
}

const count = (db, table, id) => db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${table === 'users' ? 'id' : 'user_id'} = ?`).get(id).n;

test('deleting an account removes the user, sessions, backup and TickTick link, and needs the password', async () => {
  const env = { DB: fakeD1() };
  await ensureSchema(env.DB);
  const [status, { user }] = await signup(env, { email: 'a@example.com', name: 'A', password: 'long enough pw' });
  assert.equal(status, 200);
  const row = env.DB.raw.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  await sync(env, row, { cursor: 0, changes: [{ store: 'fasts', id: 'f1', data: { start: 1 }, updatedAt: 5 }] });
  await ensureTickTick(env.DB);
  env.DB.raw.prepare('INSERT INTO ticktick (user_id, access_token) VALUES (?, ?)').run(user.id, 'tok');
  env.DB.raw.prepare("INSERT INTO ticktick_weeks (user_id, week_key, sent_at) VALUES (?, 'w', 1)").run(user.id);
  assert.equal(count(env.DB, 'records', user.id), 1);

  const [bad] = await deleteAccount(env, row, { password: 'wrong' });
  assert.equal(bad, 403);
  assert.equal(count(env.DB, 'users', user.id), 1);

  const [ok] = await deleteAccount(env, row, { password: 'long enough pw' });
  assert.equal(ok, 200);
  for (const t of ['users', 'sessions', 'records', 'ticktick', 'ticktick_weeks', 'ticktick_tasks']) {
    assert.equal(count(env.DB, t, user.id), 0, t);
  }
});

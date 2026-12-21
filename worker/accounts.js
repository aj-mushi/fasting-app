// Accounts and cloud backup, stored in Cloudflare D1 (binding DB).
//
//   POST   /api/account/signup    { name, email, password }  needs the access code -> { token, user }
//   POST   /api/account/login     { email, password }                                -> { token, user }
//   GET    /api/account                                                              -> { user }
//   PATCH  /api/account           { name?, email?, password (current), newPassword? } -> { user }
//   POST   /api/account/logout
//   DELETE /api/account           { password }   deletes the account, all its backed-up data and its TickTick link
//   POST   /api/sync              { cursor, changes: [{ store, id, data, updatedAt, deleted }] }
//                                 -> { cursor, changes: [...], more }
//
// Passwords are hashed with PBKDF2-SHA256 (100,000 rounds, the most Workers allow) and a random salt.
// Sign-in returns a random session token; only its SHA-256 hash is stored.
// Backed-up records keep the newest version by updatedAt. Each write gets a per-user revision
// number (rev), so a phone asks only for what changed since the last revision it saw.

import { ensureSchema as ensureTickTickTables } from './ticktick.js';

const enc = new TextEncoder();
const PBKDF2_ROUNDS = 100_000;
const MAX_FAILS = 10;
const LOCK_MS = 15 * 60_000;
export const SYNC_STORES = ['fasts', 'weights', 'water', 'meals', 'moods', 'settings'];
const MAX_PUSH = 200;
const PULL_LIMIT = 300;
const MAX_RECORD_BYTES = 1_500_000;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
     id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL DEFAULT '',
     pw_hash TEXT NOT NULL, pw_salt TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0,
     fails INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (
     token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, last_used INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS records (
     user_id TEXT NOT NULL, store TEXT NOT NULL, id TEXT NOT NULL, data TEXT,
     updated_at INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL,
     PRIMARY KEY (user_id, store, id))`,
  `CREATE INDEX IF NOT EXISTS records_rev ON records (user_id, rev)`,
];

let schemaReady;
/** Tables are made on first use, so there is no migration step to run when deploying. */
export function ensureSchema(db) {
  schemaReady ??= db.batch(SCHEMA.map((s) => db.prepare(s))).catch((err) => { schemaReady = undefined; throw err; });
  return schemaReady;
}

// ---------- Pure helpers (tested in tests/accounts.test.js) ----------

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (s) => Uint8Array.from(s.match(/../g), (h) => parseInt(h, 16));

export async function hashPassword(password, saltHex = hex(crypto.getRandomValues(new Uint8Array(16)))) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: unhex(saltHex), iterations: PBKDF2_ROUNDS }, key, 256);
  return { hash: hex(bits), salt: saltHex };
}

export function sameString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyPassword(password, { pw_hash, pw_salt }) {
  return sameString((await hashPassword(password, pw_salt)).hash, pw_hash);
}

export const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
export const newToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));

export const normalEmail = (email) => String(email ?? '').trim().toLowerCase();
export const validEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 200;

export function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < 8) return 'Use a password of at least 8 characters.';
  if (password.length > 200) return 'That password is too long.';
  return null;
}

/** Keep only well-formed records from a phone. */
export function cleanChanges(changes) {
  if (!Array.isArray(changes)) return [];
  const out = [];
  for (const c of changes.slice(0, MAX_PUSH)) {
    if (!SYNC_STORES.includes(c?.store) || typeof c.id !== 'string' || !c.id || c.id.length > 100) continue;
    if (!Number.isFinite(c.updatedAt)) continue;
    const deleted = Boolean(c.deleted);
    const data = deleted ? null : JSON.stringify(c.data ?? null);
    if (!deleted && (data === 'null' || data.length > MAX_RECORD_BYTES)) continue;
    out.push({ store: c.store, id: c.id, data, updatedAt: Math.round(c.updatedAt), deleted });
  }
  return out;
}

const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name });

// ---------- Handlers ----------

/** The signed-in user for a session token, or null. */
export async function userForToken(env, token) {
  if (!env.DB || !token || !/^[0-9a-f]{64}$/.test(token)) return null;
  await ensureSchema(env.DB);
  const tokenHash = await sha256(token);
  const user = await env.DB.prepare(
    'SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?').bind(tokenHash).first();
  if (user) {
    // Note when it was last used, at most once an hour.
    await env.DB.prepare('UPDATE sessions SET last_used = ?1 WHERE token_hash = ?2 AND last_used < ?1 - 3600000')
      .bind(Date.now(), tokenHash).run();
  }
  return user ?? null;
}

async function startSession(env, user) {
  const token = newToken();
  const now = Date.now();
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, last_used) VALUES (?, ?, ?, ?)')
    .bind(await sha256(token), user.id, now, now).run();
  return { token, user: publicUser(user) };
}

export async function signup(env, body) {
  const email = normalEmail(body.email);
  const name = String(body.name ?? '').trim().slice(0, 80);
  if (!validEmail(email)) return [400, { error: 'Enter a valid email address.' }];
  const problem = passwordProblem(body.password);
  if (problem) return [400, { error: problem }];
  const exists = await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first();
  if (exists) return [409, { error: 'There is already an account with that email. Sign in instead.' }];
  const { hash, salt } = await hashPassword(body.password);
  const user = { id: crypto.randomUUID(), email, name };
  await env.DB.prepare('INSERT INTO users (id, email, name, pw_hash, pw_salt, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(user.id, email, name, hash, salt, Date.now()).run();
  return [200, await startSession(env, user)];
}

export async function login(env, body) {
  const email = normalEmail(body.email);
  const wrong = [401, { error: 'Wrong email or password.' }];
  const user = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  if (!user || typeof body.password !== 'string') {
    if (typeof body.password === 'string') await hashPassword(body.password); // same timing either way
    return wrong;
  }
  const now = Date.now();
  if (user.locked_until > now) {
    return [429, { error: `Too many wrong passwords. Try again in ${Math.ceil((user.locked_until - now) / 60_000)} minutes.` }];
  }
  if (!(await verifyPassword(body.password, user))) {
    const fails = user.fails + 1;
    await env.DB.prepare('UPDATE users SET fails = ?, locked_until = ? WHERE id = ?')
      .bind(fails >= MAX_FAILS ? 0 : fails, fails >= MAX_FAILS ? now + LOCK_MS : 0, user.id).run();
    return wrong;
  }
  if (user.fails) await env.DB.prepare('UPDATE users SET fails = 0 WHERE id = ?').bind(user.id).run();
  return [200, await startSession(env, user)];
}

export async function updateAccount(env, user, body) {
  const changes = {};
  if (body.name != null) changes.name = String(body.name).trim().slice(0, 80);
  const needsPassword = body.email != null || body.newPassword != null;
  if (needsPassword && !(typeof body.password === 'string' && (await verifyPassword(body.password, user)))) {
    return [403, { error: 'Your current password is not right.' }];
  }
  if (body.email != null) {
    const email = normalEmail(body.email);
    if (!validEmail(email)) return [400, { error: 'Enter a valid email address.' }];
    if (email !== user.email) {
      const taken = await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first();
      if (taken) return [409, { error: 'Another account already uses that email.' }];
    }
    changes.email = email;
  }
  const stmts = [];
  if (body.newPassword != null) {
    const problem = passwordProblem(body.newPassword);
    if (problem) return [400, { error: problem }];
    const { hash, salt } = await hashPassword(body.newPassword);
    changes.pw_hash = hash;
    changes.pw_salt = salt;
  }
  const keys = Object.keys(changes);
  if (keys.length) {
    stmts.push(env.DB.prepare(`UPDATE users SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`)
      .bind(...keys.map((k) => changes[k]), user.id));
  }
  if (changes.pw_hash && body.token) {
    // A new password signs out every other phone.
    stmts.push(env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(user.id, await sha256(body.token)));
  }
  if (stmts.length) await env.DB.batch(stmts);
  return [200, { user: publicUser({ ...user, ...changes }) }];
}

export async function logout(env, token) {
  await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
  return [200, { ok: true }];
}

export async function deleteAccount(env, user, body) {
  if (!(typeof body.password === 'string' && (await verifyPassword(body.password, user)))) {
    return [403, { error: 'Your password is not right.' }];
  }
  // TickTick tables are made by ticktick.js on first use; make sure they exist so the batch can't fail.
  await ensureTickTickTables(env.DB);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM ticktick WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM ticktick_tasks WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM ticktick_weeks WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM records WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id),
  ]);
  return [200, { ok: true }];
}

/** Save the phone's changes (newest wins), then send back everything newer than its cursor. */
export async function sync(env, user, body) {
  const incoming = cleanChanges(body.changes);
  const cursor = Number.isFinite(body.cursor) ? body.cursor : 0;

  if (incoming.length) {
    // Reserve a block of revision numbers, then write each record with its own.
    const { rev: top } = await env.DB.prepare('UPDATE users SET rev = rev + ? WHERE id = ? RETURNING rev')
      .bind(incoming.length, user.id).first();
    const first = top - incoming.length + 1;
    await env.DB.batch(incoming.map((c, i) => env.DB.prepare(
      `INSERT INTO records (user_id, store, id, data, updated_at, deleted, rev) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, store, id) DO UPDATE SET
         data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted, rev = excluded.rev
       WHERE excluded.updated_at > records.updated_at`,
    ).bind(user.id, c.store, c.id, c.data, c.updatedAt, c.deleted ? 1 : 0, first + i)));
  }

  const { results } = await env.DB.prepare(
    'SELECT store, id, data, updated_at, deleted, rev FROM records WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ?',
  ).bind(user.id, cursor, PULL_LIMIT + 1).all();
  const more = results.length > PULL_LIMIT;
  const rows = results.slice(0, PULL_LIMIT);
  return [200, {
    cursor: rows.length ? rows[rows.length - 1].rev : cursor,
    more,
    changes: rows.map((r) => ({
      store: r.store, id: r.id, updatedAt: r.updated_at, deleted: Boolean(r.deleted),
      data: r.deleted ? null : JSON.parse(r.data),
    })),
  }];
}

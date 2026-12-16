// App lock helpers with no DOM, so they can be tested in Node.
// The PIN itself is never stored: only a random salt and a PBKDF2-SHA256 hash of it.

export const PIN_LENGTH = 4;
const ITERATIONS = 150_000;

/** "Lock after" choices on the You page, in seconds. 0 locks as soon as you leave the app. */
export const LOCK_AFTER = [
  [0, 'Immediately'],
  [60, 'After 1 minute'],
  [300, 'After 5 minutes'],
  [900, 'After 15 minutes'],
  [3600, 'After 1 hour'],
];

export const validPin = (pin) => new RegExp(`^\\d{${PIN_LENGTH}}$`).test(String(pin));

const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (s) => new Uint8Array(s.match(/../g).map((x) => parseInt(x, 16)));

async function derive(pin, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}

/** { salt, hash, iterations } to store for a new PIN. */
export async function hashPin(pin) {
  if (!validPin(pin)) throw new Error(`The PIN must be ${PIN_LENGTH} digits.`);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: hex(salt), hash: await derive(pin, salt, ITERATIONS), iterations: ITERATIONS };
}

/** True when `pin` matches what hashPin stored. */
export async function checkPin(pin, stored) {
  if (!validPin(pin) || !stored?.salt || !stored?.hash) return false;
  const got = await derive(pin, unhex(stored.salt), stored.iterations || ITERATIONS);
  // Same length hex strings; compare every character so timing says nothing.
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ stored.hash.charCodeAt(i);
  return diff === 0 && got.length === stored.hash.length;
}

/** Whether to ask for the PIN on coming back, given when the app was left (ms) and the setting (s). */
export function shouldLock(leftAt, now, afterSeconds) {
  if (leftAt == null) return false;
  return now - leftAt >= Math.max(0, afterSeconds) * 1000;
}

/**
 * After 5 wrong PINs in a row, wait before the next try: 30 s, then 1, 5, 15 and 60 minutes.
 * Returns the wait in ms for this many failures (0 = no wait).
 */
export function lockoutMs(failures) {
  if (failures < 5) return 0;
  const steps = [30, 60, 300, 900, 3600];
  return steps[Math.min(failures - 5, steps.length - 1)] * 1000;
}

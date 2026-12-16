// Pull to refresh: how far the page follows your finger. Pure numbers, tested in tests/pull.test.js.

export const THRESHOLD = 72; // px the page must travel before letting go refreshes
export const MAX_PULL = 130; // px it can travel at most
export const REST = 56; // px the page stays lowered while refreshing

/** The finger moved `dy` px down; the page moves less and less the further you pull, like iOS. */
export function pullDistance(dy) {
  if (dy <= 0) return 0;
  return MAX_PULL * (1 - Math.exp(-dy / MAX_PULL));
}

/** Which way a touch is going, once it has moved far enough to tell: 'down', 'other' or null (not yet). */
export function direction(dx, dy, slop = 8) {
  if (Math.hypot(dx, dy) < slop) return null;
  return dy > 0 && dy > Math.abs(dx) * 1.2 ? 'down' : 'other';
}

/** Reads `const VERSION = 'v21'` out of sw.js. */
export const versionOf = (swText) => /const VERSION\s*=\s*['"]([^'"]+)['"]/.exec(swText ?? '')?.[1] ?? null;

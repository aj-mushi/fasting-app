// Rough stages of a fast by hours since the last meal, the same ones the iPhone widgets show
// (ios/Shared/FastZones.swift). Commonly quoted times, not exact for everyone. Pure.
import { HOUR } from './time.js';

export const ZONES = [
  { key: 'fed', name: 'Fed', short: 'Fed', from: 0, to: 4 },
  { key: 'settling', name: 'Settling', short: 'Settle', from: 4, to: 12 },
  { key: 'burn', name: 'Fat burning', short: 'Burn', from: 12, to: 18 },
  { key: 'ketosis', name: 'Ketosis', short: 'Ketosis', from: 18, to: 24 },
  { key: 'autophagy', name: 'Autophagy', short: 'Autophagy', from: 24, to: 72 },
];

export const zoneAt = (hours) => [...ZONES].reverse().find((z) => hours >= z.from) ?? ZONES[0];
export const nextZone = (hours) => ZONES.find((z) => z.from > hours) ?? null;
/** Hours the bar spans: a day, or a day and a half once the fast or its goal passes 24 hours. */
export const zoneScale = (hours, goal) => (Math.max(hours, goal) >= 24 ? 36 : 24);

/**
 * Everything the zone bar needs for a fast `elapsedMs` long with a `goalHours` goal:
 * { scale, current, next, msToNext, segments: [{ ...zone, a, b, fill }] } where a, b and fill are 0-1.
 */
export function zoneBar(elapsedMs, goalHours) {
  const hours = Math.max(0, elapsedMs / HOUR);
  const scale = zoneScale(hours, goalHours);
  const next = nextZone(hours);
  return {
    scale,
    hours,
    current: zoneAt(hours),
    next,
    msToNext: next ? next.from * HOUR - elapsedMs : null,
    goalAt: Math.min(goalHours, scale) / scale,
    at: Math.min(hours, scale) / scale,
    segments: ZONES.filter((z) => z.from < scale).map((z) => {
      const to = Math.min(z.to, scale);
      return { ...z, a: z.from / scale, b: to / scale, fill: Math.max(0, Math.min(1, (hours - z.from) / (to - z.from))) };
    }),
  };
}

import { env } from '../config/env.js';

/**
 * Machines send local time without a zone, e.g. "2026-12-04 09:12:33".
 * Pakistan has no daylight saving, so a fixed offset is safe; other zones fall back to Intl.
 */
const FIXED = { 'Asia/Karachi': '+05:00' };

export function parseMachineTime(str, tz = env.timezone) {
  const m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(str).trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s = '00'] = m;
  const iso = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}T${h.padStart(2, '0')}:${mi}:${s}`;
  const off = FIXED[tz];
  if (off) {
    const dt = new Date(`${iso}${off}`);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  // Generic: treat as UTC, then shift by the zone's offset at that moment.
  const asUtc = new Date(`${iso}Z`);
  const local = new Date(asUtc.toLocaleString('en-US', { timeZone: tz }));
  return new Date(asUtc.getTime() - (local.getTime() - asUtc.getTime()));
}

/** Start and end of a local calendar day (YYYY-MM-DD) as Date objects. */
export function dayRange(ymd, tz = env.timezone) {
  const start = parseMachineTime(`${ymd} 00:00:00`, tz);
  const end = new Date(start.getTime() + 24 * 3600 * 1000);
  return { start, end };
}

/** Today's local date as YYYY-MM-DD. */
export const todayLocal = (tz = env.timezone) => new Date().toLocaleDateString('en-CA', { timeZone: tz });

/** Current local month as YYYY-MM. */
export const thisMonthLocal = (tz = env.timezone) => todayLocal(tz).slice(0, 7);

/** Adds n months to YYYY-MM. */
export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

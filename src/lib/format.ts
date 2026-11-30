/**
 * Pakistani display formats. All amounts are stored as integer paisa.
 * PKR 25,000 · 07 Nov 2026 · 9:05 AM
 */

export const TIME_ZONE = "Asia/Karachi";

/** Paisa (integer) → "PKR 25,000". Shows paisa only when not a whole rupee. */
export function formatPKR(paisa: number | null | undefined): string {
  const value = (paisa ?? 0) / 100;
  const whole = Number.isInteger(value);
  return (
    "PKR " +
    value.toLocaleString("en-PK", {
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: 2,
    })
  );
}

/** Rupees (as typed by a user) → integer paisa. */
export function toPaisa(rupees: number | string): number {
  const n = typeof rupees === "string" ? Number(rupees.replace(/,/g, "")) : rupees;
  return Math.round((Number.isFinite(n) ? n : 0) * 100);
}

/** Integer paisa → rupees number (for form inputs). */
export function toRupees(paisa: number | null | undefined): number {
  return (paisa ?? 0) / 100;
}

function parts(date: Date | string, opts: Intl.DateTimeFormatOptions) {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, ...opts }).formatToParts(d);
}

/** "07 Nov 2026" */
export function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const p = parts(date, { day: "2-digit", month: "short", year: "numeric" });
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${get("day")} ${get("month")} ${get("year")}`;
}

/** "9:05 AM" */
export function formatTime(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

/** "07 Nov 2026, 9:05 AM" */
export function formatDateTime(date: Date | string | null | undefined): string {
  if (!date) return "—";
  return `${formatDate(date)}, ${formatTime(date)}`;
}

/** "2026-11-07" in Pakistan time — use for day keys. */
export function dayKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(date);
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

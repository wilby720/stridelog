const DEFAULT_TIMEZONE = "America/Chicago";

function resolveTimezone(): string {
  const candidate = process.env.APP_TIMEZONE?.trim();
  if (!candidate) return DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

export const APP_TIMEZONE = resolveTimezone();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_RE.test(value.trim());
}

/**
 * Validates both YYYY-MM-DD syntax and real calendar existence (rejects 2026-02-31, etc.).
 */
export function isValidIsoDate(value: string | null | undefined): value is string {
  if (typeof value !== "string") return false;
  const match = ISO_DATE_RE.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() + 1 === month &&
    d.getUTCDate() === day
  );
}

/**
 * Returns today's date as YYYY-MM-DD in APP_TIMEZONE (default America/Chicago).
 */
export function getLocalTodayIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function getLocalYearMonth(now: Date = new Date()): {
  today: string;
  year: number;
  month: number;
} {
  const today = getLocalTodayIso(now);
  return {
    today,
    year: Number(today.slice(0, 4)),
    month: Number(today.slice(5, 7)),
  };
}

export function addDaysIso(isoDate: string, deltaDays: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

export function formatShortDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${Number(m)}/${Number(d)}/${y}`;
}

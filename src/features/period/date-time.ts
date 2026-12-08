// Date-time helpers for period forms.
// Form fields use the <input type="datetime-local"> format: "YYYY-MM-DDTHH:mm".
// Values are always interpreted as Turkey time. Turkey has used a fixed UTC+3
// offset with no daylight saving since 2016, so a constant offset is enough.

const ISTANBUL_OFFSET = "+03:00";
const ISTANBUL_OFFSET_MS = 3 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_TIME_LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** Turns a Date into the "YYYY-MM-DDTHH:mm" form of the same moment in Turkey time. */
export function toIstanbulDateTimeLocal(date: Date): string {
  return new Date(date.getTime() + ISTANBUL_OFFSET_MS).toISOString().slice(0, 16);
}

/**
 * Parses a "YYYY-MM-DDTHH:mm" value as Turkey time.
 * Returns null for a wrong format or a date that does not exist (e.g. 2026-02-30).
 */
export function parseIstanbulDateTime(value: string): Date | null {
  if (!DATE_TIME_LOCAL.test(value)) return null;

  const date = new Date(`${value}:00${ISTANBUL_OFFSET}`);
  if (Number.isNaN(date.getTime())) return null;

  // Reject dates the engine silently rolls over (2026-02-30 → 2026-03-02).
  if (toIstanbulDateTimeLocal(date) !== value) return null;

  return date;
}

/**
 * Shows a moment as Turkey time in the "DD.MM.YYYY HH:mm" form used on screens,
 * e.g. "05.12.2026 14:00". Accepts a Date or an ISO text from the database.
 * Returns "—" for a value that is not a valid date.
 */
export function formatIstanbulDateTime(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";

  const local = toIstanbulDateTimeLocal(date); // "YYYY-MM-DDTHH:mm"
  const [year, month, day] = local.slice(0, 10).split("-");
  return `${day}.${month}.${year} ${local.slice(11, 16)}`;
}

/**
 * Adds `businessDays` weekdays (Monday–Friday) in Turkey time (Europe/Istanbul,
 * fixed UTC+3), skipping Saturdays and Sundays while keeping the exact time of
 * day (US 1.4.2 AC2). Public holidays are not excluded.
 */
export function addIstanbulBusinessDays(date: Date, businessDays: number): Date {
  if (!Number.isInteger(businessDays) || businessDays < 0) {
    throw new RangeError("businessDays must be a non-negative integer");
  }
  if (Number.isNaN(date.getTime())) {
    return new Date(Number.NaN);
  }

  let cursorMs = date.getTime();
  let remaining = businessDays;

  while (remaining > 0) {
    cursorMs += DAY_MS;
    const istanbulDay = new Date(cursorMs + ISTANBUL_OFFSET_MS).getUTCDay();
    // 0 = Sunday, 6 = Saturday in Europe/Istanbul.
    if (istanbulDay !== 0 && istanbulDay !== 6) {
      remaining -= 1;
    }
  }

  return new Date(cursorMs);
}

/**
 * Earliest `<input type="datetime-local">` value strictly after `date` in Turkey
 * time (floored to minute + 1 minute), used as `min` when extending a period.
 */
export function nextIstanbulMinuteLocal(date: Date): string {
  const nextMinuteMs = Math.floor(date.getTime() / MINUTE_MS) * MINUTE_MS + MINUTE_MS;
  return toIstanbulDateTimeLocal(new Date(nextMinuteMs));
}

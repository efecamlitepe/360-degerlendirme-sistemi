// Date-time helpers for period forms.
// Form fields use the <input type="datetime-local"> format: "YYYY-MM-DDTHH:mm".
// Values are always interpreted as Turkey time. Turkey has used a fixed UTC+3
// offset with no daylight saving since 2016, so a constant offset is enough.

const ISTANBUL_OFFSET = "+03:00";
const ISTANBUL_OFFSET_MS = 3 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_TIME_LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_END_CALENDAR_DAYS = 3;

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

const SHORT_MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

/**
 * "10 Oca 2027" in Turkey time; "—" for a value that is not a valid date. Written without Intl, so the
 * server and the browser always give the same text.
 */
export function formatIstanbulLongDate(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  const [year, month, day] = toIstanbulDateTimeLocal(date).slice(0, 10).split("-").map(Number);
  return `${day} ${SHORT_MONTHS[month - 1]} ${year}`;
}

/** "1 Ara 2026, 00:00" in Turkey time; "—" for a value that is not a valid date. */
export function formatIstanbulLongDateTime(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return `${formatIstanbulLongDate(date)}, ${toIstanbulDateTimeLocal(date).slice(11, 16)}`;
}

/** "28 Kas 2026, 21:00"; the time is left out at the day's edge (start 00:00, end 23:59), where it says nothing. */
export function formatIstanbulEdge(value: Date | string, edge: "start" | "end"): string {
  const text = formatIstanbulLongDateTime(value);
  return text.replace(edge === "start" ? /, 00:00$/ : /, 23:59$/, "");
}

/**
 * One readable period range (Efe, 23 Ara): "1 Ara 2026 – 10 Oca 2027", "10 Kas – 28 Kas 2026" in one year,
 * "28 Kas 2026" for one day. Only an end inside the day shows its time: "10 Kas – 28 Kas 2026, 21:00".
 */
export function formatIstanbulDateRange(startsAt: Date | string, endsAt: Date | string | null | undefined): string {
  const start = formatIstanbulLongDate(startsAt);
  if (!endsAt) return start;
  const end = formatIstanbulEdge(endsAt, "end");
  if (start === formatIstanbulLongDate(endsAt)) return end;
  const sameYear = start !== "—" && start.slice(-4) === formatIstanbulLongDate(endsAt).slice(-4);
  return `${sameYear ? start.slice(0, -5) : start} – ${end}`;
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

/**
 * Default end date-time (`"YYYY-MM-DDTHH:mm"`, Europe/Istanbul) for a manual
 * period tied to a sprint: `sprintEndsOn` + 3 calendar days at 23:59
 * (US 1.1.1 / US 1.1.5 AC2). Weekends and public holidays are not skipped.
 * Returns null when `sprintEndsOn` is empty or not a valid calendar date.
 */
export function defaultPeriodEndsAt(
  sprintEndsOn: string | null | undefined,
): string | null {
  if (!sprintEndsOn || !DATE_ONLY.test(sprintEndsOn)) return null;

  const [yearText, monthText, dayText] = sprintEndsOn.split("-");
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);

  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  date.setUTCDate(date.getUTCDate() + DEFAULT_END_CALENDAR_DAYS);
  const yyyy = String(date.getUTCFullYear()).padStart(4, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T23:59`;
}

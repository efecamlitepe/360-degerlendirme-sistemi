// Sprint wizard, step 5 "Açılış ve bitiş tarihi" (042 EK 3, task 044). Pure.
//
// The step asks for dates only; the times are fixed: opens 09:00, closes 18:00
// (Turkey time), as the squad periods of the local data. Default dates follow
// the existing wizard: the end is the sprint's end + 3 calendar days
// (defaultPeriodEndsAt, US 1.1.5 AC2); the opening is the sprint's last day.
// With several sprints the latest sprint end is used, so every sprint is over.
//
// "Otomatik gönder" and "Hatırlatma gönder" have no column in deg360.periods
// and no flow yet: they are kept in the wizard state only (see the report).

import { defaultPeriodEndsAt, parseIstanbulDateTime, toIstanbulDateTimeLocal } from "./date-time";

export const SCHEDULE_OPEN_TIME = "09:00";
export const SCHEDULE_CLOSE_TIME = "18:00";

export type SprintWizardSchedule = {
  /** "YYYY-MM-DD" (the value of <input type="date">); "" when empty. */
  startsOn: string;
  endsOn: string;
  autoSend: boolean;
  sendReminders: boolean;
};

export type SprintWizardScheduleErrors = {
  startsOn?: string;
  endsOn?: string;
};

export const SCHEDULE_MESSAGES = {
  startsRequired: "Açılış tarihi zorunludur.",
  endsRequired: "Bitiş tarihi zorunludur.",
  invalidDate: "Geçerli bir tarih gir.",
  endsBeforeStart: "Bitiş, açılıştan sonra olmalıdır.",
  endsInPast: "Bitiş tarihi geçmişte olamaz.",
} as const;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Default dates and both options on, for the selected sprints ("YYYY-MM-DD" ends): opens on
 * the latest sprint's last day, or today (Turkey time) when that day is already past, and
 * ends 3 days later. A sprint that ended earlier no longer gives dates that cannot be used.
 */
export function defaultScheduleForSprints(
  sprints: readonly { endsOn: string | null | undefined }[],
  now: Date = new Date(),
): SprintWizardSchedule {
  const latest = sprints
    .map((sprint) => sprint.endsOn ?? "")
    .filter((endsOn) => defaultPeriodEndsAt(endsOn) !== null)
    .sort()
    .at(-1);
  const today = toIstanbulDateTimeLocal(now).slice(0, 10);
  const startsOn = latest === undefined ? undefined : latest < today ? today : latest;
  const endsAt = startsOn === undefined ? null : defaultPeriodEndsAt(startsOn);
  return {
    startsOn: startsOn ?? "",
    endsOn: endsAt ? endsAt.slice(0, 10) : "",
    autoSend: true,
    sendReminders: true,
  };
}

/**
 * The dates a period is saved with. The wizard gives dates only (fixed times); the
 * standalone screen (055) also gives "HH:mm" times.
 */
export type PeriodScheduleDates = Pick<SprintWizardSchedule, "startsOn" | "endsOn"> & {
  startsTime?: string;
  endsTime?: string;
};

/** "YYYY-MM-DDTHH:mm" values (Turkey time) for createPeriodAction's startsAt / endsAt. */
export function scheduleToPeriodDateTimes(schedule: PeriodScheduleDates): {
  startsAt: string;
  endsAt: string;
} {
  return {
    startsAt: schedule.startsOn ? `${schedule.startsOn}T${schedule.startsTime || SCHEDULE_OPEN_TIME}` : "",
    endsAt: schedule.endsOn ? `${schedule.endsOn}T${schedule.endsTime || SCHEDULE_CLOSE_TIME}` : "",
  };
}

function parseDay(value: string, time: string): Date | null {
  return DATE_ONLY.test(value) ? parseIstanbulDateTime(`${value}T${time}`) : null;
}

/** Same checks as the period schema: both dates, end after opening, end not past. */
export function validateSchedule(
  schedule: Pick<SprintWizardSchedule, "startsOn" | "endsOn">,
  now: Date = new Date(),
): SprintWizardScheduleErrors {
  const errors: SprintWizardScheduleErrors = {};
  const startsAt = parseDay(schedule.startsOn, SCHEDULE_OPEN_TIME);
  const endsAt = parseDay(schedule.endsOn, SCHEDULE_CLOSE_TIME);

  if (!schedule.startsOn) errors.startsOn = SCHEDULE_MESSAGES.startsRequired;
  else if (!startsAt) errors.startsOn = SCHEDULE_MESSAGES.invalidDate;

  if (!schedule.endsOn) errors.endsOn = SCHEDULE_MESSAGES.endsRequired;
  else if (!endsAt) errors.endsOn = SCHEDULE_MESSAGES.invalidDate;
  else if (startsAt && endsAt.getTime() <= startsAt.getTime()) errors.endsOn = SCHEDULE_MESSAGES.endsBeforeStart;
  else if (endsAt.getTime() <= now.getTime()) errors.endsOn = SCHEDULE_MESSAGES.endsInPast;

  return errors;
}

export function isScheduleValid(errors: SprintWizardScheduleErrors): boolean {
  return errors.startsOn === undefined && errors.endsOn === undefined;
}

/** "23 Ara – 25 Ara" for the Kontrol step; "" when a date is missing. */
export function formatScheduleRange(schedule: Pick<SprintWizardSchedule, "startsOn" | "endsOn">): string {
  const format = (value: string) => {
    const date = parseDay(value, "12:00");
    return date
      ? new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "Europe/Istanbul" }).format(date)
      : null;
  };
  const start = format(schedule.startsOn);
  const end = format(schedule.endsOn);
  return start && end ? `${start} – ${end}` : "";
}

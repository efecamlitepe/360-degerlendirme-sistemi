// The overview calendar computed from the real records (Efe, 21 Ara): the program
// period (ortak.iterations), its sprints (ortak.sprints) and its non-draft
// evaluations (deg360.periods). When a sprint or period date changes, the
// calendar follows; the hand-entered deg360.period_milestones are no longer read.
// Pure: no React or database imports.
import { toIstanbulDateTimeLocal } from "@/features/period/date-time";

import type { PeriodMilestone } from "./period-milestones";

/** "YYYY-MM-DD" calendar days (Turkey) for the program period and sprints; timestamps for periods. */
export type CalendarSource = {
  iteration: { startsOn: string | null; endsOn: string | null };
  sprints: readonly { startsOn: string | null; endsOn: string | null }[];
  /** Non-draft evaluations: `starts_at` / `ends_at` timestamps (UTC in the database). */
  periods: readonly { startsAt: string; endsAt: string }[];
};

export const CALENDAR_STAGE_TITLES = {
  baseline: "Ana envanter",
  firstIteration: "1. iterasyon",
  sprints: "Sprint geliştirme",
  showcase: "Showcase",
  evaluations: "Değerlendirmeler",
  end: "Ana envanter",
} as const;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function day(value: string | null | undefined): string | null {
  return value && DATE_ONLY.test(value) ? value : null;
}

/** The Turkey calendar day of a timestamp ("2026-11-30T21:00:00Z" → "2026-12-01"); null when invalid. */
export function istanbulDay(timestamp: string): string | null {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? null : toIstanbulDateTimeLocal(date).slice(0, 10);
}

/**
 * The last Turkey calendar day an end time covers. An end at exactly 00:00 is the
 * end of the day before ("22.12 00:00" = the end of 21.12), so it is not shown a
 * day late (inceleme K-6); any other time is its own day. Null when invalid.
 */
export function istanbulEndDay(timestamp: string): string | null {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  const local = toIstanbulDateTimeLocal(date); // "YYYY-MM-DDTHH:mm"
  const dayPart = local.slice(0, 10);
  return local.slice(11, 16) === "00:00" ? addDays(dayPart, -1) : dayPart;
}

/** "YYYY-MM-DD" plus `days` calendar days. */
export function addDays(value: string, days: number): string {
  const [year, month, dayOfMonth] = value.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, dayOfMonth! + days)).toISOString().slice(0, 10);
}

function earliest(values: readonly (string | null)[]): string | null {
  return values.reduce<string | null>((min, value) => (value !== null && (min === null || value < min) ? value : min), null);
}

function latest(values: readonly (string | null)[]): string | null {
  return values.reduce<string | null>((max, value) => (value !== null && (max === null || value > max) ? value : max), null);
}

/**
 * The six stages in Efe's order; a stage without the data it needs is left out:
 * 1. Ana Envanter (Program başı): the program period's first day.
 * 2. 1. iterasyon: from that day to the first sprint's start (left out when the
 *    first sprint starts on or before it).
 * 3. Sprint geliştirme: earliest sprint start – latest sprint end.
 * 4. Showcase: the day after the last sprint ends.
 * 5. Değerlendirmeler: earliest start – latest end of the evaluations, as Turkey days.
 * 6. Ana Envanter (Program sonu): the program period's last day.
 */
export function computeIterationMilestones(source: CalendarSource): PeriodMilestone[] {
  const iterationStart = day(source.iteration.startsOn);
  const iterationEnd = day(source.iteration.endsOn);
  const sprintStart = earliest(source.sprints.map((sprint) => day(sprint.startsOn)));
  // A sprint without an end counts as one day.
  const sprintEnd = latest(source.sprints.map((sprint) => day(sprint.endsOn) ?? day(sprint.startsOn)));
  const evaluationStart = earliest(source.periods.map((period) => istanbulDay(period.startsAt)));
  const evaluationEnd = latest(source.periods.map((period) => istanbulEndDay(period.endsAt)));

  const stages: PeriodMilestone[] = [];
  const push = (title: string, startsOn: string | null, endsOn: string | null, subtitle: string | null = null) => {
    if (startsOn === null && endsOn === null) return;
    stages.push({ title, subtitle, startsOn, endsOn, sortOrder: stages.length + 1 });
  };

  push(CALENDAR_STAGE_TITLES.baseline, iterationStart, null, "Program başı");
  if (iterationStart !== null && sprintStart !== null && sprintStart > iterationStart) {
    push(CALENDAR_STAGE_TITLES.firstIteration, iterationStart, sprintStart);
  }
  if (sprintStart !== null && sprintEnd !== null) push(CALENDAR_STAGE_TITLES.sprints, sprintStart, sprintEnd);
  if (sprintEnd !== null) push(CALENDAR_STAGE_TITLES.showcase, addDays(sprintEnd, 1), null);
  if (evaluationStart !== null && evaluationEnd !== null) {
    push(CALENDAR_STAGE_TITLES.evaluations, evaluationStart, evaluationEnd);
  }
  push(CALENDAR_STAGE_TITLES.end, iterationEnd, null, "Program sonu");
  return stages;
}

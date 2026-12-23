// Period management page (/donemler/[periodId], prototype "Sprinti yönet").
// Pure helpers only: tab parsing, counts per relation and per person, the page
// title. No database; the data comes from the assignment loader.

import { RATER_TYPE_LABELS, RATER_TYPES, type RaterType } from "@/lib/rater-types";

import { toIstanbulDateTimeLocal } from "./date-time";
import { periodRound, periodRoundLabel } from "./period-round-label";
import { squadCode } from "./evaluation-types";
import type { PeriodAssignmentItem } from "./load-period-assignments";
import { formatShortTurkishDateRange } from "./period-groups";
import { PERIOD_LIST_PATH, periodListHref } from "./period-list-filters";
import { isInventorySource, PERIOD_SOURCE_LABELS } from "./schemas";

export const PERIOD_DETAIL_TAB_PARAM = "sekme";

export const PERIOD_DETAIL_MESSAGES = {
  loadFailed: "Dönem yüklenemedi. Lütfen sayfayı yenile.",
} as const;

/** Tabs in display order; the first one is the default. */
export const PERIOD_DETAIL_TABS = [
  { id: "degerlendirmeler", label: "Değerlendirmeler" },
  { id: "atamalar", label: "Atamalar" },
  { id: "formlar", label: "Formlar" },
  { id: "tamamlanma", label: "Tamamlanma" },
  { id: "kurallar", label: "Süre ve Kurallar" },
] as const;

export type PeriodDetailTab = (typeof PERIOD_DETAIL_TABS)[number]["id"];

export const DEFAULT_PERIOD_DETAIL_TAB: PeriodDetailTab = PERIOD_DETAIL_TABS[0].id;

/** Reads `?sekme=`; an unknown or missing value gives the default tab. */
export function parsePeriodDetailTab(value: unknown): PeriodDetailTab {
  const raw = Array.isArray(value) ? value[0] : value;
  return PERIOD_DETAIL_TABS.find((tab) => tab.id === raw)?.id ?? DEFAULT_PERIOD_DETAIL_TAB;
}

export function periodDetailPath(periodId: string): string {
  return `${PERIOD_LIST_PATH}/${periodId}`;
}

/**
 * Tab link on any page with these tabs (period page, sprint page); the default
 * tab has no query, so the bare page URL is that tab.
 */
export function detailTabHref(basePath: string, tab: PeriodDetailTab): string {
  return tab === DEFAULT_PERIOD_DETAIL_TAB ? basePath : `${basePath}?${PERIOD_DETAIL_TAB_PARAM}=${tab}`;
}

/** Tab link of the period page. */
export function periodDetailTabHref(periodId: string, tab: PeriodDetailTab): string {
  return detailTabHref(periodDetailPath(periodId), tab);
}

type CountedAssignment = Pick<PeriodAssignmentItem, "raterType" | "status">;

export type RelationProgress = {
  raterType: RaterType;
  label: string;
  assigned: number;
  completed: number;
  /** Whole percent, 0 when nothing is assigned. */
  percent: number;
};

function percentOf(completed: number, assigned: number): number {
  return assigned === 0 ? 0 : Math.round((completed / assigned) * 100);
}

/**
 * Assigned and completed tasks per relation (rater_type), in the fixed relation
 * order; relations without any task are left out. "Completed" is the database
 * status `completed` (sent form).
 */
export function countByRelation(assignments: readonly CountedAssignment[]): RelationProgress[] {
  return RATER_TYPES.flatMap((raterType) => {
    const rows = assignments.filter((row) => row.raterType === raterType);
    if (rows.length === 0) return [];
    const completed = rows.filter((row) => row.status === "completed").length;
    return [
      {
        raterType,
        label: RATER_TYPE_LABELS[raterType],
        assigned: rows.length,
        completed,
        percent: percentOf(completed, rows.length),
      },
    ];
  });
}

export type ProgressTotals = { assigned: number; completed: number; percent: number };

export function totalProgress(assignments: readonly CountedAssignment[]): ProgressTotals {
  const completed = assignments.filter((row) => row.status === "completed").length;
  return { assigned: assignments.length, completed, percent: percentOf(completed, assignments.length) };
}

export type PersonCompletion = {
  raterId: string;
  name: string;
  assigned: number;
  completed: number;
  missing: number;
};

/**
 * Tasks per rater (the person who fills the form). Raters with missing forms
 * come first (most missing first), then by name (Turkish order). Tasks without
 * a rater (raterId null) are left out.
 */
export function completionByPerson(
  assignments: readonly Pick<PeriodAssignmentItem, "raterId" | "raterName" | "status">[],
): PersonCompletion[] {
  const byId = new Map<string, PersonCompletion>();
  for (const row of assignments) {
    if (row.raterId === null) continue;
    const person = byId.get(row.raterId) ?? {
      raterId: row.raterId,
      name: row.raterName,
      assigned: 0,
      completed: 0,
      missing: 0,
    };
    person.assigned += 1;
    if (row.status === "completed") person.completed += 1;
    else person.missing += 1;
    byId.set(row.raterId, person);
  }
  return [...byId.values()].sort(
    (a, b) => b.missing - a.missing || a.name.localeCompare(b.name, "tr"),
  );
}

/**
 * "Başlangıç envanteri" / "Bitiş envanteri" for an inventory period, else null. An inventory is tied to
 * the iteration's first or last sprint only to be stored; its name must not read as that sprint.
 */
export function inventoryKindLabel(source: string | null | undefined): string | null {
  return source && isInventorySource(source) ? PERIOD_SOURCE_LABELS[source] : null;
}

/** "Sprint 3 · Ekip A"; an inventory: "Başlangıç envanteri · Ekip A". Falls back to the title, then to a generic name. */
export function periodDetailTitle(period: {
  sprintName: string | null;
  teamName: string | null;
  title: string | null;
  source?: string | null;
}): string {
  const kind = inventoryKindLabel(period.source);
  const parts = [kind ?? period.sprintName?.trim(), period.teamName?.trim()].filter(
    (part): part is string => Boolean(part),
  );
  if (parts.length > 0) return parts.join(" · ");
  return period.title?.trim() || "Değerlendirme dönemi";
}

/** "Güz 2026 Dönemi" → "Güz 2026" for the subtitle; other names stay as they are. */
export function shortIterationName(name: string): string {
  const trimmed = name.trim();
  const short = trimmed.replace(/\s+dönemi$/iu, "").trim();
  return short || trimmed;
}

type HeaderPeriod = {
  /** deg360.periods.round and the number of evaluations of the same sprint + squad; missing = single. */
  round?: number;
  roundCount?: number;
  sprintId: number | null;
  sprintName: string | null;
  teamName: string | null;
  teamId: number | null;
  title: string | null;
  /** deg360.periods.source; an inventory is named by its kind, not its sprint. Missing = sprint evaluation. */
  source?: string | null;
  startsAt: string;
  endsAt: string;
  iteration: { id: number; name: string } | null;
};

/**
 * Page heading: the squad (team) name; without a team, the period's title. With more than one
 * evaluation in the sprint: "Squad A · 2. değerlendirme". An inventory: "Başlangıç envanteri · Squad A".
 */
export function periodDetailHeading(
  period: Pick<HeaderPeriod, "sprintName" | "teamName" | "title" | "round" | "roundCount" | "source">,
): string {
  if (inventoryKindLabel(period.source) !== null) return periodDetailTitle(period);
  return periodRoundLabel(
    period.teamName?.trim() || periodDetailTitle(period),
    periodRound(period),
    period.roundCount ?? 1,
  );
}

/**
 * Line under the heading (prototype): "SPR-01 · Güz 2026 · 18–24 Ara". The code
 * comes from the shared `squadCode` (squad order); the sprint name is not shown.
 */
export function periodDetailSubtitle(period: HeaderPeriod): string {
  return [
    squadCode(period.teamId),
    period.iteration ? shortIterationName(period.iteration.name) : null,
    formatShortTurkishDateRange(period.startsAt, period.endsAt),
  ]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
}

/** "Sprint" line of the info card: "SPR-01 · Divizyon Günlüğü". */
export function periodSprintLabel(
  period: Pick<HeaderPeriod, "teamId" | "teamName" | "sprintName" | "title" | "round" | "roundCount" | "source">,
): string {
  return [squadCode(period.teamId), periodDetailHeading(period)]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
}

/** Back link: only the iteration name ("Güz 2026 Dönemi") → the list of that iteration. */
export function periodBackLink(period: Pick<HeaderPeriod, "iteration">): {
  href: string;
  label: string;
} {
  if (period.iteration === null) return { href: PERIOD_LIST_PATH, label: "Dönemler" };
  return {
    href: periodListHref({ iterationId: period.iteration.id }),
    label: period.iteration.name.trim() || "Dönemler",
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Weekdays (Monday–Friday) from the start day to the end day, both counted,
 * by Turkey's calendar. Public holidays are not known here, so they count.
 * 0 when a date is invalid or the end is before the start.
 */
export function businessDayCount(startsAt: string, endsAt: string): number {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  // Turkey calendar days as UTC midnights, so weekdays and steps are exact.
  let day = Date.parse(`${toIstanbulDateTimeLocal(start).slice(0, 10)}T00:00:00Z`);
  const last = Date.parse(`${toIstanbulDateTimeLocal(end).slice(0, 10)}T00:00:00Z`);
  let count = 0;
  for (; day <= last; day += DAY_MS) {
    const weekday = new Date(day).getUTCDay();
    if (weekday !== 0 && weekday !== 6) count += 1;
  }
  return count;
}

/** "Süre" line of the info card: "21–25 Ara · 5 iş günü". */
export function periodDurationLabel(startsAt: string, endsAt: string): string {
  const range = formatShortTurkishDateRange(startsAt, endsAt);
  if (!range) return "";
  return `${range} · ${businessDayCount(startsAt, endsAt)} iş günü`;
}

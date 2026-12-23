// "Dönem özeti" card of /donemler (035, redesigned in 038 EK 3 as a vertical
// timeline). Pure helpers only: one row per sprint (its squad periods
// together) and one row per peer import without a sprint ("Program geneli"),
// with dates in Turkey time, scope, completion, the summary line and each
// row's action. No database: the rows come from the period list the page
// already loaded.

import { getPeriodStatusMeta, PERIOD_DISPLAY_STATUSES, type PeriodDisplayStatus } from "@/lib/status-labels";

import type { IterationSprint, PeriodListItem, PeriodParticipation } from "./load-period-list";
import { MISSING_NAME } from "./load-period-list";
import { periodDetailPath } from "./period-detail";
import { isStandalonePeriod } from "./period-groups";
import type { PeriodListStatus } from "./period-status";
import { isInventorySource, PERIOD_SOURCE_LABELS } from "./schemas";
import { sprintOrdinalLabel, sprintOrdinals } from "./sprint-ordinal";
import { sprintPageHref } from "./sprint-page";

/** Subtitle of an inventory row. */
export const PROGRAM_WIDE_LABEL = "Program geneli · sprintten bağımsız";

export type OverviewRow = {
  key: string;
  kind: "sprint" | "inventory";
  /** Null for an inventory row. */
  sprintId: number | null;
  /** "Sprint 1" / "Başlangıç envanteri". */
  title: string;
  /** The sprint's own name, else its content (sprintContentLabel); "Program geneli · sprintten bağımsız". */
  subtitle: string;
  startsAt: string;
  endsAt: string;
  /** "4 squad · 46 kişi" / "46 katılımcı". */
  scopeText: string;
  status: PeriodListStatus;
  /** Tasks of the row's periods together; 0 / 0 when not loaded. */
  assigned: number;
  completed: number;
  /** Period id of an inventory row (its own page); null for a sprint. */
  periodId: string | null;
  /** Program period of the list, for the sprint page link. */
  iterationId: number | null;
  /**
   * 050 EK 1: false for a sprint of the program period that has no evaluation
   * yet (a row from `iterationSprints` alone). Such rows are not counted in the
   * summary card ("N değerlendirme"). Missing means true.
   */
  hasEvaluations?: boolean;
};

/** Scope text of a sprint row without evaluations (050 EK 1). */
export const NO_EVALUATION_SCOPE = "Henüz değerlendirme yok";

type OverviewPeriod = Pick<
  PeriodListItem,
  "id" | "sprintId" | "sprintName" | "teamId" | "source" | "status" | "startsAt" | "endsAt"
>;

const TIME_ZONE = "Europe/Istanbul";

const DAY_PARTS = new Intl.DateTimeFormat("tr-TR", {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});

const TIME_FORMAT = new Intl.DateTimeFormat("tr-TR", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "2026-12-21" in Turkey time. */
const DAY_KEY = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function parseDate(value: string): Date | null {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function dayParts(date: Date): { day: string; month: string; year: string } {
  const parts = Object.fromEntries(DAY_PARTS.formatToParts(date).map((part) => [part.type, part.value]));
  // Some engines add a dot to short month names; the design has none.
  return { day: parts.day ?? "", month: (parts.month ?? "").replace(/\.$/u, ""), year: parts.year ?? "" };
}

/**
 * "16 – 18 Kas 2026"; another month: "28 Kas – 3 Ara 2026"; another year:
 * "28 Ara 2026 – 8 Oca 2027"; one day: "16 Kas 2026". Turkey time; "—" for bad data.
 */
export function formatDayRange(startsAt: string, endsAt: string): string {
  const start = parseDate(startsAt);
  const end = parseDate(endsAt);
  if (!start || !end) return MISSING_NAME;
  const a = dayParts(start);
  const b = dayParts(end);
  if (a.year !== b.year) return `${a.day} ${a.month} ${a.year} – ${b.day} ${b.month} ${b.year}`;
  if (a.month !== b.month) return `${a.day} ${a.month} – ${b.day} ${b.month} ${b.year}`;
  if (a.day !== b.day) return `${a.day} – ${b.day} ${b.month} ${b.year}`;
  return `${b.day} ${b.month} ${b.year}`;
}

/** "09:00 – 18:00" in Turkey time; "" for bad data. */
export function formatTimeRange(startsAt: string, endsAt: string): string {
  const start = parseDate(startsAt);
  const end = parseDate(endsAt);
  return start && end ? `${TIME_FORMAT.format(start)} – ${TIME_FORMAT.format(end)}` : "";
}

/** Whole Turkey calendar days from `now` to the end; never below 0. */
export function daysUntilClose(endsAt: string, now: Date): number {
  const end = parseDate(endsAt);
  if (!end) return 0;
  const toDay = (date: Date) => Date.parse(`${DAY_KEY.format(date)}T00:00:00Z`);
  return Math.max(0, Math.round((toDay(end) - toDay(now)) / 86_400_000));
}

/** "kapanışa 3 gün" / "bugün kapanıyor". */
export function closingText(endsAt: string, now: Date): string {
  const days = daysUntilClose(endsAt, now);
  return days === 0 ? "bugün kapanıyor" : `kapanışa ${days} gün`;
}

/** Whole percent of completed tasks; 0 without tasks. */
export function completionPercent(completed: number, assigned: number): number {
  return assigned <= 0 ? 0 : Math.min(100, Math.round((completed / assigned) * 100));
}

/** Order for a mixed sprint: the most "active" status wins. */
const STATUS_PRIORITY: readonly PeriodListStatus[] = [
  "active",
  "draft",
  "closed",
  "approved",
  "published",
  "unknown",
];

/** The shared status of a sprint's squad periods; when they differ, the most active one. */
export function commonStatus(statuses: readonly PeriodListStatus[]): PeriodListStatus {
  for (const status of STATUS_PRIORITY) {
    if (statuses.includes(status)) return status;
  }
  return "unknown";
}

/** "4 squad · 46 kişi"; without loaded participation only the squad count. */
export function sprintScopeText(squadCount: number, participantCount: number | null): string {
  return participantCount === null ? `${squadCount} ekip` : `${squadCount} ekip · ${participantCount} kişi`;
}

/** "12 katılımcı"; "Katılımcı yok" for none; "—" without loaded participation. */
export function standaloneScopeText(participantCount: number | null): string {
  if (participantCount === null) return MISSING_NAME;
  return participantCount === 0 ? "Katılımcı yok" : `${participantCount} katılımcı`;
}

function timeOf(value: string): number {
  return parseDate(value)?.getTime() ?? 0;
}

function distinctParticipants(
  periodIds: readonly string[],
  participation: Record<string, PeriodParticipation> | undefined,
): number | null {
  if (participation === undefined) return null;
  const ids = new Set<string>();
  for (const id of periodIds) {
    for (const participantId of participation[id]?.participantIds ?? []) ids.add(participantId);
  }
  return ids.size;
}

/**
 * Ids whose tasks are counted: draft periods are left out, the same definition as
 * Genel bakış and Değerlendirme takibi (getIterationCompletion reads non-draft periods only).
 */
function countedIds(periods: readonly OverviewPeriod[]): string[] {
  return periods.filter((period) => period.status !== "draft").map((period) => period.id);
}

function taskTotals(
  periodIds: readonly string[],
  participation: Record<string, PeriodParticipation> | undefined,
): { assigned: number; completed: number } {
  let assigned = 0;
  let completed = 0;
  for (const id of periodIds) {
    assigned += participation?.[id]?.assigned ?? 0;
    completed += participation?.[id]?.completed ?? 0;
  }
  return { assigned, completed };
}

/**
 * Rows by start time. A sprint row joins its squad periods: earliest start,
 * latest end, distinct squads and participants, tasks, shared status. Periods
 * without a sprint get no row, except peer imports. A squad
 * with more than one evaluation in the sprint (round 2, 3…; Efe, 21 Ara) still
 * counts as one squad; the tasks and people of all its evaluations are summed.
 *
 * Participants of an inventory row (035 EK 2): its own tasks when it has any;
 * otherwise (a program-wide inventory not sent or imported yet) the program
 * period's participants, i.e. the distinct participants of the squad periods
 * of the same iteration in this list. No extra query.
 */
export function buildOverviewRows(
  periods: readonly OverviewPeriod[],
  iterationSprints: readonly IterationSprint[],
  iterationId: number | null,
  participation: Record<string, PeriodParticipation> | undefined,
): OverviewRow[] {
  const sprintNames = new Map(iterationSprints.map((sprint) => [sprint.id, sprint.name]));
  const ordinals = sprintOrdinals(iterationSprints);
  const bySprint = new Map<number, OverviewPeriod[]>();
  const rows: OverviewRow[] = [];

  // An inventory tied to a sprint is listed on the sprint's page, not as a row of its own. It does not
  // change the sprint row's dates and counts, unless the sprint has nothing else.
  const sprintInventories = new Map<number, OverviewPeriod[]>();

  for (const period of periods) {
    if (period.sprintId !== null && isInventorySource(period.source)) {
      const list = sprintInventories.get(period.sprintId) ?? [];
      list.push(period);
      sprintInventories.set(period.sprintId, list);
      continue;
    }
    if (period.sprintId !== null) {
      const list = bySprint.get(period.sprintId) ?? [];
      list.push(period);
      bySprint.set(period.sprintId, list);
      continue;
    }
    // Inventories belong to a sprint (user, 22 Ara): an old one without a sprint is not a step of the
    // program period. It stays in "Sprintten bağımsız değerlendirmeler" only; peer imports get a row.
    if (!isStandalonePeriod(period) || isInventorySource(period.source)) continue;
    // A draft inventory has no counted tasks yet, so it also shows its audience
    // (inceleme K-3: "N katılımcı" with 0 tasks is intended, pinned by a test).
    const own = distinctParticipants(countedIds([period]), participation);
    const participants =
      own === 0
        ? distinctParticipants(
            countedIds(periods.filter((other) => other.sprintId !== null)),
            participation,
          )
        : own;
    rows.push({
      key: period.id,
      kind: "inventory",
      sprintId: null,
      title: PERIOD_SOURCE_LABELS[period.source],
      subtitle: PROGRAM_WIDE_LABEL,
      startsAt: period.startsAt,
      endsAt: period.endsAt,
      scopeText: standaloneScopeText(participants),
      status: period.status,
      ...taskTotals(countedIds([period]), participation),
      periodId: period.id,
      iterationId,
    });
  }

  const evaluatedSprints = new Set(bySprint.keys());
  for (const [sprintId, list] of sprintInventories) {
    if (!bySprint.has(sprintId)) bySprint.set(sprintId, list);
  }

  for (const [sprintId, list] of bySprint) {
    const first = list[0]!;
    const squads = new Set(list.flatMap((period) => (period.teamId === null ? [] : [period.teamId])));
    // Tasks and people of draft squad periods are not counted (Efe, 21 Ara).
    const ids = countedIds(list);
    rows.push({
      key: `sprint-${sprintId}`,
      kind: "sprint",
      sprintId,
      ...sprintTitles(
        ordinals.get(sprintId) ?? null,
        sprintNames.get(sprintId) ?? first.sprintName,
        sprintContentLabel({ evaluations: evaluatedSprints.has(sprintId), inventories: sprintInventories.has(sprintId) }),
      ),
      ...periodSpan(list),
      scopeText: sprintScopeText(squads.size, distinctParticipants(ids, participation)),
      status: commonStatus(list.map((period) => period.status)),
      ...taskTotals(ids, participation),
      periodId: null,
      iterationId,
    });
  }

  // 050 EK 1: a sprint of the program period (from ortak.sprints) without an evaluation yet; it still gets
  // a row (draft, no tasks) so it shows on the timeline and opens its sprint page.
  for (const sprint of iterationSprints) {
    if (bySprint.has(sprint.id)) continue;
    rows.push({
      key: `sprint-${sprint.id}`,
      kind: "sprint",
      sprintId: sprint.id,
      ...sprintTitles(ordinals.get(sprint.id) ?? null, sprint.name, ""),
      startsAt: sprintDayStart(sprint.startsOn),
      endsAt: sprintDayEnd(sprint.endsOn ?? sprint.startsOn),
      scopeText: NO_EVALUATION_SCOPE,
      status: "draft",
      assigned: 0,
      completed: 0,
      periodId: null,
      iterationId,
      hasEvaluations: false,
    });
  }

  return rows.sort((a, b) => timeOf(a.startsAt) - timeOf(b.startsAt) || a.title.localeCompare(b.title, "tr"));
}

/** Earliest start and latest end of a group of periods. */
export function periodSpan(list: readonly Pick<OverviewPeriod, "startsAt" | "endsAt">[]): { startsAt: string; endsAt: string } {
  const first = list[0]!;
  return {
    startsAt: list.reduce((min, period) => (timeOf(period.startsAt) < timeOf(min) ? period.startsAt : min), first.startsAt),
    endsAt: list.reduce((max, period) => (timeOf(period.endsAt) > timeOf(max) ? period.endsAt : max), first.endsAt),
  };
}

/** Rows that are evaluations (the summary card counts these; 050 EK 1). */
export function rowsWithEvaluations<T extends Pick<OverviewRow, "hasEvaluations">>(rows: readonly T[]): T[] {
  return rows.filter((row) => row.hasEvaluations !== false);
}

/** A sprint day ("YYYY-MM-DD") as a Turkey-time instant; "" (shown as "—") when missing. */
function sprintDayStart(day: string | null): string {
  return day ? `${day}T00:00:00+03:00` : "";
}

function sprintDayEnd(day: string | null): string {
  return day ? `${day}T23:59:00+03:00` : "";
}

/** What the sprint has: "360° değerlendirme · Envanter testi" (user, 22 Ara). */
export function sprintContentLabel(has: { evaluations: boolean; inventories: boolean }): string {
  return [has.evaluations ? "360° değerlendirme" : null, has.inventories ? "Envanter testi" : null]
    .filter(Boolean)
    .join(" · ");
}

/**
 * 038 EK 6: title "Sprint N" (place by start date in the program period),
 * subtitle the sprint's own name ("Divizyon Günlüğü"). Without a number the
 * name is the title; without a usable name the subtitle is `content`.
 */
export function sprintTitles(
  ordinal: number | null,
  name: string | null | undefined,
  content: string,
): { title: string; subtitle: string } {
  const trimmed = name?.trim() ?? "";
  const usable = trimmed !== "" && trimmed !== MISSING_NAME;
  if (ordinal === null) return { title: usable ? trimmed : MISSING_NAME, subtitle: content };
  const title = sprintOrdinalLabel(ordinal);
  const sameAsTitle = trimmed.toLocaleLowerCase("tr") === title.toLocaleLowerCase("tr");
  return { title, subtitle: usable && !sameAsTitle ? trimmed : content };
}

export type OverviewFilters = { sprintId?: number; status?: PeriodDisplayStatus };

/** A chosen sprint leaves only its row (inventories drop out); a chosen status keeps that status. */
export function filterOverviewRows(rows: readonly OverviewRow[], filters: OverviewFilters): OverviewRow[] {
  return rows.filter(
    (row) =>
      (filters.sprintId === undefined || row.sprintId === filters.sprintId) &&
      (filters.status === undefined || row.status === filters.status),
  );
}

/** Options of the "Durum" filter: every period status with its shared label. */
export function overviewStatusOptions(): { id: PeriodDisplayStatus; name: string }[] {
  return PERIOD_DISPLAY_STATUSES.map((status) => ({ id: status, name: getPeriodStatusMeta(status).label }));
}

/** Timeline node and card tone: closed family green, open accent, draft (and unknown) neutral. */
export type OverviewTone = "done" | "open" | "draft";

export function overviewTone(status: PeriodListStatus): OverviewTone {
  if (status === "active") return "open";
  if (status === "closed" || status === "approved" || status === "published") return "done";
  return "draft";
}

/**
 * The row's link: closed → "Detay", open → "Takip et", draft → "Düzenle".
 * A sprint opens the sprint page (038 EK 2); an inventory its own page, a draft
 * one its edit page.
 */
export function overviewAction(
  row: Pick<OverviewRow, "kind" | "sprintId" | "periodId" | "iterationId" | "status">,
): { label: string; href: string } {
  const tone = overviewTone(row.status);
  const label = tone === "open" ? "Takip et" : tone === "draft" ? "Düzenle" : "Detay";
  if (row.kind === "sprint" && row.sprintId !== null) {
    return { label, href: sprintPageHref(row.sprintId, row.iterationId) };
  }
  const base = periodDetailPath(row.periodId ?? "");
  return { label, href: row.status === "draft" ? `${base}/duzenle` : base };
}

/** Address parameter of the selected timeline card (038 EK 5). */
export const OVERVIEW_SELECTION_PARAM = "secim";

/** "sprint:11" for a sprint row, "donem:<period id>" for an inventory row. */
export function overviewSelectionKey(row: Pick<OverviewRow, "kind" | "sprintId" | "periodId">): string {
  return row.kind === "sprint" ? `sprint:${row.sprintId}` : `donem:${row.periodId}`;
}

/** Reads `?secim=`; only the first value of a repeated parameter. */
export function parseOverviewSelection(params: Readonly<Record<string, string | string[] | undefined>>): string | undefined {
  const raw = params[OVERVIEW_SELECTION_PARAM];
  const value = (Array.isArray(raw) ? raw[0] : raw)?.trim();
  return value ? value : undefined;
}

/**
 * The selected card: the one named in `?secim=` when it is shown; otherwise
 * the evaluation covering `now` (the earliest such), otherwise the first row.
 * Null without rows.
 */
export function pickSelectedOverviewKey(
  rows: readonly Pick<OverviewRow, "kind" | "sprintId" | "periodId" | "startsAt" | "endsAt">[],
  selection: string | undefined,
  now: Date,
): string | null {
  const keys = rows.map((row) => overviewSelectionKey(row));
  if (selection !== undefined && keys.includes(selection)) return selection;
  const time = now.getTime();
  const covering = rows.findIndex((row) => timeOf(row.startsAt) <= time && time <= timeOf(row.endsAt));
  if (covering > -1) return keys[covering]!;
  return keys[0] ?? null;
}

/** The list address with `secim` set, keeping the other parameters of `baseHref`. */
export function overviewSelectionHref(baseHref: string, key: string): string {
  const [path, search = ""] = baseHref.split("?");
  const params = new URLSearchParams(search);
  params.set(OVERVIEW_SELECTION_PARAM, key);
  return `${path}?${params.toString()}`;
}

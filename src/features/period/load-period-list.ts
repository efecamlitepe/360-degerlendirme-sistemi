// Period list for the program team (US 1.1.2).
// Business rules only, no database access: Supabase comes in through `deps`
// (see period-list-data.ts), so the rules can be unit tested with fakes.

import type { ActionResult } from "@/lib/action-result";
import { isAnyRaterType, type AllRaterType } from "@/lib/rater-types";

import { toIstanbulDateTimeLocal } from "./date-time";
import type { PeriodFormSource } from "./schemas";

import {
  toSprintOptions,
  toTeamOptions,
  type SelectOption,
  type SprintRow,
  type TeamRow,
} from "./load-period-form-options";
import type { PeriodAuthorization } from "./period-access";
import type { PeriodListFilters } from "./period-list-filters";
import { toPeriodListStatus, UNKNOWN_PERIOD_STATUS, type PeriodListStatus } from "./period-status";

/** A row of `ortak.iterations`. `startsOn` and `endsOn` are "YYYY-MM-DD". */
export type IterationRow = {
  id: number;
  name: string;
  startsOn: string;
  endsOn: string;
};

export type IterationOption = {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
};

export type IterationSprint = {
  id: number;
  name: string;
  startsOn: string | null;
  endsOn: string | null;
};

/** A row of `deg360.periods` as read from the database. */
export type PeriodRow = {
  id: string;
  /** Null for periods imported from older records (`source <> 'system'`). */
  sprintId: number | null;
  teamId: number | null;
  title: string | null;
  startsAt: string;
  endsAt: string;
  originalEndsAt: string;
  source: PeriodFormSource;
  status: string;
  resultStatus: string;
  /** Evaluation number inside the sprint + squad + type (deg360.periods.round); 1 when missing. */
  round?: number;
};

/** One line of the list, ready to show. */
export type PeriodListItem = {
  id: string;
  sprintId: number | null;
  sprintName: string;
  teamName: string;
  /** Null for periods without a team (e.g. imported ones); decides whether the period has a scope page. */
  teamId: number | null;
  startsAt: string;
  endsAt: string;
  originalEndsAt: string;
  /** Where the answers come from; decides which actions the row offers. */
  source: PeriodFormSource;
  /** "unknown" for database values that are not a valid combination (logged). */
  status: PeriodListStatus;
  /** "2. değerlendirme" of the same sprint + squad + type (deg360.periods.round). Missing = 1. */
  round?: number;
};

export type PeriodList = {
  periods: PeriodListItem[];
  /** Filters that matched existing options and were applied to the query. */
  appliedFilters: PeriodListFilters;
  /** For the filter selects. */
  sprints: SelectOption[];
  teams: SelectOption[];
  /** True when the signed-in user has `periods:update` permission (e.g. to extend an active period). */
  canUpdatePeriods: boolean;
  /**
   * periods:update: the "Dönemi kapat" button is shown for active periods (US 1.4.3).
   * Same check as canUpdatePeriods; kept as its own field so each button says what it needs.
   */
  canClosePeriods: boolean;
  /**
   * Assigned and completed (not removed) tasks per listed period, for the
   * "Ortalama katılım" card and the progress bar. Missing when not loaded.
   */
  participationByPeriodId?: Record<string, PeriodParticipation>;
  /** Available iterations from `ortak.iterations`, newest first. */
  iterations: IterationOption[];
  /** Selected iteration id (null when no iterations exist). */
  selectedIterationId: number | null;
  /** Sprints of the selected iteration, oldest first. */
  iterationSprints: IterationSprint[];
};

export type RelationParticipation = { assigned: number; completed: number };

export type PeriodParticipation = {
  assigned: number;
  completed: number;
  /**
   * Counts per `rater_type`, populated when assignment rows include `raterType`:
   * the database relations and the prototype types (progress_survey, lead,
   * member_to_lead, technical_lead, member_to_technical_lead; 026 EK 2). A value
   * outside `AllRaterType` still counts in `assigned`/`completed`.
   */
  byRaterType?: Partial<Record<AllRaterType, RelationParticipation>>;
  /** Distinct participant ids in this period, populated when `raterId`/`rateeId` are loaded. */
  participantIds?: string[];
};

export type AssignmentStatusRow = {
  periodId: string;
  status: string;
  raterType?: string;
  raterId?: string | null;
  rateeId?: string | null;
};

/** Shown when a period has no sprint (and no title) or team, or the id is not in the list. */
export const MISSING_NAME = "—";

export const LIST_MESSAGES = {
  unexpected: "Dönemler yüklenemedi. Lütfen sayfayı yenile.",
} as const;

export interface LoadPeriodListDeps {
  /** Checks session, active role, and `periods:read` permission (`lib/auth`). */
  authorize(): Promise<PeriodAuthorization>;
  /** Whether the signed-in user has `periods:update` permission (`lib/auth`). */
  canUpdatePeriods(): Promise<boolean>;
  /** Periods matching the filters; the filters are applied in the database. */
  listPeriods(filters: PeriodListFilters): Promise<PeriodRow[]>;
  /** Semesters (`ortak.iterations`); the list shows one at a time (`?donem=`). */
  listIterations(): Promise<IterationRow[]>;
  listSprints(): Promise<SprintRow[]>;
  listTeams(): Promise<TeamRow[]>;
  /** Status of every not-removed task in these periods (optional; for participation numbers). */
  listAssignmentStatuses?(periodIds: string[]): Promise<AssignmentStatusRow[]>;
  /** Writes technical details to the server log. Never shown to the user. */
  logError?(error: unknown): void;
}

export async function loadPeriodList(
  filters: PeriodListFilters,
  deps: LoadPeriodListDeps,
  now: Date = new Date(),
): Promise<ActionResult<PeriodList>> {
  try {
    // 1. Session, role and permission check before reading anything.
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };

    // 2. Read the lists and the update permission in parallel.
    // periods:update allows both extending (US 1.4.2) and closing (US 1.4.3) an active period.
    const [
      {
        periodRows,
        sprintRows,
        teamRows,
        sprintNames,
        teamNames,
        appliedFilters,
        iterations,
        selectedIterationId,
        iterationSprints,
      },
      canUpdatePeriods,
    ] = await Promise.all([fetchLists(filters, deps, now), deps.canUpdatePeriods()]);

    const periods = [...periodRows]
      .sort(byStartsAtNewestFirst)
      .map((row): PeriodListItem => ({
        id: row.id,
        sprintId: row.sprintId,
        sprintName: sprintNameOf(sprintNames, row),
        teamName: nameOf(teamNames, row.teamId),
        teamId: row.teamId,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        originalEndsAt: row.originalEndsAt,
        source: row.source,
        status: listStatusOf(row, deps),
        round: row.round ?? 1,
      }));

    const participationByPeriodId = await loadParticipation(periods, deps);

    return {
      ok: true,
      data: {
        ...(participationByPeriodId ? { participationByPeriodId } : {}),
        iterations,
        selectedIterationId,
        iterationSprints,
        periods,
        appliedFilters,
        sprints: toSprintOptions(sprintRows),
        teams: toTeamOptions(teamRows),
        canUpdatePeriods,
        canClosePeriods: canUpdatePeriods,
      },
    };
  } catch (error) {
    // 3. Anything unexpected.
    deps.logError?.(error);
    return { ok: false, message: LIST_MESSAGES.unexpected };
  }
}

/**
 * Participation per period. A failure here only hides the numbers ("—"); the
 * list itself still shows, so the error is logged and not passed on.
 */
async function loadParticipation(
  periods: readonly PeriodListItem[],
  deps: LoadPeriodListDeps,
): Promise<Record<string, PeriodParticipation> | undefined> {
  if (!deps.listAssignmentStatuses || periods.length === 0) return undefined;
  try {
    const rows = await deps.listAssignmentStatuses(periods.map((period) => period.id));
    return countParticipation(rows);
  } catch (error) {
    deps.logError?.(error);
    return undefined;
  }
}

/** Member-to-X relations (member_to_mentor, member_to_lead, ...): the participant is the rater. */
function participantIdOfAssignment(row: AssignmentStatusRow): string | null {
  if (row.raterType?.startsWith("member_to_")) {
    return row.raterId ?? null;
  }
  return row.rateeId ?? null;
}

/** Assigned, completed, per-relation counts and distinct participant ids per period id. */
export function countParticipation(
  rows: readonly AssignmentStatusRow[],
): Record<string, PeriodParticipation> {
  const result: Record<string, PeriodParticipation> = {};
  const participantSets = new Map<string, Set<string>>();

  for (const row of rows) {
    const current = (result[row.periodId] ??= { assigned: 0, completed: 0 });
    current.assigned += 1;
    const isCompleted = row.status === "completed";
    if (isCompleted) current.completed += 1;

    if (row.raterType && isAnyRaterType(row.raterType)) {
      const byType = (current.byRaterType ??= {});
      const typeCounts = (byType[row.raterType] ??= { assigned: 0, completed: 0 });
      typeCounts.assigned += 1;
      if (isCompleted) typeCounts.completed += 1;
    }

    const participantId = participantIdOfAssignment(row);
    if (participantId) {
      let set = participantSets.get(row.periodId);
      if (!set) {
        set = new Set<string>();
        participantSets.set(row.periodId, set);
      }
      set.add(participantId);
    }
  }

  for (const [periodId, set] of participantSets) {
    const entry = result[periodId];
    if (entry && set.size > 0) {
      entry.participantIds = [...set];
    }
  }

  return result;
}

/** Sorts an iteration's sprints oldest `startsOn` first (the sprint picker's order). */
export function toIterationSprints(rows: readonly SprintRow[]): IterationSprint[] {
  const sorted = [...rows].sort((a, b) => {
    if (a.startsOn !== b.startsOn) {
      if (a.startsOn === null) return 1;
      if (b.startsOn === null) return -1;
      return a.startsOn < b.startsOn ? -1 : 1;
    }
    return a.id - b.id;
  });
  return sorted.map((row) => ({
    id: row.id,
    name: row.name,
    startsOn: row.startsOn,
    endsOn: row.endsOn ?? null,
  }));
}

/**
 * Picks the active iteration: matching `requestedId` if valid; otherwise the
 * iteration covering today (Turkey calendar day); otherwise the most recently
 * started iteration.
 */
export function pickSelectedIteration(
  iterations: readonly IterationRow[],
  requestedId: number | undefined,
  now: Date = new Date(),
): IterationRow | null {
  if (iterations.length === 0) return null;
  if (requestedId !== undefined) {
    const requested = iterations.find((iteration) => iteration.id === requestedId);
    if (requested) return requested;
  }

  const byNewestStart = [...iterations].sort((a, b) =>
    b.startsOn !== a.startsOn ? (b.startsOn < a.startsOn ? -1 : 1) : b.id - a.id,
  );
  const today = toIstanbulDateTimeLocal(now).slice(0, 10);
  const coveringToday = byNewestStart.find(
    (iteration) => iteration.startsOn <= today && today <= iteration.endsOn,
  );
  return coveringToday ?? byNewestStart[0] ?? null;
}

function toIterationOptions(iterations: readonly IterationRow[]): IterationOption[] {
  return [...iterations]
    .sort((a, b) => (b.startsOn !== a.startsOn ? (b.startsOn < a.startsOn ? -1 : 1) : b.id - a.id))
    .map((iteration) => ({
      id: String(iteration.id),
      name: iteration.name,
      startsOn: iteration.startsOn,
      endsOn: iteration.endsOn,
    }));
}

async function fetchLists(
  filters: PeriodListFilters,
  deps: LoadPeriodListDeps,
  now: Date,
) {
  // Iterations and option lists come first: the periods query needs the selected
  // iteration (EK 2), and unknown sprint/team filter ids are ignored instead of
  // returning an empty table while the filter select shows "Tümü".
  const [iterationRows, allSprintRows, teamRows] = await Promise.all([
    deps.listIterations(),
    deps.listSprints(),
    deps.listTeams(),
  ]);

  const selectedIteration = pickSelectedIteration(iterationRows, filters.iterationId, now);
  // Filter options and cards show only the selected iteration's sprints.
  const sprintRows = selectedIteration
    ? allSprintRows.filter((row) => row.iterationId === selectedIteration.id)
    : allSprintRows;

  // Period rows are named from every sprint (names are matched here instead of a
  // cross-schema PostgREST embed).
  const sprintNames = toNameMap(allSprintRows);
  const teamNames = toNameMap(teamRows);
  const appliedFilters = cleanFilters(filters, toNameMap(sprintRows), teamNames, selectedIteration?.id ?? null);
  // The sprint filter stays in appliedFilters but is applied by the view (026): the
  // cards need every sprint of the iteration for the picker and the inventories
  // without a sprint. Team and iteration are filtered in the database.
  const dbFilters: PeriodListFilters = { ...appliedFilters };
  delete dbFilters.sprintId;
  const periodRows = await deps.listPeriods(
    selectedIteration ? { ...dbFilters, iterationId: selectedIteration.id } : dbFilters,
  );

  return {
    periodRows,
    sprintRows,
    teamRows,
    sprintNames,
    teamNames,
    appliedFilters,
    iterations: toIterationOptions(iterationRows),
    selectedIterationId: selectedIteration?.id ?? null,
    iterationSprints: toIterationSprints(sprintRows),
  };
}

function toNameMap(
  rows: readonly { id: number; name: string }[],
): Map<number, string> {
  return new Map(rows.map((row) => [row.id, row.name]));
}

function cleanFilters(
  filters: PeriodListFilters,
  sprintNames: ReadonlyMap<number, string>,
  teamNames: ReadonlyMap<number, string>,
  selectedIterationId: number | null,
): PeriodListFilters {
  const cleaned: PeriodListFilters = {};
  if (
    filters.iterationId !== undefined &&
    selectedIterationId !== null &&
    filters.iterationId === selectedIterationId
  ) {
    cleaned.iterationId = filters.iterationId;
  }
  if (filters.sprintId !== undefined && sprintNames.has(filters.sprintId)) {
    cleaned.sprintId = filters.sprintId;
  }
  if (filters.teamId !== undefined && teamNames.has(filters.teamId)) {
    cleaned.teamId = filters.teamId;
  }
  if (filters.status !== undefined) {
    cleaned.status = filters.status;
  }
  return cleaned;
}

function sprintNameOf(
  sprintNames: ReadonlyMap<number, string>,
  row: PeriodRow,
): string {
  if (row.sprintId !== null) return nameOf(sprintNames, row.sprintId);
  const title = row.title?.trim();
  return title ? title : MISSING_NAME;
}

function nameOf(names: ReadonlyMap<number, string>, id: number | null): string {
  return id === null ? MISSING_NAME : (names.get(id) ?? MISSING_NAME);
}

/**
 * A row whose status columns are not a valid combination (or not enum values)
 * is shown as "unknown" and logged with its id and values; the rest of the
 * list is shown as usual (Tech Lead decision).
 */
function listStatusOf(row: PeriodRow, deps: LoadPeriodListDeps): PeriodListStatus {
  const status = toPeriodListStatus(row.status, row.resultStatus);
  if (status === UNKNOWN_PERIOD_STATUS) {
    deps.logError?.(
      new Error(
        `Unexpected period status combination for period ${row.id}: ` +
          `status=${row.status}, result_status=${row.resultStatus}`,
      ),
    );
  }
  return status;
}

function byStartsAtNewestFirst(a: PeriodRow, b: PeriodRow): number {
  return Date.parse(b.startsAt) - Date.parse(a.startsAt);
}

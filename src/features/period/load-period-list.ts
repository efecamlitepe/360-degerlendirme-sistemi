// Period list for the program team (US 1.1.2).
// Business rules only, no database access: Supabase comes in through `deps`
// (see period-list-data.ts), so the rules can be unit tested with fakes.

import type { ActionResult } from "@/lib/action-result";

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
  status: string;
  resultStatus: string;
};

/** One line of the list, ready to show. */
export type PeriodListItem = {
  id: string;
  sprintName: string;
  teamName: string;
  startsAt: string;
  endsAt: string;
  originalEndsAt: string;
  /** "unknown" for database values that are not a valid combination (logged). */
  status: PeriodListStatus;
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
};

/** Shown when a period has no sprint (and no title) or team, or the id is not in the list. */
export const MISSING_NAME = "—";

export const LIST_MESSAGES = {
  unexpected: "Dönemler yüklenemedi. Lütfen sayfayı yenileyin.",
} as const;

export interface LoadPeriodListDeps {
  /** Checks session, active role, and `periods:read` permission (`lib/auth`). */
  authorize(): Promise<PeriodAuthorization>;
  /** Whether the signed-in user has `periods:update` permission (`lib/auth`). */
  canUpdatePeriods(): Promise<boolean>;
  /** Periods matching the filters; the filters are applied in the database. */
  listPeriods(filters: PeriodListFilters): Promise<PeriodRow[]>;
  listSprints(): Promise<SprintRow[]>;
  listTeams(): Promise<TeamRow[]>;
  /** Writes technical details to the server log. Never shown to the user. */
  logError?(error: unknown): void;
}

export async function loadPeriodList(
  filters: PeriodListFilters,
  deps: LoadPeriodListDeps,
): Promise<ActionResult<PeriodList>> {
  try {
    // 1. Session, role and permission check before reading anything.
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };

    // 2. Read periods, option lists and update permission in parallel.
    const [
      {
        periodRows,
        sprintRows,
        teamRows,
        sprintNames,
        teamNames,
        appliedFilters,
      },
      canUpdatePeriods,
    ] = await Promise.all([fetchLists(filters, deps), deps.canUpdatePeriods()]);

    const periods = [...periodRows]
      .sort(byStartsAtNewestFirst)
      .map((row): PeriodListItem => ({
        id: row.id,
        sprintName: sprintNameOf(sprintNames, row),
        teamName: nameOf(teamNames, row.teamId),
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        originalEndsAt: row.originalEndsAt,
        status: listStatusOf(row, deps),
      }));

    return {
      ok: true,
      data: {
        periods,
        appliedFilters,
        sprints: toSprintOptions(sprintRows),
        teams: toTeamOptions(teamRows),
        canUpdatePeriods,
      },
    };
  } catch (error) {
    // 3. Anything unexpected.
    deps.logError?.(error);
    return { ok: false, message: LIST_MESSAGES.unexpected };
  }
}

async function fetchLists(
  filters: PeriodListFilters,
  deps: LoadPeriodListDeps,
) {
  if (filters.sprintId === undefined && filters.teamId === undefined) {
    // No sprint/team filter to validate: read all three in parallel to avoid
    // waiting an extra database round-trip on every default/status-only view.
    const appliedFilters: PeriodListFilters =
      filters.status !== undefined ? { status: filters.status } : {};
    const [periodRows, sprintRows, teamRows] = await Promise.all([
      deps.listPeriods(appliedFilters),
      deps.listSprints(),
      deps.listTeams(),
    ]);

    return {
      periodRows,
      sprintRows,
      teamRows,
      // Names are matched here instead of a cross-schema PostgREST embed.
      sprintNames: toNameMap(sprintRows),
      teamNames: toNameMap(teamRows),
      appliedFilters,
    };
  }

  // Read option lists first so unknown sprint/team filter ids are ignored
  // instead of returning an empty table while the filter select shows "Tümü".
  const [sprintRows, teamRows] = await Promise.all([
    deps.listSprints(),
    deps.listTeams(),
  ]);
  const sprintNames = toNameMap(sprintRows);
  const teamNames = toNameMap(teamRows);
  const appliedFilters = cleanFilters(filters, sprintNames, teamNames);
  const periodRows = await deps.listPeriods(appliedFilters);

  return {
    periodRows,
    sprintRows,
    teamRows,
    sprintNames,
    teamNames,
    appliedFilters,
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
): PeriodListFilters {
  const cleaned: PeriodListFilters = {};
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

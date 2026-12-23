// 049 (EK 1): "Genel bakış" and "İlerleme" list program periods (ortak.iterations,
// e.g. "Güz 2026 Dönemi") instead of single evaluation periods. The selected
// program period shows the sum of every evaluation inside it (sprint periods and
// inventories; drafts are left out as before). Pure: no Supabase or Next.js.

import type { ActionResult } from "@/lib/action-result";

import {
  buildCompletionActivity,
  buildParticipantCompletionByTeam,
  calculateCompletionFromAssignments,
  calculateTeamCompletionRates,
  PERIOD_STATUS_LABELS,
  type CompletionScope,
  type DbPeriodStatus,
  type OverallCompletionData,
  type PeriodCompletionSnapshot,
  type SelectablePeriod,
  type SelectableSprint,
  type VisiblePeriodStatus,
} from "./completion";

export type RawIterationRow = {
  id: number;
  name: string;
  /** Calendar days, YYYY-MM-DD. */
  startsOn: string;
  endsOn: string;
};

export type RawScopedPeriodRow = {
  id: string;
  iterationId: number | null;
  sprintId?: number | null;
  teamId?: number | null;
  status: DbPeriodStatus;
  startsAt: string;
  endsAt: string;
};

export type RawSprintRow = { id: number; name: string; iterationId: number; startsOn: string };

export type LoadIterationCompletionOptions = {
  onlySprintPeriods?: boolean;
  /**
   * Genel bakış, Değerlendirme takibi: list the sprints and show one of them (`?sprint=`; else the newest open one, else the
   * newest) with only its own teams.
   */
  sprintSelect?: { requestedId?: string };
};

export type LoadIterationCompletionDeps = {
  authorize: () => Promise<{ ok: true } | { ok: false; message: string }>;
  fetchIterations: () => Promise<RawIterationRow[]>;
  /** Read only with `sprintSelect`. */
  fetchSprints?: () => Promise<RawSprintRow[]>;
  /** Non-draft periods with their iteration. */
  fetchPeriods: () => Promise<RawScopedPeriodRow[]>;
  fetchPeriodCompletionSnapshot: (periodId: string) => Promise<PeriodCompletionSnapshot>;
  now?: () => Date;
};

export const EMPTY_ITERATION_MESSAGE = "Bu dönemde henüz değerlendirme yok.";
export const EMPTY_ITERATION_DESCRIPTION =
  "Bu program dönemine sprint değerlendirmesi ya da envanter eklendiğinde ilerleme burada görünür.";

/** Turkey calendar day (YYYY-MM-DD) of a moment. */
export function istanbulDay(now: Date): string {
  return new Date(now.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * One select option per program period, newest start first. "Açık" when one of
 * its evaluations is open; "Geçmiş" when all are closed. A program period
 * without evaluations is "Açık" until its end day, then "Geçmiş".
 */
export function buildSelectableIterations(
  iterations: readonly RawIterationRow[],
  periods: readonly RawScopedPeriodRow[],
  today: string,
): SelectablePeriod[] {
  return [...iterations].sort(byNewestStart).map((iteration) => {
    const own = periods.filter((period) => period.iterationId === iteration.id && period.status !== "draft");
    const status: VisiblePeriodStatus =
      own.length > 0
        ? own.some((period) => period.status === "active")
          ? "active"
          : "closed"
        : iteration.endsOn < today
          ? "closed"
          : "active";
    return {
      id: String(iteration.id),
      title: iteration.name.trim() || "Program dönemi",
      status,
      statusLabel: PERIOD_STATUS_LABELS[status],
      // Whole days in Turkey time, so the header shows the program period's dates.
      startsAt: `${iteration.startsOn}T00:00:00+03:00`,
      endsAt: `${iteration.endsOn}T23:59:00+03:00`,
    };
  });
}

/** `?donem=` if it names a listed program period; else the one covering today; else the newest. */
export function resolveSelectedIteration(
  iterations: readonly RawIterationRow[],
  requestedId: string | null | undefined,
  today: string,
): RawIterationRow | null {
  if (iterations.length === 0) return null;
  const trimmed = requestedId?.trim();
  if (trimmed) {
    const requested = iterations.find((iteration) => String(iteration.id) === trimmed);
    if (requested) return requested;
  }
  const newestFirst = [...iterations].sort(byNewestStart);
  return (
    newestFirst.find((iteration) => iteration.startsOn <= today && today <= iteration.endsOn) ??
    newestFirst[0] ??
    null
  );
}

/** Sprints of a program period that have a non-draft evaluation, newest start first. */
export function buildSelectableSprints(
  iterationId: number,
  sprints: readonly RawSprintRow[],
  periods: readonly RawScopedPeriodRow[],
): SelectableSprint[] {
  return sprints
    .filter((sprint) => sprint.iterationId === iterationId)
    .sort((a, b) => b.startsOn.localeCompare(a.startsOn) || b.id - a.id)
    .flatMap((sprint) => {
      const own = periods.filter((period) => period.sprintId === sprint.id && period.status !== "draft");
      if (own.length === 0) return [];
      const status: VisiblePeriodStatus = own.some((period) => period.status === "active") ? "active" : "closed";
      const byTime = (a: string, b: string) => Date.parse(a) - Date.parse(b);
      return [
        {
          id: String(sprint.id),
          title: sprint.name,
          status,
          statusLabel: PERIOD_STATUS_LABELS[status],
          startsAt: own.map((period) => period.startsAt).sort(byTime)[0],
          endsAt: own.map((period) => period.endsAt).sort(byTime)[own.length - 1],
        },
      ];
    });
}

/** Which periods are summed, which can be reminded, and whose calendar is shown. */
export function buildCompletionScope(
  iterationId: number,
  periods: readonly RawScopedPeriodRow[],
): CompletionScope {
  const own = periods.filter((period) => period.iterationId === iterationId && period.status !== "draft");
  const active = own.filter((period) => period.status === "active");
  const primary =
    [...active].sort((a, b) => Date.parse(a.endsAt) - Date.parse(b.endsAt))[0] ??
    [...own].sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt))[0] ??
    null;
  return {
    iterationId,
    periodIds: own.map((period) => period.id),
    activePeriodIds: active.map((period) => period.id),
    primaryPeriodId: primary?.id ?? null,
    primaryEndsAt: primary?.endsAt ?? null,
  };
}

/**
 * Several period snapshots as one: every task tagged with its period, names and
 * teams joined, the latest reminder per person kept. A person with tasks in
 * several periods is one person in the lists (people are keyed by id).
 */
export function mergePeriodSnapshots(
  snapshots: readonly { periodId: string; snapshot: PeriodCompletionSnapshot }[],
): PeriodCompletionSnapshot {
  const assignments = snapshots.flatMap(({ periodId, snapshot }) =>
    snapshot.assignments.map((row) => ({ ...row, periodId })),
  );
  const teamNamesById = new Map<number, string>();
  const userNamesById = new Map<string, string>();
  const lastRemindedByUserId = new Map<string, string>();
  for (const { snapshot } of snapshots) {
    for (const [id, name] of snapshot.teamNamesById) teamNamesById.set(id, name);
    for (const [id, name] of snapshot.userNamesById) userNamesById.set(id, name);
    for (const [id, at] of snapshot.lastRemindedByUserId ?? []) {
      const previous = lastRemindedByUserId.get(id);
      if (!previous || Date.parse(at) > Date.parse(previous)) lastRemindedByUserId.set(id, at);
    }
  }
  return { assignments, teamNamesById, userNamesById, lastRemindedByUserId };
}

/** Loads the program periods and the summed completion of the selected one (role check first). */
export async function loadIterationCompletion(
  requestedIterationId: string | undefined,
  deps: LoadIterationCompletionDeps,
  loadOptions?: LoadIterationCompletionOptions,
): Promise<ActionResult<OverallCompletionData>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };

    const now = deps.now?.() ?? new Date();
    const today = istanbulDay(now);
    const sprintSelect = loadOptions?.sprintSelect;
    const [iterations, rawPeriods, rawSprints] = await Promise.all([
      deps.fetchIterations(),
      deps.fetchPeriods(),
      sprintSelect ? (deps.fetchSprints?.() ?? []) : [],
    ]);
    const periods = loadOptions?.onlySprintPeriods
      ? rawPeriods.filter((row) => row.sprintId != null)
      : rawPeriods;
    const options = buildSelectableIterations(iterations, periods, today);
    const selected = resolveSelectedIteration(iterations, requestedIterationId, today);
    const selectedPeriod = selected ? (options.find((option) => option.id === String(selected.id)) ?? null) : null;

    if (!selected || !selectedPeriod) {
      return {
        ok: true,
        data: { periods: options, selectedPeriod: null, completion: null, teamCompletions: [], participantsByTeam: [] },
      };
    }

    const sprints = buildSelectableSprints(selected.id, rawSprints, periods);
    const selectedSprint =
      sprints.find((sprint) => sprint.id === sprintSelect?.requestedId) ??
      sprints.find((sprint) => sprint.status === "active") ??
      sprints[0] ??
      null;
    const shownPeriods = selectedSprint
      ? periods.filter((row) => String(row.sprintId) === selectedSprint.id)
      : periods;
    const scope = buildCompletionScope(selected.id, shownPeriods);
    const shownTeamIds = new Set(shownPeriods.map((row) => row.teamId));
    const snapshots = await Promise.all(
      scope.periodIds.map(async (periodId) => ({
        periodId,
        snapshot: await deps.fetchPeriodCompletionSnapshot(periodId),
      })),
    );
    const merged = mergePeriodSnapshots(snapshots);

    // Days left: until the end the header shows. With a sprint chosen, the last of its evaluations;
    // otherwise the program period's end, the same as the team page's "Bitiş" (test raporu E4).
    const clock = {
      status: scope.activePeriodIds.length > 0 ? ("active" as const) : ("closed" as const),
      endsAt: selectedSprint?.endsAt ?? selectedPeriod.endsAt,
    };

    return {
      ok: true,
      data: {
        periods: options,
        selectedPeriod,
        // Without evaluations there is nothing to sum: the views show an empty state.
        completion: scope.periodIds.length > 0 ? calculateCompletionFromAssignments(merged.assignments) : null,
        // Squads differ per sprint: teams of other sprints are not listed there.
        teamCompletions: calculateTeamCompletionRates(merged.assignments, merged.teamNamesById).filter(
          (team) => !sprintSelect || team.completion.assigned > 0 || shownTeamIds.has(team.teamId),
        ),
        participantsByTeam: buildParticipantCompletionByTeam(
          merged.assignments,
          merged.teamNamesById,
          merged.userNamesById,
          merged.lastRemindedByUserId,
        ),
        activity: buildCompletionActivity(merged.assignments, clock, now),
        scope,
        ...(sprintSelect ? { sprints, selectedSprint } : {}),
      },
    };
  } catch (error) {
    console.error("Failed to load program period completion", error);
    return { ok: false, message: "Tamamlama oranı yüklenemedi. Lütfen tekrar dene." };
  }
}

function byNewestStart(a: RawIterationRow, b: RawIterationRow): number {
  if (a.startsOn !== b.startsOn) return a.startsOn < b.startsOn ? 1 : -1;
  return b.id - a.id;
}

/**
 * Periods a page-wide reminder goes to: the open evaluations of the program
 * period; without a scope, the selected period when it is open.
 */
export function bulkReminderPeriodIds(data: Pick<OverallCompletionData, "selectedPeriod" | "scope">): string[] {
  if (data.scope) return [...data.scope.activePeriodIds];
  return data.selectedPeriod?.status === "active" ? [data.selectedPeriod.id] : [];
}


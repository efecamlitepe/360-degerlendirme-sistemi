// Pure calculation and loading logic for program-wide evaluation completion
// rate (US 3.4.1, AC1–AC3). No Supabase/Next.js imports for direct unit testing.

import type { ActionResult } from "@/lib/action-result";
import { AUTH_MESSAGES, type Role } from "@/lib/auth/roles";
import type { Database } from "@/types/database";

import { type AccessDeniedDeps, periodIdForLog, recordAccessDenied } from "./access-denied";

export type DbPeriodStatus = Database["deg360"]["Enums"]["period_status"];
export type DbAssignmentStatus = Database["deg360"]["Enums"]["assignment_status"];

export type VisiblePeriodStatus = Exclude<DbPeriodStatus, "draft">;

export const PERIOD_STATUS_LABELS: Record<VisiblePeriodStatus, string> = {
  active: "Açık",
  closed: "Geçmiş",
};

export type CompletionRate = {
  assigned: number;
  completed: number;
  remaining: number;
  percent: number | null;
};

export type RawPeriodRow = {
  id: string;
  title: string | null;
  status: DbPeriodStatus;
  startsAt: string;
};

export type SelectablePeriod = {
  id: string;
  title: string;
  status: VisiblePeriodStatus;
  statusLabel: string;
  startsAt: string;
};

export type OverallCompletionData = {
  periods: SelectablePeriod[];
  selectedPeriod: SelectablePeriod | null;
  completion: CompletionRate | null;
  teamCompletions: TeamCompletionSummary[];
  incompleteByTeam: IncompleteTeamGroup[];
};

export type AssignmentCounts = {
  assigned: number;
  completed: number;
};

/** Minimal assignment shape shared by period, team, and participant completion calculations. */
export type CompletionAssignmentRow = {
  raterId: string | null;
  raterTeamId: number | null;
  status: DbAssignmentStatus;
  removedAt?: string | null;
};

export type TeamCompletionSummary = {
  teamId: number | null;
  teamName: string;
  completion: CompletionRate;
};

export type IncompleteParticipantItem = {
  userId: string;
  userName: string;
  completed: number;
  total: number;
};

export type IncompleteTeamGroup = {
  teamId: number | null;
  teamName: string;
  completion: CompletionRate;
  participants: IncompleteParticipantItem[];
};

export type PeriodCompletionSnapshot = {
  assignments: readonly CompletionAssignmentRow[];
  teamNamesById: ReadonlyMap<number, string>;
  userNamesById: ReadonlyMap<string, string>;
};

export const UNASSIGNED_TEAM_NAME = "Ekipsiz";
export const UNKNOWN_PARTICIPANT_NAME = "Bilinmeyen katılımcı";

export type LoadOverallCompletionDeps = {
  getCurrentUser: () => Promise<
    | { status: "signed-out" }
    | { status: "no-role"; id: string }
    | { status: "ok"; user: { id: string; role: Role } }
  >;
  fetchPeriods: () => Promise<RawPeriodRow[]>;
  /** Legacy counts-only hook (kept optional for tests that only exercise US 3.4.1). */
  fetchAssignmentCounts?: (periodId: string) => Promise<AssignmentCounts>;
  /** Unified period snapshot feeding overall rate, team rates, and incomplete list (US 3.4.1–3.4.4). */
  fetchPeriodCompletionSnapshot?: (
    periodId: string,
  ) => Promise<PeriodCompletionSnapshot>;
} & AccessDeniedDeps;

/**
 * Computes assigned, completed, remaining counts and percentage (AC1, AC2, AC4).
 * Returns `percent: null` when `assigned === 0`; otherwise rounds to nearest integer.
 */
export function calculateCompletionRate(
  completed: number,
  assigned: number,
): CompletionRate {
  if (assigned <= 0) {
    return { assigned: 0, completed: 0, remaining: 0, percent: null };
  }

  const safeCompleted = Math.min(Math.max(0, completed), assigned);
  const remaining = assigned - safeCompleted;
  const percent = Math.round((safeCompleted / assigned) * 100);
  return {
    assigned,
    completed: safeCompleted,
    remaining,
    percent,
  };
}

/**
 * Computes completion rate directly from raw assignment rows, excluding any
 * soft-removed rows (`removedAt != null`). Shared across US 3.4.1–3.4.4.
 */
export function calculateCompletionFromAssignments(
  rows: readonly CompletionAssignmentRow[],
): CompletionRate {
  let assigned = 0;
  let completed = 0;

  for (const row of rows) {
    if (row.removedAt != null) continue;
    assigned += 1;
    if (row.status === "completed") completed += 1;
  }

  return calculateCompletionRate(completed, assigned);
}

/**
 * Groups active (`removedAt == null`) assignments by team (`raterTeamId`) and
 * computes each team's completion rate. Reusable for US 3.4.2, 3.4.3 and 3.4.4.
 */
export function calculateTeamCompletionRates(
  rows: readonly CompletionAssignmentRow[],
  teamNamesById: ReadonlyMap<number, string>,
): TeamCompletionSummary[] {
  const countsByTeam = new Map<number | null, { assigned: number; completed: number }>();

  for (const row of rows) {
    if (row.removedAt != null) continue;
    const key = row.raterTeamId;
    const current = countsByTeam.get(key) ?? { assigned: 0, completed: 0 };
    current.assigned += 1;
    if (row.status === "completed") current.completed += 1;
    countsByTeam.set(key, current);
  }

  const summaries: TeamCompletionSummary[] = [];
  for (const [teamId, counts] of countsByTeam) {
    const teamName =
      teamId === null
        ? UNASSIGNED_TEAM_NAME
        : (teamNamesById.get(teamId)?.trim() || `Ekip #${teamId}`);
    summaries.push({
      teamId,
      teamName,
      completion: calculateCompletionRate(counts.completed, counts.assigned),
    });
  }

  summaries.sort((a, b) => {
    if (a.teamId === null && b.teamId !== null) return 1;
    if (a.teamId !== null && b.teamId === null) return -1;
    return a.teamName.localeCompare(b.teamName, "tr");
  });

  return summaries;
}

/**
 * Builds team-grouped list of participants who still have at least one
 * unsubmitted assignment (US 3.4.4 AC1–AC3). Excludes soft-removed rows
 * (`removedAt != null`) and participants who have completed all assignments.
 */
export function buildIncompleteParticipantsByTeam(
  rows: readonly CompletionAssignmentRow[],
  teamNamesById: ReadonlyMap<number, string>,
  userNamesById: ReadonlyMap<string, string>,
): IncompleteTeamGroup[] {
  const teamCompletions = calculateTeamCompletionRates(rows, teamNamesById);
  const completionByTeamId = new Map<number | null, TeamCompletionSummary>(
    teamCompletions.map((summary) => [summary.teamId, summary]),
  );

  const byTeamAndUser = new Map<
    number | null,
    Map<string, { completed: number; total: number }>
  >();

  for (const row of rows) {
    if (row.removedAt != null || row.raterId === null) continue;
    let userMap = byTeamAndUser.get(row.raterTeamId);
    if (!userMap) {
      userMap = new Map();
      byTeamAndUser.set(row.raterTeamId, userMap);
    }
    const current = userMap.get(row.raterId) ?? { completed: 0, total: 0 };
    current.total += 1;
    if (row.status === "completed") current.completed += 1;
    userMap.set(row.raterId, current);
  }

  const groups: IncompleteTeamGroup[] = [];

  for (const teamSummary of teamCompletions) {
    const userMap = byTeamAndUser.get(teamSummary.teamId);
    if (!userMap) continue;

    const participants: IncompleteParticipantItem[] = [];
    for (const [userId, counts] of userMap) {
      // AC1 & AC3: only include people with at least one unsubmitted assignment.
      if (counts.completed >= counts.total) continue;
      participants.push({
        userId,
        userName: userNamesById.get(userId)?.trim() || UNKNOWN_PARTICIPANT_NAME,
        completed: counts.completed,
        total: counts.total,
      });
    }

    if (participants.length === 0) continue;

    participants.sort((a, b) => {
      const remainingDiff = b.total - b.completed - (a.total - a.completed);
      if (remainingDiff !== 0) return remainingDiff;
      return a.userName.localeCompare(b.userName, "tr");
    });

    const summary = completionByTeamId.get(teamSummary.teamId)!;
    groups.push({
      teamId: summary.teamId,
      teamName: summary.teamName,
      completion: summary.completion,
      participants,
    });
  }

  return groups;
}

/** Excludes draft periods (AC1) and orders active periods first, then newest first. */
export function selectVisiblePeriods(
  rows: readonly RawPeriodRow[],
): SelectablePeriod[] {
  const visible: SelectablePeriod[] = [];

  for (const row of rows) {
    if (row.status === "draft") continue;
    visible.push({
      id: row.id,
      title: row.title?.trim() || "Değerlendirme dönemi",
      status: row.status,
      statusLabel: PERIOD_STATUS_LABELS[row.status],
      startsAt: row.startsAt,
    });
  }

  visible.sort((a, b) => {
    const aActive = a.status === "active" ? 0 : 1;
    const bActive = b.status === "active" ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;

    const timeDiff = Date.parse(b.startsAt) - Date.parse(a.startsAt);
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) return timeDiff;

    return a.title.localeCompare(b.title, "tr");
  });

  return visible;
}

/** Picks the requested period if present, otherwise defaults to the first visible period. */
export function resolveSelectedPeriod(
  periods: readonly SelectablePeriod[],
  requestedPeriodId?: string | null,
): SelectablePeriod | null {
  if (periods.length === 0) return null;
  const trimmed = requestedPeriodId?.trim();
  if (trimmed) {
    const match = periods.find((period) => period.id === trimmed);
    if (match) return match;
  }
  return periods[0];
}

/** Loads visible periods and overall completion rate for the program team. */
export async function loadOverallCompletion(
  requestedPeriodId: string | undefined,
  deps: LoadOverallCompletionDeps,
): Promise<ActionResult<OverallCompletionData>> {
  try {
    const current = await deps.getCurrentUser();
    if (current.status === "signed-out") {
      return { ok: false, message: AUTH_MESSAGES.notSignedIn };
    }
    // Program ekibi ekranı: reddedilen erişim kayda geçer (US 3.2.3 AC2, AC3); kayıt hatası reddi değiştirmez.
    if (current.status === "no-role") {
      await recordAccessDenied(deps, {
        resource: "completion_page",
        reason: "no_role",
        periodId: periodIdForLog(requestedPeriodId),
      });
      return { ok: false, message: AUTH_MESSAGES.noRole };
    }
    if (current.user.role !== "program_ekibi") {
      await recordAccessDenied(deps, {
        resource: "completion_page",
        reason: "forbidden",
        periodId: periodIdForLog(requestedPeriodId),
      });
      return { ok: false, message: AUTH_MESSAGES.forbidden };
    }

    const rawPeriods = await deps.fetchPeriods();
    const periods = selectVisiblePeriods(rawPeriods);
    const selectedPeriod = resolveSelectedPeriod(periods, requestedPeriodId);

    if (!selectedPeriod) {
      return {
        ok: true,
        data: {
          periods: [],
          selectedPeriod: null,
          completion: null,
          teamCompletions: [],
          incompleteByTeam: [],
        },
      };
    }

    if (deps.fetchPeriodCompletionSnapshot) {
      const snapshot = await deps.fetchPeriodCompletionSnapshot(selectedPeriod.id);
      const completion = calculateCompletionFromAssignments(snapshot.assignments);
      const teamCompletions = calculateTeamCompletionRates(
        snapshot.assignments,
        snapshot.teamNamesById,
      );
      const incompleteByTeam = buildIncompleteParticipantsByTeam(
        snapshot.assignments,
        snapshot.teamNamesById,
        snapshot.userNamesById,
      );

      return {
        ok: true,
        data: {
          periods,
          selectedPeriod,
          completion,
          teamCompletions,
          incompleteByTeam,
        },
      };
    }

    if (!deps.fetchAssignmentCounts) {
      throw new Error("Missing completion data loader dependency");
    }

    const { assigned, completed } = await deps.fetchAssignmentCounts(
      selectedPeriod.id,
    );
    const completion = calculateCompletionRate(completed, assigned);

    return {
      ok: true,
      data: {
        periods,
        selectedPeriod,
        completion,
        teamCompletions: [],
        incompleteByTeam: [],
      },
    };
  } catch (error) {
    console.error("Failed to load overall completion rate", error);
    return {
      ok: false,
      message: "Tamamlama oranı yüklenemedi. Lütfen tekrar deneyin.",
    };
  }
}

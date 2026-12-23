// Pure calculation and loading logic for program-wide evaluation completion
// rate (US 3.4.1, AC1–AC3) and per-person completion by relation (US 8.2.2 AC2). No Supabase/Next.js imports for direct unit testing.

import type { ActionResult } from "@/lib/action-result";
import {
  isParticipantRaterType,
  RATER_TYPES,
  RATER_TYPE_LABELS,
  type RaterType,
} from "@/lib/rater-types";
import type { Database } from "@/types/database";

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
  /** Period end; optional for callers that do not read it. */
  endsAt?: string;
};

export type SelectablePeriod = {
  id: string;
  title: string;
  status: VisiblePeriodStatus;
  statusLabel: string;
  startsAt: string;
  endsAt?: string;
};

export type OverallCompletionData = {
  periods: SelectablePeriod[];
  selectedPeriod: SelectablePeriod | null;
  completion: CompletionRate | null;
  teamCompletions: TeamCompletionSummary[];
  participantsByTeam: ParticipantTeamGroup[];
  /** Days left and tasks completed per day (prototype dark card); only with the snapshot loader. */
  activity?: CompletionActivity;
  /**
   * 049: set when the list is of program periods (iterations). `periods` and
   * `selectedPeriod` then describe iterations (id = iteration id as text) and the
   * numbers are the sum of every evaluation inside the selected one.
   */
  scope?: CompletionScope;
  /** Genel bakış, Değerlendirme takibi: sprints of the selected program period that have an evaluation, newest first. */
  sprints?: SelectableSprint[];
  /** The shown one (squads differ per sprint, so sprints are never mixed); null → none has an evaluation. */
  selectedSprint?: SelectableSprint | null;
};

export type SelectableSprint = {
  id: string;
  title: string;
  status: VisiblePeriodStatus;
  statusLabel: string;
  /** First start and last end of its evaluations. */
  startsAt: string;
  endsAt: string;
};

/** The evaluation periods summed for the selected program period (049). */
export type CompletionScope = {
  iterationId: number;
  /** Non-draft periods of the iteration (sprint evaluations and inventories). */
  periodIds: string[];
  /** Open ones among them: reminders go only to these. */
  activePeriodIds: string[];
  /** The period whose calendar is shown: the open one ending first, else the latest. */
  primaryPeriodId: string | null;
  /** End of that period. The "days left" card counts to the program period's end instead (E4). */
  primaryEndsAt: string | null;
};

export type CompletionActivity = {
  /** Whole Turkey calendar days until the end; null when the period is not open or has no end. */
  daysLeft: number | null;
  /** Last 7 Turkey days, oldest first: tasks completed that day. */
  lastSevenDays: { date: string; count: number }[];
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
  /** Evaluation relation of the task (US 8.2.2 AC2). Optional for callers that only count. */
  raterType?: RaterType;
  removedAt?: string | null;
  lastRemindedAt?: string | null;
  /** When the task was submitted (assignments.completed_at). */
  completedAt?: string | null;
  /** Period of the task; set when several periods are summed (049, program period view). */
  periodId?: string;
};

export type TeamCompletionSummary = {
  teamId: number | null;
  teamName: string;
  completion: CompletionRate;
};

export type TeamSortDirection = "asc" | "desc";

/** One evaluation relation's task counts for one evaluator (US 8.2.2 AC2). */
export type RaterTypeCompletion = {
  raterType: RaterType;
  label: string;
  completed: number;
  total: number;
};

export type ParticipantCompletionItem = {
  userId: string;
  userName: string;
  completed: number;
  total: number;
  /** Relations the person has tasks in, in `RATER_TYPES` order. */
  byRaterType: RaterTypeCompletion[];
  lastRemindedAt: string | null;
  /**
   * 049: periods where the person still has an unsubmitted participant task, so a
   * reminder goes to the right period. Only when the rows carry `periodId`.
   */
  remindablePeriodIds?: string[];
};

export type ParticipantTeamGroup = {
  teamId: number | null;
  teamName: string;
  completion: CompletionRate;
  participants: ParticipantCompletionItem[];
};

export type PeriodCompletionSnapshot = {
  assignments: readonly CompletionAssignmentRow[];
  teamNamesById: ReadonlyMap<number, string>;
  userNamesById: ReadonlyMap<string, string>;
  lastRemindedByUserId?: ReadonlyMap<string, string>;
};

export const UNASSIGNED_TEAM_NAME = "Ekipsiz";
export const UNKNOWN_PARTICIPANT_NAME = "Bilinmeyen katılımcı";

export type LoadOverallCompletionDeps = {
  authorize: () => Promise<{ ok: true } | { ok: false; message: string }>;
  fetchPeriods: () => Promise<RawPeriodRow[]>;
  /** Legacy counts-only hook (kept optional for tests that only exercise US 3.4.1). */
  fetchAssignmentCounts?: (periodId: string) => Promise<AssignmentCounts>;
  /** Unified period snapshot feeding overall rate, team rates, and incomplete list (US 3.4.1–3.4.4). */
  fetchPeriodCompletionSnapshot?: (
    periodId: string,
  ) => Promise<PeriodCompletionSnapshot>;
  /** Current time for the activity card; defaults to the clock. */
  now?: () => Date;
};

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

/** True when a team has assignments and has not reached 100% completion (US 3.4.2 AC2). */
export function isBelowFullCompletion(completion: CompletionRate): boolean {
  return completion.percent !== null && completion.percent < 100;
}

/**
 * Groups active (`removedAt == null`) assignments by evaluator's team
 * (`raterTeamId`, US 3.4.2 AC1) and computes each team's completion rate.
 * Also includes teams in `teamNamesById` with zero assignments (`percent: null`,
 * US 3.4.2 AC3). Reusable across US 3.4.2, 3.4.3 and 3.4.4.
 */
export function calculateTeamCompletionRates(
  rows: readonly CompletionAssignmentRow[],
  teamNamesById: ReadonlyMap<number, string>,
): TeamCompletionSummary[] {
  const countsByTeam = new Map<number | null, { assigned: number; completed: number }>();

  for (const teamId of teamNamesById.keys()) {
    countsByTeam.set(teamId, { assigned: 0, completed: 0 });
  }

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
 * Sorts team completion summaries by completion rate (US 3.4.3 AC1–AC3):
 * - AC1: ascending ("asc") or descending ("desc") by percentage
 * - AC2: ties broken alphabetically by Turkish team name
 * - AC3: teams with `percent === null` ("Atama yok") always appear at the end
 */
export function sortTeamCompletionRates(
  teams: readonly TeamCompletionSummary[],
  direction: TeamSortDirection,
): TeamCompletionSummary[] {
  return [...teams].sort((a, b) => {
    const aPercent = a.completion.percent;
    const bPercent = b.completion.percent;

    if (aPercent === null && bPercent === null) {
      return a.teamName.localeCompare(b.teamName, "tr");
    }
    if (aPercent === null) return 1;
    if (bPercent === null) return -1;

    const diff = direction === "asc" ? aPercent - bPercent : bPercent - aPercent;
    if (diff !== 0) return diff;

    return a.teamName.localeCompare(b.teamName, "tr");
  });
}

/**
 * Builds the team-grouped list of every evaluator with their submitted and
 * total task counts, broken down by evaluation relation (US 3.4.4, US 8.2.2
 * AC2). People who completed everything stay in the list. Soft-removed rows
 * (`removedAt != null`) are left out. Within a team, people with the most
 * unsubmitted tasks come first, then by Turkish name.
 */
export function buildParticipantCompletionByTeam(
  rows: readonly CompletionAssignmentRow[],
  teamNamesById: ReadonlyMap<number, string>,
  userNamesById: ReadonlyMap<string, string>,
  lastRemindedByUserId?: ReadonlyMap<string, string>,
): ParticipantTeamGroup[] {
  const teamCompletions = calculateTeamCompletionRates(rows, teamNamesById);

  type Counts = {
    completed: number;
    total: number;
    byRaterType: Map<RaterType, { completed: number; total: number }>;
    lastRemindedAt: string | null;
    remindablePeriodIds: Set<string>;
  };
  const tracksPeriods = rows.some((row) => row.periodId !== undefined);
  const byTeamAndUser = new Map<number | null, Map<string, Counts>>();

  for (const row of rows) {
    if (row.removedAt != null || row.raterId === null) continue;
    let userMap = byTeamAndUser.get(row.raterTeamId);
    if (!userMap) {
      userMap = new Map();
      byTeamAndUser.set(row.raterTeamId, userMap);
    }
    let current = userMap.get(row.raterId);
    if (!current) {
      current = {
        completed: 0,
        total: 0,
        byRaterType: new Map(),
        lastRemindedAt: null,
        remindablePeriodIds: new Set(),
      };
      userMap.set(row.raterId, current);
    }
    const isCompleted = row.status === "completed";
    current.total += 1;
    if (isCompleted) current.completed += 1;
    if (!isCompleted && row.periodId && row.raterType && isParticipantRaterType(row.raterType)) {
      current.remindablePeriodIds.add(row.periodId);
    }
    if (row.raterType) {
      const typeCounts = current.byRaterType.get(row.raterType) ?? { completed: 0, total: 0 };
      typeCounts.total += 1;
      if (isCompleted) typeCounts.completed += 1;
      current.byRaterType.set(row.raterType, typeCounts);
    }
    current.lastRemindedAt = pickLatestTimestamp(
      current.lastRemindedAt,
      row.lastRemindedAt ?? null,
    );
  }

  const groups: ParticipantTeamGroup[] = [];

  for (const teamSummary of teamCompletions) {
    const userMap = byTeamAndUser.get(teamSummary.teamId);
    if (!userMap) continue;

    const participants: ParticipantCompletionItem[] = [];
    for (const [userId, counts] of userMap) {
      const byRaterType: RaterTypeCompletion[] = [];
      for (const raterType of RATER_TYPES) {
        const typeCounts = counts.byRaterType.get(raterType);
        if (!typeCounts) continue;
        byRaterType.push({
          raterType,
          label: RATER_TYPE_LABELS[raterType],
          completed: typeCounts.completed,
          total: typeCounts.total,
        });
      }
      participants.push({
        userId,
        userName: userNamesById.get(userId)?.trim() || UNKNOWN_PARTICIPANT_NAME,
        completed: counts.completed,
        total: counts.total,
        byRaterType,
        lastRemindedAt: pickLatestTimestamp(
          counts.lastRemindedAt,
          lastRemindedByUserId?.get(userId) ?? null,
        ),
        ...(tracksPeriods ? { remindablePeriodIds: [...counts.remindablePeriodIds] } : {}),
      });
    }

    participants.sort((a, b) => {
      const remainingDiff = b.total - b.completed - (a.total - a.completed);
      if (remainingDiff !== 0) return remainingDiff;
      return a.userName.localeCompare(b.userName, "tr");
    });

    groups.push({
      teamId: teamSummary.teamId,
      teamName: teamSummary.teamName,
      completion: teamSummary.completion,
      participants,
    });
  }

  return groups;
}

/**
 * Participants of a team group (Efe rev38). The group lists everyone with a task
 * in the team, so mentors and program team members are in it too; a participant
 * is the one with a self-evaluation task.
 */
export function countTeamParticipants(group: Pick<ParticipantTeamGroup, "participants">): number {
  return group.participants.filter((person) =>
    person.byRaterType.some((type) => type.raterType === "self"),
  ).length;
}

/** True when the person still has at least one unsubmitted task. */
export function hasUnsubmittedTasks(participant: ParticipantCompletionItem): boolean {
  return participant.completed < participant.total;
}

/** True when the person still has at least one unsubmitted participant task (US 8.2.1). */
export function hasUnsubmittedParticipantTasks(
  participant: ParticipantCompletionItem,
): boolean {
  return participant.byRaterType.some(
    (item) => isParticipantRaterType(item.raterType) && item.completed < item.total,
  );
}

/**
 * Splits a person's relations into submitted and unsubmitted lists for the
 * table cells (US 8.2.2 AC2). A relation with tasks on both sides appears in
 * both lists. The count is written only when it is more than one: "Akran (2)".
 */
export function splitRaterTypeCompletion(byRaterType: readonly RaterTypeCompletion[]): {
  completed: string[];
  notCompleted: string[];
} {
  const completed: string[] = [];
  const notCompleted: string[] = [];
  for (const item of byRaterType) {
    const remaining = item.total - item.completed;
    if (item.completed > 0) completed.push(withCount(item.label, item.completed));
    if (remaining > 0) notCompleted.push(withCount(item.label, remaining));
  }
  return { completed, notCompleted };
}

function withCount(label: string, count: number): string {
  return count > 1 ? `${label} (${count})` : label;
}

/** Completion status filter for the participant list (US 8.2.2 AC3). */
export type CompletionStatusFilter = "all" | "completed" | "not_completed";

export const COMPLETION_STATUS_FILTER_LABELS: Record<CompletionStatusFilter, string> = {
  all: "Tümü",
  completed: "Tamamlayanlar",
  not_completed: "Tamamlamayanlar",
};

/**
 * Filters of the participant list (US 8.2.2 AC3). `teamKey` is `String(teamId)`,
 * or `"none"` for people without a team; `null` means no filter.
 */
export type ParticipantCompletionFilters = {
  teamKey: string | null;
  personQuery: string;
  raterType: RaterType | null;
  status: CompletionStatusFilter;
};

export const EMPTY_PARTICIPANT_FILTERS: ParticipantCompletionFilters = {
  teamKey: null,
  personQuery: "",
  raterType: null,
  status: "all",
};

/** A listed person after filtering; the reminder still depends on all of their tasks. */
export type FilteredParticipantItem = ParticipantCompletionItem & {
  hasUnsubmittedOverall: boolean;
  hasPendingParticipantTasks: boolean;
};

export type FilteredParticipantTeamGroup = Omit<ParticipantTeamGroup, "participants"> & {
  participants: FilteredParticipantItem[];
};

/** Team filter value of a group: `String(teamId)`, or `"none"` for people without a team. */
export function teamFilterKey(teamId: number | null): string {
  return teamId === null ? "none" : String(teamId);
}

export function hasActiveParticipantFilters(filters: ParticipantCompletionFilters): boolean {
  return (
    filters.teamKey !== null ||
    filters.personQuery.trim() !== "" ||
    filters.raterType !== null ||
    filters.status !== "all"
  );
}

/**
 * Applies the team, person, relation and completion status filters to the
 * participant list (US 8.2.2 AC3). Filters combine with AND.
 *
 * - Person: case-insensitive Turkish match on any part of the name.
 * - Relation: a person is kept only if they have tasks of that relation, and
 *   their counts and lists then show that relation alone.
 * - Status: "completed" keeps people with nothing left, "not_completed" people
 *   with at least one unsubmitted task, both judged on the counts left after
 *   the relation filter.
 *
 * A team's rate stays the whole team's rate; with a relation filter it is the
 * team's rate for that relation. Teams with nobody left are dropped.
 */
export function filterParticipantCompletion(
  groups: readonly ParticipantTeamGroup[],
  filters: ParticipantCompletionFilters,
): FilteredParticipantTeamGroup[] {
  const query = filters.personQuery.trim().toLocaleLowerCase("tr");
  const filtered: FilteredParticipantTeamGroup[] = [];

  for (const group of groups) {
    if (filters.teamKey !== null && teamFilterKey(group.teamId) !== filters.teamKey) continue;

    const participants: FilteredParticipantItem[] = [];
    for (const participant of group.participants) {
      if (query && !participant.userName.toLocaleLowerCase("tr").includes(query)) continue;

      let view: ParticipantCompletionItem = participant;
      if (filters.raterType !== null) {
        const match = participant.byRaterType.find((item) => item.raterType === filters.raterType);
        if (!match) continue;
        view = { ...participant, completed: match.completed, total: match.total, byRaterType: [match] };
      }

      const unsubmitted = hasUnsubmittedTasks(view);
      if (filters.status === "completed" && unsubmitted) continue;
      if (filters.status === "not_completed" && !unsubmitted) continue;

      participants.push({
        ...view,
        hasUnsubmittedOverall: hasUnsubmittedTasks(participant),
        hasPendingParticipantTasks: hasUnsubmittedParticipantTasks(participant),
      });
    }

    if (participants.length === 0) continue;

    const completion =
      filters.raterType === null
        ? group.completion
        : teamCompletionForRaterType(group.participants, filters.raterType);

    filtered.push({ ...group, completion, participants });
  }

  return filtered;
}

function teamCompletionForRaterType(
  participants: readonly ParticipantCompletionItem[],
  raterType: RaterType,
): CompletionRate {
  let completed = 0;
  let total = 0;
  for (const participant of participants) {
    const match = participant.byRaterType.find((item) => item.raterType === raterType);
    if (!match) continue;
    completed += match.completed;
    total += match.total;
  }
  return calculateCompletionRate(completed, total);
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
      ...(row.endsAt !== undefined ? { endsAt: row.endsAt } : {}),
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

function pickLatestTimestamp(
  first: string | null,
  second: string | null,
): string | null {
  if (!first) return second;
  if (!second) return first;
  const firstMs = Date.parse(first);
  const secondMs = Date.parse(second);
  if (Number.isNaN(firstMs)) return second;
  if (Number.isNaN(secondMs)) return first;
  return secondMs > firstMs ? second : first;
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
    const auth = await deps.authorize();
    if (!auth.ok) {
      return { ok: false, message: auth.message };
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
          participantsByTeam: [],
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
      const participantsByTeam = buildParticipantCompletionByTeam(
        snapshot.assignments,
        snapshot.teamNamesById,
        snapshot.userNamesById,
        snapshot.lastRemindedByUserId,
      );

      return {
        ok: true,
        data: {
          periods,
          selectedPeriod,
          completion,
          teamCompletions,
          participantsByTeam,
          activity: buildCompletionActivity(
            snapshot.assignments,
            selectedPeriod,
            deps.now?.() ?? new Date(),
          ),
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
        participantsByTeam: [],
      },
    };
  } catch (error) {
    console.error("Failed to load overall completion rate", error);
    return {
      ok: false,
      message: "Tamamlama oranı yüklenemedi. Lütfen tekrar dene.",
    };
  }
}

const TURKEY_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Turkey calendar day number (days since 1970-01-01 in UTC+3); null for invalid dates. */
function turkeyDayNumber(value: string | Date): number | null {
  const ms = typeof value === "string" ? Date.parse(value) : value.getTime();
  if (Number.isNaN(ms)) return null;
  return Math.floor((ms + TURKEY_OFFSET_MS) / DAY_MS);
}

/**
 * Days left until an open period ends and tasks completed on each of the last
 * seven Turkey days (today included). Only submitted tasks with a
 * `completedAt` are counted.
 */
export function buildCompletionActivity(
  assignments: readonly CompletionAssignmentRow[],
  period: Pick<SelectablePeriod, "status" | "endsAt">,
  now: Date,
): CompletionActivity {
  const today = turkeyDayNumber(now) ?? 0;
  const lastSevenDays = Array.from({ length: 7 }, (_, index) => ({
    day: today - 6 + index,
    count: 0,
  }));
  for (const row of assignments) {
    if (row.status !== "completed" || !row.completedAt) continue;
    const day = turkeyDayNumber(row.completedAt);
    const bucket = lastSevenDays.find((item) => item.day === day);
    if (bucket) bucket.count += 1;
  }

  const endDay = period.endsAt ? turkeyDayNumber(period.endsAt) : null;
  const daysLeft =
    period.status === "active" && endDay !== null ? Math.max(0, endDay - today) : null;

  return {
    daysLeft,
    lastSevenDays: lastSevenDays.map((item) => ({
      date: new Date(item.day * DAY_MS).toISOString().slice(0, 10),
      count: item.count,
    })),
  };
}

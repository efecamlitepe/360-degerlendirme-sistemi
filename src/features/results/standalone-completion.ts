// Pure calculation and loading logic for sprint-independent evaluations
// (periods where sprint_id is null) on /ilerleme. No Supabase/Next.js imports.

import { PERIOD_SOURCE_LABELS, type PeriodFormSource } from "@/features/period/schemas";
import type { ActionResult } from "@/lib/action-result";
import { RATER_TYPES, RATER_TYPE_LABELS, type RaterType } from "@/lib/rater-types";

import {
  calculateCompletionFromAssignments,
  hasUnsubmittedParticipantTasks,
  PERIOD_STATUS_LABELS,
  UNKNOWN_PARTICIPANT_NAME,
  type CompletionRate,
  type DbAssignmentStatus,
  type DbPeriodStatus,
  type RaterTypeCompletion,
  type SelectablePeriod,
  type VisiblePeriodStatus,
} from "./completion";
import {
  buildSelectableIterations,
  istanbulDay,
  resolveSelectedIteration,
  type RawIterationRow,
} from "./iteration-completion";

export type StandalonePeriodRaw = {
  id: string;
  iterationId?: number | null;
  title: string | null;
  status: DbPeriodStatus;
  source: PeriodFormSource;
  startsAt: string;
  endsAt: string;
  assignmentRaterTypes: readonly RaterType[];
};

export type StandaloneAssignmentRow = {
  periodId: string;
  raterId: string | null;
  raterTeamId: number | null;
  status: DbAssignmentStatus;
  raterType: RaterType;
  removedAt?: string | null;
  lastRemindedAt?: string | null;
  completedAt?: string | null;
};

export type StandalonePeriodSummary = {
  id: string;
  title: string;
  status: VisiblePeriodStatus;
  statusLabel: string;
  source: PeriodFormSource;
  sourceLabel: string;
  startsAt: string;
  endsAt: string;
  daysLeft: number | null;
  isOverdue: boolean;
  audienceLabels: string[];
  raterCount: number;
  completion: CompletionRate;
};

export type StandalonePersonRow = {
  userId: string;
  userName: string;
  teamName: string | null;
  completed: number;
  total: number;
  isDone: boolean;
  byRaterType: RaterTypeCompletion[];
  lastRemindedAt: string | null;
  canRemind: boolean;
};

export type StandalonePeriodDetail = {
  period: StandalonePeriodSummary;
  people: StandalonePersonRow[];
  completedPeopleCount: number;
  pendingPeopleCount: number;
};

export type StandaloneCompletionData = {
  iterations: SelectablePeriod[];
  selectedIteration: SelectablePeriod | null;
  periods: StandalonePeriodSummary[];
  selectedDetail: StandalonePeriodDetail | null;
};

export type StandaloneDetailLookups = {
  userNamesById: ReadonlyMap<string, string>;
  teamNamesById: ReadonlyMap<number, string>;
  lastRemindedByUserId: ReadonlyMap<string, string>;
};

export type LoadStandaloneCompletionDeps = {
  authorize: () => Promise<{ ok: true } | { ok: false; message: string }>;
  fetchIterations?: () => Promise<RawIterationRow[]>;
  fetchStandalonePeriods: () => Promise<StandalonePeriodRaw[]>;
  fetchAssignmentsForPeriods: (
    periodIds: readonly string[],
  ) => Promise<StandaloneAssignmentRow[]>;
  fetchDetailLookups: (
    periodId: string,
    assignments: readonly StandaloneAssignmentRow[],
  ) => Promise<StandaloneDetailLookups>;
  now?: () => Date;
};

const TURKEY_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function turkeyDayNumber(value: string | Date): number | null {
  const ms = typeof value === "string" ? Date.parse(value) : value.getTime();
  if (Number.isNaN(ms)) return null;
  return Math.floor((ms + TURKEY_OFFSET_MS) / DAY_MS);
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

function resolveAudienceLabels(
  activeAssignments: readonly StandaloneAssignmentRow[],
  fallbackRaterTypes: readonly RaterType[],
): string[] {
  const present = new Set<RaterType>();
  if (activeAssignments.length > 0) {
    for (const row of activeAssignments) {
      present.add(row.raterType);
    }
  } else {
    for (const raterType of fallbackRaterTypes) {
      present.add(raterType);
    }
  }
  return RATER_TYPES.filter((type) => present.has(type)).map(
    (type) => RATER_TYPE_LABELS[type],
  );
}

/** Formats remaining time for a sprint-independent evaluation. */
export function formatStandaloneRemainingLabel(
  period: Pick<StandalonePeriodSummary, "status" | "daysLeft" | "isOverdue">,
): string {
  if (period.status !== "active") return "Tamamlandı";
  if (period.isOverdue) return "Süresi geçti";
  if (period.daysLeft === null) return "—";
  if (period.daysLeft === 0) return "Bugün bitiyor";
  return `${period.daysLeft} gün kaldı`;
}

/**
 * Builds summaries for non-draft sprint-independent periods:
 * active first, then newest startsAt first, then Turkish title tie-break.
 */
export function buildStandalonePeriodSummaries(
  periods: readonly StandalonePeriodRaw[],
  assignments: readonly StandaloneAssignmentRow[],
  now: Date = new Date(),
): StandalonePeriodSummary[] {
  const assignmentsByPeriod = new Map<string, StandaloneAssignmentRow[]>();
  for (const row of assignments) {
    if (row.removedAt != null) continue;
    const list = assignmentsByPeriod.get(row.periodId);
    if (list) {
      list.push(row);
    } else {
      assignmentsByPeriod.set(row.periodId, [row]);
    }
  }

  const today = turkeyDayNumber(now);
  const nowMs = now.getTime();
  const summaries: StandalonePeriodSummary[] = [];

  for (const period of periods) {
    if (period.status === "draft") continue;

    const periodAssignments = assignmentsByPeriod.get(period.id) ?? [];
    const completion = calculateCompletionFromAssignments(periodAssignments);
    const raterIds = new Set<string>();
    for (const row of periodAssignments) {
      if (row.raterId !== null) raterIds.add(row.raterId);
    }

    const endMs = Date.parse(period.endsAt);
    const endDay = turkeyDayNumber(period.endsAt);
    const isOverdue =
      period.status === "active" && !Number.isNaN(endMs) && endMs < nowMs;
    const daysLeft =
      period.status === "active" && today !== null && endDay !== null
        ? Math.max(0, endDay - today)
        : null;

    summaries.push({
      id: period.id,
      title: period.title?.trim() || "Değerlendirme dönemi",
      status: period.status,
      statusLabel: PERIOD_STATUS_LABELS[period.status],
      source: period.source,
      sourceLabel: PERIOD_SOURCE_LABELS[period.source],
      startsAt: period.startsAt,
      endsAt: period.endsAt,
      daysLeft,
      isOverdue,
      audienceLabels: resolveAudienceLabels(
        periodAssignments,
        period.assignmentRaterTypes,
      ),
      raterCount: raterIds.size,
      completion,
    });
  }

  summaries.sort((a, b) => {
    const aActive = a.status === "active" ? 0 : 1;
    const bActive = b.status === "active" ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;

    const timeDiff = Date.parse(b.startsAt) - Date.parse(a.startsAt);
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) return timeDiff;

    return a.title.localeCompare(b.title, "tr");
  });

  return summaries;
}

/**
 * Builds the per-person completion breakdown for one sprint-independent period.
 * Incomplete people come first (most remaining tasks first), then Turkish name order.
 */
export function buildStandalonePeriodDetail(
  period: StandalonePeriodSummary,
  assignments: readonly StandaloneAssignmentRow[],
  lookups: StandaloneDetailLookups,
): StandalonePeriodDetail {
  type PersonAccumulator = {
    teamId: number | null;
    completed: number;
    total: number;
    byRaterType: Map<RaterType, { completed: number; total: number }>;
    lastRemindedAt: string | null;
  };

  const byUser = new Map<string, PersonAccumulator>();

  for (const row of assignments) {
    if (row.periodId !== period.id || row.removedAt != null || row.raterId === null) {
      continue;
    }

    let current = byUser.get(row.raterId);
    if (!current) {
      current = {
        teamId: row.raterTeamId,
        completed: 0,
        total: 0,
        byRaterType: new Map(),
        lastRemindedAt: null,
      };
      byUser.set(row.raterId, current);
    } else if (current.teamId === null && row.raterTeamId !== null) {
      current.teamId = row.raterTeamId;
    }

    const isCompleted = row.status === "completed";
    current.total += 1;
    if (isCompleted) current.completed += 1;

    const typeCounts = current.byRaterType.get(row.raterType) ?? {
      completed: 0,
      total: 0,
    };
    typeCounts.total += 1;
    if (isCompleted) typeCounts.completed += 1;
    current.byRaterType.set(row.raterType, typeCounts);

    current.lastRemindedAt = pickLatestTimestamp(
      current.lastRemindedAt,
      row.lastRemindedAt ?? null,
    );
  }

  const people: StandalonePersonRow[] = [];
  let completedPeopleCount = 0;
  let pendingPeopleCount = 0;

  for (const [userId, acc] of byUser) {
    const byRaterType: RaterTypeCompletion[] = [];
    for (const raterType of RATER_TYPES) {
      const counts = acc.byRaterType.get(raterType);
      if (!counts) continue;
      byRaterType.push({
        raterType,
        label: RATER_TYPE_LABELS[raterType],
        completed: counts.completed,
        total: counts.total,
      });
    }

    const userName =
      lookups.userNamesById.get(userId)?.trim() || UNKNOWN_PARTICIPANT_NAME;
    const teamName =
      acc.teamId !== null
        ? lookups.teamNamesById.get(acc.teamId)?.trim() || `Ekip #${acc.teamId}`
        : null;
    const lastRemindedAt = pickLatestTimestamp(
      acc.lastRemindedAt,
      lookups.lastRemindedByUserId.get(userId) ?? null,
    );
    const isDone = acc.total > 0 && acc.completed === acc.total;
    if (isDone) {
      completedPeopleCount += 1;
    } else {
      pendingPeopleCount += 1;
    }

    people.push({
      userId,
      userName,
      teamName,
      completed: acc.completed,
      total: acc.total,
      isDone,
      byRaterType,
      lastRemindedAt,
      canRemind: hasUnsubmittedParticipantTasks({
        userId,
        userName,
        completed: acc.completed,
        total: acc.total,
        byRaterType,
        lastRemindedAt,
      }),
    });
  }

  people.sort((a, b) => {
    const remainingDiff = b.total - b.completed - (a.total - a.completed);
    if (remainingDiff !== 0) return remainingDiff;
    return a.userName.localeCompare(b.userName, "tr");
  });

  return {
    period,
    people,
    completedPeopleCount,
    pendingPeopleCount,
  };
}

/** Loads visible sprint-independent evaluations scoped to the selected program period and optional per-person detail. */
export async function loadStandaloneCompletion(
  requestedIterationId: string | undefined,
  deps: LoadStandaloneCompletionDeps,
  requestedDetailPeriodId?: string,
): Promise<ActionResult<StandaloneCompletionData>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) {
      return { ok: false, message: auth.message };
    }

    const [rawIterations, rawPeriods] = await Promise.all([
      deps.fetchIterations ? deps.fetchIterations() : Promise.resolve<RawIterationRow[]>([]),
      deps.fetchStandalonePeriods(),
    ]);

    const visibleRawPeriods = rawPeriods.filter((row) => row.status !== "draft");
    const now = deps.now?.() ?? new Date();

    const trimmedDonem = requestedIterationId?.trim();
    const trimmedDetail = requestedDetailPeriodId?.trim();
    const legacyPeriodMatch =
      !trimmedDetail && trimmedDonem
        ? visibleRawPeriods.find((row) => row.id === trimmedDonem) ?? null
        : null;
    const detailPeriodId = trimmedDetail || legacyPeriodMatch?.id || undefined;
    const effectiveIterationId = legacyPeriodMatch
      ? legacyPeriodMatch.iterationId != null
        ? String(legacyPeriodMatch.iterationId)
        : undefined
      : trimmedDonem || undefined;

    let iterations: SelectablePeriod[] = [];
    let selectedIteration: SelectablePeriod | null = null;
    let scopedRawPeriods = visibleRawPeriods;

    if (rawIterations.length > 0) {
      const today = istanbulDay(now);
      iterations = buildSelectableIterations(
        rawIterations,
        visibleRawPeriods.map((period) => ({
          id: period.id,
          iterationId: period.iterationId ?? null,
          status: period.status,
          startsAt: period.startsAt,
          endsAt: period.endsAt,
        })),
        today,
      );
      const selectedRawIteration = resolveSelectedIteration(
        rawIterations,
        effectiveIterationId,
        today,
      );
      selectedIteration = selectedRawIteration
        ? iterations.find((option) => option.id === String(selectedRawIteration.id)) ?? null
        : null;
      scopedRawPeriods = selectedRawIteration
        ? visibleRawPeriods.filter((row) => row.iterationId === selectedRawIteration.id)
        : visibleRawPeriods;
    }

    if (scopedRawPeriods.length === 0) {
      return {
        ok: true,
        data: { iterations, selectedIteration, periods: [], selectedDetail: null },
      };
    }

    const periodIds = scopedRawPeriods.map((row) => row.id);
    const assignments = await deps.fetchAssignmentsForPeriods(periodIds);
    const periods = buildStandalonePeriodSummaries(scopedRawPeriods, assignments, now);

    const selectedPeriod = detailPeriodId
      ? periods.find((period) => period.id === detailPeriodId) ?? null
      : null;

    if (!selectedPeriod) {
      return {
        ok: true,
        data: { iterations, selectedIteration, periods, selectedDetail: null },
      };
    }

    const selectedAssignments = assignments.filter(
      (row) => row.periodId === selectedPeriod.id && row.removedAt == null,
    );
    const lookups = await deps.fetchDetailLookups(selectedPeriod.id, selectedAssignments);
    const selectedDetail = buildStandalonePeriodDetail(
      selectedPeriod,
      selectedAssignments,
      lookups,
    );

    return {
      ok: true,
      data: { iterations, selectedIteration, periods, selectedDetail },
    };
  } catch (error) {
    console.error("Failed to load standalone completion", error);
    return {
      ok: false,
      message: "Sprintten bağımsız değerlendirmeler yüklenemedi. Lütfen tekrar dene.",
    };
  }
}

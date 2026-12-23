// Pure business logic for chronological competency development across periods
// including baseline inventory (US 2.3.4, T2.3.4-1).
// Reuses shared delta and scale rules from `comparison-shared.ts`. No rater-count threshold
// hides a score (PO, 22 Aralık 2026).

import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import type { Role } from "@/lib/auth/roles";

import {
  computeResultsFromPeriodScores,
  isImportScoredSource,
  type BaselineComparisonPeriodRow,
  type BaselineComparisonResultRow,
  type CompetencyOption,
  type ParticipantOption,
} from "./baseline-comparison";
import {
  comparePeriods,
  computeScoreDelta,
  DEFAULT_SCALE_KEY,
  formatTurkishDate,
  PERIOD_SOURCE_LABELS,
  periodEndIso,
  roundTwoDecimals,
  type DbPeriodSource,
  type DbRaterType,
} from "./comparison-shared";
import type { PeriodScoreRow, QuestionWeights } from "./period-scores";
import { labelPeriodRounds } from "@/features/period/period-round-label";

export type TrendPointStatus = "comparable" | "missing" | "scale_mismatch";

export type TrendSeriesPoint = {
  /** Numeric score plotted on the chart, or null when missing/incomparable (breaks line, AC4). */
  score: number | null;
  status: TrendPointStatus;
  /** Difference vs the immediately preceding period when both are comparable on the same scale (AC3). */
  deltaFromPrevious: number | null;
  isProgress: boolean;
};

export type CompetencyTrendPeriodPoint = {
  periodId: string;
  periodTitle: string;
  source: DbPeriodSource;
  sourceLabel: string;
  dateIso: string;
  dateLabel: string;
  scaleKey: string | null;
  self: TrendSeriesPoint;
  peer: TrendSeriesPoint;
  mentor: TrendSeriesPoint;
  programTeam: TrendSeriesPoint;
};

export type CompetencyTrendData = {
  viewerRole: Role;
  canSelectParticipant: boolean;
  participants: ParticipantOption[];
  selectedParticipant: ParticipantOption;
  competencies: CompetencyOption[];
  selectedCompetency: CompetencyOption | null;
  /** Reference scale key used by the chart (e.g. "1-5"); periods with other scales break the line (AC4). */
  referenceScaleKey: string;
  /** Chronological points (oldest → newest), baseline inventory included (AC1). */
  points: CompetencyTrendPeriodPoint[];
};

export interface LoadCompetencyTrendDeps {
  authorize: () => Promise<{ ok: true; role: Role } | { ok: false; message: string }>;
  listParticipants: () => Promise<readonly ParticipantOption[]>;
  getParticipant: (userId: string) => Promise<ParticipantOption | null>;
  listPeriods: () => Promise<readonly BaselineComparisonPeriodRow[]>;
  listParticipantResults: (
    participantId: string,
    periodIds: readonly string[],
  ) => Promise<readonly BaselineComparisonResultRow[]>;
  listPeriodScores: (periodId: string) => Promise<readonly PeriodScoreRow[]>;
  listQuestionWeights: (periodId: string) => Promise<QuestionWeights>;
  listCompetencies: (ids: readonly string[]) => Promise<readonly CompetencyOption[]>;
  logError?: (error: unknown) => void;
}

const uuidSchema = z.uuid();

type RawSeriesBucket = {
  score: number | null;
  scaleKey: string | null;
};

function readSeriesBucket(input: {
  rows: readonly BaselineComparisonResultRow[];
  period: BaselineComparisonPeriodRow;
  raterType: DbRaterType;
}): RawSeriesBucket {
  const matching = input.rows.filter(
    (row) => row.raterId === null && row.raterType === input.raterType,
  );

  if (matching.length === 0) {
    return { score: null, scaleKey: null };
  }

  const scores: number[] = [];
  const scales = new Set<string | null>();

  for (const row of matching) {
    if (row.avgScore === null) continue;
    scores.push(row.avgScore);

    const resolvedScale =
      row.scaleKey !== undefined
        ? row.scaleKey
        : input.period.scaleKey !== undefined
          ? input.period.scaleKey
          : DEFAULT_SCALE_KEY;
    scales.add(resolvedScale);
  }

  if (scores.length === 0) {
    return { score: null, scaleKey: null };
  }

  const avg = roundTwoDecimals(
    scores.reduce((sum, s) => sum + s, 0) / scores.length,
  );
  const singleScale = scales.size === 1 ? [...scales][0] : null;
  return {
    score: avg,
    scaleKey: singleScale,
  };
}

function resolveSeriesPoint(input: {
  current: RawSeriesBucket;
  previous: TrendSeriesPoint | null;
  referenceScaleKey: string;
}): TrendSeriesPoint {
  const { current, previous, referenceScaleKey } = input;

  if (current.score === null) {
    return {
      score: null,
      status: "missing",
      deltaFromPrevious: null,
      isProgress: false,
    };
  }

  if (current.scaleKey !== referenceScaleKey) {
    return {
      score: null,
      status: "scale_mismatch",
      deltaFromPrevious: null,
      isProgress: false,
    };
  }

  // AC3: compute delta vs immediately preceding period if that period was also comparable.
  const prevScore =
    previous && previous.status === "comparable" ? previous.score : null;
  const calc = computeScoreDelta({
    baselineScore: prevScore,
    currentScore: current.score,
    baselineScaleKey: prevScore !== null ? referenceScaleKey : null,
    currentScaleKey: referenceScaleKey,
  });

  return {
    score: current.score,
    status: "comparable",
    deltaFromPrevious: calc.comparable ? calc.delta : null,
    isProgress: calc.comparable ? calc.isProgress : false,
  };
}

/**
 * Builds chronological competency development points across all periods
 * (including `baseline_inventory`, US 2.3.4 AC1–AC4).
 *
 * Non-comparable or missing periods receive `score: null`
 * and an explicit `status` so the chart breaks the line (`connectNulls={false}`).
 */
export function buildCompetencyTrend(input: {
  periods: readonly BaselineComparisonPeriodRow[];
  results: readonly BaselineComparisonResultRow[];
  competencyId: string;
  referenceScaleKey?: string;
}): CompetencyTrendPeriodPoint[] {
  const referenceScaleKey = input.referenceScaleKey ?? DEFAULT_SCALE_KEY;

  // AC1: chronological order (oldest → newest), baseline_inventory naturally first when earliest.
  const chronologicalPeriods = [...input.periods].sort((a, b) => {
    // Same end date: the baseline inventory comes before other sources.
    const sameEnd = periodEndIso(a) === periodEndIso(b);
    if (!sameEnd) return comparePeriods(a, b) || a.id.localeCompare(b.id);
    if (a.source === "baseline_inventory" && b.source !== "baseline_inventory") {
      return -1;
    }
    if (b.source === "baseline_inventory" && a.source !== "baseline_inventory") {
      return 1;
    }
    return comparePeriods(a, b) || a.id.localeCompare(b.id);
  });

  const points: CompetencyTrendPeriodPoint[] = [];
  // Two evaluations of one sprint and squad are two points: "… · 2. değerlendirme".
  const titles = labelPeriodRounds(
    chronologicalPeriods.map((period) => ({ ...period, sprintId: period.sprintId ?? null, teamId: period.teamId ?? null })),
    (period) => period.title?.trim() || PERIOD_SOURCE_LABELS[period.source],
  );
  const titleById = new Map([...titles].map(([period, title]) => [period.id, title]));

  for (const period of chronologicalPeriods) {
    const periodRows = input.results.filter(
      (row) =>
        row.periodId === period.id && row.competencyId === input.competencyId,
    );

    const prevPoint = points.length > 0 ? points[points.length - 1] : null;

    const selfBucket = readSeriesBucket({
      rows: periodRows,
      period,
      raterType: "self",
    });
    const peerBucket = readSeriesBucket({
      rows: periodRows,
      period,
      raterType: "teammate",
    });
    const mentorBucket = readSeriesBucket({
      rows: periodRows,
      period,
      raterType: "mentor",
    });
    const programTeamBucket = readSeriesBucket({
      rows: periodRows,
      period,
      raterType: "program_team",
    });

    const dateIso = periodEndIso(period);
    points.push({
      periodId: period.id,
      periodTitle: titleById.get(period.id) ?? (period.title?.trim() || PERIOD_SOURCE_LABELS[period.source]),
      source: period.source,
      sourceLabel: PERIOD_SOURCE_LABELS[period.source],
      dateIso,
      dateLabel: formatTurkishDate(dateIso),
      scaleKey: period.scaleKey !== undefined ? period.scaleKey : DEFAULT_SCALE_KEY,
      self: resolveSeriesPoint({
        current: selfBucket,
        previous: prevPoint?.self ?? null,
        referenceScaleKey,
      }),
      peer: resolveSeriesPoint({
        current: peerBucket,
        previous: prevPoint?.peer ?? null,
        referenceScaleKey,
      }),
      mentor: resolveSeriesPoint({
        current: mentorBucket,
        previous: prevPoint?.mentor ?? null,
        referenceScaleKey,
      }),
      programTeam: resolveSeriesPoint({
        current: programTeamBucket,
        previous: prevPoint?.programTeam ?? null,
        referenceScaleKey,
      }),
    });
  }

  return points;
}

/** Loads authorized chronological competency development data (US 2.3.4). */
export async function loadCompetencyTrend(
  request: { participantId?: string; competencyId?: string },
  deps: LoadCompetencyTrendDeps,
): Promise<ActionResult<CompetencyTrendData>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) {
      return { ok: false, message: auth.message };
    }
    const viewerRole = auth.role;

    const [rawParticipants, allPeriods] = await Promise.all([
      deps.listParticipants(),
      deps.listPeriods(),
    ]);

    const participants = [...rawParticipants].sort((a, b) =>
      a.name.localeCompare(b.name, "tr"),
    );

    let targetParticipantId: string | undefined;
    if (request.participantId) {
      const parsed = uuidSchema.safeParse(request.participantId);
      if (!parsed.success) {
        return { ok: false, message: "Geçersiz katılımcı kimliği." };
      }
      targetParticipantId = parsed.data;
    } else {
      targetParticipantId = participants[0]?.id;
    }

    if (!targetParticipantId) {
      return {
        ok: true,
        data: {
          viewerRole,
          canSelectParticipant: true,
          participants,
          selectedParticipant: { id: "", name: "Katılımcı" },
          competencies: [],
          selectedCompetency: null,
          referenceScaleKey: DEFAULT_SCALE_KEY,
          points: [],
        },
      };
    }

    const targetFromList = participants.find(
      (participant) => participant.id === targetParticipantId,
    );
    const resolvedParticipant =
      targetFromList ??
      (await deps.getParticipant(targetParticipantId)) ?? {
        id: targetParticipantId,
        name: "Katılımcı",
      };

    const visiblePeriods = allPeriods.filter(
      (period) =>
        isImportScoredSource(period.source) || period.status !== "draft",
    );

    const importPeriods = visiblePeriods.filter((period) =>
      isImportScoredSource(period.source),
    );
    const systemPeriodIds = visiblePeriods
      .filter((period) => !isImportScoredSource(period.source))
      .map((period) => period.id);

    const [systemResults, ...importResultsPerPeriod] = await Promise.all([
      systemPeriodIds.length > 0
        ? deps.listParticipantResults(resolvedParticipant.id, systemPeriodIds)
        : Promise.resolve([]),
      ...importPeriods.map(async (period) => {
        const [scoreRows, questionWeights] = await Promise.all([
          deps.listPeriodScores(period.id),
          deps.listQuestionWeights(period.id),
        ]);
        return computeResultsFromPeriodScores({
          period,
          participantId: resolvedParticipant.id,
          scoreRows,
          questionWeights,
        });
      }),
    ]);

    const results: BaselineComparisonResultRow[] = [
      ...systemResults,
      ...importResultsPerPeriod.flat(),
    ];

    const competencyIds = [
      ...new Set(
        results
          .filter((row) => row.raterType !== null)
          .map((row) => row.competencyId)
          .filter((id): id is string => id !== null),
      ),
    ];

    const competencies = (
      competencyIds.length > 0 ? await deps.listCompetencies(competencyIds) : []
    ).toSorted((a, b) => a.name.localeCompare(b.name, "tr"));

    const requestedCompetencyId = request.competencyId?.trim();
    const selectedCompetency =
      (requestedCompetencyId
        ? competencies.find((c) => c.id === requestedCompetencyId)
        : undefined) ??
      competencies[0] ??
      null;

    // TV3 E3c: yalnız katılımcının en az bir yetkinlik sonucu olan dönemleri (başka ekibin dönemleri
    // ve yetkinliğe bağlı puanı olmayan envanter dönemleri "—" sütunu olarak görünmesin).
    const participantPeriods = periodsWithParticipantResults(visiblePeriods, results);

    const points = selectedCompetency
      ? buildCompetencyTrend({
          periods: participantPeriods,
          results,
          competencyId: selectedCompetency.id,
        })
      : [];

    return {
      ok: true,
      data: {
        viewerRole,
        canSelectParticipant: true,
        participants,
        selectedParticipant: resolvedParticipant,
        competencies,
        selectedCompetency,
        referenceScaleKey: DEFAULT_SCALE_KEY,
        points,
      },
    };
  } catch (error) {
    deps.logError?.(error);
    return {
      ok: false,
      message: "Yetkinlik gelişimi verileri yüklenemedi. Lütfen tekrar dene.",
    };
  }
}

/** Dönemler içinden katılımcının en az bir yetkinlik sonucu (gizli satır dahil) olanlar; sıra korunur. */
export function periodsWithParticipantResults<T extends { id: string }>(
  periods: readonly T[],
  results: readonly Pick<BaselineComparisonResultRow, "periodId" | "competencyId" | "raterType">[],
): T[] {
  const withResults = new Set(
    results.filter((row) => row.raterType !== null && row.competencyId !== null).map((row) => row.periodId),
  );
  return periods.filter((period) => withResults.has(period.id));
}

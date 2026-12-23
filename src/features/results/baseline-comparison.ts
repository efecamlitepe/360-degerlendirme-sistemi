// Pure business logic for comparing baseline inventory vs current evaluation
// results for a participant (US 2.3.1, T2.3.1-1).
// No Supabase or Next.js imports so every rule is unit-tested with fakes.

import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import type { Role } from "@/lib/auth/roles";
import { ALL_RATER_TYPE_LABELS } from "@/lib/rater-types";

import { calculateCompetencyResults } from "./calculate-results";
import {
  comparePeriods,
  computeScoreDelta,
  DEFAULT_SCALE_KEY,
  PERIOD_SOURCE_LABELS,
  periodEndIso,
  roundTwoDecimals,
  type DbPeriodSource,
  type DbPeriodStatus,
  type DbRaterType,
  type DbResultStatus,
} from "./comparison-shared";
import {
  toAnswerInputs,
  type PeriodScoreRow,
  type QuestionWeights,
} from "./period-scores";

export type ComparisonTrack = "self" | "other";

export type BaselineComparisonPeriodRow = {
  id: string;
  title: string | null;
  source: DbPeriodSource;
  status: DbPeriodStatus;
  resultStatus: DbResultStatus;
  startsAt: string;
  endsAt: string;
  publishedAt: string | null;
  createdAt?: string;
  /** Explicit scale identifier when known (e.g. "1-5"); null means incomparable. */
  scaleKey?: string | null;
  /** Sprint, squad and round: tells apart several evaluations of one sprint (Efe, 21 Ara). */
  sprintId?: number | null;
  teamId?: number | null;
  round?: number | null;
  /** deg360.period_type_weights of the period (evaluation_type → %); empty or absent when none. */
  typeWeights?: Readonly<Record<string, number>>;
};

export type BaselineComparisonResultRow = {
  periodId: string;
  participantId: string;
  competencyId: string | null;
  raterType: DbRaterType | null;
  raterId: string | null;
  avgScore: number | null;
  raterCount: number;
  computedAt: string;
  /** Optional row-level scale key; falls back to period scaleKey. */
  scaleKey?: string | null;
};

export type CompetencyOption = {
  id: string;
  name: string;
};

export type ParticipantOption = {
  id: string;
  name: string;
};

export type TrackPoint = {
  score: number | null;
  sourceLabel: string;
  dateIso: string | null;
  scaleKey: string | null;
};

export type BaselineComparisonTrackRow = {
  competencyId: string;
  competencyName: string;
  track: ComparisonTrack;
  baseline: TrackPoint | null;
  current: TrackPoint | null;
  comparable: boolean;
  delta: number | null;
  isProgress: boolean;
  incomparableReason: "missing" | "scale_mismatch" | null;
};

export type BaselineComparisonPeriodSummary = {
  id: string;
  title: string;
  source: DbPeriodSource;
  sourceLabel: string;
  dateIso: string;
};

export type BaselineComparisonData = {
  viewerRole: Role;
  canSelectParticipant: boolean;
  participants: ParticipantOption[];
  selectedParticipant: ParticipantOption;
  baselinePeriod: BaselineComparisonPeriodSummary | null;
  availableCurrentPeriods: BaselineComparisonPeriodSummary[];
  selectedCurrentPeriod: BaselineComparisonPeriodSummary | null;
  /** AC4: self-evaluation differences kept separate from other sources. */
  selfRows: BaselineComparisonTrackRow[];
  /** AC4: non-self (teammate / mentor / program_team) differences. */
  otherRows: BaselineComparisonTrackRow[];
  /** No row for the chosen period, but this person has results in others (the empty text offers them). */
  hasOtherResults: boolean;
};

/** How many of the latest periods are looked at to find those with a result (one read, bounded row count). */
const RESULT_LOOKUP_PERIODS = 30;

export interface LoadBaselineComparisonDeps {
  authorize: () => Promise<{ ok: true; userId: string; role: Role } | { ok: false; message: string }>;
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

const OTHER_SOURCE_RATER_TYPES: ReadonlySet<DbRaterType> = new Set([
  "teammate",
  "mentor",
  "program_team",
]);

/**
 * Sources whose answers are imported via `import_responses` and read from
 * `get_period_scores` (US 2.1.1/2.1.2 & US 2.2.1) without a draft status filter.
 */
export function isImportScoredSource(source: DbPeriodSource): boolean {
  return source === "baseline_inventory" || source === "peer_import";
}

function periodDateIso(period: BaselineComparisonPeriodRow): string {
  return period.publishedAt ?? period.endsAt ?? period.startsAt;
}

function baselineOrderIso(period: BaselineComparisonPeriodRow): string {
  return period.createdAt ?? periodDateIso(period);
}

/**
 * Computes participant competency result rows from `deg360.get_period_scores`
 * and `deg360.period_questions` weights using the shared calculation pipeline
 * (`calculateCompetencyResults(toAnswerInputs(...))`, same as US 2.1.2).
 */
export function computeResultsFromPeriodScores(input: {
  period: BaselineComparisonPeriodRow;
  participantId: string;
  scoreRows: readonly PeriodScoreRow[];
  questionWeights: QuestionWeights;
}): BaselineComparisonResultRow[] {
  const participantScores = input.scoreRows.filter(
    (row) => row.participant_id === input.participantId,
  );
  if (participantScores.length === 0) return [];

  const computed = calculateCompetencyResults(
    toAnswerInputs(participantScores, input.questionWeights),
  );
  const computedAt = periodDateIso(input.period);
  const rows: BaselineComparisonResultRow[] = [];

  for (const item of computed) {
    if (item.raterId !== undefined || item.score === null) continue;
    // Baseline inventory is strictly a self assessment (US 2.1.2).
    if (input.period.source === "baseline_inventory" && item.relation !== "self") {
      continue;
    }

    rows.push({
      periodId: input.period.id,
      participantId: item.participantId,
      competencyId: item.competencyId,
      raterType: item.relation,
      raterId: null,
      avgScore: roundTwoDecimals(item.score),
      raterCount: item.formCount,
      computedAt,
      scaleKey: input.period.scaleKey,
    });
  }

  return rows;
}

function toPeriodSummary(
  period: BaselineComparisonPeriodRow,
): BaselineComparisonPeriodSummary {
  return {
    id: period.id,
    title: period.title?.trim() || PERIOD_SOURCE_LABELS[period.source],
    source: period.source,
    sourceLabel: PERIOD_SOURCE_LABELS[period.source],
    dateIso: periodEndIso(period),
  };
}

/**
 * "Diğerleri" (teammate, mentor, program team) on one score, with the period's own type weights
 * (Efe, 21 Ara: scores follow the weights set in the sprint wizard), renormalised over the
 * visible relations: Akran 40 + Mentor 40 → half each; Akran 30 + Mentor 40 → 3/7 and 4/7.
 * A relation without a weight (e.g. program team) gets no share while another has one; with no
 * weight at all (imported periods) the plain average is kept. "Öz" is one relation: unchanged.
 */
export function weightedTrackAverage(scores: readonly number[], weights: readonly number[]): number {
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  if (totalWeight <= 0) return scores.reduce((sum, score) => sum + score, 0) / scores.length;
  return scores.reduce((sum, score, index) => sum + score * (weights[index] ?? 0), 0) / totalWeight;
}

/**
 * Aggregates one participant's rows for a single period + competency + track
 * ("self" vs "other"). Uses aggregate rows (`raterId === null`) only so
 * individual mentor/program_team rows are not double-counted.
 */
function buildTrackPoint(input: {
  rows: readonly BaselineComparisonResultRow[];
  period: BaselineComparisonPeriodRow;
  track: ComparisonTrack;
}): TrackPoint | null {
  const aggregateRows = input.rows.filter((row) => row.raterId === null);
  const matching = aggregateRows.filter((row) => {
    if (input.track === "self") {
      return row.raterType === "self";
    }
    return row.raterType !== null && OTHER_SOURCE_RATER_TYPES.has(row.raterType);
  });

  if (matching.length === 0) return null;

  const visibleScores: number[] = [];
  // The period's type weight of each visible row (0 = no weight), same order as visibleScores.
  const visibleWeights: number[] = [];
  const sourceNames = new Set<string>();
  const scaleKeys = new Set<string | null>();
  let latestComputedAt: string | null = null;

  for (const row of matching) {
    if (row.avgScore === null) continue;

    visibleScores.push(row.avgScore);
    visibleWeights.push(input.period.typeWeights?.[row.raterType ?? ""] ?? 0);
    const relationText = row.raterType ? ALL_RATER_TYPE_LABELS[row.raterType] : null;
    sourceNames.add(
      relationText
        ? `${PERIOD_SOURCE_LABELS[input.period.source]} · ${relationText}`
        : PERIOD_SOURCE_LABELS[input.period.source],
    );
    const resolvedScale =
      row.scaleKey !== undefined
        ? row.scaleKey
        : input.period.scaleKey !== undefined
          ? input.period.scaleKey
          : DEFAULT_SCALE_KEY;
    scaleKeys.add(resolvedScale);

    if (
      !latestComputedAt ||
      Date.parse(row.computedAt) > Date.parse(latestComputedAt)
    ) {
      latestComputedAt = row.computedAt;
    }
  }

  if (visibleScores.length === 0) return null;

  const average = roundTwoDecimals(weightedTrackAverage(visibleScores, visibleWeights));
  // If multiple visible rows in the same track have conflicting scales, mark scale null (incomparable).
  const singleScale = scaleKeys.size === 1 ? [...scaleKeys][0] : null;

  return {
    score: average,
    sourceLabel: [...sourceNames].join(", "),
    dateIso: latestComputedAt ?? periodDateIso(input.period),
    scaleKey: singleScale,
  };
}

/**
 * Pure comparison builder (US 2.3.1 AC1–AC5):
 * - Separates `selfRows` and `otherRows` (AC4)
 * - Computes delta only when both values exist and share the same scale (AC2)
 * - Marks delta >= 0.5 as progress (AC3)
 * - Leaves missing / incomparable rows with `comparable: false` (AC5)
 */
export function buildBaselineComparison(input: {
  baselinePeriod: BaselineComparisonPeriodRow | null;
  currentPeriod: BaselineComparisonPeriodRow | null;
  results: readonly BaselineComparisonResultRow[];
  competencies: readonly CompetencyOption[];
}): {
  selfRows: BaselineComparisonTrackRow[];
  otherRows: BaselineComparisonTrackRow[];
} {
  const { baselinePeriod, currentPeriod, results, competencies } = input;
  if (!baselinePeriod && !currentPeriod) {
    return { selfRows: [], otherRows: [] };
  }

  const competencyNameById = new Map<string, string>(
    competencies.map((c) => [c.id, c.name]),
  );

  const competencyIds = new Set<string>();
  for (const row of results) {
    if (row.competencyId && row.raterType !== null) competencyIds.add(row.competencyId);
  }

  const sortedCompetencyIds = [...competencyIds].sort((a, b) =>
    (competencyNameById.get(a) ?? a).localeCompare(
      competencyNameById.get(b) ?? b,
      "tr",
    ),
  );

  const selfRows: BaselineComparisonTrackRow[] = [];
  const otherRows: BaselineComparisonTrackRow[] = [];

  for (const competencyId of sortedCompetencyIds) {
    const competencyName =
      competencyNameById.get(competencyId) ?? "Bilinmeyen yetkinlik";
    const baselineCompRows = baselinePeriod
      ? results.filter(
          (row) =>
            row.periodId === baselinePeriod.id &&
            row.competencyId === competencyId,
        )
      : [];
    const currentCompRows = currentPeriod
      ? results.filter(
          (row) =>
            row.periodId === currentPeriod.id &&
            row.competencyId === competencyId,
        )
      : [];

    for (const track of ["self", "other"] as const) {
      const baseline = baselinePeriod
        ? buildTrackPoint({
            rows: baselineCompRows,
            period: baselinePeriod,
            track,
          })
        : null;
      const current = currentPeriod
        ? buildTrackPoint({
            rows: currentCompRows,
            period: currentPeriod,
            track,
          })
        : null;

      if (!baseline && !current) continue;

      const calc = computeScoreDelta({
        baselineScore: baseline?.score ?? null,
        currentScore: current?.score ?? null,
        baselineScaleKey: baseline?.scaleKey ?? null,
        currentScaleKey: current?.scaleKey ?? null,
      });

      const trackRow: BaselineComparisonTrackRow = {
        competencyId,
        competencyName,
        track,
        baseline,
        current,
        comparable: calc.comparable,
        delta: calc.delta,
        isProgress: calc.isProgress,
        incomparableReason: calc.comparable ? null : calc.reason,
      };

      if (track === "self") selfRows.push(trackRow);
      else otherRows.push(trackRow);
    }
  }

  return { selfRows, otherRows };
}

/** Loads authorized baseline vs current comparison data for a participant. */
export async function loadBaselineComparison(
  request: { participantId?: string; currentPeriodId?: string },
  deps: LoadBaselineComparisonDeps,
): Promise<ActionResult<BaselineComparisonData>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) {
      return { ok: false, message: auth.message };
    }
    const viewerRole = auth.role;

    let requestedParticipantId: string | null = null;
    if (request.participantId) {
      const parsedParticipant = uuidSchema.safeParse(request.participantId);
      if (!parsedParticipant.success) {
        return { ok: false, message: "Geçersiz katılımcı kimliği." };
      }
      requestedParticipantId = parsedParticipant.data;
    }

    const [participants, allPeriods] = await Promise.all([
      deps.listParticipants(),
      deps.listPeriods(),
    ]);

    const sortedParticipants = [...participants].sort((a, b) =>
      a.name.localeCompare(b.name, "tr"),
    );
    const targetParticipantId =
      requestedParticipantId ?? sortedParticipants[0]?.id ?? null;

    let resolvedParticipant: ParticipantOption;
    if (targetParticipantId === null) {
      resolvedParticipant = { id: auth.userId, name: "Katılımcı" };
    } else {
      const matched = sortedParticipants.find((p) => p.id === targetParticipantId);
      resolvedParticipant =
        matched ??
        (await deps.getParticipant(targetParticipantId)) ?? {
          id: targetParticipantId,
          name: "Katılımcı",
        };
    }

    // baseline_inventory and peer_import have no status filter (draft included, like US 2.1.2).
    // system (and other non-import) periods keep the existing non-draft filter.
    const visiblePeriods = allPeriods.filter((period) =>
      isImportScoredSource(period.source) ? true : period.status !== "draft",
    );

    const baselinePeriods = visiblePeriods
      .filter((period) => period.source === "baseline_inventory")
      .sort(
        (a, b) =>
          Date.parse(baselineOrderIso(b)) - Date.parse(baselineOrderIso(a)),
      );
    const baselinePeriod = baselinePeriods[0] ?? null;

    const currentCandidates = visiblePeriods
      .filter((period) => period.source !== "baseline_inventory")
      .sort((a, b) => comparePeriods(b, a));

    const requestedCurrentId = request.currentPeriodId?.trim();
    // Without a chosen period the page opens on the person's latest period that has a result (Efe, 23 Ara):
    // same read as below, for more periods. Imported forms are not looked up.
    const readLatestWithResult = async (): Promise<BaselineComparisonPeriodRow | null> => {
      const candidates = currentCandidates.filter((p) => !isImportScoredSource(p.source)).slice(0, RESULT_LOOKUP_PERIODS);
      if (targetParticipantId === null || candidates.length === 0) return null;
      const found = await deps.listParticipantResults(targetParticipantId, candidates.map((p) => p.id));
      const ids = new Set(found.filter((row) => row.competencyId !== null && row.avgScore !== null).map((row) => row.periodId));
      return candidates.find((p) => ids.has(p.id)) ?? null;
    };
    const chosenCurrent = requestedCurrentId ? currentCandidates.find((p) => p.id === requestedCurrentId) : undefined;
    let latestWithResult = chosenCurrent ? null : await readLatestWithResult();

    const selectedCurrentPeriodRow =
      chosenCurrent ??
      latestWithResult ??
      currentCandidates[0] ??
      null;

    const periodsToLoad = [baselinePeriod, selectedCurrentPeriodRow].filter(
      (period): period is BaselineComparisonPeriodRow => period !== null,
    );

    let results: BaselineComparisonResultRow[] = [];
    if (targetParticipantId !== null && periodsToLoad.length > 0) {
      const scoreRpcPeriods = periodsToLoad.filter((period) =>
        isImportScoredSource(period.source),
      );
      const tableResultPeriodIds = periodsToLoad
        .filter((period) => !isImportScoredSource(period.source))
        .map((period) => period.id);

      const [rpcResultArrays, tableResults] = await Promise.all([
        Promise.all(
          scoreRpcPeriods.map(async (period) => {
            const [scoreRows, questionWeights] = await Promise.all([
              deps.listPeriodScores(period.id),
              deps.listQuestionWeights(period.id),
            ]);
            return computeResultsFromPeriodScores({
              period,
              participantId: targetParticipantId,
              scoreRows,
              questionWeights,
            });
          }),
        ),
        tableResultPeriodIds.length > 0
          ? deps.listParticipantResults(targetParticipantId, tableResultPeriodIds)
          : Promise.resolve([]),
      ]);

      results = [...rpcResultArrays.flat(), ...tableResults];
    }

    const competencyIds = [
      ...new Set(
        results
          .map((row) => row.competencyId)
          .filter((id): id is string => id !== null),
      ),
    ];
    const competencies =
      competencyIds.length > 0
        ? await deps.listCompetencies(competencyIds)
        : [];

    const { selfRows, otherRows } = buildBaselineComparison({
      baselinePeriod,
      currentPeriod: selectedCurrentPeriodRow,
      results,
      competencies,
    });

    const isEmpty = selfRows.length === 0 && otherRows.length === 0;
    if (isEmpty) latestWithResult ??= await readLatestWithResult();

    return {
      ok: true,
      data: {
        viewerRole,
        canSelectParticipant: true,
        participants: sortedParticipants,
        selectedParticipant: resolvedParticipant,
        baselinePeriod: baselinePeriod ? toPeriodSummary(baselinePeriod) : null,
        availableCurrentPeriods: currentCandidates.map(toPeriodSummary),
        selectedCurrentPeriod: selectedCurrentPeriodRow
          ? toPeriodSummary(selectedCurrentPeriodRow)
          : null,
        selfRows,
        otherRows,
        hasOtherResults: isEmpty && latestWithResult !== null,
      },
    };
  } catch (error) {
    deps.logError?.(error);
    return {
      ok: false,
      message: "Karşılaştırma verileri yüklenemedi. Lütfen tekrar dene.",
    };
  }
}

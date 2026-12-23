// Baseline inventory results for one participant (US 2.1.2, T2.1.2-1; redesign
// BUGRA-UI-02, CU-z8r3fedka1). Rules only, no database access: Supabase comes
// in through `deps` (see data.ts).
//
// The inventory is a self assessment in a period with source
// "baseline_inventory" (or "end_inventory"), one per sprint and squad, with
// its questions copied from the iteration's question set. Section scores come
// from the database (get_inventory_section_progress: equal-weight average of the
// scored questions, AC5); nothing here makes a score. An empty value is never
// shown as zero (AC4).
import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { formatIstanbulDateTime } from "@/features/period/date-time";

export type InventoryKind = "baseline" | "end";

export const INVENTORY_SOURCES: Record<InventoryKind, string> = {
  baseline: "baseline_inventory",
  end: "end_inventory",
};

export const SOURCE_LABELS: Record<InventoryKind, string> = {
  baseline: "Başlangıç envanteri",
  end: "Bitiş envanteri",
};

/** Page tabs: the two inventories and the raw answers of the baseline. */
export const INVENTORY_TABS = ["baseline", "end", "answers"] as const;
export type InventoryTab = (typeof INVENTORY_TABS)[number];

export const INVENTORY_RESULT_MESSAGES = {
  notLoggedIn: "Bu sayfayı görmek için giriş yap.",
  forbidden: "Envanter cevaplarını görme yetkin yok.",
  loadFailed: "Envanter sonuçları yüklenemedi. Lütfen sayfayı yenile.",
  noPeriod: "Henüz iterasyonu ve ekibi olan bir envanter dönemi yok; sonuç oluşmadı.",
  noBaselinePeriod: "Bu ekip için başlangıç envanteri dönemi yok.",
  noParticipant: "Bu ekibin başlangıç envanterinde görevi olan katılımcı yok.",
  noEndPeriod: "Bu ekip için bitiş envanteri dönemi yok.",
  notClosed: "Envanter dönemi henüz kapanmadı; sonuçlar dönem kapanınca görünür.",
  notAssigned: "Bu katılımcının bu envanterde görevi yok; sonuç yok.",
  notCompleted: "Bu katılımcı envanter formunu göndermemiş; sonuç yok.",
  noQuestions: "Bu envanterin soruları soru setinden gelmiyor; bölüm puanı oluşmaz.",
} as const;

export const ANSWER_STATUS_LABELS = {
  scored: "Puanlandı",
  missing: "Eksik cevap",
  poDecision: "Puanlanmaz · PO kararı",
  unscoredQuestion: "Puanlanmayan soru",
  unscoredSection: "Puanlanmayan bölüm",
} as const;

export type AnswerStatus = keyof typeof ANSWER_STATUS_LABELS;

// ---------------------------------------------------------------------------
// Inputs (rows as the data layer returns them, checked with Zod)

export const periodRowSchema = z.object({
  id: z.string(),
  source: z.string(),
  status: z.enum(["draft", "active", "closed"]),
  iteration_id: z.number().nullable(),
  team_id: z.number().nullable(),
  sprint_id: z.number().nullish(),
  starts_at: z.string().nullable(),
});
export type InventoryPeriodRow = z.infer<typeof periodRowSchema>;

export const namedRowSchema = z.object({ id: z.number(), name: z.string() });
export type NamedRow = z.infer<typeof namedRowSchema>;

export const assignmentRowSchema = z.object({
  ratee_id: z.string(),
  status: z.string(),
  completed_at: z.string().nullable(),
});
export type InventoryAssignmentRow = z.infer<typeof assignmentRowSchema>;

export const userRowSchema = z.object({ id: z.string(), name: z.string(), surname: z.string() });
export type ParticipantRow = z.infer<typeof userRowSchema>;

export const questionRowSchema = z.object({
  id: z.string(),
  inventory_question_id: z.string(),
  body: z.string(),
  position: z.number(),
  section: z.string().nullable(),
  question_type: z.string(),
  allow_multiple: z.boolean(),
  /** From the question set (inventory_set_questions.is_scored). */
  is_scored: z.boolean(),
  options: z.array(z.object({ label: z.string(), score: z.number().nullable() })),
});
export type InventoryQuestionRow = z.infer<typeof questionRowSchema>;

/** get_inventory_section_progress, already filtered to the participant. */
export const sectionRowSchema = z.object({
  section: z.string(),
  baseline_period_id: z.string().nullable(),
  end_period_id: z.string().nullable(),
  baseline_score: z.number().nullable(),
  end_score: z.number().nullable(),
  compared_question_count: z.number(),
});
export type SectionScoreRow = z.infer<typeof sectionRowSchema>;

/** get_period_scores, already filtered to the participant's own (self) answers. */
export const scoreRowSchema = z.object({ period_question_id: z.string(), score: z.number() });
export type QuestionScoreRow = z.infer<typeof scoreRowSchema>;

/** get_inventory_answer_changes: answers of the questions that are not scored. */
export const answerChangeRowSchema = z.object({
  inventory_question_id: z.string(),
  baseline_period_id: z.string().nullable(),
  end_period_id: z.string().nullable(),
  baseline_answers: z.array(z.string()).nullable(),
  end_answers: z.array(z.string()).nullable(),
});
export type AnswerChangeRow = z.infer<typeof answerChangeRowSchema>;

export interface LoadInventoryResultsDeps {
  getUserId(): Promise<string | null>;
  /** requirePermission('participant_results', 'read'); a refusal is logged there (AC8). */
  canReadResults(): Promise<boolean>;
  /** Inventory periods (both kinds) that have an iteration and a squad. */
  listInventoryPeriods(): Promise<unknown>;
  listIterations(ids: number[]): Promise<unknown>;
  listSquads(ids: number[]): Promise<unknown>;
  listSprints(ids: number[]): Promise<unknown>;
  /** Self assignments of the period that are not removed. */
  listAssignments(periodId: string): Promise<unknown>;
  listUsers(ids: string[]): Promise<unknown>;
  /** Questions of the period that come from the question set. */
  listQuestions(periodId: string): Promise<unknown>;
  listSectionScores(participantId: string): Promise<unknown>;
  listQuestionScores(periodId: string, participantId: string): Promise<unknown>;
  listAnswerChanges(participantId: string): Promise<unknown>;
  /** The participant's overall scores (evaluation_type null) of published sprint periods; optional. */
  listLatestOverallScores?(participantId: string): Promise<unknown>;
  logError?(error: unknown): void;
}

// ---------------------------------------------------------------------------
// Output (what the page shows)

export type InventoryQuery = {
  iterationId: number | null;
  squadId: number | null;
  /** Sprint of the baseline; only offered when the squad has baselines in several sprints. */
  sprintId?: number | null;
  participantId: string | null;
  tab: InventoryTab;
};

export type Option<T> = { value: T; label: string };

export type SectionView = {
  name: string;
  /** Unrounded score from the database, or null: then `reason` says why (AC4). */
  score: number | null;
  reason: string | null;
  /** Score of the same section in the paired other inventory (end for baseline, baseline for end); null if none. */
  otherScore: number | null;
};

export type AnswerRowView = {
  questionId: string;
  section: string;
  body: string;
  /** The answer as text, or null when there is none. */
  answer: string | null;
  /** Score of a scored answer, or null. */
  score: number | null;
  status: AnswerStatus;
};

export type InventoryResultView = {
  kind: InventoryKind;
  sourceLabel: string;
  /** When the form was sent, "DD.MM.YYYY HH:mm" (AC3); null if not known. */
  sentAt: string | null;
  /** Sections with at least one scored question, in form order. */
  sections: SectionView[];
  /** Sections where no question is scored (e.g. "Tercihler"). */
  unscoredSections: string[];
  answeredCount: number;
  questionCount: number;
  /** True when the end inventory is paired: the scores then use only the questions answered in both. */
  pairedScores: boolean;
  answers: AnswerRowView[];
  /** Newest published sprint (360) overall score of the participant; null if none. */
  latest360: Latest360Score | null;
};

/** A participant of the baseline; `completed` = sent the baseline form (picker badge "✓ Envanter" / "Bekliyor"). */
export type ParticipantOption = Option<string> & { completed: boolean };

export type InventoryResultsPage = {
  /** Shown instead of the page when there is no inventory period at all. */
  emptyMessage: string | null;
  query: InventoryQuery;
  iterations: Option<number>[];
  squads: Option<number>[];
  /** Sprints of the squad's baselines, newest first. */
  sprints: Option<number>[];
  participants: ParticipantOption[];
  /** The result of the chosen tab, or why there is none; null when nothing could be chosen. */
  result: { ok: true; data: InventoryResultView } | { ok: false; message: string } | null;
};

// ---------------------------------------------------------------------------

export async function loadInventoryResults(
  query: InventoryQuery,
  deps: LoadInventoryResultsDeps,
): Promise<ActionResult<InventoryResultsPage>> {
  try {
    // 1. Session and permission, before reading anything else (AC8).
    if (!(await deps.getUserId())) return { ok: false, message: INVENTORY_RESULT_MESSAGES.notLoggedIn };
    if (!(await deps.canReadResults())) return { ok: false, message: INVENTORY_RESULT_MESSAGES.forbidden };

    const periods = z.array(periodRowSchema).parse(await deps.listInventoryPeriods());
    const empty: InventoryResultsPage = {
      emptyMessage: null,
      query,
      iterations: [],
      squads: [],
      sprints: [],
      participants: [],
      result: null,
    };
    if (periods.length === 0) {
      return { ok: true, data: { ...empty, emptyMessage: INVENTORY_RESULT_MESSAGES.noPeriod } };
    }

    // 2. Iteration and squad: the chosen ones, or the newest.
    const [iterationRows, squadRows] = await Promise.all([
      deps.listIterations(unique(periods.map((period) => period.iteration_id))),
      deps.listSquads(unique(periods.map((period) => period.team_id))),
    ]);
    const iterationNames = toNameMap(z.array(namedRowSchema).parse(iterationRows));
    const squadNames = toNameMap(z.array(namedRowSchema).parse(squadRows));

    const iterations = optionsOf(periods, (period) => period.iteration_id, iterationNames, "İterasyon");
    const iterationId = pick(iterations, query.iterationId);
    const inIteration = periods.filter((period) => period.iteration_id === iterationId);
    // The default squad is the one with the newest inventory; the list is shown by name.
    const squadsByNewest = optionsOf(inIteration, (period) => period.team_id, squadNames, "Ekip");
    const squadId = pick(squadsByNewest, query.squadId);
    const squads = squadsByNewest.toSorted((a, b) => a.label.localeCompare(b.label, "tr"));
    const inSquad = inIteration.filter((period) => period.team_id === squadId);
    const ofKind = (kind: InventoryKind) => inSquad.filter((period) => period.source === INVENTORY_SOURCES[kind]);
    const sprintIds = unique(ofKind("baseline").map((period) => period.sprint_id ?? null));
    const sprintNames = toNameMap(
      z.array(namedRowSchema).parse(sprintIds.length > 1 ? await deps.listSprints(sprintIds) : []),
    );
    const sprints =
      sprintIds.length > 1
        ? optionsOf(ofKind("baseline"), (period) => period.sprint_id ?? null, sprintNames, "Sprint")
        : [];
    const sprintId = pick(sprints, query.sprintId ?? null);
    const baseline = newest(
      ofKind("baseline").filter((period) => sprintId === null || period.sprint_id === sprintId),
    );
    const endPeriod = baseline ? pairedEnd(baseline, inSquad) : null;

    // 3. Participants: those with a baseline assignment (the screen is about the baseline).
    const baselineAssignments = baseline
      ? z.array(assignmentRowSchema).parse(await deps.listAssignments(baseline.id))
      : [];
    const rateeIds = unique(baselineAssignments.map((row) => row.ratee_id));
    const users = z.array(userRowSchema).parse(rateeIds.length > 0 ? await deps.listUsers(rateeIds) : []);
    const completedIds = new Set(
      baselineAssignments.filter((row) => row.status === "completed").map((row) => row.ratee_id),
    );
    const participants = users
      .map((row) => ({ value: row.id, label: fullName(row), completed: completedIds.has(row.id) }))
      .toSorted((a, b) => a.label.localeCompare(b.label, "tr"));
    // Prototype: nobody is chosen until the user picks someone (empty state + person cards).
    const participantId =
      query.participantId !== null && participants.some((option) => option.value === query.participantId)
        ? query.participantId
        : null;

    const page: InventoryResultsPage = {
      ...empty,
      query: { ...query, iterationId, squadId, ...(sprintId === null ? {} : { sprintId }), participantId },
      iterations,
      squads,
      sprints,
      participants,
    };
    const fail = (message: string): ActionResult<InventoryResultsPage> => ({
      ok: true,
      data: { ...page, result: { ok: false, message } },
    });
    if (!baseline) return fail(INVENTORY_RESULT_MESSAGES.noBaselinePeriod);
    if (participants.length === 0) return fail(INVENTORY_RESULT_MESSAGES.noParticipant);
    if (participantId === null) return { ok: true, data: page };

    // 4. The result of the chosen tab (the raw answers are the baseline's).
    const kind: InventoryKind = query.tab === "end" ? "end" : "baseline";
    const period = kind === "end" ? endPeriod : baseline;
    if (!period) return fail(INVENTORY_RESULT_MESSAGES.noEndPeriod);
    if (period.status !== "closed") return fail(INVENTORY_RESULT_MESSAGES.notClosed);

    const assignments =
      period === baseline
        ? baselineAssignments
        : z.array(assignmentRowSchema).parse(await deps.listAssignments(period.id));
    const assignment = assignments.find((row) => row.ratee_id === participantId);
    if (!assignment) return fail(INVENTORY_RESULT_MESSAGES.notAssigned);
    if (assignment.status !== "completed") return fail(INVENTORY_RESULT_MESSAGES.notCompleted);

    const questions = z.array(questionRowSchema).parse(await deps.listQuestions(period.id));
    if (questions.length === 0) return fail(INVENTORY_RESULT_MESSAGES.noQuestions);

    const [sectionRows, scoreRows, changeRows, overallRows] = await Promise.all([
      deps.listSectionScores(participantId),
      deps.listQuestionScores(period.id, participantId),
      deps.listAnswerChanges(participantId),
      deps.listLatestOverallScores ? deps.listLatestOverallScores(participantId) : [],
    ]);
    const data = buildInventoryResult({
      kind,
      periodId: period.id,
      completedAt: assignment.completed_at,
      questions,
      sectionScores: z.array(sectionRowSchema).parse(sectionRows),
      questionScores: z.array(scoreRowSchema).parse(scoreRows),
      answerChanges: z.array(answerChangeRowSchema).parse(changeRows),
      latest360: pickLatest360(z.array(overallScoreRowSchema).parse(overallRows ?? [])),
    });
    return { ok: true, data: { ...page, result: { ok: true, data } } };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: INVENTORY_RESULT_MESSAGES.loadFailed };
  }
}

/**
 * One inventory of one participant: section scores as the database gives them,
 * the answer of every question and how it enters the scoring (AC4–AC6).
 */
export function buildInventoryResult(input: {
  kind: InventoryKind;
  periodId: string;
  completedAt: string | null;
  questions: readonly InventoryQuestionRow[];
  sectionScores: readonly SectionScoreRow[];
  questionScores: readonly QuestionScoreRow[];
  answerChanges: readonly AnswerChangeRow[];
  latest360?: Latest360Score | null;
}): InventoryResultView {
  const { kind, periodId } = input;
  const isBaseline = kind === "baseline";
  const questions = input.questions.toSorted((a, b) => a.position - b.position);
  // Matched to the database rows as stored (not trimmed); a set question always has a section.
  const sectionOf = (question: InventoryQuestionRow) => question.section || "Diğer";
  const bySection = Map.groupBy(questions, sectionOf);
  const scoredSections = new Set(
    [...bySection].filter(([, rows]) => rows.some((row) => row.is_scored)).map(([name]) => name),
  );

  // Rows of this inventory: its period is on the side of this kind.
  const ofThisPeriod = (row: { baseline_period_id: string | null; end_period_id: string | null }) =>
    (isBaseline ? row.baseline_period_id : row.end_period_id) === periodId;
  const sectionRows = input.sectionScores.filter(ofThisPeriod);
  const scoreBySection = new Map(
    sectionRows.map((row) => [row.section, isBaseline ? row.baseline_score : row.end_score]),
  );
  // The other side of the same paired row: end score on the baseline tab, baseline score on the end tab.
  const otherBySection = new Map(
    sectionRows.map((row) => [row.section, isBaseline ? row.end_score : row.baseline_score]),
  );
  const scoreByQuestion = new Map(input.questionScores.map((row) => [row.period_question_id, row.score]));
  const answersByQuestion = new Map(
    input.answerChanges
      .filter(ofThisPeriod)
      .map((row) => [row.inventory_question_id, isBaseline ? row.baseline_answers : row.end_answers]),
  );

  const answers: AnswerRowView[] = questions.map((question) => {
    const section = sectionOf(question);
    const base = { questionId: question.id, section, body: question.body };
    if (question.is_scored) {
      const score = scoreByQuestion.get(question.id);
      if (score === undefined) return { ...base, answer: null, score: null, status: "missing" };
      return { ...base, answer: labelOf(question, score), score, status: "scored" };
    }
    const given = answersByQuestion.get(question.inventory_question_id);
    const status: AnswerStatus = !scoredSections.has(section)
      ? "unscoredSection"
      : question.question_type === "multiple_choice" && !question.allow_multiple
        ? "poDecision"
        : "unscoredQuestion";
    return { ...base, answer: given && given.length > 0 ? given.join(", ") : null, score: null, status };
  });

  const sections: SectionView[] = [...scoredSections].map((name) => {
    const score = scoreBySection.get(name) ?? null;
    const otherScore = otherBySection.get(name) ?? null;
    return { name, score, reason: score === null ? notScoredReason(name, answers) : null, otherScore };
  });

  return {
    kind,
    sourceLabel: SOURCE_LABELS[kind],
    sentAt: input.completedAt ? formatIstanbulDateTime(input.completedAt) : null,
    sections,
    unscoredSections: [...bySection.keys()].filter((name) => !scoredSections.has(name)),
    answeredCount: answers.filter((row) => row.answer !== null || row.score !== null).length,
    questionCount: answers.length,
    pairedScores: sectionRows.some(
      (row) => row.baseline_period_id !== null && row.end_period_id !== null && row.compared_question_count > 0,
    ),
    answers,
    latest360: input.latest360 ?? null,
  };
}

/**
 * Why a section with scored questions has no score: the database leaves out a
 * section where no scored question was answered. Says it in counts, never 0.
 */
export function notScoredReason(section: string, answers: readonly AnswerRowView[]): string {
  const rows = answers.filter((row) => row.section === section);
  const missing = rows.filter((row) => row.status === "missing").length;
  const scored = rows.filter((row) => row.status === "scored").length;
  // Answers but no score: the database scored another form of this participant (e.g. two
  // inventories in one squad). Say so instead of claiming the answers are empty.
  if (scored > 0 || missing === 0) {
    return "Bu form için bölüm puanı hesaplanmadı. Puan oluşmadı; bu 0 demek değildir.";
  }
  return `Bölümdeki ${missing} puanlı sorunun hiçbiri cevaplanmamış. Puan oluşmadı; bu 0 demek değildir.`;
}

/** Counts for the raw answers header: "24 puanlandı · 3 puanlanmaz · 1 eksik". */
export function countAnswerStatuses(answers: readonly AnswerRowView[]) {
  const scored = answers.filter((row) => row.status === "scored").length;
  const missing = answers.filter((row) => row.status === "missing").length;
  return { scored, missing, unscored: answers.length - scored - missing };
}

/** The option label that has this score, when exactly one option has it; otherwise only the score is shown. */
function labelOf(question: InventoryQuestionRow, score: number): string | null {
  const matches = question.options.filter((option) => option.score === score);
  return matches.length === 1 ? matches[0].label : null;
}

function optionsOf(
  periods: readonly InventoryPeriodRow[],
  key: (period: InventoryPeriodRow) => number | null,
  names: ReadonlyMap<number, string>,
  fallback: string,
): Option<number>[] {
  // Newest first: each value in the order of its newest period.
  return unique(byNewest(periods).map(key)).map((id) => ({ value: id, label: names.get(id) ?? `${fallback} ${id}` }));
}

/** The chosen value if it is offered, else the first option. */
function pick<T>(options: readonly Option<T>[], chosen: T | null): T | null {
  if (chosen !== null && options.some((option) => option.value === chosen)) return chosen;
  return options[0]?.value ?? null;
}

/** Same order as the database's choice (inventory_answer_pairs): newest start, then the larger id. */
function byNewest(periods: readonly InventoryPeriodRow[]): InventoryPeriodRow[] {
  return periods.toSorted(
    (a, b) => (b.starts_at ?? "").localeCompare(a.starts_at ?? "") || (b.id < a.id ? -1 : b.id > a.id ? 1 : 0),
  );
}

function newest(periods: readonly InventoryPeriodRow[]): InventoryPeriodRow | null {
  return byNewest(periods)[0] ?? null;
}

/**
 * The end inventory that belongs to the baseline, as the database pairs them (inventory_answer_pairs):
 * the one of the same sprint, else the newest one whose own sprint has no baseline.
 */
function pairedEnd(baseline: InventoryPeriodRow, periods: readonly InventoryPeriodRow[]): InventoryPeriodRow | null {
  const ends = periods.filter((period) => period.source === INVENTORY_SOURCES.end);
  const sameSprint = ends.filter((period) => period.sprint_id != null && period.sprint_id === baseline.sprint_id);
  if (sameSprint.length > 0) return newest(sameSprint);
  const baselineSprints = new Set(
    periods.filter((period) => period.source === INVENTORY_SOURCES.baseline).map((period) => period.sprint_id),
  );
  return newest(ends.filter((period) => period.sprint_id == null || !baselineSprints.has(period.sprint_id)));
}

function unique<T>(values: readonly (T | null)[]): T[] {
  return [...new Set(values.filter((value): value is T => value !== null))];
}

function toNameMap(rows: readonly NamedRow[]): Map<number, string> {
  return new Map(rows.map((row) => [row.id, row.name]));
}

function fullName(row: ParticipantRow): string {
  return `${row.name} ${row.surname}`.trim() || "Katılımcı";
}

// ---------------------------------------------------------------------------
// Newest 360 (sprint) overall score, for "Son 360 puanı" (TV3 E2)

/** participant_type_scores (evaluation_type null) with its period. */
export const overallScoreRowSchema = z.object({
  score: z.number(),
  period: z.object({ title: z.string().nullable(), published_at: z.string().nullable() }).nullable(),
});
export type OverallScoreRow = z.infer<typeof overallScoreRowSchema>;

export type Latest360Score = { score: number; periodTitle: string | null };

/** The row of the newest published period; rows without a publish date are skipped. */
export function pickLatest360(rows: readonly OverallScoreRow[]): Latest360Score | null {
  let best: { row: OverallScoreRow; at: number } | null = null;
  for (const row of rows) {
    const at = row.period?.published_at ? Date.parse(row.period.published_at) : Number.NaN;
    if (Number.isNaN(at)) continue;
    if (best === null || at > best.at) best = { row, at };
  }
  return best ? { score: best.row.score, periodTitle: best.row.period?.title ?? null } : null;
}

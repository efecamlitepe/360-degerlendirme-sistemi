// Picking questions from the competency framework (US 1.2.5, T1.2.5-01).
// No database access here: Supabase comes in through `deps` (see data.ts).
//
// The framework lives in the question bank: a criterion is a bank question
// with is_framework = true. Adding one to a period goes through the same rule
// as the bank picker (addBankQuestionsToPeriod), which checks that the period
// is a draft (AC5), refuses a criterion already in the period (AC3) and copies
// the question with its type and scores (AC2). Because the period keeps a
// copy, later framework changes do not reach it (AC4).
//
// Behavior definitions (AC2) are shown in the picker but not copied yet: they
// belong in question_options.description, which is not in the database yet
// (DB decision 7 Dec, karar bekliyor). They never go into the option label.
import type { ActionResult } from "@/lib/action-result";
import {
  QUESTION_TYPE_LABELS,
  RELATION_LABELS,
  readBehaviorLevels,
  readRelations,
  type BehaviorLevel,
} from "@/features/question-bank/schemas";
import type { Authorize, BankQuestionRow } from "@/features/question-bank/question-bank";

export type CompetencyType = "common" | "domain_specific";

export const COMPETENCY_TYPE_LABELS: Record<CompetencyType, string> = {
  common: "Ortak yetkinlik",
  domain_specific: "Alana özgü yetkinlik",
};

export const FRAMEWORK_MESSAGES = {
  loadFailed: "Yetkinlik çerçevesi yüklenemedi. Lütfen sayfayı yenile.",
  noRelations: "İlişkisi tanımlı olmadığı için eklenemez.",
} as const;

export type FrameworkCompetencyRow = {
  id: string;
  name: string;
  type: CompetencyType;
  isActive: boolean;
};

/** One criterion (measure) of a competency, as the picker shows it. */
export type FrameworkCriterion = {
  id: string;
  body: string;
  questionTypeLabel: string;
  relationLabels: string[];
  /** Scale questions: what each score 1–5 means, shown only. Empty when not defined. */
  behaviorLevels: BehaviorLevel[];
  /** Already in this period (AC3). */
  isAdded: boolean;
  /** Why it cannot be added, or null. */
  problem: string | null;
};

export type FrameworkCompetency = {
  id: string;
  name: string;
  typeLabel: string;
  criteria: FrameworkCriterion[];
};

export type FrameworkPicker = { competencies: FrameworkCompetency[] };

export interface LoadFrameworkPickerDeps {
  /** Session and read permission on the bank. */
  authorize: Authorize;
  /** Framework questions (is_framework) that are not archived, oldest first. */
  listFrameworkQuestions(): Promise<BankQuestionRow[]>;
  listCompetencies(): Promise<FrameworkCompetencyRow[]>;
  /** bank_question_id of the questions already in the period. */
  listLinkedBankQuestionIds(periodId: string): Promise<string[]>;
  logError?(error: unknown): void;
}

/** Common competencies first, then domain-specific ones; each by name. */
const TYPE_ORDER: Record<CompetencyType, number> = { common: 0, domain_specific: 1 };

/**
 * The framework for the period questions page (AC1): active competencies
 * that have at least one criterion, each with its criteria.
 */
export async function loadFrameworkPicker(
  periodId: string,
  deps: LoadFrameworkPickerDeps,
): Promise<ActionResult<FrameworkPicker>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return auth;

    const [rows, competencies, linkedIds] = await Promise.all([
      deps.listFrameworkQuestions(),
      deps.listCompetencies(),
      deps.listLinkedBankQuestionIds(periodId),
    ]);
    const linked = new Set(linkedIds);

    // Archived rows are skipped here too, in case the query let one through.
    const byCompetency = Map.groupBy(
      rows.filter((row) => row.archivedAt === null),
      (row) => row.competencyId,
    );

    return {
      ok: true,
      data: {
        competencies: competencies
          // A criterion of an inactive competency cannot be added, so it is not offered.
          .filter((competency) => competency.isActive && byCompetency.has(competency.id))
          .toSorted(
            (a, b) => TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.name.localeCompare(b.name, "tr"),
          )
          .map((competency) => ({
            id: competency.id,
            name: competency.name,
            typeLabel: COMPETENCY_TYPE_LABELS[competency.type],
            criteria: (byCompetency.get(competency.id) ?? []).map((row) => toCriterion(row, linked)),
          })),
      },
    };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: FRAMEWORK_MESSAGES.loadFailed };
  }
}

function toCriterion(row: BankQuestionRow, linked: Set<string>): FrameworkCriterion {
  const relations = readRelations(row.raterTypes);
  return {
    id: row.id,
    body: row.body,
    questionTypeLabel: QUESTION_TYPE_LABELS[row.questionType],
    relationLabels: relations.map((relation) => RELATION_LABELS[relation]),
    behaviorLevels: row.questionType === "scale" ? (readBehaviorLevels(row.options) ?? []) : [],
    isAdded: linked.has(row.id),
    problem: relations.length === 0 ? FRAMEWORK_MESSAGES.noRelations : null,
  };
}

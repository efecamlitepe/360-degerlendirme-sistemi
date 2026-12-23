// Can the period start? (US 1.2.8 AC4)
// A pure function: the preview shows its result now, and the code that starts
// a period (not written yet) must call it and refuse to start when it is not ok.
//
// Blocks the start when:
// - the period has no questions;
// - a scored question has a missing score (T1.2.3-01, findQuestionsMissingScores);
// - a question has a type the form cannot show (true_false is in the database
//   but not offered; AC4 "türü eksik");
// - a routing rule is no longer valid (T1.2.2-01 AC5).

import { findQuestionsMissingScores } from "@/features/question-scores/rules";
import { findInvalidRoutes, type RoutingQuestion } from "@/features/question-routing/routing-rules";

export type ReadinessQuestion = Omit<RoutingQuestion, "options"> & {
  options: readonly (RoutingQuestion["options"][number] & { score: number | null })[];
};

export type StartProblemKind = "no_questions" | "missing_type" | "missing_scores" | "invalid_routes";

export type StartProblem = {
  kind: StartProblemKind;
  message: string;
  /** Questions to fix; empty for "no_questions". */
  questionIds: string[];
};

export const START_PROBLEM_MESSAGES: Record<StartProblemKind, string> = {
  no_questions: "Dönemde hiç soru yok. Soru eklemeden dönem başlatılamaz.",
  missing_type: "Türü formda gösterilemeyen sorular var. Bu soruları düzelt.",
  missing_scores: "Puanı eksik sorular var. Dönemi başlatmadan önce tüm seçeneklere puan ver.",
  invalid_routes: "Geçersiz yönlendirmeler var. Düzeltilmeden veya kaldırılmadan dönem başlatılamaz.",
};

const FORM_TYPES = new Set(["scale", "multiple_choice", "open_ended"]);

/**
 * `isInventory`: an inventory only needs its questions (its set is checked when it is saved);
 * options without a score are allowed in its question set (CU-z8r3fece71).
 */
export function findStartProblems(
  questions: readonly ReadinessQuestion[],
  { isInventory = false }: { isInventory?: boolean } = {},
): StartProblem[] {
  if (questions.length === 0) {
    return [{ kind: "no_questions", message: START_PROBLEM_MESSAGES.no_questions, questionIds: [] }];
  }
  if (isInventory) return [];

  const ordered = questions.toSorted((a, b) => a.position - b.position);
  const problems: StartProblem[] = [];
  const add = (kind: StartProblemKind, questionIds: string[]) => {
    if (questionIds.length > 0) problems.push({ kind, message: START_PROBLEM_MESSAGES[kind], questionIds });
  };

  add(
    "missing_type",
    ordered.filter((question) => !FORM_TYPES.has(question.questionType)).map((question) => question.id),
  );
  add(
    "missing_scores",
    findQuestionsMissingScores(
      ordered.flatMap((question) =>
        question.questionType === "true_false"
          ? []
          : [{ id: question.id, questionType: question.questionType, options: question.options }],
      ),
    ),
  );
  add("invalid_routes", [...new Set(findInvalidRoutes(ordered).map((route) => route.questionId))]);

  return problems;
}

export type StartCheckResult = { ok: true } | { ok: false; problems: StartProblem[] };

/** The check to call in the start-period action (AC4). */
export function checkReadyToStart(questions: readonly ReadinessQuestion[]): StartCheckResult {
  const problems = findStartProblems(questions);
  return problems.length === 0 ? { ok: true } : { ok: false, problems };
}

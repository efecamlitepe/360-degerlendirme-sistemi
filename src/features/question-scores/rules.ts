import { isDraftPeriod, type RuleResult } from "@/features/evaluation-weights/rules";

import { isScoredQuestionType, type QuestionType } from "./schemas";

export const SCORING_RULE_MESSAGES = {
  notDraft: "Puanlar yalnızca taslak dönemde değiştirilebilir.",
} as const;

/**
 * AC5: scores change only in a draft period. The
 * evaluation type weights stay editable until publishing since rev25; scores
 * keep the draft rule. `periodStatus` is deg360.periods.status. Call it first in the
 * Server Action that saves scoring.
 */
export function checkScoringEditable(periodStatus: string): RuleResult {
  return isDraftPeriod(periodStatus)
    ? { ok: true }
    : { ok: false, message: SCORING_RULE_MESSAGES.notDraft };
}

// AC2: a draft period may keep questions with missing scores, but it cannot
// start until every scored question has a score on every option.
// A pure function so the code that starts a period can call it and test it
// without a database. Starting a period is not written yet; call this there.

export const MISSING_SCORES_MESSAGE =
  "Puanı eksik sorular var. Dönemi başlatmadan önce tüm seçeneklere puan ver.";

export type QuestionScoreState = {
  id: string;
  questionType: QuestionType;
  /** Saved options of the question (question_options), with their score. */
  options: readonly { score: number | null }[];
};

/**
 * Returns the ids of scored questions that are not ready: an option without a
 * score, or no options at all (nothing could be scored). Open ended questions
 * are never scored, so they are never missing (AC3).
 */
export function findQuestionsMissingScores(questions: readonly QuestionScoreState[]): string[] {
  return questions
    .filter((question) => isScoredQuestionType(question.questionType))
    .filter(
      (question) =>
        question.options.length === 0 || question.options.some((option) => option.score === null),
    )
    .map((question) => question.id);
}

export type StartCheckResult = { ok: true } | { ok: false; message: string; questionIds: string[] };

/** The check to run before a period starts (AC2). */
export function checkScoresComplete(questions: readonly QuestionScoreState[]): StartCheckResult {
  const questionIds = findQuestionsMissingScores(questions);
  return questionIds.length === 0
    ? { ok: true }
    : { ok: false, message: MISSING_SCORES_MESSAGE, questionIds };
}

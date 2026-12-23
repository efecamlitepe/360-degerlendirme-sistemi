// Saving the scoring criteria of a period's questions together (US 1.2.3, T1.2.3-01; CU-z8r3fecdux).
// Business rules only: everything Supabase needs comes in through `deps`.
// The real `deps` are in actions.ts.
import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";

import { checkScoringEditable } from "./rules";
import { periodScoringSchema, type PeriodScoringInput, type QuestionType } from "./schemas";

export const SCORING_MESSAGES = {
  notSignedIn: "Bu işlem için giriş yapmalısın.",
  forbidden: "Bu işlem için yetkin yok.",
  questionNotFound: "Soru bulunamadı. Sayfayı yenileyip tekrar dene.",
  periodNotFound: "Dönem bulunamadı.",
  invalidForm: "Hatalı sorular var; hiçbir soru kaydedilmedi. İşaretli soruları düzelt.",
  notScored: "Açık uçlu sorular puanlanmaz.",
  typeChanged: "Sorunun türü değişmiş. Sayfayı yenileyip tekrar dene.",
  optionsStale: "Seçenekler değişmiş. Sayfayı yenileyip tekrar dene.",
  stale: "Bazı sorular sen sayfayı açtıktan sonra değişti; hiçbir soru kaydedilmedi.",
  saveFailed: "Puanlama kaydedilemedi. Lütfen tekrar dene.",
  loadFailed: "Puanlama yüklenemedi. Lütfen sayfayı yenile.",
} as const;

/** The scored state of a period as it is saved now. */
export type SavedScoring = {
  /** deg360.periods.status */
  periodStatus: string;
  questions: {
    id: string;
    questionType: QuestionType;
    options: { id: string; score: number | null }[];
  }[];
};

export type OptionScoreRow = { id: string; score: number | null };

export interface SaveScoringDeps {
  getUserId(): Promise<string | null>;
  /** Update permission on both period_questions and question_options (score). */
  canEditScoring(): Promise<boolean>;
  /** Null when the period does not exist or the user cannot read it. */
  getScoring(periodId: string): Promise<SavedScoring | null>;
  /** Writes question_options.score of these options; nothing else. */
  saveOptionScores(rows: OptionScoreRow[]): Promise<void>;
  logError?(error: unknown): void;
}

const idSchema = z.guid();

/**
 * Checks every question first and writes only when all of them are valid. A problem
 * of one question comes back in `fieldErrors` under the question's id.
 */
export async function saveScoring(
  periodId: unknown,
  input: unknown,
  deps: SaveScoringDeps,
): Promise<ActionResult> {
  try {
    // 1. Session and permission, before the input and the database.
    if (!(await deps.getUserId())) return { ok: false, message: SCORING_MESSAGES.notSignedIn };
    if (!(await deps.canEditScoring())) return { ok: false, message: SCORING_MESSAGES.forbidden };

    const period = idSchema.safeParse(periodId);
    if (!period.success) return { ok: false, message: SCORING_MESSAGES.periodNotFound };

    // 2. The same schema as the form (ADR-0007): scores 1–5 or empty.
    const parsed = periodScoringSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message: SCORING_MESSAGES.invalidForm,
        fieldErrors: errorsByQuestion(input, parsed.error),
      };
    }

    // 3. The questions as they are saved now; only in a draft period (AC5, AC6).
    const saved = await deps.getScoring(period.data);
    if (!saved) return { ok: false, message: SCORING_MESSAGES.periodNotFound };
    const editable = checkScoringEditable(saved.periodStatus);
    if (!editable.ok) return { ok: false, message: editable.message };

    // 4. Every question is compared before anything is written.
    const savedById = new Map(saved.questions.map((question) => [question.id, question]));
    const problems: Record<string, string[]> = {};
    const scoreRows: OptionScoreRow[] = [];
    for (const question of parsed.data.questions) {
      const current = savedById.get(question.questionId);
      const problem = findProblem(question, current);
      if (problem !== null || current === undefined) {
        problems[question.questionId] = [problem ?? SCORING_MESSAGES.questionNotFound];
        continue;
      }
      // Only what changed is written. Scale scores are always 1–5 (set when the question
      // is added), so a scale question has nothing to save.
      const scores = new Map(current.options.map((option) => [option.id, option.score]));
      for (const { optionId, score } of question.optionScores) {
        if (scores.get(optionId) !== score) scoreRows.push({ id: optionId, score });
      }
    }
    if (Object.keys(problems).length > 0) {
      return { ok: false, message: SCORING_MESSAGES.stale, fieldErrors: problems };
    }

    // 5. A failure half way leaves valid values; saving again writes the rest.
    if (scoreRows.length > 0) await deps.saveOptionScores(scoreRows);
    return { ok: true, data: undefined };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: SCORING_MESSAGES.saveFailed };
  }
}

/** Why the form's question cannot be saved over the saved one; null when it can. */
function findProblem(
  question: PeriodScoringInput["questions"][number],
  current: SavedScoring["questions"][number] | undefined,
): string | null {
  // AC3: nothing to save for an open ended question.
  if (question.questionType === "open_ended") return SCORING_MESSAGES.notScored;
  if (current === undefined) return SCORING_MESSAGES.questionNotFound;
  if (current.questionType !== question.questionType) return SCORING_MESSAGES.typeChanged;
  if (question.questionType !== "multiple_choice") return null;

  // The form must score exactly the options saved now. An option added or
  // removed since the page loaded means the form is out of date.
  const currentIds = new Set(current.options.map((option) => option.id));
  const sent = question.optionScores;
  const same = sent.length === currentIds.size && sent.every((option) => currentIds.has(option.optionId));
  return same ? null : SCORING_MESSAGES.optionsStale;
}

const questionIdsSchema = z.object({ questions: z.array(z.object({ questionId: z.string() })) });

function errorsByQuestion(input: unknown, error: z.ZodError): Record<string, string[]> {
  const ids = questionIdsSchema.safeParse(input);
  const errors: Record<string, string[]> = {};
  if (!ids.success) return errors;
  for (const issue of error.issues) {
    const index = issue.path[1];
    const id = typeof index === "number" ? ids.data.questions[index]?.questionId : undefined;
    if (id !== undefined) (errors[id] ??= []).push(issue.message);
  }
  return errors;
}

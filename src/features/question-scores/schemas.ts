import { z } from "zod";

import type { Database } from "@/types/database";

// Question scoring criteria (US 1.2.3, T1.2.3-01).
// The same schemas run in the form and on the server (ADR-0007).
// User-facing messages are Turkish; code names are English (ADR-0011).
//
// Questions have no weight to set (PO, 23 Ara): they count equally inside their
// competency, and the competencies are weighted when the evaluation is made
// (src/features/period/sprint-wizard-weights.ts).
//
// Out of scope: evaluation types and their weights (T1.2.3-02,
// src/features/evaluation-weights/). If those types are needed here, import
// them from "@/features/evaluation-weights/schemas".

/** deg360.question_type: the type of a period question. */
export type QuestionType = Database["deg360"]["Enums"]["question_type"];

/**
 * Shown with every scale and multiple choice question; added by the system and
 * never stored as an option, so it has no score (AC4). Same text as in
 * src/features/period-question (US 1.2.1), which is not on this branch yet.
 */
export const CANNOT_EVALUATE_LABEL = "Değerlendiremiyorum";

/** Scores of scale levels and multiple choice options (AC1, AC2). */
export const SCORE_MIN = 1;
export const SCORE_MAX = 5;

/** The five scale levels, 1 to 5 (AC1). */
export const SCALE_LEVELS = [1, 2, 3, 4, 5] as const;

/**
 * Question types that count towards the score. Open ended questions are never
 * scored (AC3). "Değerlendiremiyorum" is not an option and has no score (AC4);
 * the result calculation leaves it out instead of counting it as 0.
 */
export const SCORED_QUESTION_TYPES = ["scale", "multiple_choice"] as const satisfies readonly QuestionType[];

export type ScoredQuestionType = (typeof SCORED_QUESTION_TYPES)[number];

export function isScoredQuestionType(type: QuestionType): type is ScoredQuestionType {
  return (SCORED_QUESTION_TYPES as readonly QuestionType[]).includes(type);
}

export const QUESTION_SCORE_MESSAGES = {
  typeInvalid: "Geçersiz soru türü.",
  scoreInvalid: "Puan bir tam sayı olmalıdır.",
  scoreRange: `Puan ${SCORE_MIN} ile ${SCORE_MAX} arasında olmalıdır.`,
  descriptionInvalid: "Davranış tanımı metin olmalıdır.",
  levelsTooMany: `En fazla ${SCALE_LEVELS.length} seviye olabilir.`,
  optionsRequired: "Seçenek bulunamadı. Sayfayı yenileyip tekrar dene.",
  optionInvalid: "Seçenek bulunamadı. Sayfayı yenileyip tekrar dene.",
  optionDuplicate: "Seçenekler değişmiş. Sayfayı yenileyip tekrar dene.",
} as const;

const MESSAGES = QUESTION_SCORE_MESSAGES;

/**
 * Reads a number typed into a form. Inputs give strings, so "3" and " 3 "
 * are read as numbers; "3,5" (Turkish decimal comma) is read as 3.5. Empty text returns
 * `undefined` so each field decides what "empty" means.
 */
function readNumber(value: unknown): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "number") return value;
  if (typeof value !== "string") return Number.NaN;
  const cleaned = value.trim().replace(",", ".");
  if (cleaned === "") return undefined;
  return Number(cleaned);
}

/**
 * AC2: a whole number from 1 to 5, or empty. An empty score is `null`: a
 * question with missing scores can be saved in a draft period, but the period
 * cannot start until they are filled in (see rules.ts).
 */
const scoreField = z.unknown().optional().transform((value, ctx): number | null => {
  const number = readNumber(value);
  if (number === undefined) return null;
  if (!Number.isFinite(number) || !Number.isInteger(number)) {
    ctx.addIssue({ code: "custom", message: MESSAGES.scoreInvalid });
    return z.NEVER;
  }
  if (number < SCORE_MIN || number > SCORE_MAX) {
    ctx.addIssue({ code: "custom", message: MESSAGES.scoreRange });
    return z.NEVER;
  }
  return number;
});

/** AC1: optional behaviour description of one scale level. Blank is `null`. */
const descriptionField = z
  .union([z.string(), z.null(), z.undefined()], { error: MESSAGES.descriptionInvalid })
  .transform((value) => {
    const cleaned = value?.replace(/\s+/g, " ").trim() ?? "";
    return cleaned === "" ? null : cleaned;
  });

// Options are objects so react-hook-form's useFieldArray can track them.
// `optionId` is the saved question_options row created in T1.2.1-01.
const optionScoreField = z.object({
  optionId: z.guid({ error: MESSAGES.optionInvalid }),
  score: scoreField,
});

const scaleScoring = z.object({
  questionType: z.literal("scale"),
  // Index 0 is level 1, index 4 is level 5. Missing entries are no description.
  levelDescriptions: z
    .array(descriptionField, { error: MESSAGES.descriptionInvalid })
    .max(SCALE_LEVELS.length, { error: MESSAGES.levelsTooMany })
    .default([]),
});

const multipleChoiceScoring = z.object({
  questionType: z.literal("multiple_choice"),
  options: z
    .array(optionScoreField, { error: MESSAGES.optionsRequired })
    .min(1, { error: MESSAGES.optionsRequired }),
});

// AC3: an open ended question has no score to set.
const openEndedScoring = z.object({
  questionType: z.literal("open_ended"),
});

export type LevelDescription = { score: number; description: string | null };

/**
 * Scoring criteria of one question in a draft period.
 *
 * Output:
 * - `levelDescriptions`: the five scale levels with their optional
 *   description. Empty for other types. Scale scores are always 1–5.
 * - `optionScores`: scores of multiple choice options; a missing score is
 *   `null`. Empty for other types.
 *
 * Whether the period is still a draft (AC5, AC6) is checked on the server with
 * checkScoringEditable (rules.ts).
 */
export const questionScoringSchema = z
  .discriminatedUnion("questionType", [scaleScoring, multipleChoiceScoring, openEndedScoring], {
    error: MESSAGES.typeInvalid,
  })
  .superRefine((values, ctx) => {
    if (values.questionType !== "multiple_choice") return;
    // The same saved option cannot appear twice.
    const seen = new Set<string>();
    values.options.forEach((option, index) => {
      if (seen.has(option.optionId)) {
        ctx.addIssue({
          code: "custom",
          path: ["options", index, "optionId"],
          message: MESSAGES.optionDuplicate,
        });
      }
      seen.add(option.optionId);
    });
  })
  .transform((values) => {
    switch (values.questionType) {
      case "scale":
        return {
          questionType: values.questionType,
          levelDescriptions: SCALE_LEVELS.map(
            (score, index): LevelDescription => ({
              score,
              description: values.levelDescriptions[index] ?? null,
            }),
          ),
          optionScores: [],
        };
      case "multiple_choice":
        return {
          questionType: values.questionType,
          levelDescriptions: [],
          optionScores: values.options.map(({ optionId, score }) => ({ optionId, score })),
        };
      case "open_ended":
        return {
          questionType: values.questionType,
          levelDescriptions: [],
          optionScores: [],
        };
    }
  });

export type QuestionScoringFormInput = z.input<typeof questionScoringSchema>;
export type QuestionScoringInput = z.output<typeof questionScoringSchema>;

/** The scoring of a period's questions, saved together (CU-z8r3fecdux). */
export const periodScoringSchema = z.object({
  questions: z
    .array(z.intersection(z.object({ questionId: z.guid() }), questionScoringSchema))
    .min(1),
});

export type PeriodScoringInput = z.output<typeof periodScoringSchema>;

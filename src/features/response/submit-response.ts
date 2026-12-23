// Saving one answer (US 1.2.1 AC5, used by the answer form of US 1.5.1).
// Business rules only; the real `deps` are in `actions.ts`.
//
// This is the single way the app writes an answer. It checks the answer text
// (open ended: 600 characters or fewer; scale and multiple choice: no text)
// before calling deg360.submit_response, which checks that the person is the
// rater of this assignment and that the period is active.

import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { checkAnswerText, type AnswerQuestionType } from "@/lib/answer-rules";

export const RESPONSE_MESSAGES = {
  invalid: "Cevap bilgileri geçersiz.",
  questionNotFound: "Soru bulunamadı ya da bu dönemde cevaplanamıyor.",
  optionNotInQuestion: "Seçilen seçenek bu soruya ait değil.",
  forbidden: "Bu cevabı kaydetme yetkin yok ya da dönem açık değil.",
  saveFailed: "Cevap kaydedilemedi. Lütfen tekrar dene.",
} as const;

/** Postgres error code raised by submit_response when the person may not answer. */
const INSUFFICIENT_PRIVILEGE = "42501";

export const responseInputSchema = z.object({
  assignmentId: z.guid({ error: RESPONSE_MESSAGES.invalid }),
  periodQuestionId: z.guid({ error: RESPONSE_MESSAGES.invalid }),
  /** Chosen option. Empty on a scored question means "Değerlendiremiyorum". */
  optionId: z.guid({ error: RESPONSE_MESSAGES.invalid }).nullable().default(null),
  text: z.string({ error: RESPONSE_MESSAGES.invalid }).nullable().default(null),
  /** Time spent on the question; added to the earlier time when the answer changes (US 3.1.8). */
  durationMs: z.number({ error: RESPONSE_MESSAGES.invalid }).int().min(0).default(0),
});

export type ResponseInput = z.input<typeof responseInputSchema>;

/** Arguments of deg360.submit_response. */
export type SubmitResponseArgs = {
  p_assignment_id: string;
  p_period_question_id: string;
  p_option_id: string | null;
  p_text: string | null;
  p_duration_ms: number;
};

export interface SubmitResponseDeps {
  /** Session and role check (ADR-0005), the first step. */
  authorize(): Promise<{ ok: true } | { ok: false; message: string }>;
  /**
   * A question the person can read (RLS: open period, rater in it) with its
   * option ids, or null.
   */
  getQuestion(
    periodQuestionId: string,
  ): Promise<{ questionType: AnswerQuestionType; optionIds: string[] } | null>;
  /** Calls deg360.submit_response. Must throw an error carrying `code` on failure. */
  submit(args: SubmitResponseArgs): Promise<void>;
  logError?(error: unknown): void;
}

export async function submitResponse(
  input: unknown,
  deps: SubmitResponseDeps,
): Promise<ActionResult> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return auth;

    const parsed = responseInputSchema.safeParse(input);
    if (!parsed.success) return { ok: false, message: RESPONSE_MESSAGES.invalid };
    const answer = parsed.data;

    const question = await deps.getQuestion(answer.periodQuestionId);
    if (!question) return { ok: false, message: RESPONSE_MESSAGES.questionNotFound };
    const { questionType } = question;

    // submit_response would store an option of another question as "no score"
    // without an error, so the option is checked here.
    if (
      questionType !== "open_ended" &&
      answer.optionId !== null &&
      !question.optionIds.includes(answer.optionId)
    ) {
      return { ok: false, message: RESPONSE_MESSAGES.optionNotInQuestion };
    }

    // AC5: open ended 600 characters or fewer; no text on scale or multiple choice.
    const text = checkAnswerText(questionType, answer.text);
    if (!text.ok) return { ok: false, message: text.message, fieldErrors: { text: [text.message] } };

    try {
      await deps.submit({
        p_assignment_id: answer.assignmentId,
        p_period_question_id: answer.periodQuestionId,
        p_option_id: questionType === "open_ended" ? null : answer.optionId,
        p_text: text.text,
        p_duration_ms: answer.durationMs,
      });
    } catch (error) {
      if (hasCode(error, INSUFFICIENT_PRIVILEGE)) {
        return { ok: false, message: RESPONSE_MESSAGES.forbidden };
      }
      throw error;
    }

    return { ok: true, data: undefined };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: RESPONSE_MESSAGES.saveFailed };
  }
}

function hasCode(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

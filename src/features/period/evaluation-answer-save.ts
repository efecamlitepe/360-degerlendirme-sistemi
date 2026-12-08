// US 1.5.1 – saving one answer of the evaluation form (autosave).
// Pure business logic: no database or Next.js imports. Everything that needs
// Supabase comes in through `deps`; the real deps are built in
// evaluation-actions.ts. The assignment, period and question checks are the
// same ones loading uses (evaluation-form-data.ts).

import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { checkAnswerText } from "@/lib/answer-rules";
import type { Database } from "@/types/database";

import { buildAnswerSchema } from "./evaluation-answer-schemas";
import {
  findRaterAssignment,
  loadRaterQuestions,
  readSignedInUser,
  type EvaluationReadDeps,
} from "./evaluation-form-data";
import type { FormAnswer } from "./evaluation-form-types";
import {
  failedBecausePeriodClosed,
  isPeriodClosedReason,
  PERIOD_CLOSED_MESSAGE,
  readLockReason,
} from "./evaluation-period-closed";

export const EVALUATION_ACTION_MESSAGES = {
  notFound: "Değerlendirme bulunamadı.",
  locked: "Bu değerlendirme artık değiştirilemez.",
  /** US 1.4.4 AC1: the period is closed or past its end time. */
  periodClosed: PERIOD_CLOSED_MESSAGE,
  invalid: "Cevabın geçerli değil. Lütfen kontrol et.",
  notSupportedYet: "Bu cevap türü henüz kaydedilemiyor.",
  saveFailed: "Cevabın kaydedilemedi. Lütfen tekrar dene.",
  missingRequired: "Göndermeden önce zorunlu soruların hepsini yanıtla.",
  submitFailed: "Form gönderilemedi. Lütfen tekrar dene.",
} as const;

export type SaveEvaluationAnswerInput = {
  assignmentId: string;
  questionId: string;
  answer: FormAnswer | undefined;
  /** Time spent on the question since the last save (US 3.1.8), whole ms. Default 0. */
  durationMs?: number;
};

/** Upper limit for the time sent with one save: 24 hours. */
export const MAX_SAVE_DURATION_MS = 86_400_000;

/** Arguments of deg360.submit_response, with the nulls it accepts. */
export type SubmitResponseArgs = {
  assignmentId: string;
  questionId: string;
  optionId: string | null;
  text: string | null;
  /** "Değerlendiremiyorum": option and text are null when this is true. */
  cannotEvaluate: boolean;
  durationMs: number;
};

type SubmitResponseRpcArgs = Database["deg360"]["Functions"]["submit_response"]["Args"];

/**
 * The only type override for submit_response. The generated types show
 * p_option_id and p_text as `string`, because Supabase CLI does not mark
 * function arguments as nullable. The SQL function takes null for both: an
 * option answer has no text, an open ended answer has no option, and a cleared
 * open ended answer has neither. So null is sent on purpose here.
 */
export function toSubmitResponseRpcArgs(args: SubmitResponseArgs): SubmitResponseRpcArgs {
  return {
    p_assignment_id: args.assignmentId,
    p_period_question_id: args.questionId,
    p_option_id: args.optionId,
    p_text: args.text,
    p_cannot_evaluate: args.cannotEvaluate,
    p_duration_ms: args.durationMs,
  } as unknown as SubmitResponseRpcArgs;
}

export type SaveEvaluationAnswerDeps = Pick<
  EvaluationReadDeps,
  "getCurrentUser" | "fetchAssignment" | "fetchPeriod" | "fetchQuestions" | "fetchOptions"
> & {
  /** deg360.submit_response: saves the answer (adds duration_ms to the stored one). */
  submitResponse: (args: SubmitResponseArgs) => Promise<void>;
  now: () => Date;
  logError: (error: unknown) => void;
};

const inputSchema = z.object({
  assignmentId: z.uuid(),
  questionId: z.uuid(),
  answer: z.unknown(),
  // Checked below with durationSchema, so a bad value is "invalid", not "not found".
  durationMs: z.unknown().optional(),
});

const durationSchema = z.number().int().min(0).max(MAX_SAVE_DURATION_MS).default(0);

/** Saves one answer. Expected problems come back as `ok: false` with a Turkish message. */
export async function saveEvaluationAnswer(
  input: unknown,
  deps: SaveEvaluationAnswerDeps,
): Promise<ActionResult> {
  // Set once the rater and assignment are known; used to explain a failed save.
  let target: { assignmentId: string; userId: string } | null = null;
  try {
    const signedIn = readSignedInUser(await deps.getCurrentUser());
    if (!signedIn.ok) return signedIn;

    const parsed = inputSchema.safeParse(input);
    if (!parsed.success) return { ok: false, message: EVALUATION_ACTION_MESSAGES.notFound };
    const { assignmentId, questionId, answer } = parsed.data;
    target = { assignmentId, userId: signedIn.userId };

    const duration = durationSchema.safeParse(parsed.data.durationMs);
    if (!duration.success) return { ok: false, message: EVALUATION_ACTION_MESSAGES.invalid };
    const durationMs = duration.data;

    const found = await findRaterAssignment(assignmentId, signedIn.userId, deps);
    if (!found) return { ok: false, message: EVALUATION_ACTION_MESSAGES.notFound };
    const lockReason = readLockReason(found, deps.now());
    if (lockReason !== null) {
      return {
        ok: false,
        message: isPeriodClosedReason(lockReason)
          ? EVALUATION_ACTION_MESSAGES.periodClosed
          : EVALUATION_ACTION_MESSAGES.locked,
      };
    }

    // The question must be in this period and asked in this relation (AC1).
    const questions = await loadRaterQuestions(found.assignment, deps);
    const question = questions.find((item) => item.id === questionId);
    if (!question) return { ok: false, message: EVALUATION_ACTION_MESSAGES.notFound };

    const checked = buildAnswerSchema(question).safeParse(answer);
    if (!checked.success) {
      return {
        ok: false,
        message: EVALUATION_ACTION_MESSAGES.invalid,
        fieldErrors: { [questionId]: checked.error.issues.map((issue) => issue.message) },
      };
    }

    let optionId: string | null = null;
    let text: string | null = null;
    // Sent as false on every other answer, so a rater who first picked
    // "Değerlendiremiyorum" and then answered clears the mark.
    let cannotEvaluate = false;
    const value = checked.data;

    if (value?.kind === "option") {
      optionId = value.optionId;
    } else if (value?.kind === "score") {
      // A scale score is saved as the option of that question with the same
      // score (Tech Lead, 2026-12-06: no p_score; scale questions get 1–5
      // option rows). The schema already refuses an option answer on a scale
      // question, so the form sends only { kind: "score" } here.
      const matches = question.options.filter((option) => option.score === value.value);
      if (matches.length !== 1) {
        // The option rows of this question are missing or duplicated.
        deps.logError(
          new Error(
            `Scale question ${questionId} has ${matches.length} option rows with score ${value.value}; expected 1.`,
          ),
        );
        return { ok: false, message: EVALUATION_ACTION_MESSAGES.notSupportedYet };
      }
      optionId = matches[0].id;
    } else if (value?.kind === "cannotEvaluate") {
      // "Değerlendiremiyorum" is a valid answer (AC3). The schema allows it
      // only on scored questions; option and text stay null.
      cannotEvaluate = true;
    } else {
      // Open ended. An empty or missing text clears the answer (both null).
      const textResult = checkAnswerText("open_ended", value?.text);
      if (!textResult.ok) {
        return {
          ok: false,
          message: EVALUATION_ACTION_MESSAGES.invalid,
          fieldErrors: { [questionId]: [textResult.message] },
        };
      }
      text = textResult.text;
    }

    await deps.submitResponse({
      assignmentId,
      questionId,
      optionId,
      text,
      cannotEvaluate,
      // Added to the stored duration by submit_response (AC4).
      durationMs,
    });
    return { ok: true, data: undefined };
  } catch (error) {
    // The period may have ended between our check and submit_response (US 1.4.4 AC1).
    if (target && (await failedBecausePeriodClosed(error, target.assignmentId, target.userId, deps))) {
      return { ok: false, message: EVALUATION_ACTION_MESSAGES.periodClosed };
    }
    deps.logError(error);
    return { ok: false, message: EVALUATION_ACTION_MESSAGES.saveFailed };
  }
}

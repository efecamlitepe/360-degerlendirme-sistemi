import { describe, expect, it, vi } from "vitest";

import { AUTH_MESSAGES } from "@/lib/auth/roles";

import {
  EVALUATION_ACTION_MESSAGES,
  saveEvaluationAnswer,
  toSubmitResponseRpcArgs,
  type SaveEvaluationAnswerDeps,
  type SubmitResponseArgs,
} from "./evaluation-answer-save";
import type {
  FormAssignmentRow,
  FormOptionRow,
  FormPeriodRow,
  FormQuestionRow,
} from "./evaluation-form-data";

const assignmentId = "00000000-0000-4000-8000-000000000001";
const periodId = "00000000-0000-4000-8000-000000000002";
const userId = "00000000-0000-4000-8000-000000000003";
const rateeId = "00000000-0000-4000-8000-000000000004";
const choiceId = "00000000-0000-4000-8000-000000000010";
const textId = "00000000-0000-4000-8000-000000000011";
const scaleId = "00000000-0000-4000-8000-000000000012";
const trueFalseId = "00000000-0000-4000-8000-000000000013";
const optionId = "00000000-0000-4000-8000-000000000101";
const otherOptionId = "00000000-0000-4000-8000-000000000102";
const scaleOption1Id = "00000000-0000-4000-8000-000000000103";
const scaleOptionId = "00000000-0000-4000-8000-000000000104";
const duplicateScaleOptionId = "00000000-0000-4000-8000-000000000105";
const scaleOption2Id = "00000000-0000-4000-8000-000000000106";
const scaleOption3Id = "00000000-0000-4000-8000-000000000107";
const scaleOption5Id = "00000000-0000-4000-8000-000000000108";
const now = new Date("2026-12-06T12:00:00.000Z");

const assignment: FormAssignmentRow = {
  id: assignmentId,
  rater_id: userId,
  ratee_id: rateeId,
  rater_type: "teammate",
  status: "pending",
  period_id: periodId,
  removed_at: null,
};

const period: FormPeriodRow = {
  title: "Sprint 12",
  status: "active",
  ends_at: "2026-12-20T15:00:00.000Z",
};

const questions: FormQuestionRow[] = [
  {
    id: choiceId,
    body: "Görevlerini zamanında tamamlar.",
    position: 1,
    question_type: "multiple_choice",
    rater_types: ["teammate"],
  },
  {
    id: textId,
    body: "Eklemek istediğin görüşler nelerdir?",
    position: 2,
    question_type: "open_ended",
    rater_types: ["teammate"],
  },
  {
    id: scaleId,
    body: "İletişimi açıktır.",
    position: 3,
    question_type: "scale",
    rater_types: ["teammate"],
  },
  {
    id: trueFalseId,
    body: "Toplantılara hazırlıklı katılır.",
    position: 4,
    question_type: "true_false",
    rater_types: ["teammate"],
  },
];

const options: FormOptionRow[] = [
  { id: optionId, period_question_id: choiceId, label: "Evet", position: 1, score: 5, next_question_id: null, ends_form: false },
  { id: otherOptionId, period_question_id: choiceId, label: "Bazen", position: 2, score: 3, next_question_id: null, ends_form: false },
  { id: scaleOption3Id, period_question_id: scaleId, label: "3", position: 1, score: 3, next_question_id: null, ends_form: false },
  { id: scaleOption1Id, period_question_id: scaleId, label: "1", position: 2, score: 1, next_question_id: null, ends_form: false },
  { id: scaleOption5Id, period_question_id: scaleId, label: "5", position: 3, score: 5, next_question_id: null, ends_form: false },
  { id: scaleOption2Id, period_question_id: scaleId, label: "2", position: 4, score: 2, next_question_id: null, ends_form: false },
  { id: scaleOptionId, period_question_id: scaleId, label: "4", position: 5, score: 4, next_question_id: null, ends_form: false },
];

function makeDeps(overrides: Partial<SaveEvaluationAnswerDeps> = {}): SaveEvaluationAnswerDeps {
  return {
    authorize: async () => ({ ok: true, userId }),
    fetchAssignment: async () => assignment,
    fetchPeriod: async () => period,
    fetchQuestions: async () => questions,
    fetchOptions: async () => options,
    submitResponse: async () => {},
    now: () => now,
    logError: () => {},
    ...overrides,
  };
}

const choiceInput = (answer: unknown) => ({ assignmentId, questionId: choiceId, answer });

describe("toSubmitResponseRpcArgs", () => {
  it("maps every RPC argument and preserves null option/text for cannotEvaluate", () => {
    const args: SubmitResponseArgs = {
      assignmentId,
      questionId: scaleId,
      optionId: null,
      text: null,
      cannotEvaluate: true,
      durationMs: 246,
    };

    expect(toSubmitResponseRpcArgs(args)).toEqual({
      p_assignment_id: assignmentId,
      p_period_question_id: scaleId,
      p_option_id: null,
      p_text: null,
      p_duration_ms: 246,
      p_cannot_evaluate: true,
    });
  });

  it("maps a normal answer with non-null option and text and cannotEvaluate false", () => {
    const args: SubmitResponseArgs = {
      assignmentId,
      questionId: textId,
      optionId,
      text: "Yanıt metni",
      cannotEvaluate: false,
      durationMs: 987,
    };

    expect(toSubmitResponseRpcArgs(args)).toEqual({
      p_assignment_id: assignmentId,
      p_period_question_id: textId,
      p_option_id: optionId,
      p_text: "Yanıt metni",
      p_duration_ms: 987,
      p_cannot_evaluate: false,
    });
  });
});

describe("saveEvaluationAnswer", () => {
  it("returns the shared signed-out message before reading the assignment", async () => {
    const fetchAssignment = vi.fn(async () => assignment);
    const result = await saveEvaluationAnswer(
      choiceInput({ kind: "option", optionId }),
      makeDeps({ authorize: async () => ({ ok: false, message: AUTH_MESSAGES.notSignedIn }), fetchAssignment }),
    );

    expect(result).toEqual({ ok: false, message: AUTH_MESSAGES.notSignedIn });
    expect(fetchAssignment).not.toHaveBeenCalled();
  });

  it("returns the shared no-role message before reading the assignment", async () => {
    const fetchAssignment = vi.fn(async () => assignment);
    const result = await saveEvaluationAnswer(
      choiceInput({ kind: "option", optionId }),
      makeDeps({ authorize: async () => ({ ok: false, message: AUTH_MESSAGES.noRole }), fetchAssignment }),
    );

    expect(result).toEqual({ ok: false, message: AUTH_MESSAGES.noRole });
    expect(fetchAssignment).not.toHaveBeenCalled();
  });

  it.each([
    { assignmentId: "not-a-uuid", questionId: choiceId },
    { assignmentId, questionId: "not-a-uuid" },
  ])("rejects malformed assignment or question ids without database reads", async (ids) => {
    const fetchAssignment = vi.fn(async () => assignment);
    const result = await saveEvaluationAnswer(
      { ...ids, answer: { kind: "option", optionId } },
      makeDeps({ fetchAssignment }),
    );

    expect(result).toEqual({ ok: false, message: EVALUATION_ACTION_MESSAGES.notFound });
    expect(fetchAssignment).not.toHaveBeenCalled();
  });

  it("uses one not-found result for another user's, missing, and removed assignments", async () => {
    const other = await saveEvaluationAnswer(
      choiceInput({ kind: "option", optionId }),
      makeDeps({ fetchAssignment: async () => ({ ...assignment, rater_id: rateeId }) }),
    );
    const missing = await saveEvaluationAnswer(
      choiceInput({ kind: "option", optionId }),
      makeDeps({ fetchAssignment: async () => null }),
    );
    const removed = await saveEvaluationAnswer(
      choiceInput({ kind: "option", optionId }),
      makeDeps({ fetchAssignment: async () => ({ ...assignment, removed_at: "2026-12-01T00:00:00Z" }) }),
    );

    expect(missing).toEqual({ ok: false, message: EVALUATION_ACTION_MESSAGES.notFound });
    expect(other).toEqual(missing);
    expect(removed).toEqual(missing);
  });

  it.each([
    { status: "completed" as const, periodStatus: "active" as const, endsAt: period.ends_at, message: EVALUATION_ACTION_MESSAGES.locked },
    { status: "not_completed" as const, periodStatus: "active" as const, endsAt: period.ends_at, message: EVALUATION_ACTION_MESSAGES.periodClosed },
    { status: "pending" as const, periodStatus: "closed" as const, endsAt: period.ends_at, message: EVALUATION_ACTION_MESSAGES.periodClosed },
    { status: "pending" as const, periodStatus: "active" as const, endsAt: "2026-12-06T11:59:59.999Z", message: EVALUATION_ACTION_MESSAGES.periodClosed },
  ])("locks answers for $status / $periodStatus", async ({ status, periodStatus, endsAt, message }) => {
    const submitResponse = vi.fn(async () => {});
    const result = await saveEvaluationAnswer(
      choiceInput({ kind: "option", optionId }),
      makeDeps({
        fetchAssignment: async () => ({ ...assignment, status }),
        fetchPeriod: async () => ({ ...period, status: periodStatus, ends_at: endsAt }),
        submitResponse,
      }),
    );

    expect(result).toEqual({ ok: false, message });
    expect(submitResponse).not.toHaveBeenCalled();
  });

  it("returns not-found for a question outside the period or relation", async () => {
    const outsidePeriod = await saveEvaluationAnswer(
      choiceInput({ kind: "option", optionId }),
      makeDeps({ fetchQuestions: async () => [] }),
    );
    const outsideRelation = await saveEvaluationAnswer(
      choiceInput({ kind: "option", optionId }),
      makeDeps({ fetchQuestions: async () => [{ ...questions[0]!, rater_types: ["mentor"] }] }),
    );

    expect(outsidePeriod).toEqual({ ok: false, message: EVALUATION_ACTION_MESSAGES.notFound });
    expect(outsideRelation).toEqual(outsidePeriod);
  });

  it("rejects an option that belongs to another question with field errors", async () => {
    const result = await saveEvaluationAnswer(
      choiceInput({ kind: "option", optionId: "00000000-0000-4000-8000-000000000103" }),
      makeDeps(),
    );

    expect(result).toEqual({
      ok: false,
      message: EVALUATION_ACTION_MESSAGES.invalid,
      fieldErrors: { [choiceId]: [expect.any(String)] },
    });
  });

  it("saves a valid option with null text and zero duration", async () => {
    const submitResponse = vi.fn(async () => {});
    const result = await saveEvaluationAnswer(
      choiceInput({ kind: "option", optionId }),
      makeDeps({ submitResponse }),
    );

    expect(result).toEqual({ ok: true, data: undefined });
    expect(submitResponse).toHaveBeenCalledWith({
      assignmentId,
      questionId: choiceId,
      optionId,
      text: null,
      cannotEvaluate: false,
      durationMs: 0,
    });
  });

  it.each([1234, 0, 86_400_000])("passes valid duration %s to submitResponse", async (durationMs) => {
    const submitResponse = vi.fn(async () => {});
    const result = await saveEvaluationAnswer(
      { ...choiceInput({ kind: "option", optionId }), durationMs },
      makeDeps({ submitResponse }),
    );

    expect(result).toEqual({ ok: true, data: undefined });
    expect(submitResponse).toHaveBeenCalledWith({
      assignmentId,
      questionId: choiceId,
      optionId,
      text: null,
      cannotEvaluate: false,
      durationMs,
    });
  });

  it.each([86_400_001, -1, 1.5, "100"])(
    "rejects invalid duration %s without calling submitResponse",
    async (durationMs) => {
      const submitResponse = vi.fn(async () => {});
      const result = await saveEvaluationAnswer(
        { ...choiceInput({ kind: "option", optionId }), durationMs },
        makeDeps({ submitResponse }),
      );

      expect(result).toEqual({ ok: false, message: EVALUATION_ACTION_MESSAGES.invalid });
      expect(submitResponse).not.toHaveBeenCalled();
    },
  );

  it.each([
    {
      questionId: scaleId,
      answer: { kind: "cannotEvaluate" },
      durationMs: 246,
      optionId: null,
      text: null,
      cannotEvaluate: true,
    },
    {
      questionId: textId,
      answer: { kind: "text", text: "Açık uçlu cevap" },
      durationMs: 357,
      optionId: null,
      text: "Açık uçlu cevap",
      cannotEvaluate: false,
    },
  ])("passes duration for $questionId answer type", async (input) => {
    const submitResponse = vi.fn(async () => {});
    const result = await saveEvaluationAnswer(
      {
        assignmentId,
        questionId: input.questionId,
        answer: input.answer,
        durationMs: input.durationMs,
      },
      makeDeps({ submitResponse }),
    );

    expect(result).toEqual({ ok: true, data: undefined });
    expect(submitResponse).toHaveBeenCalledWith({
      assignmentId,
      questionId: input.questionId,
      optionId: input.optionId,
      text: input.text,
      cannotEvaluate: input.cannotEvaluate,
      durationMs: input.durationMs,
    });
  });

  it("saves a scale score as the matching option id with null text", async () => {
    const submitResponse = vi.fn(async () => {});
    const result = await saveEvaluationAnswer(
      { assignmentId, questionId: scaleId, answer: { kind: "score", value: 4 } },
      makeDeps({ submitResponse }),
    );

    expect(result).toEqual({ ok: true, data: undefined });
    expect(submitResponse).toHaveBeenCalledWith({
      assignmentId,
      questionId: scaleId,
      optionId: scaleOptionId,
      text: null,
      cannotEvaluate: false,
      durationMs: 0,
    });
  });

  it("matches the requested score rather than the first option in position order", async () => {
    const submitResponse = vi.fn(async () => {});
    const result = await saveEvaluationAnswer(
      { assignmentId, questionId: scaleId, answer: { kind: "score", value: 2 } },
      makeDeps({ submitResponse }),
    );

    expect(result).toEqual({ ok: true, data: undefined });
    expect(submitResponse).toHaveBeenCalledWith({
      assignmentId,
      questionId: scaleId,
      optionId: scaleOption2Id,
      text: null,
      cannotEvaluate: false,
      durationMs: 0,
    });
  });

  it("logs and returns notSupportedYet when a scale score has no matching option", async () => {
    const submitResponse = vi.fn(async () => {});
    const logError = vi.fn();
    const result = await saveEvaluationAnswer(
      { assignmentId, questionId: scaleId, answer: { kind: "score", value: 4 } },
      makeDeps({
        fetchOptions: async () => options.filter((option) => option.period_question_id !== scaleId),
        submitResponse,
        logError,
      }),
    );

    expect(result).toEqual({ ok: false, message: EVALUATION_ACTION_MESSAGES.notSupportedYet });
    expect(submitResponse).not.toHaveBeenCalled();
    expect(logError).toHaveBeenCalledWith(expect.any(Error));
  });

  it("logs and returns notSupportedYet when a scale score has duplicate options", async () => {
    const submitResponse = vi.fn(async () => {});
    const logError = vi.fn();
    const result = await saveEvaluationAnswer(
      { assignmentId, questionId: scaleId, answer: { kind: "score", value: 4 } },
      makeDeps({
        fetchOptions: async () => [
          ...options,
          { id: duplicateScaleOptionId, period_question_id: scaleId, label: "Four", position: 2, score: 4, next_question_id: null, ends_form: false },
        ],
        submitResponse,
        logError,
      }),
    );

    expect(result).toEqual({ ok: false, message: EVALUATION_ACTION_MESSAGES.notSupportedYet });
    expect(submitResponse).not.toHaveBeenCalled();
    expect(logError).toHaveBeenCalledWith(expect.any(Error));
  });

  it("rejects an option answer for a scale question", async () => {
    const submitResponse = vi.fn(async () => {});
    const result = await saveEvaluationAnswer(
      { assignmentId, questionId: scaleId, answer: { kind: "option", optionId: scaleOptionId } },
      makeDeps({ submitResponse }),
    );

    expect(result).toMatchObject({
      ok: false,
      message: EVALUATION_ACTION_MESSAGES.invalid,
      fieldErrors: { [scaleId]: [expect.any(String)] },
    });
    expect(submitResponse).not.toHaveBeenCalled();
  });

  it("trims open-ended text and saves exactly 600 characters", async () => {
    const submitResponse = vi.fn(async () => {});
    const result = await saveEvaluationAnswer(
      { assignmentId, questionId: textId, answer: { kind: "text", text: `  ${"a".repeat(600)}  ` } },
      makeDeps({ submitResponse }),
    );

    expect(result).toEqual({ ok: true, data: undefined });
    expect(submitResponse).toHaveBeenCalledWith({
      assignmentId,
      questionId: textId,
      optionId: null,
      text: "a".repeat(600),
      cannotEvaluate: false,
      durationMs: 0,
    });
  });

  it("clears an open-ended answer when the text is blank", async () => {
    const submitResponse = vi.fn(async () => {});
    const result = await saveEvaluationAnswer(
      { assignmentId, questionId: textId, answer: { kind: "text", text: "   " } },
      makeDeps({ submitResponse }),
    );

    expect(result).toEqual({ ok: true, data: undefined });
    expect(submitResponse).toHaveBeenCalledWith({
      assignmentId,
      questionId: textId,
      optionId: null,
      text: null,
      cannotEvaluate: false,
      durationMs: 0,
    });
  });

  it("rejects 601 open-ended characters", async () => {
    const submitResponse = vi.fn(async () => {});
    const result = await saveEvaluationAnswer(
      { assignmentId, questionId: textId, answer: { kind: "text", text: "a".repeat(601) } },
      makeDeps({ submitResponse }),
    );

    expect(result).toMatchObject({
      ok: false,
      message: EVALUATION_ACTION_MESSAGES.invalid,
      fieldErrors: { [textId]: [expect.any(String)] },
    });
    expect(submitResponse).not.toHaveBeenCalled();
  });

  it("counts 600 emoji by code point when saving", async () => {
    const submitResponse = vi.fn(async () => {});
    const text = "😀".repeat(600);
    const result = await saveEvaluationAnswer(
      { assignmentId, questionId: textId, answer: { kind: "text", text } },
      makeDeps({ submitResponse }),
    );

    expect(result).toEqual({ ok: true, data: undefined });
    expect(submitResponse).toHaveBeenCalledWith({
      assignmentId,
      questionId: textId,
      optionId: null,
      text,
      cannotEvaluate: false,
      durationMs: 0,
    });
  });

  it.each([scaleId, choiceId, trueFalseId])(
    "saves cannotEvaluate with null option and text for scored question %s",
    async (questionId) => {
    const submitResponse = vi.fn(async () => {});
    const result = await saveEvaluationAnswer(
      { assignmentId, questionId, answer: { kind: "cannotEvaluate" } },
      makeDeps({ submitResponse }),
    );

    expect(result).toEqual({ ok: true, data: undefined });
    expect(submitResponse).toHaveBeenCalledWith({
      assignmentId,
      questionId,
      optionId: null,
      text: null,
      cannotEvaluate: true,
      durationMs: 0,
    });
    },
  );

  it("rejects cannotEvaluate on an open-ended question", async () => {
    const submitResponse = vi.fn(async () => {});
    const result = await saveEvaluationAnswer(
      { assignmentId, questionId: textId, answer: { kind: "cannotEvaluate" } },
      makeDeps({ submitResponse }),
    );

    expect(result).toMatchObject({
      ok: false,
      message: EVALUATION_ACTION_MESSAGES.invalid,
      fieldErrors: { [textId]: expect.arrayContaining([expect.any(String)]) },
    });
    expect(submitResponse).not.toHaveBeenCalled();
  });

  it("rejects an unanswered required question", async () => {
    const submitResponse = vi.fn(async () => {});
    const result = await saveEvaluationAnswer(
      choiceInput(undefined),
      makeDeps({ submitResponse }),
    );

    expect(result).toMatchObject({
      ok: false,
      message: EVALUATION_ACTION_MESSAGES.invalid,
      fieldErrors: { [choiceId]: [expect.any(String)] },
    });
    expect(submitResponse).not.toHaveBeenCalled();
  });

  it("logs submit_response failures and returns a generic save message", async () => {
    const logError = vi.fn();
    const result = await saveEvaluationAnswer(
      choiceInput({ kind: "option", optionId }),
      makeDeps({
        submitResponse: async () => { throw new Error("private database details"); },
        logError,
      }),
    );

    expect(result).toEqual({ ok: false, message: EVALUATION_ACTION_MESSAGES.saveFailed });
    expect(JSON.stringify(result)).not.toContain("private database details");
    expect(logError).toHaveBeenCalled();
  });
});

describe("saveEvaluationAnswer when the period ends (US 1.4.4 AC1)", () => {
  const dbError = (code: string, message: string) => Object.assign(new Error(message), { code });

  it("maps the submit_response P0001 'dönem kapandı' error to 'Dönem kapandı.'", async () => {
    const logError = vi.fn();
    const result = await saveEvaluationAnswer(
      choiceInput({ kind: "option", optionId }),
      makeDeps({
        submitResponse: async () => {
          throw dbError("P0001", "Form gönderildi ya da dönem kapandı; cevap değiştirilemez.");
        },
        logError,
      }),
    );

    expect(result).toEqual({ ok: false, message: EVALUATION_ACTION_MESSAGES.periodClosed });
    expect(EVALUATION_ACTION_MESSAGES.periodClosed).toBe("Dönem kapandı.");
    expect(logError).not.toHaveBeenCalled();
  });

  it.each([
    { name: "closed", reread: { ...period, status: "closed" as const } },
    { name: "past its end time", reread: { ...period, ends_at: "2026-12-06T11:00:00.000Z" } },
  ])("maps 42501 to 'Dönem kapandı.' when the period is now $name", async ({ reread }) => {
    const fetchPeriod = vi.fn().mockResolvedValueOnce(period).mockResolvedValue(reread);
    const result = await saveEvaluationAnswer(
      choiceInput({ kind: "option", optionId }),
      makeDeps({
        fetchPeriod,
        submitResponse: async () => { throw dbError("42501", "yanıt yazma izni yok"); },
      }),
    );

    expect(result).toEqual({ ok: false, message: EVALUATION_ACTION_MESSAGES.periodClosed });
    expect(fetchPeriod).toHaveBeenCalledTimes(2);
  });

  it("keeps the generic message for 42501 while the period is still open", async () => {
    const logError = vi.fn();
    const result = await saveEvaluationAnswer(
      choiceInput({ kind: "option", optionId }),
      makeDeps({
        submitResponse: async () => { throw dbError("42501", "yanıt yazma izni yok"); },
        logError,
      }),
    );

    expect(result).toEqual({ ok: false, message: EVALUATION_ACTION_MESSAGES.saveFailed });
    expect(JSON.stringify(result)).not.toContain("yanıt yazma izni yok");
    expect(logError).toHaveBeenCalled();
  });

  it("keeps the generic message when reading the period again fails", async () => {
    const fetchPeriod = vi
      .fn()
      .mockResolvedValueOnce(period)
      .mockRejectedValue(new Error("network"));
    const result = await saveEvaluationAnswer(
      choiceInput({ kind: "option", optionId }),
      makeDeps({
        fetchPeriod,
        submitResponse: async () => { throw dbError("42501", "yanıt yazma izni yok"); },
      }),
    );

    expect(result).toEqual({ ok: false, message: EVALUATION_ACTION_MESSAGES.saveFailed });
  });
});

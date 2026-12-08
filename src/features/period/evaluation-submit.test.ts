import { describe, expect, it, vi } from "vitest";

import { AUTH_MESSAGES } from "@/lib/auth/roles";

import { EVALUATION_ACTION_MESSAGES } from "./evaluation-answer-save";
import { submitEvaluation, type SubmitEvaluationDeps } from "./evaluation-submit";
import type {
  FormAssignmentRow,
  FormOptionRow,
  FormPeriodRow,
  FormQuestionRow,
  FormResponseRow,
} from "./evaluation-form-data";

const assignmentId = "00000000-0000-4000-8000-000000000001";
const periodId = "00000000-0000-4000-8000-000000000002";
const userId = "00000000-0000-4000-8000-000000000003";
const rateeId = "00000000-0000-4000-8000-000000000004";
const choiceId = "00000000-0000-4000-8000-000000000010";
const textId = "00000000-0000-4000-8000-000000000011";
const scaleId = "00000000-0000-4000-8000-000000000012";
const optionId = "00000000-0000-4000-8000-000000000101";
const scaleOptionId = "00000000-0000-4000-8000-000000000104";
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

const choiceQuestion: FormQuestionRow = {
  id: choiceId,
  body: "Görevlerini zamanında tamamlar.",
  position: 1,
  question_type: "multiple_choice",
  rater_types: ["teammate"],
};
const textQuestion: FormQuestionRow = {
  id: textId,
  body: "Eklemek istediğiniz görüşler nelerdir?",
  position: 2,
  question_type: "open_ended",
  rater_types: ["teammate"],
};
const scaleQuestion: FormQuestionRow = {
  id: scaleId,
  body: "İletişimi açıktır.",
  position: 3,
  question_type: "scale",
  rater_types: ["teammate"],
};
const options: FormOptionRow[] = [
  { id: optionId, period_question_id: choiceId, label: "Evet", position: 1, score: 5 },
  { id: scaleOptionId, period_question_id: scaleId, label: "4", position: 1, score: 4 },
];
const savedChoice: FormResponseRow = {
  period_question_id: choiceId,
  option_id: optionId,
  text_answer: null,
  cannot_evaluate: false,
};

function makeDeps(overrides: Partial<SubmitEvaluationDeps> = {}): SubmitEvaluationDeps {
  return {
    getCurrentUser: async () => ({ status: "ok", user: { id: userId, role: "katilimci" } }),
    fetchAssignment: async () => assignment,
    fetchPeriod: async () => period,
    fetchQuestions: async () => [choiceQuestion, textQuestion],
    fetchOptions: async () => options,
    fetchResponses: async () => [savedChoice],
    submitAssignment: async () => {},
    now: () => now,
    logError: () => {},
    ...overrides,
  };
}

describe("submitEvaluation", () => {
  it("returns the shared signed-out message without reading the assignment", async () => {
    const fetchAssignment = vi.fn(async () => assignment);
    const result = await submitEvaluation(
      { assignmentId },
      makeDeps({ getCurrentUser: async () => ({ status: "signed-out" }), fetchAssignment }),
    );

    expect(result).toEqual({ ok: false, message: AUTH_MESSAGES.notSignedIn });
    expect(fetchAssignment).not.toHaveBeenCalled();
  });

  it("returns the shared no-role message without reading the assignment", async () => {
    const fetchAssignment = vi.fn(async () => assignment);
    const result = await submitEvaluation(
      { assignmentId },
      makeDeps({ getCurrentUser: async () => ({ status: "no-role", id: userId }), fetchAssignment }),
    );

    expect(result).toEqual({ ok: false, message: AUTH_MESSAGES.noRole });
    expect(fetchAssignment).not.toHaveBeenCalled();
  });

  it("rejects a malformed assignment id without database reads", async () => {
    const fetchAssignment = vi.fn(async () => assignment);
    const result = await submitEvaluation(
      { assignmentId: "not-a-uuid" },
      makeDeps({ fetchAssignment }),
    );

    expect(result).toEqual({ ok: false, message: EVALUATION_ACTION_MESSAGES.notFound });
    expect(fetchAssignment).not.toHaveBeenCalled();
  });

  it("returns the same not-found result for someone else's, missing, and removed assignments", async () => {
    const someoneElses = await submitEvaluation(
      { assignmentId },
      makeDeps({ fetchAssignment: async () => ({ ...assignment, rater_id: rateeId }) }),
    );
    const missing = await submitEvaluation(
      { assignmentId },
      makeDeps({ fetchAssignment: async () => null }),
    );
    const removed = await submitEvaluation(
      { assignmentId },
      makeDeps({ fetchAssignment: async () => ({ ...assignment, removed_at: "2026-12-01T00:00:00Z" }) }),
    );

    expect(missing).toEqual({ ok: false, message: EVALUATION_ACTION_MESSAGES.notFound });
    expect(someoneElses).toEqual(missing);
    expect(removed).toEqual(missing);
  });

  it.each([
    { status: "completed" as const, periodStatus: "active" as const, endsAt: period.ends_at, message: EVALUATION_ACTION_MESSAGES.locked },
    { status: "not_completed" as const, periodStatus: "active" as const, endsAt: period.ends_at, message: EVALUATION_ACTION_MESSAGES.periodClosed },
    { status: "pending" as const, periodStatus: "closed" as const, endsAt: period.ends_at, message: EVALUATION_ACTION_MESSAGES.periodClosed },
    { status: "pending" as const, periodStatus: "active" as const, endsAt: "2026-12-06T11:59:59.999Z", message: EVALUATION_ACTION_MESSAGES.periodClosed },
  ])("does not submit a locked $status / $periodStatus assignment", async ({ status, periodStatus, endsAt, message }) => {
    const submitAssignment = vi.fn(async () => {});
    const result = await submitEvaluation(
      { assignmentId },
      makeDeps({
        fetchAssignment: async () => ({ ...assignment, status }),
        fetchPeriod: async () => ({ ...period, status: periodStatus, ends_at: endsAt }),
        submitAssignment,
      }),
    );

    expect(result).toEqual({ ok: false, message });
    expect(submitAssignment).not.toHaveBeenCalled();
  });

  it("submits when all required saved answers are present", async () => {
    const submitAssignment = vi.fn(async () => {});
    const result = await submitEvaluation(
      { assignmentId },
      makeDeps({ submitAssignment }),
    );

    expect(result).toEqual({ ok: true, data: undefined });
    expect(submitAssignment).toHaveBeenCalledWith(assignmentId);
  });

  it("returns missing required question ids and does not submit", async () => {
    const submitAssignment = vi.fn(async () => {});
    const result = await submitEvaluation(
      { assignmentId },
      makeDeps({ fetchResponses: async () => [], submitAssignment }),
    );

    expect(result).toEqual({
      ok: false,
      message: EVALUATION_ACTION_MESSAGES.missingRequired,
      fieldErrors: { [choiceId]: [expect.any(String)] },
    });
    expect(submitAssignment).not.toHaveBeenCalled();
  });

  it("allows an empty optional open-ended answer", async () => {
    const submitAssignment = vi.fn(async () => {});
    const result = await submitEvaluation(
      { assignmentId },
      makeDeps({
        fetchQuestions: async () => [textQuestion],
        fetchResponses: async () => [{ period_question_id: textId, option_id: null, text_answer: "", cannot_evaluate: false }],
        submitAssignment,
      }),
    );

    expect(result).toEqual({ ok: true, data: undefined });
    expect(submitAssignment).toHaveBeenCalledWith(assignmentId);
  });

  it("submits when a saved scale option restores its required score", async () => {
    const submitAssignment = vi.fn(async () => {});
    const result = await submitEvaluation(
      { assignmentId },
      makeDeps({
        fetchQuestions: async () => [scaleQuestion],
        fetchResponses: async () => [
          { period_question_id: scaleId, option_id: scaleOptionId, text_answer: null, cannot_evaluate: false },
        ],
        submitAssignment,
      }),
    );

    expect(result).toEqual({ ok: true, data: undefined });
    expect(submitAssignment).toHaveBeenCalledWith(assignmentId);
  });

  it("submits when a required question is saved as cannotEvaluate", async () => {
    const submitAssignment = vi.fn(async () => {});
    const result = await submitEvaluation(
      { assignmentId },
      makeDeps({
        fetchQuestions: async () => [choiceQuestion],
        fetchResponses: async () => [
          {
            period_question_id: choiceId,
            option_id: null,
            text_answer: null,
            cannot_evaluate: true,
          },
        ],
        submitAssignment,
      }),
    );

    expect(result).toEqual({ ok: true, data: undefined });
    expect(submitAssignment).toHaveBeenCalledWith(assignmentId);
  });

  it("checks saved responses instead of answers supplied by the caller", async () => {
    const submitAssignment = vi.fn(async () => {});
    const result = await submitEvaluation(
      {
        assignmentId,
        answers: { [choiceId]: { kind: "option", optionId } },
      },
      makeDeps({ fetchResponses: async () => [], submitAssignment }),
    );

    expect(result).toMatchObject({
      ok: false,
      message: EVALUATION_ACTION_MESSAGES.missingRequired,
      fieldErrors: { [choiceId]: [expect.any(String)] },
    });
    expect(submitAssignment).not.toHaveBeenCalled();
  });

  it("requires only questions for the assignment relation", async () => {
    const submitAssignment = vi.fn(async () => {});
    const result = await submitEvaluation(
      { assignmentId },
      makeDeps({
        fetchQuestions: async () => [
          choiceQuestion,
          { ...scaleQuestion, rater_types: ["mentor"] },
        ],
        fetchResponses: async () => [savedChoice],
        submitAssignment,
      }),
    );

    expect(result).toEqual({ ok: true, data: undefined });
    expect(submitAssignment).toHaveBeenCalledWith(assignmentId);
  });

  it("logs submit_assignment failures and returns a generic failure", async () => {
    const logError = vi.fn();
    const result = await submitEvaluation(
      { assignmentId },
      makeDeps({
        submitAssignment: async () => { throw new Error("private database details"); },
        logError,
      }),
    );

    expect(result).toEqual({ ok: false, message: EVALUATION_ACTION_MESSAGES.submitFailed });
    expect(JSON.stringify(result)).not.toContain("private database details");
    expect(logError).toHaveBeenCalled();
  });
});

describe("submitEvaluation when the period ends (US 1.4.4 AC1)", () => {
  const dbError = (code: string, message: string) => Object.assign(new Error(message), { code });

  it("maps the submit_assignment P0001 'Dönem kapandı.' error", async () => {
    const logError = vi.fn();
    const result = await submitEvaluation(
      { assignmentId },
      makeDeps({
        submitAssignment: async () => { throw dbError("P0001", "Dönem kapandı."); },
        logError,
      }),
    );

    expect(result).toEqual({ ok: false, message: EVALUATION_ACTION_MESSAGES.periodClosed });
    expect(logError).not.toHaveBeenCalled();
  });

  it("keeps the generic message for another P0001 error", async () => {
    const result = await submitEvaluation(
      { assignmentId },
      makeDeps({
        submitAssignment: async () => { throw dbError("P0001", "Bu form zaten gönderildi."); },
      }),
    );

    expect(result).toEqual({ ok: false, message: EVALUATION_ACTION_MESSAGES.submitFailed });
  });

  it("maps 42501 to 'Dönem kapandı.' when the period is closed on a second read", async () => {
    const fetchPeriod = vi
      .fn()
      .mockResolvedValueOnce(period)
      .mockResolvedValue({ ...period, status: "closed" as const });
    const result = await submitEvaluation(
      { assignmentId },
      makeDeps({
        fetchPeriod,
        submitAssignment: async () => { throw dbError("42501", "Bu formu gönderme izniniz yok."); },
      }),
    );

    expect(result).toEqual({ ok: false, message: EVALUATION_ACTION_MESSAGES.periodClosed });
  });

  it("keeps the generic message for 42501 while the period is still open", async () => {
    const result = await submitEvaluation(
      { assignmentId },
      makeDeps({
        submitAssignment: async () => { throw dbError("42501", "Bu formu gönderme izniniz yok."); },
      }),
    );

    expect(result).toEqual({ ok: false, message: EVALUATION_ACTION_MESSAGES.submitFailed });
  });
});

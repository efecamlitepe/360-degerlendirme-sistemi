import { describe, expect, it, vi } from "vitest";

import { ANSWER_TEXT_MESSAGES } from "@/lib/answer-rules";

import { RESPONSE_MESSAGES, submitResponse, type SubmitResponseDeps } from "./submit-response";

const ASSIGNMENT_ID = "5eed3000-0000-4000-8000-0000000000a1";
const QUESTION_ID = "5eed3000-0000-4000-8000-0000000000f1";
const OPTION_ID = "5eed3000-0000-4000-8000-0000000000b1";

function makeDeps(overrides: Partial<SubmitResponseDeps> = {}) {
  return {
    authorize: vi.fn(async () => ({ ok: true as const })),
    getQuestion: vi.fn<SubmitResponseDeps["getQuestion"]>(async () => ({
      questionType: "open_ended",
      optionIds: [],
    })),
    submit: vi.fn<SubmitResponseDeps["submit"]>(async () => undefined),
    logError: vi.fn(),
    ...overrides,
  } satisfies SubmitResponseDeps;
}

const openEnded = (text: string | null) => ({
  assignmentId: ASSIGNMENT_ID,
  periodQuestionId: QUESTION_ID,
  text,
  durationMs: 1200,
});

describe("submitResponse (AC5)", () => {
  it("saves an open ended answer of 600 characters", async () => {
    const deps = makeDeps();
    expect(await submitResponse(openEnded("a".repeat(600)), deps)).toEqual({
      ok: true,
      data: undefined,
    });
    expect(deps.submit).toHaveBeenCalledWith({
      p_assignment_id: ASSIGNMENT_ID,
      p_period_question_id: QUESTION_ID,
      p_option_id: null,
      p_text: "a".repeat(600),
      p_duration_ms: 1200,
    });
  });

  it("refuses an open ended answer of 601 characters without calling the database", async () => {
    const deps = makeDeps();
    expect(await submitResponse(openEnded("a".repeat(601)), deps)).toEqual({
      ok: false,
      message: ANSWER_TEXT_MESSAGES.tooLong,
      fieldErrors: { text: [ANSWER_TEXT_MESSAGES.tooLong] },
    });
    expect(deps.submit).not.toHaveBeenCalled();
  });

  it("refuses text on a scale question", async () => {
    const deps = makeDeps({ getQuestion: vi.fn(async () => ({ questionType: "scale" as const, optionIds: [OPTION_ID] })) });
    const result = await submitResponse(
      { assignmentId: ASSIGNMENT_ID, periodQuestionId: QUESTION_ID, optionId: OPTION_ID, text: "Yorum" },
      deps,
    );
    expect(result).toMatchObject({ ok: false, message: ANSWER_TEXT_MESSAGES.notAllowed });
    expect(deps.submit).not.toHaveBeenCalled();
  });

  it("saves a multiple choice answer with its option and no text", async () => {
    const deps = makeDeps({ getQuestion: vi.fn(async () => ({ questionType: "multiple_choice" as const, optionIds: [OPTION_ID] })) });
    await submitResponse(
      { assignmentId: ASSIGNMENT_ID, periodQuestionId: QUESTION_ID, optionId: OPTION_ID },
      deps,
    );
    expect(deps.submit).toHaveBeenCalledWith(
      expect.objectContaining({ p_option_id: OPTION_ID, p_text: null, p_duration_ms: 0 }),
    );
  });

  it("saves \"Değerlendiremiyorum\" as an unscored answer without an option", async () => {
    const deps = makeDeps({ getQuestion: vi.fn(async () => ({ questionType: "scale" as const, optionIds: [OPTION_ID] })) });
    await submitResponse({ assignmentId: ASSIGNMENT_ID, periodQuestionId: QUESTION_ID }, deps);
    expect(deps.submit).toHaveBeenCalledWith(expect.objectContaining({ p_option_id: null }));
  });

  it("refuses an option that belongs to another question", async () => {
    const deps = makeDeps({
      getQuestion: vi.fn(async () => ({ questionType: "scale" as const, optionIds: [OPTION_ID] })),
    });
    const other = "5eed3000-0000-4000-8000-0000000000b9";
    expect(
      await submitResponse(
        { assignmentId: ASSIGNMENT_ID, periodQuestionId: QUESTION_ID, optionId: other },
        deps,
      ),
    ).toEqual({ ok: false, message: RESPONSE_MESSAGES.optionNotInQuestion });
    expect(deps.submit).not.toHaveBeenCalled();
  });

  it("never sends an option for an open ended question", async () => {
    const deps = makeDeps();
    await submitResponse({ ...openEnded("Cevap"), optionId: OPTION_ID }, deps);
    expect(deps.submit).toHaveBeenCalledWith(expect.objectContaining({ p_option_id: null }));
  });

  it("stops when the session or role check fails", async () => {
    const deps = makeDeps({
      authorize: vi.fn(async () => ({ ok: false as const, message: "Oturum açman gerekiyor." })),
    });
    expect(await submitResponse(openEnded("x"), deps)).toEqual({
      ok: false,
      message: "Oturum açman gerekiyor.",
    });
    expect(deps.getQuestion).not.toHaveBeenCalled();
  });

  it("rejects malformed input", async () => {
    const deps = makeDeps();
    expect(await submitResponse({ assignmentId: "x", periodQuestionId: QUESTION_ID }, deps)).toEqual({
      ok: false,
      message: RESPONSE_MESSAGES.invalid,
    });
    expect(
      await submitResponse({ ...openEnded("x"), durationMs: -5 }, deps),
    ).toEqual({ ok: false, message: RESPONSE_MESSAGES.invalid });
  });

  it("reports a question the person cannot read", async () => {
    const deps = makeDeps({ getQuestion: vi.fn(async () => null) });
    expect(await submitResponse(openEnded("x"), deps)).toEqual({
      ok: false,
      message: RESPONSE_MESSAGES.questionNotFound,
    });
  });

  it("turns the database's permission error into a clear message", async () => {
    const deps = makeDeps({
      submit: vi.fn(async () => {
        throw Object.assign(new Error("yanıt yazma izni yok"), { code: "42501" });
      }),
    });
    expect(await submitResponse(openEnded("x"), deps)).toEqual({
      ok: false,
      message: RESPONSE_MESSAGES.forbidden,
    });
  });

  it("logs other errors and shows a generic message", async () => {
    const deps = makeDeps({
      submit: vi.fn(async () => {
        throw new Error("connection refused");
      }),
    });
    expect(await submitResponse(openEnded("x"), deps)).toEqual({
      ok: false,
      message: RESPONSE_MESSAGES.saveFailed,
    });
    expect(deps.logError).toHaveBeenCalled();
  });
});

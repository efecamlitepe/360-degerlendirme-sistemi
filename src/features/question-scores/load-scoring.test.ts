import { describe, expect, it, vi } from "vitest";

import { loadScoring, type LoadScoringDeps } from "./load-scoring";
import { SCORING_MESSAGES } from "./save-scoring";

const PERIOD_ID = "11111111-1111-4111-8111-111111111111";

const scale = (score: number) => ({ id: `s${score}`, label: String(score), position: score, score });

const QUESTION_ROWS = [
  {
    id: "q-mc",
    position: 2,
    body: "Geri bildirim verir mi?",
    question_type: "multiple_choice",
    question_options: [
      { id: "o2", label: "Bazen", position: 2, score: null },
      { id: "o1", label: "Her zaman", position: 1, score: 5 },
    ],
  },
  {
    id: "q-open",
    position: 3,
    body: "Eklemek istediklerin",
    question_type: "open_ended",
    question_options: [],
  },
  {
    id: "q-scale",
    position: 1,
    body: "Ekip içi iletişim",
    question_type: "scale",
    question_options: [scale(1), scale(2), scale(3), scale(4), scale(5)],
  },
];

function makeDeps(overrides: Partial<LoadScoringDeps> = {}) {
  return {
    getUserId: vi.fn(async () => "user-1"),
    canReadQuestions: vi.fn(async () => true),
    canEditScoring: vi.fn(async () => true),
    getPeriod: vi.fn<LoadScoringDeps["getPeriod"]>(async () => ({
      id: PERIOD_ID,
      title: "Sprint 3",
      status: "draft",
    })),
    listQuestions: vi.fn<LoadScoringDeps["listQuestions"]>(async () => QUESTION_ROWS),
    logError: vi.fn(),
    ...overrides,
  };
}

describe("loadScoring", () => {
  it("lists scored questions in order with option scores", async () => {
    const result = await loadScoring(PERIOD_ID, makeDeps());
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.period).toEqual({ id: PERIOD_ID, title: "Sprint 3" });
    expect(result.data.editable).toBe(true);
    expect(result.data.questions.map((question) => question.id)).toEqual(["q-scale", "q-mc"]);
    expect(result.data.questions[1]).toEqual({
      id: "q-mc",
      position: 2,
      body: "Geri bildirim verir mi?",
      questionType: "multiple_choice",
      options: [
        { optionId: "o1", label: "Her zaman", score: 5 },
        { optionId: "o2", label: "Bazen", score: null },
      ],
    });
  });

  it("leaves out open ended questions and counts them (AC3)", async () => {
    const result = await loadScoring(PERIOD_ID, makeDeps());
    expect(result.ok && result.data.openEndedCount).toBe(1);
  });

  it("reports questions with missing scores (AC2)", async () => {
    const result = await loadScoring(PERIOD_ID, makeDeps());
    expect(result.ok && result.data.missingQuestionIds).toEqual(["q-mc"]);
  });

  it.each(["active", "closed"])("is not editable in a %s period (AC5)", async (status) => {
    const deps = makeDeps({ getPeriod: vi.fn(async () => ({ id: PERIOD_ID, title: null, status })) });
    const result = await loadScoring(PERIOD_ID, deps);
    expect(result.ok && result.data.editable).toBe(false);
  });

  it("is not editable without edit permission", async () => {
    const result = await loadScoring(PERIOD_ID, makeDeps({ canEditScoring: vi.fn(async () => false) }));
    expect(result.ok && result.data.editable).toBe(false);
  });

  it("refuses without a session", async () => {
    const deps = makeDeps({ getUserId: vi.fn(async () => null) });
    expect(await loadScoring(PERIOD_ID, deps)).toEqual({ ok: false, message: SCORING_MESSAGES.notSignedIn });
    expect(deps.canReadQuestions).not.toHaveBeenCalled();
  });

  it("refuses without read permission", async () => {
    const deps = makeDeps({ canReadQuestions: vi.fn(async () => false) });
    expect(await loadScoring(PERIOD_ID, deps)).toEqual({ ok: false, message: SCORING_MESSAGES.forbidden });
    expect(deps.getPeriod).not.toHaveBeenCalled();
  });

  it("treats an invalid or unknown period as not found", async () => {
    expect(await loadScoring("abc", makeDeps())).toEqual({ ok: false, message: SCORING_MESSAGES.periodNotFound });
    const deps = makeDeps({ getPeriod: vi.fn(async () => null) });
    expect(await loadScoring(PERIOD_ID, deps)).toEqual({ ok: false, message: SCORING_MESSAGES.periodNotFound });
  });

  it("logs a row in an unexpected shape and shows a general message", async () => {
    const deps = makeDeps({ listQuestions: vi.fn(async () => [{ id: 1 }]) });
    expect(await loadScoring(PERIOD_ID, deps)).toEqual({ ok: false, message: SCORING_MESSAGES.loadFailed });
    expect(deps.logError).toHaveBeenCalled();
  });
});

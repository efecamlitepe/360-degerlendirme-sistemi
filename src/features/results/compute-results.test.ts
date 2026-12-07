import { describe, expect, it, vi } from "vitest";

import { computeResults, type ComputeResultsDeps } from "./compute-results";
import { RESULT_MESSAGES } from "./messages";

const PERIOD_ID = "5eed3000-0000-4000-8000-0000000000a1";

function makeDeps(overrides: Partial<ComputeResultsDeps> = {}) {
  return {
    getUserId: vi.fn(async () => "user-1"),
    canWriteResults: vi.fn(async () => true),
    getPeriod: vi.fn(async (): Promise<unknown> => ({ status: "closed", result_status: "pending" })),
    listScores: vi.fn(async (): Promise<unknown> => [
      {
        participant_id: "p1",
        rater_type: "teammate",
        rater_key: "k1",
        competency_id: "c1",
        period_question_id: "q1",
        score: "4",
        ratee_team_id: 7,
      },
    ]),
    listQuestionWeights: vi.fn(async (): Promise<unknown> => [{ id: "q1", weight: "2" }]),
    listScoreLevels: vi.fn(async (): Promise<unknown> => [
      { id: "lv", label: "Güçlü", min_score: "4", max_score: "5" },
    ]),
    listTypeWeights: vi.fn(async (): Promise<unknown> => [{ evaluation_type: "teammate", weight: "100" }]),
    listParticipantIds: vi.fn(async (): Promise<unknown> => [{ ratee_id: "p1" }, { ratee_id: "p2" }]),
    replaceResults: vi.fn(async () => {}),
    logAccessDenied: vi.fn(async () => {}),
    logError: vi.fn(),
    ...overrides,
  } satisfies ComputeResultsDeps;
}

describe("computeResults", () => {
  it("computes and saves the period's results", async () => {
    const replaceResults = vi.fn<ComputeResultsDeps["replaceResults"]>(async () => {});

    const result = await computeResults(PERIOD_ID, makeDeps({ replaceResults }));

    expect(result).toEqual({ ok: true, data: { participantCount: 2, scoredCount: 1 } });
    const [periodId, rows] = replaceResults.mock.calls[0];
    expect(periodId).toBe(PERIOD_ID);
    expect(rows.participantResults).toContainEqual(
      expect.objectContaining({ participant_id: "p1", rater_type: "teammate", avg_score: 4, level_id: "lv" }),
    );
    expect(rows.typeScores).toEqual([
      expect.objectContaining({ participant_id: "p1", evaluation_type: "teammate", score: 4 }),
      expect.objectContaining({ participant_id: "p1", evaluation_type: null, score: 4 }),
    ]);
    expect(rows.periodResult).toEqual({
      period_id: PERIOD_ID,
      total_score: 4,
      average_score: 4,
      scored_count: 1,
      unscored_count: 1,
    });
  });

  it("checks the session and permission before anything else", async () => {
    const signedOut = makeDeps({ getUserId: vi.fn(async () => null) });
    expect(await computeResults(PERIOD_ID, signedOut)).toEqual({ ok: false, message: RESULT_MESSAGES.notSignedIn });
    expect(signedOut.getPeriod).not.toHaveBeenCalled();

    const noPermission = makeDeps({ canWriteResults: vi.fn(async () => false) });
    expect(await computeResults(PERIOD_ID, noPermission)).toEqual({ ok: false, message: RESULT_MESSAGES.forbidden });
    expect(noPermission.getPeriod).not.toHaveBeenCalled();
  });

  it("rejects an id that is not a uuid and a period that does not exist", async () => {
    expect(await computeResults("x", makeDeps())).toEqual({ ok: false, message: RESULT_MESSAGES.periodNotFound });
    expect(await computeResults(PERIOD_ID, makeDeps({ getPeriod: vi.fn(async () => null) }))).toEqual({
      ok: false,
      message: RESULT_MESSAGES.periodNotFound,
    });
  });

  it.each(["draft", "active"])("does not compute while the period is %s", async (status) => {
    const deps = makeDeps({ getPeriod: vi.fn(async () => ({ status, result_status: "pending" })) });

    expect(await computeResults(PERIOD_ID, deps)).toEqual({ ok: false, message: RESULT_MESSAGES.periodNotClosed });
    expect(deps.replaceResults).not.toHaveBeenCalled();
  });

  it.each(["approved", "published"])("does not recompute %s results", async (resultStatus) => {
    const deps = makeDeps({ getPeriod: vi.fn(async () => ({ status: "closed", result_status: resultStatus })) });

    expect(await computeResults(PERIOD_ID, deps)).toEqual({ ok: false, message: RESULT_MESSAGES.resultsLocked });
    expect(deps.replaceResults).not.toHaveBeenCalled();
  });

  it("asks for type weights when the period has none", async () => {
    const deps = makeDeps({ listTypeWeights: vi.fn(async () => []) });

    expect(await computeResults(PERIOD_ID, deps)).toEqual({ ok: false, message: RESULT_MESSAGES.noTypeWeights });
    expect(deps.replaceResults).not.toHaveBeenCalled();
  });

  it("logs a database failure and shows a plain message", async () => {
    const error = new Error("insert failed");
    const deps = makeDeps({ replaceResults: vi.fn(async () => Promise.reject(error)) });

    expect(await computeResults(PERIOD_ID, deps)).toEqual({ ok: false, message: RESULT_MESSAGES.computeFailed });
    expect(deps.logError).toHaveBeenCalledWith(error);
  });
});

describe("computeResults access denial log (US 3.2.3 AC3)", () => {
  it("logs a request without permission, but not a signed-out or authorized one", async () => {
    const denied = makeDeps({ canWriteResults: vi.fn(async () => false) });
    await computeResults(PERIOD_ID, denied);
    expect(denied.logAccessDenied).toHaveBeenCalledExactlyOnceWith({
      resource: "compute_results",
      reason: "forbidden",
      periodId: PERIOD_ID,
    });

    const signedOut = makeDeps({ getUserId: vi.fn(async () => null) });
    await computeResults(PERIOD_ID, signedOut);
    expect(signedOut.logAccessDenied).not.toHaveBeenCalled();

    const allowed = makeDeps();
    await computeResults(PERIOD_ID, allowed);
    expect(allowed.logAccessDenied).not.toHaveBeenCalled();
  });

  it("returns the same denial when writing the log fails", async () => {
    const error = new Error("audit down");
    const deps = makeDeps({
      canWriteResults: vi.fn(async () => false),
      logAccessDenied: vi.fn(async () => Promise.reject(error)),
    });

    expect(await computeResults(PERIOD_ID, deps)).toEqual({ ok: false, message: RESULT_MESSAGES.forbidden });
    expect(deps.logError).toHaveBeenCalledWith(error);
  });
});

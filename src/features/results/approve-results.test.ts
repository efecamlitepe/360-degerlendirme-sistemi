import { describe, expect, it, type Mock, vi } from "vitest";

import { AUTH_MESSAGES } from "@/lib/auth/roles";

import { approveResults, type ApproveResultsDeps } from "./approve-results";
import { RESULT_MESSAGES } from "./messages";

const PERIOD_ID = "5eed3000-0000-4000-8000-0000000000a1";
const USER_ID = "user-1";

type Deps = Required<ApproveResultsDeps>;
type FakeDeps = { [K in keyof Deps]: Mock<Deps[K]> };

/** Yetkili kullanıcı ve kapanmış, onay bekleyen dönem. */
function fakeDeps(overrides: Partial<FakeDeps> = {}): FakeDeps {
  return {
    authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: true, userId: USER_ID })),
    hasComputedResults: vi.fn<Deps["hasComputedResults"]>(async () => true),
    approvePeriodResults: vi.fn<Deps["approvePeriodResults"]>(async (periodId) => ({ id: periodId })),
    logAccessDenied: vi.fn<Deps["logAccessDenied"]>(async () => {}),
    logError: vi.fn<Deps["logError"]>(),
    ...overrides,
  };
}

describe("approveResults", () => {
  it("approves a closed, pending period as the signed-in user (AC3)", async () => {
    const deps = fakeDeps();

    const result = await approveResults(PERIOD_ID, deps);

    expect(result).toEqual({ ok: true, data: { id: PERIOD_ID } });
    expect(deps.approvePeriodResults).toHaveBeenCalledWith(PERIOD_ID, USER_ID);
    expect(deps.logError).not.toHaveBeenCalled();
  });

  it.each([AUTH_MESSAGES.notSignedIn, AUTH_MESSAGES.noRole, AUTH_MESSAGES.forbidden])(
    "returns the authorization denial as-is (%s) and writes nothing",
    async (message) => {
      const deps = fakeDeps({ authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: false, message })) });

      expect(await approveResults(PERIOD_ID, deps)).toEqual({ ok: false, message });
      expect(deps.hasComputedResults).not.toHaveBeenCalled();
      expect(deps.approvePeriodResults).not.toHaveBeenCalled();
    },
  );

  it("checks permission before validating the id", async () => {
    const deps = fakeDeps({
      authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: false, message: AUTH_MESSAGES.forbidden })),
    });

    expect(await approveResults("not-a-uuid", deps)).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
  });

  it.each([["not-a-uuid"], [""], [42], [null], [undefined]])(
    "answers 'not found' for an id that is not a uuid: %s",
    async (periodId) => {
      const deps = fakeDeps();

      expect(await approveResults(periodId, deps)).toEqual({ ok: false, message: RESULT_MESSAGES.periodNotFound });
      expect(deps.approvePeriodResults).not.toHaveBeenCalled();
    },
  );

  it("refuses a period whose results were never computed, before writing", async () => {
    const deps = fakeDeps({ hasComputedResults: vi.fn<Deps["hasComputedResults"]>(async () => false) });

    expect(await approveResults(PERIOD_ID, deps)).toEqual({
      ok: false,
      message: RESULT_MESSAGES.resultsNotComputed,
    });
    expect(deps.hasComputedResults).toHaveBeenCalledWith(PERIOD_ID);
    expect(deps.approvePeriodResults).not.toHaveBeenCalled();
  });

  it("does not check results for an invalid id", async () => {
    const deps = fakeDeps();

    await approveResults("not-a-uuid", deps);

    expect(deps.hasComputedResults).not.toHaveBeenCalled();
  });

  it("refuses when no row changed: not closed, already approved, or not visible (AC1)", async () => {
    const deps = fakeDeps({ approvePeriodResults: vi.fn<Deps["approvePeriodResults"]>(async () => null) });

    expect(await approveResults(PERIOD_ID, deps)).toEqual({
      ok: false,
      message: RESULT_MESSAGES.approveNotAllowed,
    });
    expect(deps.logError).not.toHaveBeenCalled();
  });

  it("logs an unexpected error and shows a plain message", async () => {
    const error = new Error("db down");
    const deps = fakeDeps({ approvePeriodResults: vi.fn<Deps["approvePeriodResults"]>(async () => Promise.reject(error)) });

    expect(await approveResults(PERIOD_ID, deps)).toEqual({ ok: false, message: RESULT_MESSAGES.unexpected });
    expect(deps.logError).toHaveBeenCalledWith(error);
  });

  it("treats a throwing authorize as unexpected", async () => {
    const error = new Error("auth down");
    const deps = fakeDeps({ authorize: vi.fn<Deps["authorize"]>(async () => Promise.reject(error)) });

    expect(await approveResults(PERIOD_ID, deps)).toEqual({ ok: false, message: RESULT_MESSAGES.unexpected });
    expect(deps.logError).toHaveBeenCalledWith(error);
    expect(deps.approvePeriodResults).not.toHaveBeenCalled();
  });
});

describe("approveResults access denial log (US 3.2.3 AC3)", () => {
  it("logs a denied request with its reason and period, but not an authorized one", async () => {
    const denied = fakeDeps({
      authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: false, message: AUTH_MESSAGES.forbidden })),
    });
    await approveResults(PERIOD_ID, denied);
    expect(denied.logAccessDenied).toHaveBeenCalledExactlyOnceWith({
      resource: "approve_results",
      reason: "forbidden",
      periodId: PERIOD_ID,
    });

    const allowed = fakeDeps();
    await approveResults(PERIOD_ID, allowed);
    expect(allowed.logAccessDenied).not.toHaveBeenCalled();
  });

  it("does not log a signed-out request (the log needs a signed-in user)", async () => {
    const deps = fakeDeps({
      authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: false, message: AUTH_MESSAGES.notSignedIn })),
    });

    expect(await approveResults(PERIOD_ID, deps)).toEqual({ ok: false, message: AUTH_MESSAGES.notSignedIn });
    expect(deps.logAccessDenied).not.toHaveBeenCalled();
  });

  it("returns the same denial when writing the log fails, and logs the error", async () => {
    const error = new Error("audit down");
    const deps = fakeDeps({
      authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: false, message: AUTH_MESSAGES.noRole })),
      logAccessDenied: vi.fn<Deps["logAccessDenied"]>(async () => Promise.reject(error)),
    });

    expect(await approveResults(PERIOD_ID, deps)).toEqual({ ok: false, message: AUTH_MESSAGES.noRole });
    expect(deps.logAccessDenied).toHaveBeenCalledWith({ resource: "approve_results", reason: "no_role", periodId: PERIOD_ID });
    expect(deps.logError).toHaveBeenCalledWith(error);
  });
});

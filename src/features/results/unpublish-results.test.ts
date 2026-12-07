import { describe, expect, it, type Mock, vi } from "vitest";

import { AUTH_MESSAGES } from "@/lib/auth/roles";

import { RESULT_MESSAGES } from "./messages";
import { unpublishResults, type UnpublishResultsDeps } from "./unpublish-results";

const PERIOD_ID = "5eed3000-0000-4000-8000-0000000000a1";

type Deps = Required<UnpublishResultsDeps>;
type FakeDeps = { [K in keyof Deps]: Mock<Deps[K]> };

/** Yetkili kullanıcı ve kapanmış, yayımlanmış dönem. */
function fakeDeps(overrides: Partial<FakeDeps> = {}): FakeDeps {
  return {
    authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: true, userId: "user-1" })),
    unpublishPeriodResults: vi.fn<Deps["unpublishPeriodResults"]>(async (periodId) => ({ id: periodId })),
    logAccessDenied: vi.fn<Deps["logAccessDenied"]>(async () => {}),
    logError: vi.fn<Deps["logError"]>(),
    ...overrides,
  };
}

describe("unpublishResults", () => {
  it("unpublishes a published period (AC1, AC4)", async () => {
    const deps = fakeDeps();

    expect(await unpublishResults(PERIOD_ID, deps)).toEqual({ ok: true, data: { id: PERIOD_ID } });
    expect(deps.unpublishPeriodResults).toHaveBeenCalledWith(PERIOD_ID);
    expect(deps.logError).not.toHaveBeenCalled();
  });

  it.each([AUTH_MESSAGES.notSignedIn, AUTH_MESSAGES.noRole, AUTH_MESSAGES.forbidden])(
    "returns the authorization denial as-is (%s) and writes nothing",
    async (message) => {
      const deps = fakeDeps({ authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: false, message })) });

      expect(await unpublishResults(PERIOD_ID, deps)).toEqual({ ok: false, message });
      expect(deps.unpublishPeriodResults).not.toHaveBeenCalled();
    },
  );

  it("checks permission before validating the id", async () => {
    const deps = fakeDeps({
      authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: false, message: AUTH_MESSAGES.forbidden })),
    });

    expect(await unpublishResults("not-a-uuid", deps)).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
  });

  it.each([["not-a-uuid"], [""], [42], [null], [undefined]])(
    "answers 'not found' for an id that is not a uuid: %s",
    async (periodId) => {
      const deps = fakeDeps();

      expect(await unpublishResults(periodId, deps)).toEqual({ ok: false, message: RESULT_MESSAGES.periodNotFound });
      expect(deps.unpublishPeriodResults).not.toHaveBeenCalled();
    },
  );

  it("refuses when no row changed: not published, already unpublished, or not visible (AC1)", async () => {
    const deps = fakeDeps({ unpublishPeriodResults: vi.fn<Deps["unpublishPeriodResults"]>(async () => null) });

    expect(await unpublishResults(PERIOD_ID, deps)).toEqual({
      ok: false,
      message: RESULT_MESSAGES.unpublishNotAllowed,
    });
  });

  it("logs an unexpected error and shows a plain message", async () => {
    const error = new Error("db down");
    const deps = fakeDeps({
      unpublishPeriodResults: vi.fn<Deps["unpublishPeriodResults"]>(async () => Promise.reject(error)),
    });

    expect(await unpublishResults(PERIOD_ID, deps)).toEqual({ ok: false, message: RESULT_MESSAGES.unexpected });
    expect(deps.logError).toHaveBeenCalledWith(error);
  });
});

describe("unpublishResults access denial log (US 3.2.3 AC3)", () => {
  it("logs a denied request with its reason and period, but not an authorized one", async () => {
    const denied = fakeDeps({
      authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: false, message: AUTH_MESSAGES.forbidden })),
    });
    await unpublishResults(PERIOD_ID, denied);
    expect(denied.logAccessDenied).toHaveBeenCalledExactlyOnceWith({
      resource: "unpublish_results",
      reason: "forbidden",
      periodId: PERIOD_ID,
    });

    const allowed = fakeDeps();
    await unpublishResults(PERIOD_ID, allowed);
    expect(allowed.logAccessDenied).not.toHaveBeenCalled();
  });

  it("does not log a signed-out request (the log needs a signed-in user)", async () => {
    const deps = fakeDeps({
      authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: false, message: AUTH_MESSAGES.notSignedIn })),
    });

    expect(await unpublishResults(PERIOD_ID, deps)).toEqual({ ok: false, message: AUTH_MESSAGES.notSignedIn });
    expect(deps.logAccessDenied).not.toHaveBeenCalled();
  });

  it("returns the same denial when writing the log fails, and logs the error", async () => {
    const error = new Error("audit down");
    const deps = fakeDeps({
      authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: false, message: AUTH_MESSAGES.noRole })),
      logAccessDenied: vi.fn<Deps["logAccessDenied"]>(async () => Promise.reject(error)),
    });

    expect(await unpublishResults(PERIOD_ID, deps)).toEqual({ ok: false, message: AUTH_MESSAGES.noRole });
    expect(deps.logAccessDenied).toHaveBeenCalledWith({ resource: "unpublish_results", reason: "no_role", periodId: PERIOD_ID });
    expect(deps.logError).toHaveBeenCalledWith(error);
  });
});

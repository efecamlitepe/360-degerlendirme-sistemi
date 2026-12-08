import { describe, expect, it, vi } from "vitest";

import { AUTH_MESSAGES } from "@/lib/auth/roles";

import {
  type AccessDeniedEntry,
  denialReasonFromAuthMessage,
  periodIdForLog,
  recordAccessDenied,
  recordAuthDenial,
} from "./access-denied";

const PERIOD_ID = "5eed3000-0000-4000-8000-0000000000a1";
const ENTRY: AccessDeniedEntry = { resource: "results_page", reason: "forbidden", periodId: PERIOD_ID };

describe("periodIdForLog", () => {
  it("keeps a valid uuid and drops anything else from the address", () => {
    expect(periodIdForLog(PERIOD_ID)).toBe(PERIOD_ID);
    for (const value of ["not-a-uuid", "", "<script>", 42, null, undefined, { id: PERIOD_ID }]) {
      expect(periodIdForLog(value)).toBeNull();
    }
  });
});

describe("denialReasonFromAuthMessage", () => {
  it("maps lib/auth denials; a signed-out request cannot be logged", () => {
    expect(denialReasonFromAuthMessage(AUTH_MESSAGES.notSignedIn)).toBeNull();
    expect(denialReasonFromAuthMessage(AUTH_MESSAGES.noRole)).toBe("no_role");
    expect(denialReasonFromAuthMessage(AUTH_MESSAGES.forbidden)).toBe("forbidden");
  });

  it("treats an unknown denial message as forbidden so it is still logged", () => {
    expect(denialReasonFromAuthMessage("başka bir red")).toBe("forbidden");
  });
});

describe("recordAccessDenied", () => {
  it("writes the entry", async () => {
    const logAccessDenied = vi.fn(async () => {});
    await recordAccessDenied({ logAccessDenied }, ENTRY);
    expect(logAccessDenied).toHaveBeenCalledExactlyOnceWith(ENTRY);
  });

  it("requires a logger: deps without logAccessDenied do not type-check", () => {
    // Never called; the check is done by typecheck.
    const withoutLogger = () =>
      // @ts-expect-error logAccessDenied is required so a real connection cannot forget it
      recordAccessDenied({}, ENTRY);
    expect(typeof withoutLogger).toBe("function");
  });

  it("never throws: a failed write goes to the server log", async () => {
    const error = new Error("audit down");
    const logError = vi.fn();
    await expect(
      recordAccessDenied({ logAccessDenied: async () => Promise.reject(error), logError }, ENTRY),
    ).resolves.toBeUndefined();
    expect(logError).toHaveBeenCalledWith(error);
  });
});

describe("recordAuthDenial", () => {
  it("logs forbidden and no-role denials with a safe period id", async () => {
    const logAccessDenied = vi.fn(async () => {});

    await recordAuthDenial({ logAccessDenied }, AUTH_MESSAGES.forbidden, "publish_results", PERIOD_ID);
    await recordAuthDenial({ logAccessDenied }, AUTH_MESSAGES.noRole, "approve_results", "../x");

    expect(logAccessDenied.mock.calls).toEqual([
      [{ resource: "publish_results", reason: "forbidden", periodId: PERIOD_ID }],
      [{ resource: "approve_results", reason: "no_role", periodId: null }],
    ]);
  });

  it("does not log a signed-out request", async () => {
    const logAccessDenied = vi.fn(async () => {});
    await recordAuthDenial({ logAccessDenied }, AUTH_MESSAGES.notSignedIn, "publish_results", PERIOD_ID);
    expect(logAccessDenied).not.toHaveBeenCalled();
  });
});

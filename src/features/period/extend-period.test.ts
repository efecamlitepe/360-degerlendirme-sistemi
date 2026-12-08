import { describe, expect, it, vi, type Mock } from "vitest";

import { AUTH_MESSAGES } from "@/lib/auth/roles";

import {
  createExtendPeriodSchema,
  exceedsMaxLimitMessage,
  extendedOutcomeMessage,
  EXTEND_PERIOD_MESSAGES,
  extendPeriod,
  maxPeriodExtensionDate,
  type ExtendPeriodDeps,
  type PeriodForExtension,
} from "./extend-period";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const PERIOD_ID = "00000000-0000-4000-8000-000000000101";
const SEED_PERIOD_ID = "11111111-1111-1111-1111-111111111111";
const RATER_A = "00000000-0000-4000-8000-000000000201";
const RATER_B = "00000000-0000-4000-8000-000000000202";

// Friday 11.12.2026 18:00 Turkey time (15:00 UTC).
// +2 business days (skipping Sat 12.12 & Sun 13.12) = Tuesday 15.12.2026 18:00 Turkey time (15:00 UTC).
const FRIDAY_18_ISO = "2026-12-11T15:00:00.000Z";
const MONDAY_18_ISO = "2026-12-14T15:00:00.000Z";
const TUESDAY_18_LOCAL = "2026-12-15T18:00";
const TUESDAY_18_ISO = "2026-12-15T15:00:00.000Z";
// "Now" in the tests: Wednesday 09.12.2026 12:00 Turkey time, before every period end above.
const NOW_ISO = "2026-12-09T09:00:00.000Z";

type Deps = Required<ExtendPeriodDeps>;
type FakeDeps = { [K in keyof Deps]: Mock<Deps[K]> };

function makePeriod(
  overrides: Partial<PeriodForExtension> = {},
): PeriodForExtension {
  return {
    id: PERIOD_ID,
    status: "active",
    endsAt: FRIDAY_18_ISO,
    originalEndsAt: FRIDAY_18_ISO,
    ...overrides,
  };
}

function fakeDeps(overrides: Partial<FakeDeps> = {}): FakeDeps {
  return {
    authorize: vi.fn<Deps["authorize"]>(async () => ({
      ok: true,
      userId: USER_ID,
    })),
    getPeriod: vi.fn<Deps["getPeriod"]>(async () => makePeriod()),
    updateActivePeriodEnd: vi.fn<Deps["updateActivePeriodEnd"]>(async (id) => ({
      id,
    })),
    logExtensionAudit: vi.fn<Deps["logExtensionAudit"]>(async () => undefined),
    listIncompleteRaterIds: vi.fn<Deps["listIncompleteRaterIds"]>(async () => [
      RATER_A,
      RATER_B,
      RATER_A,
    ]),
    insertPeriodExtendedNotifications: vi.fn<
      Deps["insertPeriodExtendedNotifications"]
    >(async () => undefined),
    now: vi.fn<Deps["now"]>(() => new Date(NOW_ISO)),
    logError: vi.fn<Deps["logError"]>(),
    ...overrides,
  };
}

function denied(message: string) {
  return vi.fn<Deps["authorize"]>(async () => ({ ok: false, message }));
}

describe("createExtendPeriodSchema", () => {
  const bounds = {
    currentEndsAt: new Date(FRIDAY_18_ISO),
    originalEndsAt: new Date(FRIDAY_18_ISO),
    now: () => new Date(NOW_ISO),
  };
  const schema = createExtendPeriodSchema(bounds);

  it("rejects an empty value with the required message (nothing is picked by default)", () => {
    const empty = schema.safeParse({ endsAt: "" });
    expect(empty.success).toBe(false);
    if (!empty.success) {
      expect(empty.error.issues[0]?.message).toBe(EXTEND_PERIOD_MESSAGES.endsAtRequired);
    }
  });

  it("rejects a new end that is after the current end but not after now", () => {
    // The period is active but already past its end (Friday 18:00); now is Monday 12:00.
    const lateSchema = createExtendPeriodSchema({
      ...bounds,
      now: () => new Date("2026-12-14T09:00:00.000Z"),
    });

    const beforeNow = lateSchema.safeParse({ endsAt: "2026-12-14T11:00" });
    const exactlyNow = lateSchema.safeParse({ endsAt: "2026-12-14T12:00" });
    const afterNow = lateSchema.safeParse({ endsAt: "2026-12-14T12:01" });

    expect(beforeNow.success).toBe(false);
    if (!beforeNow.success) {
      expect(beforeNow.error.issues[0]?.message).toBe(EXTEND_PERIOD_MESSAGES.mustBeAfterNow);
    }
    expect(exactlyNow.success).toBe(false);
    expect(afterNow.success).toBe(true);
  });

  it("reads now when the value is checked, not when the schema is built", () => {
    let current = new Date(NOW_ISO);
    const liveSchema = createExtendPeriodSchema({ ...bounds, now: () => current });

    expect(liveSchema.safeParse({ endsAt: "2026-12-14T12:00" }).success).toBe(true);
    current = new Date("2026-12-14T10:00:00.000Z");
    expect(liveSchema.safeParse({ endsAt: "2026-12-14T12:00" }).success).toBe(false);
  });

  it("rejects empty or malformed endsAt", () => {
    expect(schema.safeParse({ endsAt: "" }).success).toBe(false);
    expect(schema.safeParse({ endsAt: "2026-02-30T18:00" }).success).toBe(false);
  });

  it("rejects endsAt equal to or earlier than currentEndsAt (AC1)", () => {
    const equal = schema.safeParse({ endsAt: "2026-12-11T18:00" });
    const earlier = schema.safeParse({ endsAt: "2026-12-11T17:59" });
    expect(equal.success).toBe(false);
    expect(earlier.success).toBe(false);
    if (!equal.success) {
      expect(equal.error.issues[0]?.message).toBe(
        EXTEND_PERIOD_MESSAGES.mustBeAfterCurrent,
      );
    }
  });

  it("accepts endsAt exactly equal to originalEndsAt + 2 business days (AC2 boundary)", () => {
    const exactMax = schema.safeParse({ endsAt: TUESDAY_18_LOCAL });
    expect(exactMax.success).toBe(true);
  });

  it("rejects endsAt 1 minute past originalEndsAt + 2 business days (AC2 boundary + 1 min)", () => {
    const overByOneMin = schema.safeParse({ endsAt: "2026-12-15T18:01" });
    expect(overByOneMin.success).toBe(false);
    if (!overByOneMin.success) {
      expect(overByOneMin.error.issues[0]?.message).toBe(
        exceedsMaxLimitMessage(maxPeriodExtensionDate(bounds.originalEndsAt)),
      );
    }
  });
});

describe("extendPeriod", () => {
  it.each([
    AUTH_MESSAGES.notSignedIn,
    AUTH_MESSAGES.noRole,
    AUTH_MESSAGES.forbidden,
  ])(
    "returns authorization denial (%s) before validating id or touching database",
    async (message) => {
      const deps = fakeDeps({ authorize: denied(message) });

      const result = await extendPeriod(
        "not-a-uuid",
        { endsAt: TUESDAY_18_LOCAL },
        deps,
      );

      expect(result).toEqual({ ok: false, message });
      expect(deps.getPeriod).not.toHaveBeenCalled();
      expect(deps.updateActivePeriodEnd).not.toHaveBeenCalled();
      expect(deps.logError).not.toHaveBeenCalled();
    },
  );

  it.each([["not-a-uuid"], [""], [42], [null]])(
    "returns notFound for non-guid periodId (%s) without querying database",
    async (badId) => {
      const deps = fakeDeps();

      const result = await extendPeriod(
        badId,
        { endsAt: TUESDAY_18_LOCAL },
        deps,
      );

      expect(result).toEqual({
        ok: false,
        message: EXTEND_PERIOD_MESSAGES.notFound,
      });
      expect(deps.getPeriod).not.toHaveBeenCalled();
    },
  );

  it.each([
    [{ endsAt: "" }, EXTEND_PERIOD_MESSAGES.endsAtRequired],
    [{ endsAt: "   " }, EXTEND_PERIOD_MESSAGES.endsAtRequired],
    [{ endsAt: "invalid-date" }, EXTEND_PERIOD_MESSAGES.endsAtInvalid],
    [{ endsAt: "2026-02-30T12:00" }, EXTEND_PERIOD_MESSAGES.endsAtInvalid],
  ])(
    "rejects invalid form input (%j) before querying database",
    async (badInput, expectedMessage) => {
      const deps = fakeDeps();

      const result = await extendPeriod(PERIOD_ID, badInput, deps);

      expect(result).toMatchObject({
        ok: false,
        message: expectedMessage,
        fieldErrors: { endsAt: [expectedMessage] },
      });
      expect(deps.getPeriod).not.toHaveBeenCalled();
      expect(deps.updateActivePeriodEnd).not.toHaveBeenCalled();
    },
  );

  it("returns notFound when the period does not exist", async () => {
    const deps = fakeDeps({
      getPeriod: vi.fn<Deps["getPeriod"]>(async () => null),
    });

    const result = await extendPeriod(
      PERIOD_ID,
      { endsAt: TUESDAY_18_LOCAL },
      deps,
    );

    expect(result).toEqual({
      ok: false,
      message: EXTEND_PERIOD_MESSAGES.notFound,
    });
    expect(deps.updateActivePeriodEnd).not.toHaveBeenCalled();
  });

  it.each(["draft", "closed"] as const)(
    "refuses to extend a %s period",
    async (status) => {
      const deps = fakeDeps({
        getPeriod: vi.fn<Deps["getPeriod"]>(async () => makePeriod({ status })),
      });

      const result = await extendPeriod(
        PERIOD_ID,
        { endsAt: TUESDAY_18_LOCAL },
        deps,
      );

      expect(result).toEqual({
        ok: false,
        message: EXTEND_PERIOD_MESSAGES.notActive,
      });
      expect(deps.updateActivePeriodEnd).not.toHaveBeenCalled();
    },
  );

  it("refuses when new end date is not strictly after current ends_at (AC1)", async () => {
    const deps = fakeDeps();

    const equalResult = await extendPeriod(
      PERIOD_ID,
      { endsAt: "2026-12-11T18:00" },
      deps,
    );
    const earlierResult = await extendPeriod(
      PERIOD_ID,
      { endsAt: "2026-12-11T17:59" },
      deps,
    );

    expect(equalResult).toEqual({
      ok: false,
      message: EXTEND_PERIOD_MESSAGES.mustBeAfterCurrent,
      fieldErrors: { endsAt: [EXTEND_PERIOD_MESSAGES.mustBeAfterCurrent] },
    });
    expect(earlierResult).toEqual({
      ok: false,
      message: EXTEND_PERIOD_MESSAGES.mustBeAfterCurrent,
      fieldErrors: { endsAt: [EXTEND_PERIOD_MESSAGES.mustBeAfterCurrent] },
    });
    expect(deps.updateActivePeriodEnd).not.toHaveBeenCalled();
  });

  it("enforces cumulative 2-business-day limit from original_ends_at on a second extension (AC1, AC2)", async () => {
    // Already extended once from Friday 18:00 to Monday 18:00; original_ends_at is still Friday 18:00.
    const deps = fakeDeps({
      getPeriod: vi.fn<Deps["getPeriod"]>(async () =>
        makePeriod({
          endsAt: MONDAY_18_ISO,
          originalEndsAt: FRIDAY_18_ISO,
        }),
      ),
    });

    // Equal to current Monday 18:00 -> rejected by AC1
    const notAfterCurrent = await extendPeriod(
      PERIOD_ID,
      { endsAt: "2026-12-14T18:00" },
      deps,
    );
    expect(notAfterCurrent.ok).toBe(false);
    expect(deps.updateActivePeriodEnd).not.toHaveBeenCalled();

    // 1 minute past Tuesday 18:00 -> rejected by AC2 (cannot get 2 more business days from Monday!)
    const overCumulativeMax = await extendPeriod(
      PERIOD_ID,
      { endsAt: "2026-12-15T18:01" },
      deps,
    );
    expect(overCumulativeMax).toMatchObject({
      ok: false,
      message: exceedsMaxLimitMessage(new Date(TUESDAY_18_ISO)),
    });
    expect(deps.updateActivePeriodEnd).not.toHaveBeenCalled();

    // Exact boundary Tuesday 18:00 -> allowed!
    const exactBoundary = await extendPeriod(
      PERIOD_ID,
      { endsAt: TUESDAY_18_LOCAL },
      deps,
    );
    expect(exactBoundary).toEqual({
      ok: true,
      data: {
        id: PERIOD_ID,
        endsAt: TUESDAY_18_ISO,
        notifiedCount: 2,
        warning: null,
      },
    });
    expect(deps.updateActivePeriodEnd).toHaveBeenCalledWith(
      PERIOD_ID,
      MONDAY_18_ISO,
      TUESDAY_18_ISO,
    );
  });

  it("updates active period atomically, writes extend audit log, and notifies distinct incomplete raters (AC3, AC4, AC5)", async () => {
    const deps = fakeDeps({
      getPeriod: vi.fn<Deps["getPeriod"]>(async () =>
        makePeriod({ id: SEED_PERIOD_ID }),
      ),
    });

    const result = await extendPeriod(
      SEED_PERIOD_ID,
      { endsAt: TUESDAY_18_LOCAL },
      deps,
    );

    expect(result).toEqual({
      ok: true,
      data: {
        id: SEED_PERIOD_ID,
        endsAt: TUESDAY_18_ISO,
        notifiedCount: 2,
        warning: null,
      },
    });
    expect(deps.updateActivePeriodEnd).toHaveBeenCalledWith(
      SEED_PERIOD_ID,
      FRIDAY_18_ISO,
      TUESDAY_18_ISO,
    );
    expect(deps.logExtensionAudit).toHaveBeenCalledWith({
      periodId: SEED_PERIOD_ID,
      actorId: USER_ID,
      oldEndsAt: FRIDAY_18_ISO,
      newEndsAt: TUESDAY_18_ISO,
    });
    expect(deps.insertPeriodExtendedNotifications).toHaveBeenCalledWith(
      SEED_PERIOD_ID,
      [RATER_A, RATER_B],
    );
  });

  it("skips notification insert when there are no incomplete raters", async () => {
    const deps = fakeDeps({
      listIncompleteRaterIds: vi.fn<Deps["listIncompleteRaterIds"]>(
        async () => [],
      ),
    });

    const result = await extendPeriod(
      PERIOD_ID,
      { endsAt: TUESDAY_18_LOCAL },
      deps,
    );

    expect(result).toEqual({
      ok: true,
      data: {
        id: PERIOD_ID,
        endsAt: TUESDAY_18_ISO,
        notifiedCount: 0,
        warning: null,
      },
    });
    expect(deps.insertPeriodExtendedNotifications).not.toHaveBeenCalled();
  });

  it("returns changedConcurrently when conditional update matches no row and writes no audit or notifications", async () => {
    const deps = fakeDeps({
      updateActivePeriodEnd: vi.fn<Deps["updateActivePeriodEnd"]>(
        async () => null,
      ),
    });

    const result = await extendPeriod(
      PERIOD_ID,
      { endsAt: TUESDAY_18_LOCAL },
      deps,
    );

    expect(result).toEqual({
      ok: false,
      message: EXTEND_PERIOD_MESSAGES.changedConcurrently,
    });
    expect(deps.logExtensionAudit).not.toHaveBeenCalled();
    expect(deps.insertPeriodExtendedNotifications).not.toHaveBeenCalled();
  });

  it("keeps extension, still sends notifications, and returns warning when audit log insert fails", async () => {
    const auditError = new Error("audit_log insert failed");
    const deps = fakeDeps({
      logExtensionAudit: vi.fn<Deps["logExtensionAudit"]>(async () => {
        throw auditError;
      }),
    });

    const result = await extendPeriod(
      PERIOD_ID,
      { endsAt: TUESDAY_18_LOCAL },
      deps,
    );

    expect(result).toEqual({
      ok: true,
      data: {
        id: PERIOD_ID,
        endsAt: TUESDAY_18_ISO,
        notifiedCount: 2,
        warning: EXTEND_PERIOD_MESSAGES.auditFailed,
      },
    });
    expect(deps.insertPeriodExtendedNotifications).toHaveBeenCalledTimes(1);
    expect(deps.logError).toHaveBeenCalledWith(auditError);
  });

  it("keeps extension and audit log, and returns warning when notification insert fails", async () => {
    const notifyError = new Error("notifications insert failed");
    const deps = fakeDeps({
      insertPeriodExtendedNotifications: vi.fn<
        Deps["insertPeriodExtendedNotifications"]
      >(async () => {
        throw notifyError;
      }),
    });

    const result = await extendPeriod(
      PERIOD_ID,
      { endsAt: TUESDAY_18_LOCAL },
      deps,
    );

    expect(result).toEqual({
      ok: true,
      data: {
        id: PERIOD_ID,
        endsAt: TUESDAY_18_ISO,
        notifiedCount: null,
        warning: EXTEND_PERIOD_MESSAGES.notificationsFailed,
      },
    });
    expect(deps.logExtensionAudit).toHaveBeenCalledTimes(1);
    expect(deps.logError).toHaveBeenCalledWith(notifyError);
  });

  it("returns combined warning when both audit log and notifications fail", async () => {
    const auditError = new Error("audit down");
    const notifyError = new Error("notify down");
    const deps = fakeDeps({
      logExtensionAudit: vi.fn<Deps["logExtensionAudit"]>(async () => {
        throw auditError;
      }),
      listIncompleteRaterIds: vi.fn<Deps["listIncompleteRaterIds"]>(
        async () => {
          throw notifyError;
        },
      ),
    });

    const result = await extendPeriod(
      PERIOD_ID,
      { endsAt: TUESDAY_18_LOCAL },
      deps,
    );

    expect(result).toEqual({
      ok: true,
      data: {
        id: PERIOD_ID,
        endsAt: TUESDAY_18_ISO,
        notifiedCount: null,
        warning: EXTEND_PERIOD_MESSAGES.auditAndNotificationsFailed,
      },
    });
    expect(deps.logError).toHaveBeenCalledWith(auditError);
    expect(deps.logError).toHaveBeenCalledWith(notifyError);
  });

  it("hides unexpected database errors behind generic Turkish message and logs them", async () => {
    const dbError = new Error("connection timeout");
    const deps = fakeDeps({
      updateActivePeriodEnd: vi.fn<Deps["updateActivePeriodEnd"]>(async () => {
        throw dbError;
      }),
    });

    const result = await extendPeriod(
      PERIOD_ID,
      { endsAt: TUESDAY_18_LOCAL },
      deps,
    );

    expect(result).toEqual({
      ok: false,
      message: EXTEND_PERIOD_MESSAGES.unexpected,
    });
    expect(deps.logError).toHaveBeenCalledWith(dbError);
  });
});

describe("extendPeriod and the current time", () => {
  it("refuses a new end that is not after now, without updating", async () => {
    // Active period that ended on Friday 18:00 and is still open on Monday 12:00.
    const deps = fakeDeps({
      now: vi.fn<Deps["now"]>(() => new Date("2026-12-14T09:00:00.000Z")),
    });

    const result = await extendPeriod(PERIOD_ID, { endsAt: "2026-12-14T11:00" }, deps);

    expect(result).toEqual({
      ok: false,
      message: EXTEND_PERIOD_MESSAGES.mustBeAfterNow,
      fieldErrors: { endsAt: [EXTEND_PERIOD_MESSAGES.mustBeAfterNow] },
    });
    expect(deps.updateActivePeriodEnd).not.toHaveBeenCalled();
    expect(deps.logExtensionAudit).not.toHaveBeenCalled();
    expect(deps.insertPeriodExtendedNotifications).not.toHaveBeenCalled();
  });

  it("extends a past-due active period to a moment after now", async () => {
    const deps = fakeDeps({
      now: vi.fn<Deps["now"]>(() => new Date("2026-12-14T09:00:00.000Z")),
    });

    const result = await extendPeriod(PERIOD_ID, { endsAt: "2026-12-14T18:00" }, deps);

    expect(result).toMatchObject({ ok: true, data: { endsAt: "2026-12-14T15:00:00.000Z" } });
    expect(deps.updateActivePeriodEnd).toHaveBeenCalledWith(
      PERIOD_ID,
      FRIDAY_18_ISO,
      "2026-12-14T15:00:00.000Z",
    );
  });
});

describe("extendedOutcomeMessage", () => {
  it("mentions how many people were notified", () => {
    expect(extendedOutcomeMessage(3)).toBe("Dönem süresi uzatıldı; 3 kişiye bildirim gönderildi.");
    expect(extendedOutcomeMessage(1)).toBe("Dönem süresi uzatıldı; 1 kişiye bildirim gönderildi.");
  });

  it("says only that the period was extended when nobody was notified or the count is unknown", () => {
    expect(extendedOutcomeMessage(0)).toBe("Dönem süresi uzatıldı.");
    expect(extendedOutcomeMessage(null)).toBe("Dönem süresi uzatıldı.");
  });
});

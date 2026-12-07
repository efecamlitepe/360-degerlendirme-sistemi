import { describe, expect, it, type Mock, vi } from "vitest";

import { AUTH_MESSAGES } from "@/lib/auth/roles";

import { RESULT_MESSAGES } from "./messages";
import { publishResults, type PublishResultsDeps } from "./publish-results";

const PERIOD_ID = "5eed3000-0000-4000-8000-0000000000a1";

type Deps = Required<PublishResultsDeps>;
type FakeDeps = { [K in keyof Deps]: Mock<Deps[K]> };

/** Yetkili kullanıcı ve kapanmış, onaylanmış dönem. */
function fakeDeps(overrides: Partial<FakeDeps> = {}): FakeDeps {
  return {
    authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: true, userId: "user-1" })),
    publishPeriodResults: vi.fn<Deps["publishPeriodResults"]>(async (periodId) => ({ id: periodId })),
    listParticipantIds: vi.fn<Deps["listParticipantIds"]>(async () => ["p1", "p2", "p1"]),
    listNotifiedUserIds: vi.fn<Deps["listNotifiedUserIds"]>(async () => []),
    insertResultsPublishedNotifications: vi.fn<Deps["insertResultsPublishedNotifications"]>(async () => {}),
    logAccessDenied: vi.fn<Deps["logAccessDenied"]>(async () => {}),
    logError: vi.fn<Deps["logError"]>(),
    ...overrides,
  };
}

describe("publishResults", () => {
  it("publishes an approved period and notifies each participant once (AC3)", async () => {
    const deps = fakeDeps();

    const result = await publishResults(PERIOD_ID, deps);

    expect(result).toEqual({ ok: true, data: { id: PERIOD_ID, notifiedCount: 2, warning: null } });
    expect(deps.publishPeriodResults).toHaveBeenCalledWith(PERIOD_ID);
    expect(deps.insertResultsPublishedNotifications).toHaveBeenCalledWith(PERIOD_ID, ["p1", "p2"]);
    expect(deps.logError).not.toHaveBeenCalled();
  });

  it("notifies only after publishing", async () => {
    const order: string[] = [];
    const deps = fakeDeps({
      publishPeriodResults: vi.fn<Deps["publishPeriodResults"]>(async (id) => (order.push("publish"), { id })),
      listParticipantIds: vi.fn<Deps["listParticipantIds"]>(async () => (order.push("list"), ["p1"])),
      listNotifiedUserIds: vi.fn<Deps["listNotifiedUserIds"]>(async () => (order.push("notified"), [])),
      insertResultsPublishedNotifications: vi.fn<Deps["insertResultsPublishedNotifications"]>(async () => {
        order.push("notify");
      }),
    });

    await publishResults(PERIOD_ID, deps);

    expect(order).toEqual(["publish", "list", "notified", "notify"]);
  });

  it("does not insert anything when the period has no participants", async () => {
    const deps = fakeDeps({ listParticipantIds: vi.fn<Deps["listParticipantIds"]>(async () => []) });

    expect(await publishResults(PERIOD_ID, deps)).toEqual({
      ok: true,
      data: { id: PERIOD_ID, notifiedCount: 0, warning: null },
    });
    expect(deps.listNotifiedUserIds).not.toHaveBeenCalled();
    expect(deps.insertResultsPublishedNotifications).not.toHaveBeenCalled();
  });

  it("skips participants who already have a results_published notification for this period", async () => {
    const deps = fakeDeps({
      listParticipantIds: vi.fn<Deps["listParticipantIds"]>(async () => ["p1", "p2", "p3", "p2"]),
      listNotifiedUserIds: vi.fn<Deps["listNotifiedUserIds"]>(async () => ["p2", "p2", "other"]),
    });

    expect(await publishResults(PERIOD_ID, deps)).toEqual({
      ok: true,
      data: { id: PERIOD_ID, notifiedCount: 2, warning: null },
    });
    expect(deps.listNotifiedUserIds).toHaveBeenCalledWith(PERIOD_ID);
    expect(deps.insertResultsPublishedNotifications).toHaveBeenCalledTimes(1);
    expect(deps.insertResultsPublishedNotifications).toHaveBeenCalledWith(PERIOD_ID, ["p1", "p3"]);
  });

  it("inserts nothing and counts zero when every participant was already notified", async () => {
    const deps = fakeDeps({
      listNotifiedUserIds: vi.fn<Deps["listNotifiedUserIds"]>(async () => ["p2", "p1"]),
    });

    expect(await publishResults(PERIOD_ID, deps)).toEqual({
      ok: true,
      data: { id: PERIOD_ID, notifiedCount: 0, warning: null },
    });
    expect(deps.insertResultsPublishedNotifications).not.toHaveBeenCalled();
    expect(deps.logError).not.toHaveBeenCalled();
  });

  it.each([AUTH_MESSAGES.notSignedIn, AUTH_MESSAGES.noRole, AUTH_MESSAGES.forbidden])(
    "returns the authorization denial as-is (%s) and writes nothing",
    async (message) => {
      const deps = fakeDeps({ authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: false, message })) });

      expect(await publishResults(PERIOD_ID, deps)).toEqual({ ok: false, message });
      expect(deps.publishPeriodResults).not.toHaveBeenCalled();
      expect(deps.insertResultsPublishedNotifications).not.toHaveBeenCalled();
    },
  );

  it("checks permission before validating the id", async () => {
    const deps = fakeDeps({
      authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: false, message: AUTH_MESSAGES.forbidden })),
    });

    expect(await publishResults("not-a-uuid", deps)).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
  });

  it.each([["not-a-uuid"], [""], [42], [null], [undefined]])(
    "answers 'not found' for an id that is not a uuid: %s",
    async (periodId) => {
      const deps = fakeDeps();

      expect(await publishResults(periodId, deps)).toEqual({ ok: false, message: RESULT_MESSAGES.periodNotFound });
      expect(deps.publishPeriodResults).not.toHaveBeenCalled();
    },
  );

  it("refuses when no row changed: not approved, already published, or not visible (AC1)", async () => {
    const deps = fakeDeps({ publishPeriodResults: vi.fn<Deps["publishPeriodResults"]>(async () => null) });

    expect(await publishResults(PERIOD_ID, deps)).toEqual({ ok: false, message: RESULT_MESSAGES.publishNotAllowed });
    expect(deps.listParticipantIds).not.toHaveBeenCalled();
    expect(deps.insertResultsPublishedNotifications).not.toHaveBeenCalled();
  });

  it("logs an unexpected publish error and shows a plain message", async () => {
    const error = new Error("db down");
    const deps = fakeDeps({
      publishPeriodResults: vi.fn<Deps["publishPeriodResults"]>(async () => Promise.reject(error)),
    });

    expect(await publishResults(PERIOD_ID, deps)).toEqual({ ok: false, message: RESULT_MESSAGES.unexpected });
    expect(deps.logError).toHaveBeenCalledWith(error);
    expect(deps.insertResultsPublishedNotifications).not.toHaveBeenCalled();
  });

  it.each(["listParticipantIds", "listNotifiedUserIds", "insertResultsPublishedNotifications"] as const)(
    "keeps the publication when notifying fails at %s, logs it and warns",
    async (failing) => {
      const error = new Error("notify down");
      const deps = fakeDeps({ [failing]: vi.fn(async () => Promise.reject(error)) });

      expect(await publishResults(PERIOD_ID, deps)).toEqual({
        ok: true,
        data: { id: PERIOD_ID, notifiedCount: null, warning: RESULT_MESSAGES.notificationsFailed },
      });
      expect(deps.logError).toHaveBeenCalledWith(error);
    },
  );

  it("does not insert when reading existing notifications fails (no blind duplicates)", async () => {
    const deps = fakeDeps({
      listNotifiedUserIds: vi.fn<Deps["listNotifiedUserIds"]>(async () => Promise.reject(new Error("read down"))),
    });

    await publishResults(PERIOD_ID, deps);

    expect(deps.insertResultsPublishedNotifications).not.toHaveBeenCalled();
  });
});

describe("publishResults access denial log (US 3.2.3 AC3)", () => {
  it("logs a denied request with its reason and period, but not an authorized one", async () => {
    const denied = fakeDeps({
      authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: false, message: AUTH_MESSAGES.forbidden })),
    });
    await publishResults(PERIOD_ID, denied);
    expect(denied.logAccessDenied).toHaveBeenCalledExactlyOnceWith({
      resource: "publish_results",
      reason: "forbidden",
      periodId: PERIOD_ID,
    });

    const allowed = fakeDeps();
    await publishResults(PERIOD_ID, allowed);
    expect(allowed.logAccessDenied).not.toHaveBeenCalled();
  });

  it("does not log a signed-out request (the log needs a signed-in user)", async () => {
    const deps = fakeDeps({
      authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: false, message: AUTH_MESSAGES.notSignedIn })),
    });

    expect(await publishResults(PERIOD_ID, deps)).toEqual({ ok: false, message: AUTH_MESSAGES.notSignedIn });
    expect(deps.logAccessDenied).not.toHaveBeenCalled();
  });

  it("returns the same denial when writing the log fails, and logs the error", async () => {
    const error = new Error("audit down");
    const deps = fakeDeps({
      authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: false, message: AUTH_MESSAGES.noRole })),
      logAccessDenied: vi.fn<Deps["logAccessDenied"]>(async () => Promise.reject(error)),
    });

    expect(await publishResults(PERIOD_ID, deps)).toEqual({ ok: false, message: AUTH_MESSAGES.noRole });
    expect(deps.logAccessDenied).toHaveBeenCalledWith({ resource: "publish_results", reason: "no_role", periodId: PERIOD_ID });
    expect(deps.logError).toHaveBeenCalledWith(error);
  });
});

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
    insertResultsPublishedNotifications: vi.fn<Deps["insertResultsPublishedNotifications"]>(async () => {}),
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
      insertResultsPublishedNotifications: vi.fn<Deps["insertResultsPublishedNotifications"]>(async () => {
        order.push("notify");
      }),
    });

    await publishResults(PERIOD_ID, deps);

    expect(order).toEqual(["publish", "list", "notify"]);
  });

  it("does not insert anything when the period has no participants", async () => {
    const deps = fakeDeps({ listParticipantIds: vi.fn<Deps["listParticipantIds"]>(async () => []) });

    expect(await publishResults(PERIOD_ID, deps)).toEqual({
      ok: true,
      data: { id: PERIOD_ID, notifiedCount: 0, warning: null },
    });
    expect(deps.insertResultsPublishedNotifications).not.toHaveBeenCalled();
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

  it.each(["listParticipantIds", "insertResultsPublishedNotifications"] as const)(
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
});

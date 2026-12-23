import { describe, expect, it, vi } from "vitest";

import { AUTH_MESSAGES } from "@/lib/auth/roles";

import { RESULT_MESSAGES } from "./messages";
import {
  loadResultNotifications,
  type LoadResultNotificationsDeps,
} from "./result-notifications";

const USER_ID = "user-1";
const PERIODS = [
  { id: "p2", title: "Sprint 2" },
  { id: "p1", title: "Sprint 1" },
];

function row(id: string, periodId: string, createdAt: string, userId = USER_ID) {
  return { id, user_id: userId, period_id: periodId, created_at: createdAt };
}

function fakeDeps(rows: unknown, overrides: Partial<LoadResultNotificationsDeps> = {}) {
  return {
    authorize: vi.fn(async () => ({ ok: true as const, userId: USER_ID })),
    listNotifications: vi.fn(async () => rows),
    logError: vi.fn(),
    ...overrides,
  };
}

describe("loadResultNotifications (CU-z8r3fedfq7)", () => {
  it("shows the period name and the published text, newest first (AC1, AC2)", async () => {
    const deps = fakeDeps([row("n1", "p1", "2026-12-03T07:00:00Z"), row("n2", "p2", "2026-12-17T11:30:00Z")]);

    expect(await loadResultNotifications(PERIODS, deps)).toEqual({
      ok: true,
      data: [
        {
          id: "n2",
          periodId: "p2",
          title: "Sprint 2 değerlendirme sonuçların yayımlandı.",
          description: "Sonuçlarını inceleyebilirsin.",
          createdAt: "2026-12-17T11:30:00Z",
        },
        {
          id: "n1",
          periodId: "p1",
          title: "Sprint 1 değerlendirme sonuçların yayımlandı.",
          description: "Sonuçlarını inceleyebilirsin.",
          createdAt: "2026-12-03T07:00:00Z",
        },
      ],
    });
    expect(deps.listNotifications).toHaveBeenCalledWith(USER_ID, ["p2", "p1"]);
  });

  it("shows only the latest notification of a republished period and keeps the other periods (CU-z8r3fedfq9)", async () => {
    const deps = fakeDeps([
      row("n3", "p2", "2026-12-18T09:00:00Z"),
      row("n2", "p1", "2026-12-17T11:30:00Z"),
      row("n1", "p2", "2026-12-16T07:00:00Z"),
    ]);

    const result = await loadResultNotifications(PERIODS, deps);

    expect(result.ok && result.data.map((item) => [item.id, item.title, item.description])).toEqual([
      ["n3", "Sprint 2 değerlendirme sonuçların yeniden yayımlandı.", "Güncel sonuçlarını inceleyebilirsin."],
      ["n2", "Sprint 1 değerlendirme sonuçların yayımlandı.", "Sonuçlarını inceleyebilirsin."],
    ]);
  });

  it("drops another user's notification (AC4)", async () => {
    const deps = fakeDeps([row("n1", "p1", "2026-12-03T07:00:00Z", "user-2")]);

    expect(await loadResultNotifications(PERIODS, deps)).toEqual({ ok: true, data: [] });
  });

  it("drops a notification whose period is not published anymore (AC5)", async () => {
    const deps = fakeDeps([row("n1", "unpublished", "2026-12-03T07:00:00Z")]);

    expect(await loadResultNotifications(PERIODS, deps)).toEqual({ ok: true, data: [] });
  });

  it("does not query when no period is published", async () => {
    const deps = fakeDeps([]);

    expect(await loadResultNotifications([], deps)).toEqual({ ok: true, data: [] });
    expect(deps.listNotifications).not.toHaveBeenCalled();
  });

  it("returns the denial and reads nothing", async () => {
    const deps = fakeDeps([], {
      authorize: vi.fn(async () => ({ ok: false as const, message: AUTH_MESSAGES.forbidden })),
    });

    expect(await loadResultNotifications(PERIODS, deps)).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
    expect(deps.listNotifications).not.toHaveBeenCalled();
  });

  it("logs a database error and returns a plain message", async () => {
    const error = new Error("db down");
    const deps = fakeDeps([], { listNotifications: vi.fn(async () => Promise.reject(error)) });

    expect(await loadResultNotifications(PERIODS, deps)).toEqual({ ok: false, message: RESULT_MESSAGES.loadFailed });
    expect(deps.logError).toHaveBeenCalledWith(error);
  });
});

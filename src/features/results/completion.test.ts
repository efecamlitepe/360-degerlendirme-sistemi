import { describe, expect, it, vi } from "vitest";

import { AUTH_MESSAGES } from "@/lib/auth/roles";

import {
  buildIncompleteParticipantsByTeam,
  calculateCompletionFromAssignments,
  calculateCompletionRate,
  calculateTeamCompletionRates,
  loadOverallCompletion,
  resolveSelectedPeriod,
  selectVisiblePeriods,
  type CompletionAssignmentRow,
  type LoadOverallCompletionDeps,
  type RawPeriodRow,
} from "./completion";

function makeDeps(
  overrides: Partial<LoadOverallCompletionDeps> = {},
): LoadOverallCompletionDeps {
  return {
    getCurrentUser: async () => ({
      status: "ok",
      user: { id: "team-1", role: "program_ekibi" },
    }),
    fetchPeriods: async () => [
      {
        id: "p-active",
        title: "Sprint 14",
        status: "active",
        startsAt: "2026-12-01T09:00:00.000Z",
      },
      {
        id: "p-closed",
        title: "Sprint 13",
        status: "closed",
        startsAt: "2026-11-15T09:00:00.000Z",
      },
      {
        id: "p-draft",
        title: "Sprint 15 Taslak",
        status: "draft",
        startsAt: "2026-12-15T09:00:00.000Z",
      },
    ],
    fetchAssignmentCounts: async () => ({ assigned: 8, completed: 3 }),
    logAccessDenied: async () => {},
    ...overrides,
  };
}

describe("calculateCompletionRate", () => {
  it("returns percent: null and zero counts when assigned is 0 (AC1, AC4)", () => {
    expect(calculateCompletionRate(0, 0)).toEqual({
      assigned: 0,
      completed: 0,
      remaining: 0,
      percent: null,
    });
  });

  it("calculates 50% and remaining count when half are completed (AC1, AC2)", () => {
    expect(calculateCompletionRate(4, 8)).toEqual({
      assigned: 8,
      completed: 4,
      remaining: 4,
      percent: 50,
    });
  });

  it("calculates 100% and 0 remaining when all are completed", () => {
    expect(calculateCompletionRate(6, 6)).toEqual({
      assigned: 6,
      completed: 6,
      remaining: 0,
      percent: 100,
    });
  });

  it("rounds percentage to nearest integer and computes remaining accurately", () => {
    expect(calculateCompletionRate(1, 3)).toEqual({
      assigned: 3,
      completed: 1,
      remaining: 2,
      percent: 33,
    });
    expect(calculateCompletionRate(2, 3)).toEqual({
      assigned: 3,
      completed: 2,
      remaining: 1,
      percent: 67,
    });
    expect(calculateCompletionRate(3, 8)).toEqual({
      assigned: 8,
      completed: 3,
      remaining: 5,
      percent: 38,
    });
  });
});

describe("calculateCompletionFromAssignments & calculateTeamCompletionRates", () => {
  it("computes overall and team-level completion rates while excluding removed rows", () => {
    const rows: CompletionAssignmentRow[] = [
      { raterId: "u1", raterTeamId: 2, status: "completed", removedAt: null },
      { raterId: "u2", raterTeamId: 2, status: "pending", removedAt: null },
      { raterId: "u3", raterTeamId: 1, status: "completed", removedAt: null },
      { raterId: "u4", raterTeamId: 1, status: "completed", removedAt: null },
      {
        raterId: "u5",
        raterTeamId: 2,
        status: "pending",
        removedAt: "2026-12-06T10:00:00.000Z",
      },
    ];

    expect(calculateCompletionFromAssignments(rows)).toEqual({
      assigned: 4,
      completed: 3,
      remaining: 1,
      percent: 75,
    });

    const teams = calculateTeamCompletionRates(
      rows,
      new Map([
        [1, "Alfa"],
        [2, "Beta"],
      ]),
    );

    expect(teams).toEqual([
      {
        teamId: 1,
        teamName: "Alfa",
        completion: { assigned: 2, completed: 2, remaining: 0, percent: 100 },
      },
      {
        teamId: 2,
        teamName: "Beta",
        completion: { assigned: 2, completed: 1, remaining: 1, percent: 50 },
      },
    ]);
  });
});

describe("buildIncompleteParticipantsByTeam (US 3.4.4)", () => {
  it("groups incomplete participants by team with submitted/total counts and excludes completed & removed", () => {
    const rows: CompletionAssignmentRow[] = [
      // Team 1 (Alfa): u1 completed all (2/2 -> excluded), u2 incomplete (1/2 -> included)
      { raterId: "u1", raterTeamId: 1, status: "completed", removedAt: null },
      { raterId: "u1", raterTeamId: 1, status: "completed", removedAt: null },
      { raterId: "u2", raterTeamId: 1, status: "completed", removedAt: null },
      { raterId: "u2", raterTeamId: 1, status: "draft", removedAt: null },
      // Team 2 (Beta): u3 completed all (1/1 -> team omitted)
      { raterId: "u3", raterTeamId: 2, status: "completed", removedAt: null },
      // Soft-removed pending task for u3 must not put u3 back in the list
      {
        raterId: "u3",
        raterTeamId: 2,
        status: "pending",
        removedAt: "2026-12-07T08:00:00.000Z",
      },
    ];

    const groups = buildIncompleteParticipantsByTeam(
      rows,
      new Map([
        [1, "Alfa"],
        [2, "Beta"],
      ]),
      new Map([
        ["u1", "Ada Yılmaz"],
        ["u2", "Deniz Kaya"],
        ["u3", "Mert Demir"],
      ]),
    );

    expect(groups).toEqual([
      {
        teamId: 1,
        teamName: "Alfa",
        completion: { assigned: 4, completed: 3, remaining: 1, percent: 75 },
        participants: [
          { userId: "u2", userName: "Deniz Kaya", completed: 1, total: 2 },
        ],
      },
    ]);
  });

  it("AC3: removes participant and updates team & period rates once all tasks are submitted", () => {
    const updatedRows: CompletionAssignmentRow[] = [
      { raterId: "u1", raterTeamId: 1, status: "completed", removedAt: null },
      { raterId: "u2", raterTeamId: 1, status: "completed", removedAt: null },
    ];

    expect(calculateCompletionFromAssignments(updatedRows)).toEqual({
      assigned: 2,
      completed: 2,
      remaining: 0,
      percent: 100,
    });
    expect(
      buildIncompleteParticipantsByTeam(
        updatedRows,
        new Map([[1, "Alfa"]]),
        new Map([
          ["u1", "Ada Yılmaz"],
          ["u2", "Deniz Kaya"],
        ]),
      ),
    ).toEqual([]);
  });
});

describe("selectVisiblePeriods", () => {
  it("excludes draft periods and orders active first, then newest startsAt (AC1)", () => {
    const rows: RawPeriodRow[] = [
      {
        id: "closed-old",
        title: "Sprint 11",
        status: "closed",
        startsAt: "2026-10-01T09:00:00.000Z",
      },
      {
        id: "draft-1",
        title: "Taslak",
        status: "draft",
        startsAt: "2026-12-20T09:00:00.000Z",
      },
      {
        id: "closed-new",
        title: "Sprint 12",
        status: "closed",
        startsAt: "2026-11-01T09:00:00.000Z",
      },
      {
        id: "active-1",
        title: "Sprint 13",
        status: "active",
        startsAt: "2026-11-15T09:00:00.000Z",
      },
    ];

    const visible = selectVisiblePeriods(rows);

    expect(visible.map((p) => p.id)).toEqual([
      "active-1",
      "closed-new",
      "closed-old",
    ]);
  });
});

describe("resolveSelectedPeriod", () => {
  const periods = selectVisiblePeriods([
    {
      id: "p-1",
      title: "Sprint 14",
      status: "active",
      startsAt: "2026-12-01T09:00:00.000Z",
    },
    {
      id: "p-2",
      title: "Sprint 13",
      status: "closed",
      startsAt: "2026-11-01T09:00:00.000Z",
    },
  ]);

  it("picks the requested period when it exists", () => {
    expect(resolveSelectedPeriod(periods, "p-2")?.id).toBe("p-2");
  });

  it("falls back to the first visible period when requested id is missing or unknown", () => {
    expect(resolveSelectedPeriod(periods, undefined)?.id).toBe("p-1");
    expect(resolveSelectedPeriod(periods, "non-existent")?.id).toBe("p-1");
  });

  it("returns null when there are no visible periods", () => {
    expect(resolveSelectedPeriod([], "p-1")).toBeNull();
  });
});

describe("loadOverallCompletion", () => {
  it("rejects signed-out, no-role, and non-program_ekibi users", async () => {
    const fetchPeriods = vi.fn();

    const signedOut = await loadOverallCompletion(
      undefined,
      makeDeps({
        getCurrentUser: async () => ({ status: "signed-out" }),
        fetchPeriods,
      }),
    );
    expect(signedOut).toEqual({ ok: false, message: AUTH_MESSAGES.notSignedIn });

    const noRole = await loadOverallCompletion(
      undefined,
      makeDeps({
        getCurrentUser: async () => ({ status: "no-role", id: "u1" }),
        fetchPeriods,
      }),
    );
    expect(noRole).toEqual({ ok: false, message: AUTH_MESSAGES.noRole });

    const mentor = await loadOverallCompletion(
      undefined,
      makeDeps({
        getCurrentUser: async () => ({
          status: "ok",
          user: { id: "u1", role: "mentor" },
        }),
        fetchPeriods,
      }),
    );
    expect(mentor).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
    expect(fetchPeriods).not.toHaveBeenCalled();
  });

  it("loads visible periods and computes completion rate for the selected period", async () => {
    const fetchAssignmentCounts = vi.fn(async () => ({
      assigned: 8,
      completed: 3,
    }));

    const result = await loadOverallCompletion(
      "p-closed",
      makeDeps({ fetchAssignmentCounts }),
    );

    expect(fetchAssignmentCounts).toHaveBeenCalledWith("p-closed");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.periods.map((p) => p.id)).toEqual(["p-active", "p-closed"]);
      expect(result.data.selectedPeriod?.id).toBe("p-closed");
      expect(result.data.completion).toEqual({
        assigned: 8,
        completed: 3,
        remaining: 5,
        percent: 38,
      });
    }
  });

  it("returns percent: null when the selected period has no assignments (AC4)", async () => {
    const result = await loadOverallCompletion(
      "p-active",
      makeDeps({ fetchAssignmentCounts: async () => ({ assigned: 0, completed: 0 }) }),
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.completion).toEqual({
        assigned: 0,
        completed: 0,
        remaining: 0,
        percent: null,
      });
    }
  });

  it("returns empty data when no active or closed periods exist", async () => {
    const fetchAssignmentCounts = vi.fn();
    const result = await loadOverallCompletion(
      undefined,
      makeDeps({
        fetchPeriods: async () => [
          {
            id: "p-draft",
            title: "Taslak",
            status: "draft",
            startsAt: "2026-12-20T09:00:00.000Z",
          },
        ],
        fetchAssignmentCounts,
      }),
    );

    expect(fetchAssignmentCounts).not.toHaveBeenCalled();
    expect(result).toEqual({
      ok: true,
      data: {
        periods: [],
        selectedPeriod: null,
        completion: null,
        teamCompletions: [],
        incompleteByTeam: [],
      },
    });
  });

  it("returns a Turkish error message when an unexpected error occurs", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await loadOverallCompletion(
      undefined,
      makeDeps({
        fetchPeriods: async () => {
          throw new Error("DB unreachable");
        },
      }),
    );

    expect(result).toEqual({
      ok: false,
      message: "Tamamlama oranı yüklenemedi. Lütfen tekrar deneyin.",
    });
    consoleSpy.mockRestore();
  });
});

describe("loadOverallCompletion access denial log (US 3.2.3 AC2, AC3)", () => {
  const PERIOD_ID = "5eed3000-0000-4000-8000-0000000000a1";

  it("logs a participant opening the completion page, with the requested period", async () => {
    const logAccessDenied = vi.fn(async () => {});
    const result = await loadOverallCompletion(
      PERIOD_ID,
      makeDeps({
        getCurrentUser: async () => ({ status: "ok", user: { id: "u1", role: "katilimci" } }),
        logAccessDenied,
      }),
    );

    expect(result).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
    expect(logAccessDenied).toHaveBeenCalledExactlyOnceWith({
      resource: "completion_page",
      reason: "forbidden",
      periodId: PERIOD_ID,
    });
  });

  it("logs a person without a role, and not a signed-out or program team request", async () => {
    // no_role and forbidden write the period the same way: a valid uuid is kept, anything else is null.
    const noRoleLog = vi.fn(async () => {});
    const noRoleDeps = makeDeps({
      getCurrentUser: async () => ({ status: "no-role", id: "u1" }),
      logAccessDenied: noRoleLog,
    });
    await loadOverallCompletion(PERIOD_ID, noRoleDeps);
    await loadOverallCompletion("not-a-uuid", noRoleDeps);
    expect(noRoleLog.mock.calls).toEqual([
      [{ resource: "completion_page", reason: "no_role", periodId: PERIOD_ID }],
      [{ resource: "completion_page", reason: "no_role", periodId: null }],
    ]);

    const signedOutLog = vi.fn(async () => {});
    await loadOverallCompletion(
      undefined,
      makeDeps({ getCurrentUser: async () => ({ status: "signed-out" }), logAccessDenied: signedOutLog }),
    );
    expect(signedOutLog).not.toHaveBeenCalled();

    const teamLog = vi.fn(async () => {});
    expect((await loadOverallCompletion(undefined, makeDeps({ logAccessDenied: teamLog }))).ok).toBe(true);
    expect(teamLog).not.toHaveBeenCalled();
  });

  it("still denies when writing the log fails", async () => {
    const error = new Error("audit down");
    const logError = vi.fn();
    const result = await loadOverallCompletion(
      undefined,
      makeDeps({
        getCurrentUser: async () => ({ status: "ok", user: { id: "u1", role: "mentor" } }),
        logAccessDenied: async () => Promise.reject(error),
        logError,
      }),
    );

    expect(result).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
    expect(logError).toHaveBeenCalledWith(error);
  });
});

import { describe, expect, it, type Mock, vi } from "vitest";

import { AUTH_MESSAGES } from "@/lib/auth/roles";

import {
  closeOutcome,
  closePeriod,
  type ClosePeriodDeps,
  type CloseSummaryDeps,
  getOpenAssignmentSummary,
  pickProgramTeamRecipients,
  type ProgramTeamRoleRow,
  summarizeOpenAssignments,
} from "./close-period";
import { CLOSE_MESSAGES } from "./period-messages";

const PERIOD_ID = "00000000-0000-4000-8000-000000000101";
const NOW = new Date("2026-12-09T10:00:00Z");

/** A degerlendirme program_ekibi role row of an active user with no expiry. */
function programTeamRow(userId: string, overrides: Partial<ProgramTeamRoleRow> = {}): ProgramTeamRoleRow {
  return { userId, expiresAt: null, appId: "degerlendirme", roleKey: "program_ekibi", isActive: true, ...overrides };
}

type Deps = Required<ClosePeriodDeps>;
type FakeDeps = { [K in keyof Deps]: Mock<Deps[K]> };

/** Signed-in program team member and an active period with 3 unsubmitted tasks. */
function fakeDeps(overrides: Partial<FakeDeps> = {}): FakeDeps {
  return {
    authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: true, userId: "user-1" })),
    closeActivePeriod: vi.fn<Deps["closeActivePeriod"]>(async (periodId) => ({ id: periodId })),
    markUnsubmittedNotCompleted: vi.fn<Deps["markUnsubmittedNotCompleted"]>(async () => 3),
    listProgramTeamRoleRows: vi.fn<Deps["listProgramTeamRoleRows"]>(async () => [programTeamRow("pt-1")]),
    listPeriodClosedNotifiedUserIds: vi.fn<Deps["listPeriodClosedNotifiedUserIds"]>(async () => []),
    insertPeriodClosedNotifications: vi.fn<Deps["insertPeriodClosedNotifications"]>(async () => {}),
    now: vi.fn<Deps["now"]>(() => NOW),
    computeResults: vi.fn<Deps["computeResults"]>(async () => ({ ok: true })),
    logError: vi.fn<Deps["logError"]>(),
    ...overrides,
  };
}

describe("closePeriod", () => {
  it("closes, marks unsubmitted tasks, notifies the program team and computes results, in that order (AC3–AC5)", async () => {
    const order: string[] = [];
    const deps = fakeDeps({
      closeActivePeriod: vi.fn<Deps["closeActivePeriod"]>(async (id) => (order.push("close"), { id })),
      markUnsubmittedNotCompleted: vi.fn<Deps["markUnsubmittedNotCompleted"]>(async () => (order.push("mark"), 3)),
      insertPeriodClosedNotifications: vi.fn<Deps["insertPeriodClosedNotifications"]>(async () => {
        order.push("notify");
      }),
      computeResults: vi.fn<Deps["computeResults"]>(async () => (order.push("compute"), { ok: true })),
    });

    expect(await closePeriod(PERIOD_ID, deps)).toEqual({
      ok: true,
      data: { id: PERIOD_ID, notCompletedCount: 3, notifiedCount: 1, problems: [] },
    });
    expect(order).toEqual(["close", "mark", "notify", "compute"]);
    expect(deps.insertPeriodClosedNotifications).toHaveBeenCalledWith(PERIOD_ID, ["pt-1"]);
    expect(deps.closeActivePeriod).toHaveBeenCalledWith(PERIOD_ID);
    expect(deps.markUnsubmittedNotCompleted).toHaveBeenCalledWith(PERIOD_ID);
    expect(deps.computeResults).toHaveBeenCalledWith(PERIOD_ID);
    expect(deps.logError).not.toHaveBeenCalled();
  });

  it.each([AUTH_MESSAGES.notSignedIn, AUTH_MESSAGES.noRole, AUTH_MESSAGES.forbidden])(
    "returns the authorization denial as-is (%s) and changes nothing",
    async (message) => {
      const deps = fakeDeps({ authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: false, message })) });

      expect(await closePeriod(PERIOD_ID, deps)).toEqual({ ok: false, message });
      expect(deps.closeActivePeriod).not.toHaveBeenCalled();
      expect(deps.markUnsubmittedNotCompleted).not.toHaveBeenCalled();
      expect(deps.computeResults).not.toHaveBeenCalled();
    },
  );

  it("checks permission before validating the id", async () => {
    const deps = fakeDeps({
      authorize: vi.fn<Deps["authorize"]>(async () => ({ ok: false, message: AUTH_MESSAGES.forbidden })),
    });

    expect(await closePeriod("not-a-uuid", deps)).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
  });

  it.each([["not-a-uuid"], [""], [42], [null], [undefined]])(
    "answers 'not found' for an id that is not a uuid: %s",
    async (periodId) => {
      const deps = fakeDeps();

      expect(await closePeriod(periodId, deps)).toEqual({ ok: false, message: CLOSE_MESSAGES.periodNotFound });
      expect(deps.closeActivePeriod).not.toHaveBeenCalled();
    },
  );

  it("refuses when no row changed (not active, already closed by someone else) and runs no later step", async () => {
    const deps = fakeDeps({ closeActivePeriod: vi.fn<Deps["closeActivePeriod"]>(async () => null) });

    expect(await closePeriod(PERIOD_ID, deps)).toEqual({ ok: false, message: CLOSE_MESSAGES.notActive });
    expect(deps.markUnsubmittedNotCompleted).not.toHaveBeenCalled();
    expect(deps.computeResults).not.toHaveBeenCalled();
  });

  it("lets only one of two simultaneous closes run the later steps", async () => {
    // The database lets one conditional update change the row; the other sees no row.
    let open = true;
    const closeActivePeriod = vi.fn<Deps["closeActivePeriod"]>(async (id) => {
      if (!open) return null;
      open = false;
      return { id };
    });
    const first = fakeDeps({ closeActivePeriod });
    const second = fakeDeps({ closeActivePeriod });

    const results = await Promise.all([closePeriod(PERIOD_ID, first), closePeriod(PERIOD_ID, second)]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results).toContainEqual({ ok: false, message: CLOSE_MESSAGES.notActive });
    const laterSteps =
      first.markUnsubmittedNotCompleted.mock.calls.length + second.markUnsubmittedNotCompleted.mock.calls.length;
    expect(laterSteps).toBe(1);
    expect(first.computeResults.mock.calls.length + second.computeResults.mock.calls.length).toBe(1);
  });

  it.each(["authorize", "closeActivePeriod"] as const)(
    "logs an unexpected error at %s and shows a plain message",
    async (failing) => {
      const error = new Error("db down");
      const deps = fakeDeps({ [failing]: vi.fn(async () => Promise.reject(error)) });

      expect(await closePeriod(PERIOD_ID, deps)).toEqual({ ok: false, message: CLOSE_MESSAGES.unexpected });
      expect(deps.logError).toHaveBeenCalledWith(error);
      expect(deps.markUnsubmittedNotCompleted).not.toHaveBeenCalled();
    },
  );

  it("keeps the close when marking tasks fails, still computes, and says which step is left", async () => {
    const error = new Error("rls");
    const deps = fakeDeps({
      markUnsubmittedNotCompleted: vi.fn<Deps["markUnsubmittedNotCompleted"]>(async () => Promise.reject(error)),
    });

    expect(await closePeriod(PERIOD_ID, deps)).toEqual({
      ok: true,
      data: {
        id: PERIOD_ID,
        notCompletedCount: null,
        notifiedCount: 1,
        problems: [{ step: "mark_not_completed", message: CLOSE_MESSAGES.markNotCompletedStep }],
      },
    });
    expect(deps.logError).toHaveBeenCalledWith(error);
    // The computation reads only completed tasks, so it is still right to run it.
    expect(deps.computeResults).toHaveBeenCalledWith(PERIOD_ID);
  });

  it("keeps the close when the computation refuses, with its reason and a retry hint", async () => {
    const deps = fakeDeps({
      computeResults: vi.fn<Deps["computeResults"]>(async () => ({ ok: false, message: "Ağırlıklar tanımlanmamış." })),
    });

    const result = await closePeriod(PERIOD_ID, deps);

    expect(result).toEqual({
      ok: true,
      data: {
        id: PERIOD_ID,
        notCompletedCount: 3,
        notifiedCount: 1,
        problems: [
          {
            step: "compute_results",
            message: `${CLOSE_MESSAGES.computeResultsStep} Ağırlıklar tanımlanmamış. ${CLOSE_MESSAGES.computeRetryHint}`,
          },
        ],
      },
    });
    expect(deps.logError).not.toHaveBeenCalled();
  });

  it("keeps the close when the computation throws, logs it and lists both failed steps", async () => {
    const markError = new Error("mark down");
    const computeError = new Error("compute down");
    const deps = fakeDeps({
      markUnsubmittedNotCompleted: vi.fn<Deps["markUnsubmittedNotCompleted"]>(async () => Promise.reject(markError)),
      computeResults: vi.fn<Deps["computeResults"]>(async () => Promise.reject(computeError)),
    });

    const result = await closePeriod(PERIOD_ID, deps);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.problems.map((problem) => problem.step)).toEqual(["mark_not_completed", "compute_results"]);
      expect(result.data.problems[1].message).toBe(
        `${CLOSE_MESSAGES.computeResultsStep} ${CLOSE_MESSAGES.computeRetryHint}`,
      );
    }
    expect(deps.logError).toHaveBeenCalledWith(markError);
    expect(deps.logError).toHaveBeenCalledWith(computeError);
  });
});

describe("summarizeOpenAssignments", () => {
  it("counts the total and each relation in the fixed relation order", () => {
    expect(
      summarizeOpenAssignments(["teammate", "self", "member_to_mentor", "teammate", "program_team", "teammate"]),
    ).toEqual({
      total: 6,
      byRaterType: [
        { raterType: "self", count: 1 },
        { raterType: "teammate", count: 3 },
        { raterType: "member_to_mentor", count: 1 },
        { raterType: "program_team", count: 1 },
      ],
    });
  });

  it("returns zero for no tasks, and counts an unknown relation in the total only", () => {
    expect(summarizeOpenAssignments([])).toEqual({ total: 0, byRaterType: [] });
    expect(summarizeOpenAssignments(["future_kind", "self"])).toEqual({
      total: 2,
      byRaterType: [{ raterType: "self", count: 1 }],
    });
  });
});

type SummaryDeps = Required<CloseSummaryDeps>;
type FakeSummaryDeps = { [K in keyof SummaryDeps]: Mock<SummaryDeps[K]> };

function fakeSummaryDeps(overrides: Partial<FakeSummaryDeps> = {}): FakeSummaryDeps {
  return {
    authorize: vi.fn<SummaryDeps["authorize"]>(async () => ({ ok: true, userId: "user-1" })),
    getPeriodStatus: vi.fn<SummaryDeps["getPeriodStatus"]>(async () => "active"),
    listOpenAssignmentRaterTypes: vi.fn<SummaryDeps["listOpenAssignmentRaterTypes"]>(async () => ["self", "mentor"]),
    logError: vi.fn<SummaryDeps["logError"]>(),
    ...overrides,
  };
}

describe("getOpenAssignmentSummary", () => {
  it("reads the unsubmitted tasks of an active period (AC1, AC2)", async () => {
    const deps = fakeSummaryDeps();

    expect(await getOpenAssignmentSummary(PERIOD_ID, deps)).toEqual({
      ok: true,
      data: {
        total: 2,
        byRaterType: [
          { raterType: "self", count: 1 },
          { raterType: "mentor", count: 1 },
        ],
      },
    });
    expect(deps.listOpenAssignmentRaterTypes).toHaveBeenCalledWith(PERIOD_ID);
  });

  it("returns the authorization denial before reading anything", async () => {
    const deps = fakeSummaryDeps({
      authorize: vi.fn<SummaryDeps["authorize"]>(async () => ({ ok: false, message: AUTH_MESSAGES.forbidden })),
    });

    expect(await getOpenAssignmentSummary(PERIOD_ID, deps)).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
    expect(deps.getPeriodStatus).not.toHaveBeenCalled();
  });

  it("answers 'not found' for a bad id or a missing period", async () => {
    expect(await getOpenAssignmentSummary("x", fakeSummaryDeps())).toEqual({
      ok: false,
      message: CLOSE_MESSAGES.periodNotFound,
    });
    const missing = fakeSummaryDeps({ getPeriodStatus: vi.fn<SummaryDeps["getPeriodStatus"]>(async () => null) });
    expect(await getOpenAssignmentSummary(PERIOD_ID, missing)).toEqual({
      ok: false,
      message: CLOSE_MESSAGES.periodNotFound,
    });
  });

  it.each(["draft", "closed"])("refuses a %s period without counting", async (status) => {
    const deps = fakeSummaryDeps({ getPeriodStatus: vi.fn<SummaryDeps["getPeriodStatus"]>(async () => status) });

    expect(await getOpenAssignmentSummary(PERIOD_ID, deps)).toEqual({ ok: false, message: CLOSE_MESSAGES.notActive });
    expect(deps.listOpenAssignmentRaterTypes).not.toHaveBeenCalled();
  });

  it("logs a database error and shows a plain message", async () => {
    const error = new Error("db down");
    const deps = fakeSummaryDeps({
      listOpenAssignmentRaterTypes: vi.fn<SummaryDeps["listOpenAssignmentRaterTypes"]>(async () =>
        Promise.reject(error),
      ),
    });

    expect(await getOpenAssignmentSummary(PERIOD_ID, deps)).toEqual({
      ok: false,
      message: CLOSE_MESSAGES.summaryFailed,
    });
    expect(deps.logError).toHaveBeenCalledWith(error);
  });
});

describe("closeOutcome", () => {
  it("reports success with the number of tasks marked not completed (AC5)", () => {
    expect(closeOutcome({ id: PERIOD_ID, notCompletedCount: 4, notifiedCount: 1, problems: [] })).toEqual({
      kind: "success",
      text: "Dönem kapatıldı. 4 görev “Tamamlanmadı” olarak işaretlendi. Sonuçlar hesaplandı.",
      steps: [],
    });
    expect(closeOutcome({ id: PERIOD_ID, notCompletedCount: 0, notifiedCount: 1, problems: [] }).text).toBe(
      "Dönem kapatıldı. Sonuçlar hesaplandı.",
    );
  });

  it("lists the steps left as a warning", () => {
    expect(
      closeOutcome({
        id: PERIOD_ID,
        notCompletedCount: null,
        notifiedCount: 1,
        problems: [{ step: "mark_not_completed", message: CLOSE_MESSAGES.markNotCompletedStep }],
      }),
    ).toEqual({ kind: "warning", text: CLOSE_MESSAGES.stepsLeft, steps: [CLOSE_MESSAGES.markNotCompletedStep] });
  });
});

describe("closePeriod program team notification (AC5)", () => {
  it("does not read or write notifications when there is no recipient", async () => {
    const deps = fakeDeps({ listProgramTeamRoleRows: vi.fn<Deps["listProgramTeamRoleRows"]>(async () => []) });

    const result = await closePeriod(PERIOD_ID, deps);

    expect(result).toMatchObject({ ok: true, data: { notifiedCount: 0, problems: [] } });
    expect(deps.listPeriodClosedNotifiedUserIds).not.toHaveBeenCalled();
    expect(deps.insertPeriodClosedNotifications).not.toHaveBeenCalled();
  });

  it("skips people who already have a period_closed notification for this period", async () => {
    const deps = fakeDeps({
      listProgramTeamRoleRows: vi.fn<Deps["listProgramTeamRoleRows"]>(async () => [
        programTeamRow("pt-1"),
        programTeamRow("pt-2"),
      ]),
      listPeriodClosedNotifiedUserIds: vi.fn<Deps["listPeriodClosedNotifiedUserIds"]>(async () => ["pt-1"]),
    });

    expect(await closePeriod(PERIOD_ID, deps)).toMatchObject({ ok: true, data: { notifiedCount: 1 } });
    expect(deps.listPeriodClosedNotifiedUserIds).toHaveBeenCalledWith(PERIOD_ID);
    expect(deps.insertPeriodClosedNotifications).toHaveBeenCalledWith(PERIOD_ID, ["pt-2"]);
  });

  it("inserts nothing when everyone was already notified", async () => {
    const deps = fakeDeps({
      listPeriodClosedNotifiedUserIds: vi.fn<Deps["listPeriodClosedNotifiedUserIds"]>(async () => ["pt-1"]),
    });

    expect(await closePeriod(PERIOD_ID, deps)).toMatchObject({ ok: true, data: { notifiedCount: 0, problems: [] } });
    expect(deps.insertPeriodClosedNotifications).not.toHaveBeenCalled();
  });

  it.each(["listProgramTeamRoleRows", "listPeriodClosedNotifiedUserIds", "insertPeriodClosedNotifications"] as const)(
    "keeps the close when %s fails, logs it, lists the step and still computes",
    async (failing) => {
      const error = new Error("notify down");
      const deps = fakeDeps({ [failing]: vi.fn(async () => Promise.reject(error)) });

      const result = await closePeriod(PERIOD_ID, deps);

      expect(result).toEqual({
        ok: true,
        data: {
          id: PERIOD_ID,
          notCompletedCount: 3,
          notifiedCount: null,
          problems: [{ step: "notify_program_team", message: CLOSE_MESSAGES.notifyStep }],
        },
      });
      expect(deps.logError).toHaveBeenCalledWith(error);
      expect(deps.computeResults).toHaveBeenCalledWith(PERIOD_ID);
    },
  );

  it("does not notify when the close was refused", async () => {
    const deps = fakeDeps({ closeActivePeriod: vi.fn<Deps["closeActivePeriod"]>(async () => null) });

    await closePeriod(PERIOD_ID, deps);

    expect(deps.listProgramTeamRoleRows).not.toHaveBeenCalled();
    expect(deps.insertPeriodClosedNotifications).not.toHaveBeenCalled();
  });
});

describe("pickProgramTeamRecipients", () => {
  it("keeps active degerlendirme program_ekibi users whose role has not expired, each once", () => {
    const rows = [
      programTeamRow("keep"),
      programTeamRow("keep"),
      programTeamRow("future-expiry", { expiresAt: "2026-12-10T00:00:00Z" }),
      programTeamRow("expired", { expiresAt: "2026-12-01T00:00:00Z" }),
      programTeamRow("expires-now", { expiresAt: NOW.toISOString() }),
      programTeamRow("inactive", { isActive: false }),
      programTeamRow("no-user", { isActive: null }),
      programTeamRow("other-app", { appId: "program" }),
      programTeamRow("participant", { roleKey: "katilimci" }),
      programTeamRow("no-role", { appId: null, roleKey: null }),
    ];

    expect(pickProgramTeamRecipients(rows, NOW)).toEqual(["keep", "future-expiry"]);
  });

  it("returns nobody for no rows", () => {
    expect(pickProgramTeamRecipients([], NOW)).toEqual([]);
  });
});

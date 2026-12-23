import { describe, expect, it, vi } from "vitest";

import { AUTH_MESSAGES } from "@/lib/auth/roles";

import {
  buildAssignedEvaluations,
  deriveEvaluationTaskStatus,
  formatEvaluationDeadline,
  loadAssignedEvaluations,
  type RawAssignmentRow,
} from "./assigned-evaluations";

/** Before every period end in these fixtures, so no task is past its deadline. */
const NOW = new Date("2026-12-01T09:00:00.000Z");

function makeRow(overrides: Partial<RawAssignmentRow> = {}): RawAssignmentRow {
  return {
    id: "asgn-1",
    raterId: "user-1",
    rateeId: "user-2",
    rateeName: "Ayşe Yılmaz",
    raterType: "teammate",
    status: "pending",
    removedAt: null,
    periodId: "period-1",
    periodTitle: "Sprint 12",
    periodStatus: "active",
    periodEndsAt: "2026-12-20T15:00:00.000Z",
    ...overrides,
  };
}

describe("deriveEvaluationTaskStatus", () => {
  it("maps each database assignment_status to its user-facing task status", () => {
    expect(deriveEvaluationTaskStatus("pending")).toBe("assigned");
    expect(deriveEvaluationTaskStatus("draft")).toBe("draft");
    expect(deriveEvaluationTaskStatus("completed")).toBe("submitted");
    expect(deriveEvaluationTaskStatus("not_completed")).toBe("not_completed");
  });
});

describe("buildAssignedEvaluations", () => {
  it("excludes assignments belonging to other users (AC1)", () => {
    const rows = [
      makeRow({ id: "mine", raterId: "user-1", rateeName: "Benim Görevim" }),
      makeRow({ id: "other", raterId: "user-99", rateeName: "Başkasının Görevi" }),
      makeRow({ id: "unassigned", raterId: null, rateeName: "Sahipsiz" }),
    ];

    const summary = buildAssignedEvaluations(rows, "user-1", NOW);

    expect(summary.totalCount).toBe(1);
    expect(summary.items.map((item) => item.id)).toEqual(["mine"]);
  });

  it("leaves out prototype relations, which have no form", () => {
    const rows = [
      makeRow({ id: "peer" }),
      makeRow({ id: "survey", raterType: "progress_survey" }),
      makeRow({ id: "to-lead", raterType: "member_to_lead" }),
      makeRow({ id: "to-tech", raterType: "member_to_technical_lead" }),
      makeRow({ id: "lead", raterType: "lead" }),
      makeRow({ id: "tech", raterType: "technical_lead" }),
    ];

    const summary = buildAssignedEvaluations(rows, "user-1", NOW);

    expect(summary.totalCount).toBe(1);
    expect(summary.items.map((item) => item.id)).toEqual(["peer"]);
  });

  it("excludes assignments from draft periods (AC5)", () => {
    const rows = [
      makeRow({ id: "active-task", periodStatus: "active" }),
      makeRow({ id: "closed-task", periodStatus: "closed" }),
      makeRow({ id: "draft-task", periodStatus: "draft" }),
    ];

    const summary = buildAssignedEvaluations(rows, "user-1", NOW);

    expect(summary.totalCount).toBe(2);
    expect(summary.items.map((item) => item.id)).not.toContain("draft-task");
  });

  it("excludes removed assignments and keeps non-removed ones", () => {
    const rows = [
      makeRow({ id: "active-1", removedAt: null, status: "pending" }),
      makeRow({ id: "active-2", removedAt: undefined, status: "completed" }),
      makeRow({
        id: "removed-pending",
        removedAt: "2026-12-06T12:00:00.000Z",
        status: "pending",
      }),
      makeRow({
        id: "removed-completed",
        removedAt: "2026-12-06T13:00:00.000Z",
        status: "completed",
      }),
    ];

    const summary = buildAssignedEvaluations(rows, "user-1", NOW);

    expect(summary.totalCount).toBe(2);
    expect(summary.completedCount).toBe(1);
    expect(summary.items.map((item) => item.id)).toEqual(["active-1", "active-2"]);
  });

  it("maps evaluatee name, relation label, deadline, and Turkish statuses (AC2, AC3)", () => {
    const rows = [
      makeRow({
        id: "t-assigned",
        raterType: "self",
        rateeName: "Yusuf Taşçı",
        status: "pending",
      }),
      makeRow({
        id: "t-draft",
        raterType: "mentor",
        rateeName: "Deniz Kaya",
        status: "draft",
      }),
      makeRow({
        id: "t-submitted",
        raterType: "program_team",
        rateeName: "Efe Çamlıtepe",
        status: "completed",
      }),
      makeRow({
        id: "t-not-completed",
        raterType: "teammate",
        rateeName: "Kerem Arslan",
        status: "not_completed",
      }),
    ];

    const summary = buildAssignedEvaluations(rows, "user-1", NOW);

    const byId = Object.fromEntries(summary.items.map((item) => [item.id, item]));
    expect(byId["t-assigned"]).toMatchObject({
      rateeName: "Yusuf Taşçı",
      relationLabel: "Öz değerlendirme",
      status: "assigned",
      statusLabel: "Bekliyor",
      periodEndsAt: "2026-12-20T15:00:00.000Z",
    });
    expect(byId["t-draft"]).toMatchObject({
      rateeName: "Deniz Kaya",
      relationLabel: "Mentor",
      status: "draft",
      statusLabel: "Devam ediyor",
    });
    expect(byId["t-submitted"]).toMatchObject({
      rateeName: "Efe Çamlıtepe",
      relationLabel: "Program ekibi",
      status: "submitted",
      statusLabel: "Tamamlandı",
    });
    expect(byId["t-not-completed"]).toMatchObject({
      rateeName: "Kerem Arslan",
      relationLabel: "Akran değerlendirmesi",
      status: "not_completed",
      statusLabel: "Süresi geçti",
    });
  });

  it("shows answered/total questions on a task in progress (Tasarım Uyum 10 AC3)", () => {
    const rows = [
      makeRow({ id: "t-draft", status: "draft", progress: { answered: 3, total: 8 } }),
      makeRow({ id: "t-draft-unknown", status: "draft" }),
      makeRow({ id: "t-assigned", status: "pending", progress: { answered: 0, total: 8 } }),
    ];

    const byId = Object.fromEntries(
      buildAssignedEvaluations(rows, "user-1", NOW).items.map((item) => [item.id, item]),
    );
    expect(byId["t-draft"].statusLabel).toBe("Devam ediyor (3/8 soru)");
    expect(byId["t-draft-unknown"].statusLabel).toBe("Devam ediyor");
    expect(byId["t-assigned"].statusLabel).toBe("Bekliyor");
  });

  it("computes completed and total counts accurately (AC4)", () => {
    const rows = [
      makeRow({ id: "1", status: "completed" }),
      makeRow({ id: "2", status: "completed" }),
      makeRow({ id: "3", status: "completed" }),
      makeRow({ id: "4", status: "draft" }),
      makeRow({ id: "5", status: "pending" }),
      makeRow({ id: "6", status: "not_completed" }),
      // Draft period row must not count toward total or completed.
      makeRow({ id: "7", status: "completed", periodStatus: "draft" }),
    ];

    const summary = buildAssignedEvaluations(rows, "user-1", NOW);

    expect(summary.completedCount).toBe(3);
    expect(summary.totalCount).toBe(6);
  });

  it("places pending/draft tasks before submitted ones and orders by deadline", () => {
    const rows = [
      makeRow({
        id: "done-early",
        status: "completed",
        periodEndsAt: "2026-12-10T10:00:00.000Z",
      }),
      makeRow({
        id: "todo-late",
        status: "pending",
        periodEndsAt: "2026-12-25T10:00:00.000Z",
      }),
      makeRow({
        id: "todo-early",
        status: "pending",
        periodEndsAt: "2026-12-12T10:00:00.000Z",
      }),
    ];

    const summary = buildAssignedEvaluations(rows, "user-1", NOW);

    expect(summary.items.map((item) => item.id)).toEqual([
      "todo-early",
      "todo-late",
      "done-early",
    ]);
  });

  it("shows an unfinished task past its period's end time as Süresi geçti while the period is open (Tasarım Uyum 10 AC4)", () => {
    const rows = [
      makeRow({ id: "overdue-pending", status: "pending", periodEndsAt: "2026-12-10T10:00:00.000Z" }),
      makeRow({
        id: "overdue-draft",
        status: "draft",
        periodEndsAt: "2026-12-10T10:00:00.000Z",
        progress: { answered: 3, total: 8 },
      }),
      makeRow({ id: "overdue-done", status: "completed", periodEndsAt: "2026-12-10T10:00:00.000Z" }),
      makeRow({ id: "open", status: "pending", periodEndsAt: "2026-12-20T15:00:00.000Z" }),
    ];

    const summary = buildAssignedEvaluations(rows, "user-1", new Date("2026-12-17T12:00:00.000Z"));
    const byId = Object.fromEntries(summary.items.map((item) => [item.id, item]));

    expect(byId["overdue-pending"]).toMatchObject({ status: "not_completed", statusLabel: "Süresi geçti" });
    expect(byId["overdue-draft"]).toMatchObject({ status: "not_completed", statusLabel: "Süresi geçti" });
    expect(byId["overdue-done"]).toMatchObject({ status: "submitted", statusLabel: "Tamamlandı" });
    expect(byId["open"]).toMatchObject({ status: "assigned", statusLabel: "Bekliyor" });
    // Overdue tasks move below the tasks that can still be done.
    expect(summary.items[0].id).toBe("open");
    expect(summary.completedCount).toBe(1);
  });

  it("falls back cleanly when rateeName or periodTitle is missing", () => {
    const summary = buildAssignedEvaluations(
      [makeRow({ rateeName: null, periodTitle: "   " })],
      "user-1",
      NOW,
    );

    expect(summary.items[0]).toMatchObject({
      rateeName: "Bilinmeyen katılımcı",
      periodTitle: "Değerlendirme dönemi",
    });
  });
});

describe("formatEvaluationDeadline", () => {
  it("formats UTC ISO timestamps in Turkey time (UTC+3)", () => {
    expect(formatEvaluationDeadline("2026-12-20T15:30:00.000Z")).toBe("20.12.2026 18:30");
  });

  it("returns raw string if date is invalid", () => {
    expect(formatEvaluationDeadline("not-a-date")).toBe("not-a-date");
  });
});

describe("loadAssignedEvaluations", () => {
  it("returns notSignedIn when user is signed out", async () => {
    const fetchAssignmentsForRater = vi.fn();

    const result = await loadAssignedEvaluations({
      authorize: async () => ({ ok: false, message: AUTH_MESSAGES.notSignedIn }),
      fetchAssignmentsForRater,
    });

    expect(result).toEqual({ ok: false, message: AUTH_MESSAGES.notSignedIn });
    expect(fetchAssignmentsForRater).not.toHaveBeenCalled();
  });

  it("returns noRole when user has no role in this app", async () => {
    const fetchAssignmentsForRater = vi.fn();

    const result = await loadAssignedEvaluations({
      authorize: async () => ({ ok: false, message: AUTH_MESSAGES.noRole }),
      fetchAssignmentsForRater,
    });

    expect(result).toEqual({ ok: false, message: AUTH_MESSAGES.noRole });
    expect(fetchAssignmentsForRater).not.toHaveBeenCalled();
  });

  it("fetches only for the signed-in user and returns filtered summary", async () => {
    const fetchAssignmentsForRater = vi.fn(async () => [
      makeRow({ id: "a1", raterId: "user-1", status: "completed" }),
      makeRow({ id: "a2", raterId: "user-2", status: "pending" }),
    ]);

    const result = await loadAssignedEvaluations({
      authorize: async () => ({ ok: true, userId: "user-1" }),
      fetchAssignmentsForRater,
    });

    expect(fetchAssignmentsForRater).toHaveBeenCalledWith("user-1");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.completedCount).toBe(1);
      expect(result.data.totalCount).toBe(1);
      expect(result.data.items.map((i) => i.id)).toEqual(["a1"]);
    }
  });

  it("returns a Turkish error message when fetching fails unexpectedly", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await loadAssignedEvaluations({
      authorize: async () => ({ ok: true, userId: "user-1" }),
      fetchAssignmentsForRater: async () => {
        throw new Error("DB down");
      },
    });

    expect(result).toEqual({
      ok: false,
      message: "Değerlendirme görevleri yüklenemedi. Lütfen tekrar dene.",
    });
    consoleSpy.mockRestore();
  });
});

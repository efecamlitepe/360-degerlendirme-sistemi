import { describe, expect, it, vi } from "vitest";

import type { CompletionAssignmentRow, PeriodCompletionSnapshot } from "./completion";
import {
  buildCompletionScope,
  buildSelectableIterations,
  bulkReminderPeriodIds,
  istanbulDay,
  loadIterationCompletion,
  mergePeriodSnapshots,
  resolveSelectedIteration,
  type LoadIterationCompletionDeps,
  type RawIterationRow,
  type RawScopedPeriodRow,
} from "./iteration-completion";

const FALL: RawIterationRow = { id: 8, name: "Güz 2026 Dönemi", startsOn: "2026-09-01", endsOn: "2027-01-31" };
const SPRING: RawIterationRow = { id: 9, name: "Bahar 2027 Dönemi", startsOn: "2027-02-15", endsOn: "2027-06-30" };
const OLD: RawIterationRow = { id: 5, name: "Bahar 2026 Dönemi", startsOn: "2026-02-01", endsOn: "2026-06-30" };

function period(id: string, iterationId: number | null, status: RawScopedPeriodRow["status"], endsAt = "2026-12-25T18:00:00Z"): RawScopedPeriodRow {
  return { id, iterationId, status, startsAt: "2026-12-10T09:00:00Z", endsAt };
}

function task(raterId: string, status: CompletionAssignmentRow["status"], raterTeamId = 1, raterType: CompletionAssignmentRow["raterType"] = "self"): CompletionAssignmentRow {
  return { raterId, raterTeamId, status, raterType, removedAt: null, lastRemindedAt: null, completedAt: null };
}

function snapshot(assignments: CompletionAssignmentRow[], users: Record<string, string> = {}): PeriodCompletionSnapshot {
  return {
    assignments,
    teamNamesById: new Map([[1, "Marketplace"], [2, "Mobil"]]),
    userNamesById: new Map(Object.entries(users)),
    lastRemindedByUserId: new Map(),
  };
}

describe("istanbulDay", () => {
  it("uses the Turkey calendar day", () => {
    expect(istanbulDay(new Date("2026-12-20T22:30:00Z"))).toBe("2026-12-21");
  });
});

describe("buildSelectableIterations", () => {
  it("lists every program period newest first, with Açık/Geçmiş from its evaluations", () => {
    const options = buildSelectableIterations(
      [OLD, FALL, SPRING],
      [period("a", 8, "active"), period("b", 8, "closed"), period("c", 5, "closed")],
      "2026-12-20",
    );
    expect(options.map((option) => [option.id, `${option.title} (${option.statusLabel})`])).toEqual([
      ["9", "Bahar 2027 Dönemi (Açık)"],
      ["8", "Güz 2026 Dönemi (Açık)"],
      ["5", "Bahar 2026 Dönemi (Geçmiş)"],
    ]);
  });

  it("keeps a program period without evaluations; past its end it is Geçmiş", () => {
    const options = buildSelectableIterations([OLD, SPRING], [], "2026-12-20");
    expect(options.map((option) => option.statusLabel)).toEqual(["Açık", "Geçmiş"]);
  });

  it("ignores drafts for the status", () => {
    const [option] = buildSelectableIterations([FALL], [period("a", 8, "draft"), period("b", 8, "closed")], "2026-12-20");
    expect(option?.status).toBe("closed");
  });
});

describe("resolveSelectedIteration", () => {
  const all = [OLD, FALL, SPRING];
  it("takes ?donem= when it names a program period", () => {
    expect(resolveSelectedIteration(all, "5", "2026-12-20")?.id).toBe(5);
  });
  it("defaults to the one covering today", () => {
    expect(resolveSelectedIteration(all, undefined, "2026-12-20")?.id).toBe(8);
    expect(resolveSelectedIteration(all, "abc", "2026-12-20")?.id).toBe(8);
  });
  it("falls back to the newest", () => {
    expect(resolveSelectedIteration(all, undefined, "2026-07-15")?.id).toBe(9);
    expect(resolveSelectedIteration([], undefined, "2026-07-15")).toBeNull();
  });
});

describe("buildCompletionScope", () => {
  it("sums the non-draft evaluations; the open one ending first is the primary", () => {
    const scope = buildCompletionScope(8, [
      period("a", 8, "active", "2026-12-30T18:00:00Z"),
      period("b", 8, "active", "2026-12-24T18:00:00Z"),
      period("c", 8, "closed"),
      period("d", 8, "draft"),
      period("e", 9, "active"),
      period("f", null, "active"),
    ]);
    expect(scope).toEqual({
      iterationId: 8,
      periodIds: ["a", "b", "c"],
      activePeriodIds: ["a", "b"],
      primaryPeriodId: "b",
      primaryEndsAt: "2026-12-24T18:00:00Z",
    });
  });

  it("has no primary without evaluations", () => {
    expect(buildCompletionScope(8, []).primaryPeriodId).toBeNull();
  });
});

describe("mergePeriodSnapshots", () => {
  it("tags tasks with their period and keeps the latest reminder", () => {
    const first = snapshot([task("u1", "pending")], { u1: "Ayşe Yılmaz" });
    const second: PeriodCompletionSnapshot = {
      ...snapshot([task("u1", "completed")], { u2: "Can Demir" }),
      lastRemindedByUserId: new Map([["u1", "2026-12-19T10:00:00Z"]]),
    };
    const merged = mergePeriodSnapshots([
      { periodId: "p1", snapshot: { ...first, lastRemindedByUserId: new Map([["u1", "2026-12-18T10:00:00Z"]]) } },
      { periodId: "p2", snapshot: second },
    ]);
    expect(merged.assignments.map((row) => row.periodId)).toEqual(["p1", "p2"]);
    expect([...merged.userNamesById.keys()]).toEqual(["u1", "u2"]);
    expect(merged.lastRemindedByUserId?.get("u1")).toBe("2026-12-19T10:00:00Z");
  });
});

function deps(overrides: Partial<LoadIterationCompletionDeps> = {}): LoadIterationCompletionDeps {
  const snapshots: Record<string, PeriodCompletionSnapshot> = {
    sprint: snapshot(
      [task("u1", "completed"), task("u2", "pending"), task("m1", "pending", 1, "mentor")],
      { u1: "Ayşe Yılmaz", u2: "Can Demir", m1: "Mentor Kişi" },
    ),
    inventory: snapshot([task("u1", "pending"), task("u3", "completed", 2)], { u3: "Ece Kaya" }),
    closed: snapshot([task("u2", "pending", 1, "teammate")]),
  };
  return {
    authorize: async () => ({ ok: true }),
    fetchIterations: async () => [FALL, SPRING],
    fetchPeriods: async () => [
      period("sprint", 8, "active", "2026-12-28T18:00:00Z"),
      period("inventory", 8, "active", "2026-12-22T18:00:00Z"),
      period("closed", 8, "closed"),
    ],
    fetchPeriodCompletionSnapshot: async (id) => snapshots[id]!,
    now: () => new Date("2026-12-20T09:00:00Z"),
    ...overrides,
  };
}

describe("loadIterationCompletion", () => {
  it("checks the role before reading", async () => {
    const fetchIterations = vi.fn();
    const result = await loadIterationCompletion("8", {
      ...deps({ fetchIterations }),
      authorize: async () => ({ ok: false, message: "Bu sayfayı görme yetkin yok." }),
    });
    expect(result).toEqual({ ok: false, message: "Bu sayfayı görme yetkin yok." });
    expect(fetchIterations).not.toHaveBeenCalled();
  });

  it("sums every evaluation of the program period; a person is counted once per team", async () => {
    const result = await loadIterationCompletion(undefined, deps());
    if (!result.ok) throw new Error(result.message);
    const { data } = result;

    expect(data.selectedPeriod?.title).toBe("Güz 2026 Dönemi");
    expect(data.selectedPeriod?.statusLabel).toBe("Açık");
    expect(data.completion).toEqual({ assigned: 6, completed: 2, remaining: 4, percent: 33 });

    const marketplace = data.participantsByTeam.find((group) => group.teamId === 1);
    expect(marketplace?.participants.map((person) => person.userId).sort()).toEqual(["m1", "u1", "u2"]);
    const u1 = marketplace?.participants.find((person) => person.userId === "u1");
    expect(u1).toMatchObject({ completed: 1, total: 2, remindablePeriodIds: ["inventory"] });

    expect(data.teamCompletions.map((team) => [team.teamName, team.completion.assigned])).toEqual([
      ["Marketplace", 5],
      ["Mobil", 1],
    ]);
    expect(data.scope).toMatchObject({ iterationId: 8, activePeriodIds: ["sprint", "inventory"], primaryPeriodId: "inventory" });
    // Days left count to the program period's end (31.01.2027, the header's end), not to the
    // first open evaluation's end (test raporu E4): 20.12 → 31.01 = 42 days.
    expect(data.activity?.daysLeft).toBe(42);
  });

  it("lists a program period without evaluations with no numbers (empty state)", async () => {
    const fetchPeriodCompletionSnapshot = vi.fn();
    const result = await loadIterationCompletion("9", deps({ fetchPeriodCompletionSnapshot }));
    if (!result.ok) throw new Error(result.message);
    expect(result.data.selectedPeriod?.title).toBe("Bahar 2027 Dönemi");
    expect(result.data.completion).toBeNull();
    expect(result.data.periods).toHaveLength(2);
    expect(fetchPeriodCompletionSnapshot).not.toHaveBeenCalled();
  });

  it("excludes standalone periods when onlySprintPeriods is true", async () => {
    const fetchPeriodCompletionSnapshot = vi.fn(async (id: string) =>
      id === "sprint"
        ? snapshot([task("u1", "completed"), task("u2", "pending")], {
            u1: "Ayşe Yılmaz",
            u2: "Can Demir",
          })
        : snapshot([task("u3", "pending", 2)], { u3: "Ece Kaya" }),
    );
    const mixedDeps = deps({
      fetchPeriods: async () => [
        { ...period("sprint", 8, "active", "2026-12-28T18:00:00Z"), sprintId: 10 },
        { ...period("inventory", 8, "active", "2026-12-22T18:00:00Z"), sprintId: null },
      ],
      fetchPeriodCompletionSnapshot,
    });

    const sprintOnly = await loadIterationCompletion("8", mixedDeps, {
      onlySprintPeriods: true,
    });
    if (!sprintOnly.ok) throw new Error(sprintOnly.message);
    expect(sprintOnly.data.completion).toEqual({
      assigned: 2,
      completed: 1,
      remaining: 1,
      percent: 50,
    });
    expect(sprintOnly.data.teamCompletions.map((team) => [team.teamName, team.completion.assigned])).toEqual([
      ["Marketplace", 2],
      ["Mobil", 0],
    ]);
    expect(sprintOnly.data.scope).toMatchObject({
      periodIds: ["sprint"],
      activePeriodIds: ["sprint"],
      primaryPeriodId: "sprint",
    });

    const allPeriods = await loadIterationCompletion("8", mixedDeps);
    if (!allPeriods.ok) throw new Error(allPeriods.message);
    expect(allPeriods.data.completion).toEqual({
      assigned: 3,
      completed: 1,
      remaining: 2,
      percent: 33,
    });
    expect(allPeriods.data.scope).toMatchObject({
      periodIds: ["sprint", "inventory"],
      activePeriodIds: ["sprint", "inventory"],
    });
  });

  it("lists the sprints of the program period and shows one of them with its own teams", async () => {
    const sprintDeps = deps({
      fetchPeriods: async () => [
        { ...period("a", 8, "closed"), sprintId: 10, teamId: 1 },
        { ...period("b", 8, "active"), sprintId: 11, teamId: 2 },
        { ...period("other", 9, "active"), sprintId: 20 },
      ],
      fetchSprints: async () => [
        { id: 10, name: "Sprint 1", iterationId: 8, startsOn: "2026-10-01" },
        { id: 11, name: "Sprint 2", iterationId: 8, startsOn: "2026-11-01" },
        { id: 12, name: "Sprint 3", iterationId: 8, startsOn: "2026-12-01" },
        { id: 20, name: "Bahar Sprint 1", iterationId: 9, startsOn: "2027-03-01" },
      ],
      fetchPeriodCompletionSnapshot: async (id) => snapshot(id === "a" ? [task("u1", "completed", 1)] : []),
    });
    const load = async (requestedId?: string) => {
      const result = await loadIterationCompletion("8", sprintDeps, { sprintSelect: { requestedId } });
      if (!result.ok) throw new Error(result.message);
      return result.data;
    };

    const open = await load();
    expect(open.sprints?.map((sprint) => `${sprint.title} (${sprint.statusLabel})`)).toEqual([
      "Sprint 2 (Açık)",
      "Sprint 1 (Geçmiş)",
    ]);
    // Without a choice: the open sprint. Its team is listed even without tasks; Marketplace is not in it.
    expect(open.selectedSprint?.title).toBe("Sprint 2");
    expect(open.scope?.periodIds).toEqual(["b"]);
    expect(open.teamCompletions.map((team) => team.teamName)).toEqual(["Mobil"]);

    const one = await load("10");
    expect(one.selectedSprint?.title).toBe("Sprint 1");
    expect(one.scope?.periodIds).toEqual(["a"]);
    expect(one.teamCompletions.map((team) => team.teamName)).toEqual(["Marketplace"]);

    // A sprint of another program period is ignored.
    expect((await load("20")).scope?.periodIds).toEqual(["b"]);
  });

  it("returns a Turkish message on a read error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await loadIterationCompletion("8", deps({ fetchPeriods: async () => Promise.reject(new Error("db")) }));
    expect(result).toEqual({ ok: false, message: "Tamamlama oranı yüklenemedi. Lütfen tekrar dene." });
  });
});

describe("reminder targets", () => {
  it("go to the open evaluations of the program period", async () => {
    const result = await loadIterationCompletion("8", deps());
    if (!result.ok) throw new Error(result.message);
    expect(bulkReminderPeriodIds(result.data)).toEqual(["sprint", "inventory"]);
  });

  it("without a scope: the selected period while it is open", () => {
    const selectedPeriod = { id: "p1", title: "Sprint 3", status: "active" as const, statusLabel: "Açık", startsAt: "" };
    expect(bulkReminderPeriodIds({ selectedPeriod })).toEqual(["p1"]);
    expect(bulkReminderPeriodIds({ selectedPeriod: { ...selectedPeriod, status: "closed" } })).toEqual([]);
  });
});

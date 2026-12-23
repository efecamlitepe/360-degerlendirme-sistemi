import { describe, expect, it, vi } from "vitest";

import { AUTH_MESSAGES } from "@/lib/auth/roles";
import type { RaterType } from "@/lib/rater-types";

import {
  buildParticipantCompletionByTeam,
  calculateCompletionFromAssignments,
  calculateCompletionRate,
  calculateTeamCompletionRates,
  countTeamParticipants,
  EMPTY_PARTICIPANT_FILTERS,
  filterParticipantCompletion,
  hasActiveParticipantFilters,
  hasUnsubmittedTasks,
  isBelowFullCompletion,
  loadOverallCompletion,
  resolveSelectedPeriod,
  selectVisiblePeriods,
  sortTeamCompletionRates,
  splitRaterTypeCompletion,
  teamFilterKey,
  type CompletionAssignmentRow,
  type LoadOverallCompletionDeps,
  type RawPeriodRow,
  type TeamCompletionSummary,
} from "./completion";

function makeDeps(
  overrides: Partial<LoadOverallCompletionDeps> = {},
): LoadOverallCompletionDeps {
  return {
    authorize: async () => ({ ok: true }),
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

  it("US 3.4.2 AC2 & AC3: includes teams without assignments as percent: null and flags < 100%", () => {
    const rows: CompletionAssignmentRow[] = [
      { raterId: "u1", raterTeamId: 1, status: "completed", removedAt: null },
      { raterId: "u2", raterTeamId: 2, status: "pending", removedAt: null },
    ];

    const teams = calculateTeamCompletionRates(
      rows,
      new Map([
        [1, "Alfa"],
        [2, "Beta"],
        [3, "Gama"],
      ]),
    );

    expect(teams).toEqual([
      {
        teamId: 1,
        teamName: "Alfa",
        completion: { assigned: 1, completed: 1, remaining: 0, percent: 100 },
      },
      {
        teamId: 2,
        teamName: "Beta",
        completion: { assigned: 1, completed: 0, remaining: 1, percent: 0 },
      },
      {
        teamId: 3,
        teamName: "Gama",
        completion: { assigned: 0, completed: 0, remaining: 0, percent: null },
      },
    ]);

    expect(isBelowFullCompletion(teams[0].completion)).toBe(false);
    expect(isBelowFullCompletion(teams[1].completion)).toBe(true);
    expect(isBelowFullCompletion(teams[2].completion)).toBe(false);
  });
});

describe("sortTeamCompletionRates (US 3.4.3)", () => {
  const sample: TeamCompletionSummary[] = [
    {
      teamId: 1,
      teamName: "Çınar",
      completion: { assigned: 4, completed: 2, remaining: 2, percent: 50 },
    },
    {
      teamId: 2,
      teamName: "Zeytin",
      completion: { assigned: 0, completed: 0, remaining: 0, percent: null },
    },
    {
      teamId: 3,
      teamName: "Bursa",
      completion: { assigned: 2, completed: 1, remaining: 1, percent: 50 },
    },
    {
      teamId: 4,
      teamName: "Alfa",
      completion: { assigned: 0, completed: 0, remaining: 0, percent: null },
    },
    {
      teamId: 5,
      teamName: "Delta",
      completion: { assigned: 4, completed: 4, remaining: 0, percent: 100 },
    },
    {
      teamId: 6,
      teamName: "Gama",
      completion: { assigned: 4, completed: 1, remaining: 3, percent: 25 },
    },
  ];

  it("AC1–AC3: sorts ascending by percent, ties alphabetically (tr), and keeps 'Atama yok' last", () => {
    const asc = sortTeamCompletionRates(sample, "asc");
    expect(asc.map((t) => t.teamName)).toEqual([
      "Gama",
      "Bursa",
      "Çınar",
      "Delta",
      "Alfa",
      "Zeytin",
    ]);
  });

  it("AC1–AC3: sorts descending by percent, ties alphabetically (tr), and keeps 'Atama yok' last", () => {
    const desc = sortTeamCompletionRates(sample, "desc");
    expect(desc.map((t) => t.teamName)).toEqual([
      "Delta",
      "Bursa",
      "Çınar",
      "Gama",
      "Alfa",
      "Zeytin",
    ]);
  });
});

describe("buildParticipantCompletionByTeam (US 3.4.4, US 8.2.2 AC2)", () => {
  it("lists every evaluator per team, including those who completed everything, and skips removed tasks", () => {
    const rows: CompletionAssignmentRow[] = [
      // Team 1 (Alfa): u1 completed all, u2 has one unsubmitted task
      { raterId: "u1", raterTeamId: 1, status: "completed", raterType: "self", removedAt: null },
      { raterId: "u1", raterTeamId: 1, status: "completed", raterType: "teammate", removedAt: null },
      { raterId: "u2", raterTeamId: 1, status: "completed", raterType: "self", removedAt: null },
      { raterId: "u2", raterTeamId: 1, status: "draft", raterType: "teammate", removedAt: null },
      // Team 2 (Beta): u3 completed all
      { raterId: "u3", raterTeamId: 2, status: "completed", raterType: "self", removedAt: null },
      // A soft-removed task must not count
      {
        raterId: "u3",
        raterTeamId: 2,
        status: "pending",
        raterType: "member_to_mentor",
        removedAt: "2026-12-07T08:00:00.000Z",
      },
    ];

    const groups = buildParticipantCompletionByTeam(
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
          {
            userId: "u2",
            userName: "Deniz Kaya",
            completed: 1,
            total: 2,
            byRaterType: [
              { raterType: "self", label: "Öz", completed: 1, total: 1 },
              { raterType: "teammate", label: "Akran", completed: 0, total: 1 },
            ],
            lastRemindedAt: null,
          },
          {
            userId: "u1",
            userName: "Ada Yılmaz",
            completed: 2,
            total: 2,
            byRaterType: [
              { raterType: "self", label: "Öz", completed: 1, total: 1 },
              { raterType: "teammate", label: "Akran", completed: 1, total: 1 },
            ],
            lastRemindedAt: null,
          },
        ],
      },
      {
        teamId: 2,
        teamName: "Beta",
        completion: { assigned: 1, completed: 1, remaining: 0, percent: 100 },
        participants: [
          {
            userId: "u3",
            userName: "Mert Demir",
            completed: 1,
            total: 1,
            byRaterType: [{ raterType: "self", label: "Öz", completed: 1, total: 1 }],
            lastRemindedAt: null,
          },
        ],
      },
    ]);
  });

  it("orders relations as in RATER_TYPES and counts several tasks of one relation", () => {
    const rows: CompletionAssignmentRow[] = [
      { raterId: "u1", raterTeamId: 1, status: "pending", raterType: "member_to_program_team" },
      { raterId: "u1", raterTeamId: 1, status: "completed", raterType: "teammate" },
      { raterId: "u1", raterTeamId: 1, status: "completed", raterType: "teammate" },
      { raterId: "u1", raterTeamId: 1, status: "not_completed", raterType: "teammate" },
      { raterId: "u1", raterTeamId: 1, status: "completed", raterType: "self" },
    ];

    const [group] = buildParticipantCompletionByTeam(
      rows,
      new Map([[1, "Alfa"]]),
      new Map([["u1", "Ada Yılmaz"]]),
    );

    expect(group.participants[0].byRaterType).toEqual([
      { raterType: "self", label: "Öz", completed: 1, total: 1 },
      { raterType: "teammate", label: "Akran", completed: 2, total: 3 },
      {
        raterType: "member_to_program_team",
        label: "Üye → Program ekibi",
        completed: 0,
        total: 1,
      },
    ]);
  });

  it("AC3 (US 3.4.4): once all tasks are submitted the person stays listed with nothing left", () => {
    const updatedRows: CompletionAssignmentRow[] = [
      { raterId: "u1", raterTeamId: 1, status: "completed", raterType: "self", removedAt: null },
      { raterId: "u2", raterTeamId: 1, status: "completed", raterType: "self", removedAt: null },
    ];

    expect(calculateCompletionFromAssignments(updatedRows)).toEqual({
      assigned: 2,
      completed: 2,
      remaining: 0,
      percent: 100,
    });
    const [group] = buildParticipantCompletionByTeam(
      updatedRows,
      new Map([[1, "Alfa"]]),
      new Map([
        ["u1", "Ada Yılmaz"],
        ["u2", "Deniz Kaya"],
      ]),
    );
    expect(group.participants.map((p) => p.userName)).toEqual(["Ada Yılmaz", "Deniz Kaya"]);
    expect(group.participants.some(hasUnsubmittedTasks)).toBe(false);
  });
});

describe("countTeamParticipants (Efe rev38)", () => {
  const person = (userId: string, types: RaterType[]) => ({
    userId,
    userName: userId,
    completed: 0,
    total: types.length,
    lastRemindedAt: null,
    byRaterType: types.map((raterType) => ({ raterType, label: raterType, completed: 0, total: 1 })),
  });

  it("counts only people with a self-evaluation task, not mentors or program team", () => {
    const group = {
      participants: [
        person("member-1", ["self", "teammate", "member_to_mentor"]),
        person("member-2", ["self"]),
        person("mentor", ["mentor"]),
        person("program-team", ["program_team"]),
      ],
    };
    expect(countTeamParticipants(group)).toBe(2);
  });

  it("is 0 for a group without participants", () => {
    expect(countTeamParticipants({ participants: [] })).toBe(0);
  });
});

describe("splitRaterTypeCompletion (US 8.2.2 AC2)", () => {
  it("puts a relation in both lists when it is partly done and writes counts above one", () => {
    expect(
      splitRaterTypeCompletion([
        { raterType: "self", label: "Öz", completed: 1, total: 1 },
        { raterType: "teammate", label: "Akran", completed: 2, total: 3 },
        { raterType: "member_to_mentor", label: "Üye → Mentor", completed: 0, total: 2 },
      ]),
    ).toEqual({
      completed: ["Öz", "Akran (2)"],
      notCompleted: ["Akran", "Üye → Mentor (2)"],
    });
  });

  it("returns empty lists when there are no tasks", () => {
    expect(splitRaterTypeCompletion([])).toEqual({ completed: [], notCompleted: [] });
  });
});

describe("filterParticipantCompletion (US 8.2.2 AC3)", () => {
  const rows: CompletionAssignmentRow[] = [
    // Alfa: Deniz has unsubmitted teammate tasks, Ada completed all
    { raterId: "u1", raterTeamId: 1, status: "completed", raterType: "self" },
    { raterId: "u1", raterTeamId: 1, status: "pending", raterType: "teammate" },
    { raterId: "u1", raterTeamId: 1, status: "pending", raterType: "teammate" },
    { raterId: "u2", raterTeamId: 1, status: "completed", raterType: "self" },
    { raterId: "u2", raterTeamId: 1, status: "completed", raterType: "member_to_mentor" },
    // Beta: İpek has an unsubmitted member → mentor task
    { raterId: "u3", raterTeamId: 2, status: "completed", raterType: "self" },
    { raterId: "u3", raterTeamId: 2, status: "draft", raterType: "member_to_mentor" },
    // No team
    { raterId: "u4", raterTeamId: null, status: "completed", raterType: "self" },
  ];
  const groups = buildParticipantCompletionByTeam(
    rows,
    new Map([
      [1, "Alfa"],
      [2, "Beta"],
    ]),
    new Map([
      ["u1", "Deniz Kaya"],
      ["u2", "Ada Yılmaz"],
      ["u3", "İpek Demir"],
      ["u4", "Can Öztürk"],
    ]),
  );
  const names = (result: ReturnType<typeof filterParticipantCompletion>) =>
    result.map((group) => [group.teamName, group.participants.map((p) => p.userName)]);

  it("returns every team and person unchanged with no filter", () => {
    const result = filterParticipantCompletion(groups, EMPTY_PARTICIPANT_FILTERS);
    expect(names(result)).toEqual([
      ["Alfa", ["Deniz Kaya", "Ada Yılmaz"]],
      ["Beta", ["İpek Demir"]],
      ["Ekipsiz", ["Can Öztürk"]],
    ]);
    expect(result[0].completion).toEqual(groups[0].completion);
  });

  it("filters by team, including people without a team", () => {
    expect(
      names(filterParticipantCompletion(groups, { ...EMPTY_PARTICIPANT_FILTERS, teamKey: "2" })),
    ).toEqual([["Beta", ["İpek Demir"]]]);
    expect(
      names(
        filterParticipantCompletion(groups, {
          ...EMPTY_PARTICIPANT_FILTERS,
          teamKey: teamFilterKey(null),
        }),
      ),
    ).toEqual([["Ekipsiz", ["Can Öztürk"]]]);
  });

  it("filters by any part of the name, ignoring Turkish case", () => {
    expect(
      names(filterParticipantCompletion(groups, { ...EMPTY_PARTICIPANT_FILTERS, personQuery: " ipek " })),
    ).toEqual([["Beta", ["İpek Demir"]]]);
    expect(
      names(filterParticipantCompletion(groups, { ...EMPTY_PARTICIPANT_FILTERS, personQuery: "YILMAZ" })),
    ).toEqual([["Alfa", ["Ada Yılmaz"]]]);
  });

  it("filters by relation and shows that relation's counts and team rate alone", () => {
    const result = filterParticipantCompletion(groups, {
      ...EMPTY_PARTICIPANT_FILTERS,
      raterType: "member_to_mentor",
    });
    expect(names(result)).toEqual([
      ["Alfa", ["Ada Yılmaz"]],
      ["Beta", ["İpek Demir"]],
    ]);
    expect(result[1].participants[0]).toMatchObject({
      completed: 0,
      total: 1,
      byRaterType: [{ raterType: "member_to_mentor", completed: 0, total: 1 }],
      hasUnsubmittedOverall: true,
    });
    expect(result[0].completion).toEqual({ assigned: 1, completed: 1, remaining: 0, percent: 100 });
  });

  it("filters by completion status", () => {
    expect(
      names(filterParticipantCompletion(groups, { ...EMPTY_PARTICIPANT_FILTERS, status: "completed" })),
    ).toEqual([
      ["Alfa", ["Ada Yılmaz"]],
      ["Ekipsiz", ["Can Öztürk"]],
    ]);
    expect(
      names(filterParticipantCompletion(groups, { ...EMPTY_PARTICIPANT_FILTERS, status: "not_completed" })),
    ).toEqual([
      ["Alfa", ["Deniz Kaya"]],
      ["Beta", ["İpek Demir"]],
    ]);
  });

  it("combines filters; status follows the relation filter while the reminder follows all tasks", () => {
    const result = filterParticipantCompletion(groups, {
      ...EMPTY_PARTICIPANT_FILTERS,
      teamKey: "1",
      raterType: "self",
      status: "completed",
    });
    expect(names(result)).toEqual([["Alfa", ["Deniz Kaya", "Ada Yılmaz"]]]);
    expect(result[0].participants.map((p) => p.hasUnsubmittedOverall)).toEqual([true, false]);
  });

  it("returns an empty list when nobody matches", () => {
    expect(
      filterParticipantCompletion(groups, { ...EMPTY_PARTICIPANT_FILTERS, personQuery: "zzz" }),
    ).toEqual([]);
  });

  it("hasActiveParticipantFilters is false only for the empty filters", () => {
    expect(hasActiveParticipantFilters(EMPTY_PARTICIPANT_FILTERS)).toBe(false);
    expect(hasActiveParticipantFilters({ ...EMPTY_PARTICIPANT_FILTERS, personQuery: "  " })).toBe(false);
    expect(hasActiveParticipantFilters({ ...EMPTY_PARTICIPANT_FILTERS, status: "completed" })).toBe(true);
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
  it("rejects unauthorized users before reading periods", async () => {
    const fetchPeriods = vi.fn();

    const denied = await loadOverallCompletion(
      undefined,
      makeDeps({
        authorize: async () => ({ ok: false, message: AUTH_MESSAGES.forbidden }),
        fetchPeriods,
      }),
    );
    expect(denied).toEqual({ ok: false, message: AUTH_MESSAGES.forbidden });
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
        participantsByTeam: [],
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
      message: "Tamamlama oranı yüklenemedi. Lütfen tekrar dene.",
    });
    consoleSpy.mockRestore();
  });
});

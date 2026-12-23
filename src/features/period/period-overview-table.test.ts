import { describe, expect, it } from "vitest";

import type { PeriodListItem } from "./load-period-list";
import {
  buildOverviewRows,
  closingText,
  commonStatus,
  completionPercent,
  daysUntilClose,
  filterOverviewRows,
  formatDayRange,
  formatTimeRange,
  NO_EVALUATION_SCOPE,
  overviewAction,
  overviewSelectionHref,
  overviewSelectionKey,
  parseOverviewSelection,
  pickSelectedOverviewKey,
  rowsWithEvaluations,
  sprintTitles,
  overviewStatusOptions,
  overviewTone,
  sprintScopeText,
  standaloneScopeText,
} from "./period-overview-table";

function period(overrides: Partial<PeriodListItem> & Pick<PeriodListItem, "id">): PeriodListItem {
  return {
    sprintId: 11,
    sprintName: "Sprint 1",
    teamName: "Squad",
    teamId: 1,
    startsAt: "2026-12-21T06:00:00Z",
    endsAt: "2026-12-25T20:59:00Z",
    originalEndsAt: "2026-12-25T20:59:00Z",
    source: "system",
    status: "active",
    ...overrides,
  };
}

const sprints = [
  { id: 11, name: "Sprint 1", startsOn: "2026-12-21", endsOn: "2026-12-25" },
  { id: 12, name: "Sprint 2", startsOn: "2027-01-04", endsOn: "2027-01-08" },
];

describe("formatDayRange / formatTimeRange (038 EK 3)", () => {
  it("writes the month and year once when they are shared", () => {
    expect(formatDayRange("2026-11-16T06:00:00Z", "2026-11-18T15:00:00Z")).toBe("16 – 18 Kas 2026");
  });

  it("writes both months, or both years, when they differ", () => {
    expect(formatDayRange("2026-11-28T06:00:00Z", "2026-12-03T15:00:00Z")).toBe("28 Kas – 3 Ara 2026");
    expect(formatDayRange("2026-12-28T06:00:00Z", "2027-01-08T15:00:00Z")).toBe("28 Ara 2026 – 8 Oca 2027");
  });

  it("writes one day once and uses Turkey time", () => {
    expect(formatDayRange("2026-11-16T06:00:00Z", "2026-11-16T15:00:00Z")).toBe("16 Kas 2026");
    // 21:30 UTC on 15 Nov is already 16 Nov in Turkey.
    expect(formatDayRange("2026-11-15T21:30:00Z", "2026-11-16T15:00:00Z")).toBe("16 Kas 2026");
    expect(formatDayRange("bad", "2026-11-16T15:00:00Z")).toBe("—");
  });

  it("writes the hours in Turkey time", () => {
    expect(formatTimeRange("2026-11-16T06:00:00Z", "2026-11-18T15:00:00Z")).toBe("09:00 – 18:00");
    expect(formatTimeRange("bad", "2026-11-18T15:00:00Z")).toBe("");
  });
});

describe("daysUntilClose / closingText", () => {
  const now = new Date("2026-12-20T10:00:00Z");

  it("counts Turkey calendar days to the end", () => {
    expect(daysUntilClose("2026-12-25T20:59:00Z", now)).toBe(5);
    expect(closingText("2026-12-25T20:59:00Z", now)).toBe("kapanışa 5 gün");
  });

  it("says bugün kapanıyor on the last day and never goes below zero", () => {
    expect(closingText("2026-12-20T20:59:00Z", now)).toBe("bugün kapanıyor");
    expect(daysUntilClose("2026-12-18T20:59:00Z", now)).toBe(0);
  });
});

describe("completionPercent", () => {
  it("rounds completed tasks to a whole percent", () => {
    expect(completionPercent(7, 12)).toBe(58);
    expect(completionPercent(0, 0)).toBe(0);
    expect(completionPercent(5, 5)).toBe(100);
  });
});

describe("overviewTone / overviewAction", () => {
  it("maps statuses to the timeline tones", () => {
    expect(overviewTone("closed")).toBe("done");
    expect(overviewTone("published")).toBe("done");
    expect(overviewTone("active")).toBe("open");
    expect(overviewTone("draft")).toBe("draft");
  });

  it("opens the sprint page from a sprint row", () => {
    const sprint = { kind: "sprint", sprintId: 11, periodId: null, iterationId: 7 } as const;
    expect(overviewAction({ ...sprint, status: "closed" })).toEqual({ label: "Detay", href: "/donemler/sprint/11?donem=7" });
    expect(overviewAction({ ...sprint, status: "active" })).toEqual({ label: "Takip et", href: "/donemler/sprint/11?donem=7" });
    expect(overviewAction({ ...sprint, status: "draft" })).toEqual({ label: "Düzenle", href: "/donemler/sprint/11?donem=7" });
  });

  it("opens an inventory's page, a draft one its edit page", () => {
    const inventory = { kind: "inventory", sprintId: null, periodId: "inv", iterationId: 7 } as const;
    expect(overviewAction({ ...inventory, status: "closed" })).toEqual({ label: "Detay", href: "/donemler/inv" });
    expect(overviewAction({ ...inventory, status: "draft" })).toEqual({ label: "Düzenle", href: "/donemler/inv/duzenle" });
  });
});

describe("commonStatus", () => {
  it("keeps a shared status", () => {
    expect(commonStatus(["closed", "closed"])).toBe("closed");
  });

  it("takes the most active one when mixed", () => {
    expect(commonStatus(["published", "draft", "closed"])).toBe("draft");
    expect(commonStatus(["closed", "active", "draft"])).toBe("active");
    expect(commonStatus(["published", "closed"])).toBe("closed");
    expect(commonStatus([])).toBe("unknown");
  });
});

describe("scope texts", () => {
  it("writes squads and people of a sprint", () => {
    expect(sprintScopeText(4, 46)).toBe("4 ekip · 46 kişi");
    expect(sprintScopeText(2, null)).toBe("2 ekip");
  });

  it("writes participants of a period without a sprint", () => {
    expect(standaloneScopeText(12)).toBe("12 katılımcı");
    expect(standaloneScopeText(0)).toBe("Katılımcı yok");
    expect(standaloneScopeText(null)).toBe("—");
  });
});

describe("buildOverviewRows", () => {
  const periods = [
    period({ id: "s1a", teamId: 1, startsAt: "2026-12-21T07:00:00Z", status: "closed" }),
    period({ id: "s1b", teamId: 2, startsAt: "2026-12-21T06:00:00Z", endsAt: "2026-12-26T10:00:00Z", status: "active" }),
    period({ id: "s2a", sprintId: 12, sprintName: "Sprint 2", startsAt: "2027-01-04T06:00:00Z", endsAt: "2027-01-08T20:59:00Z", status: "draft" }),
    period({
      id: "inv-start",
      sprintId: null,
      sprintName: "Ana envanter · dönem başı",
      teamId: null,
      source: "peer_import",
      startsAt: "2026-12-14T06:00:00Z",
      endsAt: "2026-12-18T20:59:00Z",
      status: "closed",
    }),
    period({
      id: "inv-end",
      sprintId: null,
      sprintName: "—",
      teamId: null,
      source: "peer_import",
      startsAt: "2027-02-01T06:00:00Z",
      endsAt: "2027-02-05T20:59:00Z",
      status: "draft",
    }),
  ];
  const participation = {
    s1a: { assigned: 4, completed: 2, participantIds: ["u1", "u2"] },
    s1b: { assigned: 4, completed: 2, participantIds: ["u2", "u3"] },
    "inv-start": { assigned: 5, completed: 5, participantIds: ["u1", "u2", "u3", "u4", "u5"] },
  };

  const rows = buildOverviewRows(periods, sprints, 7, participation);

  it("leaves the tasks and people of draft periods out of the totals (same as Genel bakış, Efe 21 Ara)", () => {
    const withDraft = [
      ...periods,
      period({ id: "s1c", teamId: 3, startsAt: "2026-12-21T07:00:00Z", status: "draft" }),
    ];
    const draftParticipation = {
      ...participation,
      s1c: { assigned: 9, completed: 1, participantIds: ["u9"] },
      "inv-end": { assigned: 3, completed: 0, participantIds: ["u1"] },
    };
    const sprintRow = buildOverviewRows(withDraft, sprints, 7, draftParticipation).find((row) => row.key === "sprint-11");
    expect(sprintRow).toMatchObject({ assigned: 8, completed: 4, scopeText: "3 ekip · 3 kişi" });
    const endRow = buildOverviewRows(withDraft, sprints, 7, draftParticipation).find((row) => row.key === "inv-end");
    expect(endRow).toMatchObject({ assigned: 0, completed: 0 });
  });

  it("orders by start, periods without a sprint among the sprints", () => {
    expect(rows.map((row) => row.key)).toEqual(["inv-start", "sprint-11", "sprint-12", "inv-end"]);
  });

  it("joins the squad periods of a sprint", () => {
    expect(rows[1]).toEqual({
      key: "sprint-11",
      kind: "sprint",
      sprintId: 11,
      title: "Sprint 1",
      subtitle: "360° değerlendirme",
      startsAt: "2026-12-21T06:00:00Z",
      endsAt: "2026-12-26T10:00:00Z",
      scopeText: "2 ekip · 3 kişi",
      status: "active",
      assigned: 8,
      completed: 4,
      periodId: null,
      iterationId: 7,
    });
    expect(rows[2]).toMatchObject({ scopeText: "1 ekip · 0 kişi", status: "draft" });
  });

  it("shows a peer import as program wide, named by its type (038 EK 3)", () => {
    expect(rows[0]).toMatchObject({
      kind: "inventory",
      title: "Geçmiş akran aktarımı",
      subtitle: "Program geneli · sprintten bağımsız",
      scopeText: "5 katılımcı",
      periodId: "inv-start",
      assigned: 5,
      completed: 5,
    });
  });

  it("counts an inventory without own tasks by the program period's participants (035 EK 2)", () => {
    // inv-end has no tasks: the squad periods of the iteration have u1, u2, u3.
    expect(rows[3]?.scopeText).toBe("3 katılımcı");
  });

  it("shows a draft inventory's audience with no tasks (inceleme K-3, 035 EK 2)", () => {
    // A draft is not sent yet: its own tasks are not counted, so the row shows who it
    // will go to (the program period's participants) and 0 tasks, as an unsent inventory.
    const withDraftInventory = periods.map((item) => (item.id === "inv-end" ? { ...item, status: "draft" as const } : item));
    const draftParticipation = { ...participation, "inv-end": { assigned: 3, completed: 1, participantIds: ["u9"] } };
    const row = buildOverviewRows(withDraftInventory, sprints, 7, draftParticipation).find((item) => item.key === "inv-end");
    expect(row).toMatchObject({ status: "draft", scopeText: "3 katılımcı", assigned: 0, completed: 0 });
  });

  it("says Katılımcı yok when nobody is found", () => {
    const onlyInventory = periods.filter((item) => item.id === "inv-end");
    const rows = buildOverviewRows(onlyInventory, sprints, 7, {});
    expect(rows.find((row) => row.key === "inv-end")?.scopeText).toBe("Katılımcı yok");
  });

  it("050 EK 1: gives a sprint without evaluations its own draft row, not counted as an evaluation", () => {
    const onlyFirstSprint = periods.filter((item) => item.sprintId === 11);
    const rows = buildOverviewRows(onlyFirstSprint, sprints, 7, participation);
    const empty = rows.find((row) => row.sprintId === 12);
    expect(empty).toMatchObject({
      key: "sprint-12",
      kind: "sprint",
      title: "Sprint 2",
      scopeText: NO_EVALUATION_SCOPE,
      status: "draft",
      assigned: 0,
      completed: 0,
      periodId: null,
      iterationId: 7,
      hasEvaluations: false,
    });
    expect(formatDayRange(empty!.startsAt, empty!.endsAt)).toBe("4 – 8 Oca 2027");
    // The sprint opens its (empty) sprint page.
    expect(overviewAction(empty!).href).toBe("/donemler/sprint/12?donem=7");
    // The summary card counts only rows with evaluations.
    expect(rowsWithEvaluations(rows).map((row) => row.sprintId)).not.toContain(12);
    expect(rowsWithEvaluations(rows)).toHaveLength(rows.length - 1);
    // A sprint with evaluations gets only its own row.
    expect(rows.filter((row) => row.sprintId === 11)).toHaveLength(1);
  });

  it("gives an inventory without a sprint no row: inventories belong to a sprint (user, 22 Ara)", () => {
    for (const source of ["baseline_inventory", "end_inventory"] as const) {
      const withInventory = [...periods, period({ id: "old", sprintId: null, teamId: null, source })];
      expect(buildOverviewRows(withInventory, sprints, 7, participation).map((row) => row.key)).toEqual(rows.map((row) => row.key));
    }
  });

  it("lists imports without a sprint as their own row (PR #209 review 4)", () => {
    const withImport = [
      ...periods,
      period({ id: "import", sprintId: null, sprintName: "2025 akran", teamId: null, source: "peer_import" }),
    ];
    expect(buildOverviewRows(withImport, sprints, 7, participation).map((row) => row.key)).toContain("import");
  });

  it("leaves people out without loaded participation", () => {
    expect(buildOverviewRows(periods, sprints, 7, undefined)[1]?.scopeText).toBe("2 ekip");
  });

  it("filters by sprint and by status", () => {
    expect(filterOverviewRows(rows, { sprintId: 12 }).map((row) => row.key)).toEqual(["sprint-12"]);
    expect(filterOverviewRows(rows, { status: "closed" }).map((row) => row.key)).toEqual(["inv-start"]);
    expect(filterOverviewRows(rows, {})).toHaveLength(4);
  });
});

describe("overviewStatusOptions", () => {
  it("uses the shared status labels", () => {
    expect(overviewStatusOptions().map((option) => option.name)).toEqual([
      "Taslak",
      "Açık",
      "Kapandı",
      "Onaylandı",
      "Yayımlandı",
    ]);
  });
});

describe("card selection (038 EK 5)", () => {
  const rows = [
    { kind: "inventory", sprintId: null, periodId: "inv", startsAt: "2026-12-14T06:00:00Z", endsAt: "2026-12-18T20:59:00Z" },
    { kind: "sprint", sprintId: 11, periodId: null, startsAt: "2026-12-21T06:00:00Z", endsAt: "2026-12-25T20:59:00Z" },
  ] as const;

  it("names sprint and inventory cards", () => {
    expect(rows.map((row) => overviewSelectionKey(row))).toEqual(["donem:inv", "sprint:11"]);
  });

  it("reads ?secim=", () => {
    expect(parseOverviewSelection({ secim: "sprint:11" })).toBe("sprint:11");
    expect(parseOverviewSelection({ secim: ["donem:inv", "x"] })).toBe("donem:inv");
    expect(parseOverviewSelection({ secim: " " })).toBeUndefined();
    expect(parseOverviewSelection({})).toBeUndefined();
  });

  it("selects ?secim= when shown, else the one covering today, else the first", () => {
    const today = new Date("2026-12-22T09:00:00Z");
    expect(pickSelectedOverviewKey(rows, "donem:inv", today)).toBe("donem:inv");
    expect(pickSelectedOverviewKey(rows, undefined, today)).toBe("sprint:11");
    expect(pickSelectedOverviewKey(rows, "sprint:99", today)).toBe("sprint:11");
    expect(pickSelectedOverviewKey(rows, undefined, new Date("2027-03-01T09:00:00Z"))).toBe("donem:inv");
    expect(pickSelectedOverviewKey([], undefined, today)).toBeNull();
  });

  it("keeps the other parameters of the list address", () => {
    expect(overviewSelectionHref("/donemler?donem=7&status=closed", "sprint:11")).toBe(
      "/donemler?donem=7&status=closed&secim=sprint%3A11",
    );
    expect(overviewSelectionHref("/donemler", "donem:inv")).toBe("/donemler?secim=donem%3Ainv");
  });
});

describe("sprint titles (038 EK 6)", () => {
  it("titles a sprint Sprint N and puts its name below", () => {
    expect(sprintTitles(1, "Divizyon Günlüğü", "içerik")).toEqual({ title: "Sprint 1", subtitle: "Divizyon Günlüğü" });
  });

  it("falls back to the sprint's content without a name of its own", () => {
    expect(sprintTitles(2, "Sprint 2", "içerik")).toEqual({ title: "Sprint 2", subtitle: "içerik" });
    expect(sprintTitles(2, "—", "içerik")).toEqual({ title: "Sprint 2", subtitle: "içerik" });
    expect(sprintTitles(null, "Marketplace", "içerik")).toEqual({ title: "Marketplace", subtitle: "içerik" });
  });

  it("numbers the sprints of the program period by start date in the rows", () => {
    const named = [
      { id: 10, name: "360° Değerlendirme", startsOn: "2026-11-30", endsOn: "2026-12-04" },
      { id: 9, name: "Divizyon Günlüğü", startsOn: "2026-11-23", endsOn: "2026-11-27" },
    ];
    const rows = buildOverviewRows(
      [
        period({ id: "a", sprintId: 10, sprintName: "360° Değerlendirme", startsAt: "2026-11-30T06:00:00Z" }),
        period({ id: "b", sprintId: 9, sprintName: "Divizyon Günlüğü", startsAt: "2026-11-23T06:00:00Z" }),
      ],
      named,
      7,
      undefined,
    );
    expect(rows.map((row) => [row.title, row.subtitle])).toEqual([
      ["Sprint 1", "Divizyon Günlüğü"],
      ["Sprint 2", "360° Değerlendirme"],
    ]);
  });
});

describe("buildOverviewRows with more than one evaluation in a sprint (Efe, 21 Ara)", () => {
  it("keeps one sprint row; the squad counts once, tasks and people of both evaluations are summed", () => {
    const rows = buildOverviewRows(
      [
        period({ id: "r1", teamId: 1, round: 1, status: "closed", startsAt: "2026-12-21T06:00:00Z" }),
        period({ id: "r2", teamId: 1, round: 2, status: "active", endsAt: "2026-12-28T20:59:00Z" }),
        period({ id: "b1", teamId: 2, round: 1, status: "closed" }),
      ],
      [],
      7,
      {
        r1: { assigned: 4, completed: 4, participantIds: ["u1", "u2"] },
        r2: { assigned: 4, completed: 1, participantIds: ["u1", "u2"] },
        b1: { assigned: 2, completed: 2, participantIds: ["u3"] },
      },
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: "sprint",
      scopeText: "2 ekip · 3 kişi",
      assigned: 10,
      completed: 7,
      status: "active",
      endsAt: "2026-12-28T20:59:00Z",
    });
  });
});

describe("buildOverviewRows with an inventory tied to a sprint", () => {
  const periods = [
    period({ id: "inv1", teamId: 1, source: "baseline_inventory", status: "closed", startsAt: "2026-11-16T06:00:00Z", endsAt: "2026-11-18T20:59:00Z" }),
    period({ id: "inv2", teamId: 2, source: "baseline_inventory", status: "closed", startsAt: "2026-11-16T06:00:00Z", endsAt: "2026-11-18T20:59:00Z" }),
    period({ id: "s1", teamId: 1, status: "active" }),
  ];
  const participation = {
    inv1: { assigned: 2, completed: 2, participantIds: ["u1", "u2"] },
    inv2: { assigned: 1, completed: 1, participantIds: ["u3"] },
    s1: { assigned: 5, completed: 1, participantIds: ["u1", "u2"] },
  };

  it("gives the inventory no row of its own; the sprint keeps its evaluations' dates and counts", () => {
    const rows = buildOverviewRows(periods, sprints.slice(0, 1), 7, participation);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: "sprint",
      title: "Sprint 1",
      startsAt: "2026-12-21T06:00:00Z",
      scopeText: "1 ekip · 2 kişi",
      subtitle: "360° değerlendirme · Envanter testi",
      status: "active",
      assigned: 5,
      completed: 1,
    });
  });

  it("describes a sprint that has only the inventory by that inventory", () => {
    const rows = buildOverviewRows(periods.slice(0, 2), sprints.slice(0, 1), 7, participation);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "sprint", subtitle: "Envanter testi", scopeText: "2 ekip · 3 kişi", status: "closed", assigned: 3 });
    expect(rows[0]?.hasEvaluations).not.toBe(false);
  });
});

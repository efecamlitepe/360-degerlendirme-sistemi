import { describe, expect, it } from "vitest";

import { MISSING_NAME, type PeriodListItem } from "./load-period-list";
import {
  buildSquadCards,
  isStandalonePeriod,
  pickSelectedSprint,
  selectStandalonePeriods,
  squadCode,
} from "./period-groups";

function item(overrides: Partial<PeriodListItem>): PeriodListItem {
  return {
    id: "p1",
    sprintId: 1,
    sprintName: "Sprint 1",
    teamName: "Çınar",
    teamId: 1,
    startsAt: "2026-12-01T07:00:00Z",
    endsAt: "2026-12-08T15:00:00Z",
    originalEndsAt: "2026-12-08T15:00:00Z",
    source: "system",
    status: "closed",
    ...overrides,
  };
}

describe("selectStandalonePeriods (024)", () => {
  const END = item({
    id: "end",
    sprintId: null,
    sprintName: "Ana Envanter · dönem sonu",
    teamId: null,
    teamName: MISSING_NAME,
    source: "end_inventory",
    status: "draft",
    startsAt: "2027-01-10T07:00:00Z",
    endsAt: "2027-01-20T15:00:00Z",
  });
  const BASELINE = item({
    id: "base",
    sprintId: null,
    sprintName: "Ana Envanter · dönem başı",
    teamId: null,
    teamName: MISSING_NAME,
    source: "baseline_inventory",
    status: "closed",
    startsAt: "2026-09-14T07:00:00Z",
    endsAt: "2026-09-21T15:00:00Z",
  });

  it("keeps the periods without a sprint, peer imports too (PR #209 review 4); no sprint periods", () => {
    const rows = selectStandalonePeriods(
      [
        END,
        item({ id: "sprint", source: "system" }),
        item({ id: "import", sprintId: null, sprintName: "2025 akran", source: "peer_import" }),
        item({ id: "inv-with-sprint", sprintId: 1, source: "baseline_inventory" }),
        BASELINE,
      ],
      undefined,
    );
    expect(rows.map((row) => row.id)).toEqual(["base", "import", "end"]);
    expect(isStandalonePeriod(BASELINE)).toBe(true);
    expect(isStandalonePeriod(item({ sprintId: null, source: "peer_import" }))).toBe(true);
    expect(isStandalonePeriod(item({ sprintId: 1, source: "peer_import" }))).toBe(false);
  });

  it("sorts oldest first and gives title, source, short date and progress", () => {
    const [base, end] = selectStandalonePeriods([END, BASELINE], {
      base: { assigned: 12, completed: 9 },
      end: { assigned: 0, completed: 0 },
    });
    expect(base).toEqual({
      id: "base",
      title: "Ana Envanter · dönem başı",
      source: "baseline_inventory",
      status: "closed",
      dateRange: "14–21 Eyl",
      progress: { completed: 9, assigned: 12, percent: 75 },
    });
    // No assignments: no "0 / 0", the view says "Henüz atama yok".
    expect(end.progress).toBeNull();
  });

  it("uses the source label when the period has no title", () => {
    const [row] = selectStandalonePeriods([{ ...BASELINE, sprintName: MISSING_NAME }], undefined);
    expect(row.title).toBe("Başlangıç envanteri");
  });
});

const SPRINTS = [
  { id: 1, name: "Sprint 1", startsOn: "2026-11-23", endsOn: "2026-11-27" },
  { id: 2, name: "Sprint 2", startsOn: "2026-12-07", endsOn: "2026-12-11" },
  { id: 3, name: "Sprint 3", startsOn: "2026-12-14", endsOn: "2026-12-25" },
  { id: 4, name: "Sprint 4", startsOn: "2027-01-04", endsOn: "2027-01-15" },
];

describe("pickSelectedSprint (026)", () => {
  // 18 Dec 2026, 10:00 in Turkey.
  const NOW = new Date("2026-12-18T07:00:00Z");

  it("keeps a requested sprint of the iteration", () => {
    expect(pickSelectedSprint(SPRINTS, 1, NOW)).toBe(1);
  });

  it("otherwise picks the sprint covering today (Turkey time), ignoring a foreign id", () => {
    expect(pickSelectedSprint(SPRINTS, undefined, NOW)).toBe(3);
    expect(pickSelectedSprint(SPRINTS, 999, NOW)).toBe(3);
  });

  it("otherwise the most recently started, and null without sprints", () => {
    // 1 Dec: between Sprint 1 and Sprint 2 -> Sprint 1 started last.
    expect(pickSelectedSprint(SPRINTS, undefined, new Date("2026-12-01T07:00:00Z"))).toBe(1);
    // Before every sprint: the latest start of all.
    expect(pickSelectedSprint(SPRINTS, undefined, new Date("2026-01-01T07:00:00Z"))).toBe(4);
    expect(pickSelectedSprint([], undefined, NOW)).toBeNull();
  });
});

describe("squadCode and buildSquadCards (026)", () => {
  it("makes the prototype's two-digit SPR code from the squad id", () => {
    expect(squadCode(1)).toBe("SPR-01");
    expect(squadCode(4)).toBe("SPR-04");
    expect(squadCode(null)).toBeNull();
  });

  it("gives one card per squad period of the sprint, ordered by squad id, with its summary", () => {
    const periods = [
      item({ id: "s3-pi", sprintId: 3, teamId: 4, teamName: "Program İzleme", status: "draft" }),
      item({ id: "s3-gunluk", sprintId: 3, teamId: 1, teamName: "Divizyon Günlüğü", status: "active", startsAt: "2026-12-14T07:00:00Z", endsAt: "2026-12-18T15:00:00Z" }),
      item({ id: "s2-gunluk", sprintId: 2, teamId: 1, teamName: "Divizyon Günlüğü" }),
      item({ id: "inv", sprintId: null, teamId: null, teamName: MISSING_NAME, source: "baseline_inventory" }),
    ];
    const cards = buildSquadCards(periods, 3, {
      "s3-gunluk": {
        assigned: 4,
        completed: 3,
        participantIds: ["u1", "u2"],
        byRaterType: { self: { assigned: 2, completed: 2 }, teammate: { assigned: 2, completed: 1 } },
      },
    });

    expect(cards.map((card) => [card.code, card.name, card.status])).toEqual([
      ["SPR-01", "Divizyon Günlüğü", "active"],
      ["SPR-04", "Program İzleme", "draft"],
    ]);
    expect(cards[0].dateRange).toBe("14–18 Ara");
    expect(cards[0].summary).toMatchObject({ assigned: 4, completed: 3, participantCount: 2 });
    expect(cards[0].summary?.rows.map((row) => row.key)).toEqual(["self", "teammate"]);
    // No participation for this period: an empty summary, not a missing one.
    expect(cards[1].summary).toMatchObject({ assigned: 0, completed: 0, rows: [] });
  });

  it("shows the rows of evaluation-types.ts in order, two-way pairs in one row, no Program ekibi (026 EK 2)", () => {
    const [card] = buildSquadCards([item({ id: "p", sprintId: 3, teamId: 1 })], 3, {
      p: {
        assigned: 9,
        completed: 4,
        byRaterType: {
          program_team: { assigned: 1, completed: 0 },
          mentor: { assigned: 1, completed: 1 },
          member_to_technical_lead: { assigned: 1, completed: 0 },
          lead: { assigned: 1, completed: 1 },
          member_to_lead: { assigned: 1, completed: 0 },
          teammate: { assigned: 1, completed: 0 },
          self: { assigned: 1, completed: 1 },
          progress_survey: { assigned: 2, completed: 1 },
        },
      },
    });
    expect(card.summary?.rows.map((row) => [row.label, row.description, `${row.completed} / ${row.assigned}`])).toEqual([
      ["İlerleme anketi", "Katılımcı → sprint süreci", "1 / 2"],
      ["Öz", "Katılımcı → kendisi", "1 / 1"],
      ["Akran", "Katılımcı ↔ katılımcı", "0 / 1"],
      ["Lead", "Ekip lideri ↔ katılımcı", "1 / 2"],
      ["Teknik", "Teknik liderlik ↔ katılımcı", "0 / 1"],
      ["Mentor", "Mentor ↔ katılımcı", "1 / 1"],
    ]);
    // Program ekibi has no row (user decision) but its task stays in the totals.
    expect(card.summary).toMatchObject({ assigned: 9, completed: 4 });
  });

  it("has no cards without a picked sprint or without participation numbers", () => {
    expect(buildSquadCards([item({ sprintId: 3 })], null, {})).toEqual([]);
    expect(buildSquadCards([item({ sprintId: 3 })], 3, undefined)[0].summary).toBeNull();
  });
});

describe("buildSquadCards with more than one evaluation (Efe, 21 Ara)", () => {
  it("gives each evaluation its own card, labelled with its round, ordered by round", () => {
    const periods = [
      item({ id: "a2", sprintId: 3, teamId: 1, teamName: "Çınar", round: 2, status: "active" }),
      item({ id: "a1", sprintId: 3, teamId: 1, teamName: "Çınar", round: 1 }),
      item({ id: "b1", sprintId: 3, teamId: 2, teamName: "Meşe", round: 1 }),
    ];
    const cards = buildSquadCards(periods, 3, undefined);
    expect(cards.map((card) => [card.periodId, card.name])).toEqual([
      ["a1", "Çınar · 1. değerlendirme"],
      ["a2", "Çınar · 2. değerlendirme"],
      ["b1", "Meşe"],
    ]);
  });

  it("keeps the plain squad name when the round is missing (single evaluation)", () => {
    expect(buildSquadCards([item({ id: "x", sprintId: 3 })], 3, undefined)[0]?.name).toBe("Çınar");
  });
});

describe("buildSquadCards with inventories tied to the sprint", () => {
  it("names an inventory by its kind and marks it, a sprint evaluation keeps the squad name", () => {
    const periods = [
      item({ id: "inv", sprintId: 3, teamId: 1, teamName: "Çınar", source: "baseline_inventory", round: 1 }),
      item({ id: "spr", sprintId: 3, teamId: 1, teamName: "Çınar", source: "system", round: 1 }),
      item({ id: "end", sprintId: 3, teamId: 2, teamName: MISSING_NAME, source: "end_inventory" }),
    ];
    const cards = buildSquadCards(periods, 3, undefined);
    expect(cards.map((card) => [card.periodId, card.name, card.isInventory])).toEqual(
      expect.arrayContaining([
        ["inv", "Başlangıç envanteri · Çınar", true],
        ["spr", "Çınar", false],
        ["end", "Bitiş envanteri", true],
      ]),
    );
  });
});

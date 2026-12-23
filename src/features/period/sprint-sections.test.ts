import { describe, expect, it } from "vitest";

import type { PeriodListItem } from "./load-period-list";
import {
  buildSprintSections,
  filterSprintSections,
  knownFilters,
  parseSprintPageFilters,
  sprintFilterHref,
  sprintFilterOptions,
  sprintViewOf,
} from "./sprint-sections";

function item(overrides: Partial<PeriodListItem>): PeriodListItem {
  return {
    id: "p",
    sprintId: 3,
    sprintName: "Sprint 3",
    teamName: "Squad",
    teamId: 22,
    startsAt: "2026-12-21T06:00:00Z",
    endsAt: "2026-12-25T20:59:00Z",
    originalEndsAt: "2026-12-25T20:59:00Z",
    source: "system",
    status: "active",
    ...overrides,
  };
}

const periods = [
  item({ id: "izleme-2", teamId: 25, teamName: "Program İzleme", round: 2 }),
  item({ id: "izleme-1", teamId: 25, teamName: "Program İzleme", round: 1 }),
  item({ id: "gunluk", teamId: 22, teamName: "Divizyon Günlüğü" }),
  // Only in another sprint: still listed here, without an evaluation.
  item({ id: "360", sprintId: 2, teamId: 23, teamName: "360° Değerlendirme" }),
  item({ id: "inv-1", teamId: 22, teamName: "Divizyon Günlüğü", source: "baseline_inventory", status: "closed" }),
  item({ id: "inv-2", teamId: 25, teamName: "Program İzleme", source: "baseline_inventory", status: "closed" }),
  item({ id: "free", sprintId: null, teamId: null, source: "end_inventory" }),
];
const participation = {
  gunluk: {
    assigned: 6,
    completed: 3,
    participantIds: ["a", "b"],
    byRaterType: { self: { assigned: 2, completed: 2 }, teammate: { assigned: 4, completed: 1 } },
  },
  "izleme-1": { assigned: 1, completed: 0, participantIds: ["c"], byRaterType: { self: { assigned: 1, completed: 0 } } },
  "inv-1": { assigned: 2, completed: 2, participantIds: ["a", "b"] },
  "inv-2": { assigned: 1, completed: 0, participantIds: ["c"] },
};
const sections = buildSprintSections(periods, 3, participation);

describe("buildSprintSections", () => {
  it("numbers the program period's squads in order and keeps one without an evaluation", () => {
    expect(sections.squads.map((squad) => [squad.label, squad.name, squad.cards.map((card) => card.periodId)])).toEqual([
      ["Ekip 1", "Divizyon Günlüğü", ["gunluk"]],
      ["Ekip 2", "360° Değerlendirme", []],
      ["Ekip 3", "Program İzleme", ["izleme-1", "izleme-2"]],
    ]);
  });

  it("joins the squad periods of an inventory; one without a sprint stays out", () => {
    expect(sections.inventories).toHaveLength(1);
    expect(sections.inventories[0]).toMatchObject({
      title: "Başlangıç envanteri",
      status: "closed",
      summary: { assigned: 3, completed: 2, participantCount: 3 },
      periods: [
        { id: "inv-1", name: "Divizyon Günlüğü" },
        { id: "inv-2", name: "Program İzleme" },
      ],
    });
  });
});

describe("filters", () => {
  const ids = (filters: Parameters<typeof filterSprintSections>[1]) => {
    const shown = filterSprintSections(sections, filters);
    return [shown.squads.flatMap((squad) => squad.cards.map((card) => card.periodId)), shown.inventories.length];
  };

  it("offers only what the sprint has", () => {
    const values = (list: { value: string }[]) => list.map((option) => option.value);
    const options = sprintFilterOptions(sections);
    expect(values(options.views)).toEqual(["360", "envanter"]);
    expect(options.squads[0]).toEqual({ value: "22", label: "Ekip 1 · Divizyon Günlüğü" });
    expect(values(options.types)).toEqual(["self", "teammate"]);
    expect(options.inventoryKinds).toEqual([]);
    // One view only: nothing to choose between.
    expect(sprintFilterOptions({ ...sections, inventories: [] }).views).toEqual([]);
    const onlyInventories = { ...sections, squads: sections.squads.map((squad) => ({ ...squad, cards: [] })) };
    expect(sprintFilterOptions(onlyInventories)).toMatchObject({ views: [], squads: [], types: [] });
  });

  it("a squad hides the inventories; Envanter hides the squads", () => {
    expect(ids({})).toEqual([["gunluk", "izleme-1", "izleme-2"], 1]);
    expect(ids({ teamId: 22 })).toEqual([["gunluk"], 0]);
    expect(ids({ evaluation: "envanter" })).toEqual([[], 1]);
    expect(ids({ evaluation: "360" })).toEqual([["gunluk", "izleme-1", "izleme-2"], 0]);
    expect(ids({ teamId: 22, evaluation: "envanter" })).toEqual([[], 0]);
  });

  it("offers and shows the baseline and the end inventory on their own when the sprint has both", () => {
    const both = buildSprintSections([...periods, item({ id: "end-1", source: "end_inventory", status: "closed" })], 3, participation);
    expect(sprintFilterOptions(both).inventoryKinds).toEqual([
      { value: "baslangic-envanteri", label: "Başlangıç envanteri" },
      { value: "bitis-envanteri", label: "Bitiş envanteri" },
    ]);
    const shown = (evaluation: string) => {
      const result = filterSprintSections(both, { evaluation });
      return [result.squads.length, result.inventories.map((inventory) => inventory.source)];
    };
    expect(shown("envanter")).toEqual([0, ["baseline_inventory", "end_inventory"]]);
    expect(shown("baslangic-envanteri")).toEqual([0, ["baseline_inventory"]]);
    expect(shown("bitis-envanteri")).toEqual([0, ["end_inventory"]]);
  });

  it("a type keeps only its row and counts", () => {
    const shown = filterSprintSections(sections, { evaluation: "teammate" });
    expect(shown.squads.map((squad) => squad.teamId)).toEqual([22]);
    expect(shown.squads[0]?.cards[0]?.summary).toMatchObject({ assigned: 4, completed: 1, participantCount: null });
    expect(shown.squads[0]?.cards[0]?.summary?.rows.map((row) => row.key)).toEqual(["teammate"]);
  });

  it("reads the address and drops unknown values", () => {
    expect(parseSprintPageFilters({ squad: "22", degerlendirme: ["self", "x"] })).toEqual({ teamId: 22, evaluation: "self" });
    expect(parseSprintPageFilters({ squad: "abc", degerlendirme: "" })).toEqual({});
    expect(knownFilters(sections, { teamId: 99, evaluation: "yok" })).toEqual({});
    expect(knownFilters(sections, { teamId: 22, evaluation: "self" })).toEqual({ teamId: 22, evaluation: "self" });
  });

  it("never combines a squad with the inventories; a squad alone opens the 360 view", () => {
    expect(knownFilters(sections, { teamId: 22, evaluation: "envanter" })).toEqual({ evaluation: "envanter" });
    expect(knownFilters(sections, { teamId: 22 })).toEqual({ teamId: 22, evaluation: "360" });
  });

  it("knows the view of each value and writes the address", () => {
    expect([undefined, "360", "self", "envanter", "bitis-envanteri"].map((evaluation) => sprintViewOf({ evaluation }))).toEqual(
      ["all", "360", "360", "envanter", "envanter"],
    );
    expect(sprintFilterHref("/s/3?donem=7", {})).toBe("/s/3?donem=7");
    expect(sprintFilterHref("/s/3?donem=7", { teamId: 22, evaluation: "self" })).toBe(
      "/s/3?donem=7&squad=22&degerlendirme=self",
    );
    expect(sprintFilterHref("/s/3", { evaluation: "envanter" })).toBe("/s/3?degerlendirme=envanter");
  });
});

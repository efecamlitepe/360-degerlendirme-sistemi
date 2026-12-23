import { describe, expect, it } from "vitest";

import {
  directionLabel,
  evaluationTypeHref,
  evaluationTypeIconClass,
  EVALUATION_TYPES,
  isOfEvaluationType,
  parseEvaluationTypeKey,
  relationPartnerNames,
  squadCode,
  summarizeEvaluationTypes,
} from "./evaluation-types";

describe("EVALUATION_TYPES", () => {
  it("follows the prototype order and wording", () => {
    expect(EVALUATION_TYPES.map((type) => [type.key, type.label, type.description])).toEqual([
      ["progress_survey", "İlerleme anketi", "Katılımcı → sprint süreci"],
      ["self", "Öz", "Katılımcı → kendisi"],
      ["teammate", "Akran", "Katılımcı ↔ katılımcı"],
      ["lead", "Lead", "Ekip lideri ↔ katılımcı"],
      ["technical", "Teknik", "Teknik liderlik ↔ katılımcı"],
      ["mentor", "Mentor", "Mentor ↔ katılımcı"],
    ]);
  });
});

describe("exports for the type detail page (029)", () => {
  it("gives each type an icon and its rater_type pairs", () => {
    for (const type of EVALUATION_TYPES) {
      expect(type.icon).toBeTruthy();
      expect(type.raterTypes.length).toBeGreaterThan(0);
    }
    expect(EVALUATION_TYPES.find((type) => type.key === "technical")?.raterTypes).toEqual([
      "technical_lead",
      "member_to_technical_lead",
    ]);
  });

  it("gives each type its own colour token for the icon tile", () => {
    expect(EVALUATION_TYPES.map((type) => evaluationTypeIconClass(type.key))).toEqual([
      "bg-[color-mix(in_srgb,var(--type-violet)_16%,transparent)] text-[var(--type-violet)]",
      "bg-[color-mix(in_srgb,var(--chart-self)_16%,transparent)] text-[var(--chart-self)]",
      "bg-[color-mix(in_srgb,var(--chart-peer)_16%,transparent)] text-[var(--chart-peer)]",
      "bg-[color-mix(in_srgb,var(--type-lead)_16%,transparent)] text-[var(--type-lead)]",
      "bg-[color-mix(in_srgb,var(--type-technical)_16%,transparent)] text-[var(--type-technical)]",
      "bg-[color-mix(in_srgb,var(--chart-mentor)_16%,transparent)] text-[var(--chart-mentor)]",
    ]);
  });

  it("links a row to the period's type page", () => {
    expect(evaluationTypeHref("p1", "teammate")).toBe("/donemler/p1/tur/teammate");
    expect(evaluationTypeHref("p1", "technical")).toBe("/donemler/p1/tur/technical");
  });

  it("gives the prototype's SPR code from the squad id", () => {
    expect(squadCode(1)).toBe("SPR-01");
    expect(squadCode(12)).toBe("SPR-12");
    expect(squadCode(null)).toBeNull();
  });
});

describe("parseEvaluationTypeKey", () => {
  it("accepts the seven row keys and nothing else", () => {
    expect(parseEvaluationTypeKey("progress_survey")).toBe("progress_survey");
    expect(parseEvaluationTypeKey(["lead", "self"])).toBe("lead");
    expect(parseEvaluationTypeKey("technical")).toBe("technical");
    expect(parseEvaluationTypeKey("technical_lead")).toBeNull();
    expect(parseEvaluationTypeKey("member_to_mentor")).toBeNull();
    expect(parseEvaluationTypeKey("program_team")).toBeNull();
    expect(parseEvaluationTypeKey("x")).toBeNull();
    expect(parseEvaluationTypeKey(undefined)).toBeNull();
  });
});

describe("isOfEvaluationType", () => {
  it("puts both directions of a two-way relation in one row", () => {
    expect(isOfEvaluationType("member_to_mentor", "mentor")).toBe(true);
    expect(isOfEvaluationType("member_to_lead", "lead")).toBe(true);
    expect(isOfEvaluationType("member_to_technical_lead", "technical")).toBe(true);
    expect(isOfEvaluationType("lead", "technical")).toBe(false);
    expect(isOfEvaluationType("mentor", "teammate")).toBe(false);
  });
});

describe("directionLabel", () => {
  it("names database and prototype directions", () => {
    expect(directionLabel("member_to_mentor")).toBe("Üye → Mentor");
    expect(directionLabel("lead")).toBe("Lead → Üye");
    expect(directionLabel("member_to_technical_lead")).toBe("Üye → Teknik liderlik");
  });
});

describe("summarizeEvaluationTypes", () => {
  it("counts tasks per row in prototype order, leaving out types without tasks", () => {
    const summary = summarizeEvaluationTypes([
      { raterType: "self", status: "completed", raterId: "u1", rateeId: "u1" },
      { raterType: "progress_survey", status: "pending", raterId: "u1", rateeId: "u1" },
      { raterType: "teammate", status: "pending", raterId: "u2", rateeId: "u1" },
      { raterType: "mentor", status: "completed", raterId: "m1", rateeId: "u3" },
      { raterType: "member_to_mentor", status: "draft", raterId: "u3", rateeId: "m1" },
      { raterType: "lead", status: "completed", raterId: "l1", rateeId: "u2" },
      { raterType: "member_to_lead", status: "completed", raterId: "u2", rateeId: "l1" },
    ]);
    expect(summary.assigned).toBe(7);
    expect(summary.completed).toBe(4);
    expect(summary.participantCount).toBe(3);
    expect(summary.rows.map((row) => [row.key, row.completed, row.assigned, row.percent])).toEqual([
      ["progress_survey", 0, 1, 0],
      ["self", 1, 1, 100],
      ["teammate", 0, 1, 0],
      ["lead", 2, 2, 100],
      ["mentor", 1, 2, 50],
    ]);
  });

  it("gives program team tasks no row but counts them in the totals", () => {
    const summary = summarizeEvaluationTypes([
      { raterType: "program_team", status: "completed", raterId: "p1", rateeId: "u1" },
      { raterType: "self", status: "pending", raterId: "u1", rateeId: "u1" },
    ]);
    expect(summary.rows.map((row) => row.key)).toEqual(["self"]);
    expect(summary.assigned).toBe(2);
  });

  it("gives an empty summary for no tasks and no row for an unknown relation", () => {
    expect(summarizeEvaluationTypes([])).toEqual({ assigned: 0, completed: 0, participantCount: 0, rows: [] });
    const unknown = summarizeEvaluationTypes([{ raterType: "x", status: "pending", raterId: "a", rateeId: "b" }]);
    expect(unknown.assigned).toBe(1);
    expect(unknown.rows).toEqual([]);
  });
});

describe("relationPartnerNames", () => {
  const tasks = [
    { raterType: "mentor", raterId: "m2", raterName: "Zeynep Ak", rateeId: "u1", rateeName: "Ali" },
    { raterType: "member_to_mentor", raterId: "u1", raterName: "Ali", rateeId: "m1", rateeName: "Çağrı Su" },
    { raterType: "mentor", raterId: "m1", raterName: "Çağrı Su", rateeId: "u2", rateeName: "Cem" },
    { raterType: "lead", raterId: "l1", raterName: "Leyla Er", rateeId: "u2", rateeName: "Cem" },
    { raterType: "member_to_technical_lead", raterId: "u2", raterName: "Cem", rateeId: "t1", rateeName: "Tolga Uz" },
    { raterType: "teammate", raterId: "u2", raterName: "Cem", rateeId: "u1", rateeName: "Ali" },
  ];

  it("collects the other side from both directions once, in Turkish order", () => {
    expect(relationPartnerNames(tasks, "mentor")).toEqual(["Çağrı Su", "Zeynep Ak"]);
    expect(relationPartnerNames(tasks, "lead")).toEqual(["Leyla Er"]);
    expect(relationPartnerNames(tasks, "technical")).toEqual(["Tolga Uz"]);
    expect(relationPartnerNames(tasks.filter((task) => task.raterType !== "lead"), "lead")).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  EVALUATION_TYPE_LABELS,
  EVALUATION_TYPES,
  evaluationWeightsSchema,
} from "./schemas";

const validInput = {
  weights: [
    { evaluationType: "teammate", weight: 50 },
    { evaluationType: "mentor", weight: 30 },
    { evaluationType: "self", weight: 20 },
  ],
};

function errors(input: unknown) {
  const result = evaluationWeightsSchema.safeParse(input);
  if (result.success) return null;
  return z.flattenError(result.error);
}

const SOURCE_ID = "22222222-2222-4222-8222-222222222222";

describe("EVALUATION_TYPES (AC1)", () => {
  it("lists the six evaluation types with the database names", () => {
    expect(EVALUATION_TYPES).toEqual([
      "self",
      "teammate",
      "mentor",
      "baseline_inventory",
      "end_inventory",
      "technical",
    ]);
  });

  it("has a Turkish label for every type", () => {
    expect(EVALUATION_TYPE_LABELS).toEqual({
      self: "Öz değerlendirme",
      teammate: "Akran",
      mentor: "Mentor",
      baseline_inventory: "Başlangıç envanteri",
      end_inventory: "Bitiş envanteri",
      technical: "Teknik değerlendirme",
    });
  });
});

describe("evaluationWeightsSchema", () => {
  it("accepts weights that add up to 100 (AC3, AC4, AC5)", () => {
    expect(evaluationWeightsSchema.parse(validInput)).toEqual(validInput);
  });

  it("accepts a single type with 100", () => {
    const input = { weights: [{ evaluationType: "mentor", weight: 100 }] };
    expect(evaluationWeightsSchema.parse(input)).toEqual(input);
  });

  it.each(["technical", "baseline_inventory", "end_inventory"])(
    "accepts a weight for %s (karar #91: every type can be chosen)",
    (evaluationType) => {
      const source = evaluationType === "technical" ? {} : { sourcePeriodId: SOURCE_ID };
      const result = evaluationWeightsSchema.safeParse({
        weights: [
          { evaluationType: "self", weight: 85 },
          { evaluationType, weight: 15, ...source },
        ],
      });
      expect(result.success).toBe(true);
    },
  );

  it("accepts all six types together when they add up to 100", () => {
    const weights = EVALUATION_TYPES.map((evaluationType, index) => ({
      evaluationType,
      weight: index === 0 ? 50 : 10,
      sourcePeriodId: evaluationType.endsWith("_inventory") ? SOURCE_ID : null,
    }));
    expect(evaluationWeightsSchema.safeParse({ weights }).success).toBe(true);
  });

  it.each(["baseline_inventory", "end_inventory"])("requires the source inventory period of %s (test finding)", (evaluationType) => {
    for (const sourcePeriodId of [undefined, null]) {
      const result = evaluationWeightsSchema.safeParse({
        weights: [
          { evaluationType: "self", weight: 50 },
          { evaluationType, weight: 50, sourcePeriodId },
        ],
      });
      expect(result.success).toBe(false);
      expect(result.error?.issues).toContainEqual(
        expect.objectContaining({ path: ["weights", 1, "sourcePeriodId"], message: "Envanter dönemi seç." }),
      );
    }
  });

  it("accepts decimal weights that add up to 100", () => {
    const input = {
      weights: [
        { evaluationType: "teammate", weight: 33.3 },
        { evaluationType: "mentor", weight: 33.3 },
        { evaluationType: "self", weight: 33.4 },
      ],
    };
    expect(evaluationWeightsSchema.safeParse(input).success).toBe(true);
  });

  it.each([
    [90, [{ evaluationType: "teammate", weight: 60 }, { evaluationType: "self", weight: 30 }]],
    [110, [{ evaluationType: "teammate", weight: 60 }, { evaluationType: "self", weight: 50 }]],
  ])("rejects a total of %s and shows the current total (AC5)", (total, weights) => {
    expect(errors({ weights })?.fieldErrors.weights).toEqual([
      `Ağırlıkların toplamı %100 olmalıdır (şu an %${total}).`,
    ]);
  });

  it("writes a decimal total with a Turkish comma", () => {
    const weights = [
      { evaluationType: "teammate", weight: 50.5 },
      { evaluationType: "self", weight: 40 },
    ];
    expect(errors({ weights })?.fieldErrors.weights).toEqual([
      "Ağırlıkların toplamı %100 olmalıdır (şu an %90,5).",
    ]);
  });

  it.each([[[]], [undefined]])("requires at least one type: %j (AC3)", (weights) => {
    expect(errors({ weights })?.fieldErrors.weights).toEqual([
      "En az bir değerlendirme türü seç.",
    ]);
  });

  it.each(["peer", "program_team", "baselineInventory"])("rejects an unknown type: %s", (evaluationType) => {
    const result = evaluationWeightsSchema.safeParse({ weights: [{ evaluationType, weight: 100 }] });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.map((issue) => issue.message)).toContain("Geçersiz değerlendirme türü.");
  });

  it.each([0, -10, 101, Number.NaN])("rejects weight %s", (weight) => {
    const result = evaluationWeightsSchema.safeParse({
      weights: [{ evaluationType: "teammate", weight }],
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.map((issue) => issue.message)).toContain(
      "Ağırlık 0'dan büyük, en fazla 100 olmalıdır."
    );
  });

  it("rejects the same type twice (AC4)", () => {
    const weights = [
      { evaluationType: "teammate", weight: 50 },
      { evaluationType: "teammate", weight: 50 },
    ];
    expect(errors({ weights })?.fieldErrors.weights).toEqual([
      "Aynı değerlendirme türü birden fazla kez seçilemez.",
    ]);
  });

  it("reports a duplicate and a wrong total together", () => {
    const weights = [
      { evaluationType: "teammate", weight: 50 },
      { evaluationType: "teammate", weight: 20 },
    ];
    expect(errors({ weights })?.fieldErrors.weights).toEqual([
      "Aynı değerlendirme türü birden fazla kez seçilemez.",
      "Ağırlıkların toplamı %100 olmalıdır (şu an %70).",
    ]);
  });
});

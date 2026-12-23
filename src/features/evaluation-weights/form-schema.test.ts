import { describe, expect, it } from "vitest";

import {
  parsePercent,
  toFormValues,
  toWeightsInput,
  weightFormSchema,
  type WeightFormValues,
} from "./form-schema";

const SOURCE_ID = "22222222-2222-4222-8222-222222222222";

/** Checks the given types with their weights; inventory types get a source period unless `noSource`. */
function form(entries: Record<string, string>, { noSource = false } = {}): WeightFormValues {
  const values = toFormValues();
  for (const row of values.rows) {
    const weight = entries[row.evaluationType];
    if (weight !== undefined) {
      row.included = true;
      row.weight = weight;
      if (row.evaluationType.endsWith("_inventory") && !noSource) row.sourcePeriodId = SOURCE_ID;
    }
  }
  return values;
}

function issues(values: WeightFormValues) {
  const result = weightFormSchema.safeParse(values);
  return result.success ? [] : result.error.issues.map((issue) => [issue.path.join("."), issue.message]);
}

describe("parsePercent", () => {
  it.each([
    ["40", 40],
    ["33,3", 33.3],
    [" 25.5 ", 25.5],
  ])("reads %j as %s", (text, value) => {
    expect(parsePercent(text)).toBe(value);
  });

  it.each(["", "  ", "kırk"])("returns NaN for %j", (text) => {
    expect(parsePercent(text)).toBeNaN();
  });
});

describe("toFormValues", () => {
  it("lists all six types, unchecked, when nothing is saved (karar #91)", () => {
    const { rows } = toFormValues();
    expect(rows.map((row) => row.evaluationType)).toEqual([
      "self",
      "teammate",
      "mentor",
      "baseline_inventory",
      "end_inventory",
      "technical",
    ]);
    expect(rows.every((row) => !row.included && row.weight === "")).toBe(true);
  });

  it("checks saved types and shows their weight with a Turkish comma", () => {
    const { rows } = toFormValues([
      { evaluationType: "teammate", weight: 66.7 },
      { evaluationType: "mentor", weight: 33.3 },
    ]);
    expect(rows.filter((row) => row.included)).toEqual([
      { evaluationType: "teammate", included: true, weight: "66,7", sourcePeriodId: "" },
      { evaluationType: "mentor", included: true, weight: "33,3", sourcePeriodId: "" },
    ]);
  });
});

describe("inventory with a saved weight", () => {
  it("is checked and can be saved (karar #91)", () => {
    const saved = toFormValues([
      { evaluationType: "mentor", weight: 80 },
      { evaluationType: "baseline_inventory", weight: 20, sourcePeriodId: SOURCE_ID },
    ]);
    expect(saved.rows[3]).toEqual({
      evaluationType: "baseline_inventory",
      included: true,
      weight: "20",
      sourcePeriodId: SOURCE_ID,
    });
    expect(issues(saved)).toEqual([]);
  });

  it("cannot be saved without its source inventory period; the error is under the select", () => {
    expect(issues(form({ mentor: "80", baseline_inventory: "20" }, { noSource: true }))).toEqual([
      ["rows.3.sourcePeriodId", "Envanter dönemi seç."],
    ]);
  });
});

describe("toWeightsInput", () => {
  it("sends only the included types (AC3)", () => {
    const values = form({ teammate: "60", mentor: "40" });
    values.rows.find((row) => row.evaluationType === "self")!.weight = "10"; // typed but not included
    expect(toWeightsInput(values.rows)).toEqual({
      weights: [
        { evaluationType: "teammate", weight: 60 },
        { evaluationType: "mentor", weight: 40 },
      ],
    });
  });
});

describe("weightFormSchema", () => {
  it("accepts included types that add up to 100 (AC5)", () => {
    expect(issues(form({ teammate: "50", mentor: "30", self: "20" }))).toEqual([]);
  });

  it("puts a wrong weight on its own row", () => {
    // teammate is row 1, mentor is row 2 (order of EVALUATION_TYPES).
    expect(issues(form({ teammate: "100", mentor: "" }))).toContainEqual([
      "rows.2.weight",
      "Ağırlık 0'dan büyük, en fazla 100 olmalıdır.",
    ]);
  });

  it("accepts technical and inventory types (karar #91)", () => {
    expect(issues(form({ self: "40", technical: "20", baseline_inventory: "20", end_inventory: "20" }))).toEqual([]);
  });

  it("shows a wrong total for the whole list", () => {
    expect(issues(form({ teammate: "60", mentor: "30" }))).toEqual([
      ["rows", "Ağırlıkların toplamı %100 olmalıdır (şu an %90)."],
    ]);
  });

  it("asks for at least one type", () => {
    expect(issues(toFormValues())).toEqual([["rows", "En az bir değerlendirme türü seç."]]);
  });
});

describe("inventory source period in the form (karar #94)", () => {
  const INV = "22222222-2222-4222-8222-222222222222";

  it("keeps the saved sources and sends them only for inventory types (empty → null)", () => {
    const values = toFormValues([
      { evaluationType: "teammate", weight: 50 },
      { evaluationType: "baseline_inventory", weight: 25, sourcePeriodId: INV },
      { evaluationType: "end_inventory", weight: 25, sourcePeriodId: INV },
    ]);
    expect(values.rows[3].sourcePeriodId).toBe(INV);
    expect(toWeightsInput(values.rows)).toEqual({
      weights: [
        { evaluationType: "teammate", weight: 50 },
        { evaluationType: "baseline_inventory", weight: 25, sourcePeriodId: INV },
        { evaluationType: "end_inventory", weight: 25, sourcePeriodId: INV },
      ],
    });
    expect(issues(values)).toEqual([]);
    values.rows[4].sourcePeriodId = "";
    expect(toWeightsInput(values.rows).weights[2]).toEqual({ evaluationType: "end_inventory", weight: 25, sourcePeriodId: null });
  });
});

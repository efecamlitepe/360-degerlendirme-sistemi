import { describe, expect, it, vi } from "vitest";

import type { SprintWizardQuestionPool } from "./sprint-wizard-forms";
import {
  competencyWeightsError,
  defaultTypeWeights,
  effectiveCompetencyWeights,
  effectiveTypeWeights,
  parseWeightText,
  saveSprintWizardWeights,
  scoredCompetencies,
  typeWeightsError,
  weightedTypeKeys,
  weightsToSave,
  type SaveSprintWizardWeightsDeps,
} from "./sprint-wizard-weights";

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

// Öz + Akran share s1..s3 (İletişim) and s4 (Takım); a1 is Akran only; o1 is open ended.
const POOL: SprintWizardQuestionPool = [
  { id: "s1", raterTypes: ["self", "teammate", "mentor"], questionType: "scale", competencyId: "c-i", competencyName: "İletişim", body: "Açık iletişim kurar." },
  { id: "s2", raterTypes: ["self", "teammate", "mentor"], questionType: "multiple_choice", competencyId: "c-i", competencyName: "İletişim" },
  { id: "s3", raterTypes: ["self", "teammate", "mentor"], questionType: "scale", competencyId: "c-i", competencyName: "İletişim" },
  { id: "s4", raterTypes: ["self", "teammate", "mentor", "member_to_mentor"], questionType: "scale", competencyId: "c-t", competencyName: "Takım" },
  { id: "o1", raterTypes: ["teammate", "mentor"], questionType: "open_ended", competencyId: "c-i", competencyName: "İletişim" },
  { id: "a1", raterTypes: ["teammate"], questionType: "scale", competencyId: "c-i", competencyName: "İletişim" },
  { id: "m1", raterTypes: ["member_to_mentor"], questionType: "scale", competencyId: "c-m", competencyName: "Mentorluk" },
  { id: "l1", raterTypes: ["lead"], questionType: "scale", competencyId: "c-i", competencyName: "İletişim" },
];

describe("type weights", () => {
  it("weights only Öz, Akran and Mentor, in that order", () => {
    expect(weightedTypeKeys(["lead", "mentor", "technical", "self"])).toEqual(["self", "mentor"]);
  });

  it("defaults to 20 / 40 / 40, else equal shares", () => {
    expect(defaultTypeWeights(["self", "teammate", "mentor"])).toEqual({ self: "20", teammate: "40", mentor: "40" });
    expect(defaultTypeWeights(["self", "mentor"])).toEqual({ self: "50", mentor: "50" });
    expect(defaultTypeWeights(["teammate"])).toEqual({ teammate: "100" });
  });

  it("shows typed values over defaults, for the selected types only", () => {
    expect(effectiveTypeWeights(["self", "teammate", "mentor"], { self: "10", lead: "5" } as never)).toEqual({
      self: "10",
      teammate: "40",
      mentor: "40",
    });
    expect(effectiveTypeWeights(["lead"], { self: "10" })).toEqual({});
  });

  it("asks for a total of 100 and values in range", () => {
    const all = ["self", "teammate", "mentor"] as const;
    expect(typeWeightsError(all, {})).toBeNull();
    expect(typeWeightsError(all, { self: "10", teammate: "40", mentor: "35" })).toBe(
      "Ağırlıkların toplamı %100 olmalıdır (şu an %85).",
    );
    expect(typeWeightsError(all, { self: "33.33", teammate: "33,33", mentor: "33.34" })).toBeNull();
    expect(typeWeightsError(all, { self: "0", teammate: "60", mentor: "40" })).toBe(
      "Ağırlık 0'dan büyük, en fazla 100 olmalıdır.",
    );
    expect(typeWeightsError(all, { self: "", teammate: "60", mentor: "40" })).toBe(
      "Ağırlık 0'dan büyük, en fazla 100 olmalıdır.",
    );
    expect(typeWeightsError(["lead"], {})).toBeNull();
  });

  it("parses typed numbers with a dot or a comma", () => {
    expect(parseWeightText("12,5")).toBe(12.5);
    expect(parseWeightText(" 40 ")).toBe(40);
    expect(parseWeightText("-1")).toBeNull();
    expect(parseWeightText("abc")).toBeNull();
    expect(parseWeightText(undefined)).toBeNull();
  });
});

describe("competency weights (PO, 23 Ara)", () => {
  const ILETISIM = { id: "c-i", name: "İletişim" };
  const TAKIM = { id: "c-t", name: "Takım" };

  it("lists each scored competency once, also when several types ask it", () => {
    expect(scoredCompetencies(["self", "teammate", "mentor"], POOL, {})).toEqual([ILETISIM, TAKIM]);
  });

  it("leaves out unscored questions, other relations and removed questions", () => {
    expect(scoredCompetencies(["teammate"], POOL, { teammate: ["o1"] })).toEqual([]);
    // Üye → Mentor is about the mentor, not in the participant's score.
    expect(scoredCompetencies(["mentor"], POOL, { mentor: ["m1", "s4"] })).toEqual([TAKIM]);
    expect(scoredCompetencies(["lead"], POOL, {})).toEqual([]);
  });

  it("defaults to equal shares that add up to 100, whatever the question counts", () => {
    const three = [ILETISIM, TAKIM, { id: "c-x", name: "Üçüncü" }];
    expect(effectiveCompetencyWeights(three, {})).toEqual({ "c-i": "33.33", "c-t": "33.33", "c-x": "33.34" });
    expect(competencyWeightsError(three, {})).toBeNull();
    // The case of the old question weights: a type with other question counts is no problem.
    expect(competencyWeightsError(scoredCompetencies(["self", "teammate"], POOL, {}), {})).toBeNull();
  });

  it("shows typed values for the listed competencies only", () => {
    expect(effectiveCompetencyWeights([ILETISIM], { "c-i": "70", "c-t": "5" })).toEqual({ "c-i": "70" });
  });

  it("asks for a total of 100 and values in range", () => {
    const both = [ILETISIM, TAKIM];
    expect(competencyWeightsError(both, { "c-i": "70", "c-t": "30" })).toBeNull();
    expect(competencyWeightsError(both, { "c-i": "70" })).toBe("Yetkinlik ağırlıklarının toplamı %100 olmalıdır (şu an %120).");
    expect(competencyWeightsError(both, { "c-i": "0", "c-t": "100" })).toBe(
      "Yetkinlik ağırlığı 0'dan büyük, en fazla 100 olmalıdır.",
    );
    expect(competencyWeightsError([], {})).toBeNull();
  });
});

describe("weightsToSave", () => {
  it("gives the type and competency weights as numbers", () => {
    const competencies = scoredCompetencies(["self", "lead"], POOL, {});
    expect(weightsToSave(["self", "lead"], {}, competencies, { "c-i": "60", "c-t": "40" })).toEqual({
      typeWeights: [{ evaluationType: "self", weight: 100 }],
      competencyWeights: [
        { competencyId: "c-i", weight: 60 },
        { competencyId: "c-t", weight: 40 },
      ],
    });
  });
});

describe("saveSprintWizardWeights", () => {
  const PERIOD = ID(9);
  const input = {
    typeWeights: [
      { evaluationType: "self", weight: 20 },
      { evaluationType: "teammate", weight: 80 },
    ],
    competencyWeights: [
      { competencyId: ID(1), weight: 60 },
      { competencyId: ID(2), weight: 40 },
    ],
  };
  function deps(overrides: Partial<SaveSprintWizardWeightsDeps> = {}): SaveSprintWizardWeightsDeps {
    return {
      authorize: vi.fn(async () => ({ ok: true as const })),
      readPeriod: vi.fn(async () => ({
        status: "draft",
        competencyIds: [ID(1), ID(1), ID(2), ID(3)],
      })),
      writeCompetencyWeights: vi.fn(async () => {}),
      writeTypeWeights: vi.fn(async () => {}),
      logError: vi.fn(),
      ...overrides,
    };
  }

  it("writes the competency weights, then the type weights", async () => {
    const d = deps();
    expect(await saveSprintWizardWeights(PERIOD, input, d)).toEqual({ ok: true, data: undefined });
    expect(d.writeCompetencyWeights).toHaveBeenCalledWith(PERIOD, input.competencyWeights);
    expect(d.writeTypeWeights).toHaveBeenCalledWith(PERIOD, input.typeWeights);
  });

  it("refuses competency weights that do not add up to 100, repeat, or are not asked in the period", async () => {
    const d = deps();
    const save = (competencyWeights: { competencyId: string; weight: number }[]) =>
      saveSprintWizardWeights(PERIOD, { ...input, competencyWeights }, d);
    expect(await save([{ competencyId: ID(1), weight: 60 }])).toEqual({
      ok: false,
      message: "Yetkinlik ağırlıklarının toplamı %100 olmalıdır (şu an %60).",
    });
    expect(await save([{ competencyId: ID(1), weight: 50 }, { competencyId: ID(1), weight: 50 }])).toMatchObject({ ok: false });
    expect(await save([{ competencyId: ID(8), weight: 100 }])).toEqual({ ok: false, message: "Puan ağırlıkları kaydedilemedi." });
    expect(d.writeCompetencyWeights).not.toHaveBeenCalled();
    expect(d.writeTypeWeights).not.toHaveBeenCalled();
  });

  it("checks the permission before anything else", async () => {
    const d = deps({ authorize: vi.fn(async () => ({ ok: false as const, message: "Yetkin yok." })) });
    expect(await saveSprintWizardWeights(PERIOD, input, d)).toEqual({ ok: false, message: "Yetkin yok." });
    expect(d.readPeriod).not.toHaveBeenCalled();
  });

  it("refuses a total other than 100 with the same message as the screen", async () => {
    const d = deps();
    const result = await saveSprintWizardWeights(
      PERIOD,
      { ...input, typeWeights: [{ evaluationType: "self", weight: 20 }] },
      d,
    );
    expect(result).toEqual({ ok: false, message: "Ağırlıkların toplamı %100 olmalıdır (şu an %20)." });
    expect(d.writeTypeWeights).not.toHaveBeenCalled();
  });

  it("writes nothing into a period that is not a draft any more", async () => {
    const d = deps({ readPeriod: vi.fn(async () => ({ status: "active", competencyIds: [] })) });
    expect(await saveSprintWizardWeights(PERIOD, input, d)).toEqual({ ok: false, message: "Puan ağırlıkları kaydedilemedi." });
    expect(d.writeCompetencyWeights).not.toHaveBeenCalled();
  });

  it("logs a database error and returns a plain message", async () => {
    const d = deps({ writeTypeWeights: vi.fn(async () => Promise.reject(new Error("db"))) });
    expect(await saveSprintWizardWeights(PERIOD, input, d)).toEqual({ ok: false, message: "Puan ağırlıkları kaydedilemedi." });
    expect(d.logError).toHaveBeenCalled();
  });

  it("allows no type weights (no scored type selected)", async () => {
    const d = deps();
    expect(await saveSprintWizardWeights(PERIOD, { typeWeights: [], competencyWeights: [] }, d)).toEqual({
      ok: true,
      data: undefined,
    });
    expect(d.writeTypeWeights).not.toHaveBeenCalled();
    expect(d.writeCompetencyWeights).not.toHaveBeenCalled();
  });
});

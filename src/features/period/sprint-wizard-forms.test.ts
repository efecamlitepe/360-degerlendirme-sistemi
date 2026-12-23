import { describe, expect, it, vi } from "vitest";

import {
  applyPickedQuestions,
  canPickQuestions,
  defaultQuestionIds,
  extendQuestionPool,
  hasOwnQuestions,
  loadSprintWizardFormPreview,
  loadSprintWizardQuestionPool,
  moveShownQuestion,
  previewQuestionsFor,
  previewRelations,
  questionIdsToCopy,
  mergeOrders,
  removeQuestionFromEvaluation,
  SPRINT_WIZARD_FORM_PREVIEW_MESSAGES,
  SPRINT_WIZARD_FORMS_MESSAGES,
  type SprintWizardQuestionPool,
  pickerRelations,
  shareQuestionsAcrossTypes,
  toQuestionPool,
  typeQuestionIds,
  typeQuestionsSummary,
  noQuestionsBlocker,
  typesWithoutQuestions,
} from "./sprint-wizard-forms";

// The bank in its own order (created_at, id).
const POOL: SprintWizardQuestionPool = [
  { id: "t1", raterTypes: ["teammate"] },
  { id: "s1", raterTypes: ["self", "teammate"] },
  { id: "m1", raterTypes: ["member_to_mentor"] },
  { id: "t2", raterTypes: ["teammate"] },
];

// Efe (21 Ara): no form select; a type asks its picked questions or its bank questions.
describe("mergeOrders", () => {
  it("keeps every list's order; a question only one type asks stays in its place", () => {
    // Akran moved its open ended o1 between s1 and s2 (E1: it used to go to the end).
    expect(mergeOrders([["s1", "s2", "s3"], ["s1", "o1", "s2", "s3", "o2"]])).toEqual(["s1", "o1", "s2", "s3", "o2"]);
  });

  it("settles lists that disagree by the first seen, and keeps every question once", () => {
    expect(mergeOrders([["a", "b"], ["b", "a", "c"]])).toEqual(["a", "b", "c"]);
    expect(mergeOrders([[], ["x"], ["x", "y"]])).toEqual(["x", "y"]);
  });
});

describe("questions of a type", () => {
  it("defaults to the type's active bank questions in the bank's order (either direction counts)", () => {
    expect(defaultQuestionIds(POOL, "teammate")).toEqual(["t1", "s1", "t2"]);
    expect(defaultQuestionIds(POOL, "self")).toEqual(["s1"]);
    expect(defaultQuestionIds(POOL, "mentor")).toEqual(["m1"]);
    expect(defaultQuestionIds(POOL, "technical")).toEqual([]);
  });

  it("uses the type's own list when it has one, an empty one included", () => {
    expect(typeQuestionIds(POOL, {}, "teammate")).toEqual(["t1", "s1", "t2"]);
    expect(typeQuestionIds(POOL, { teammate: ["t2", "t1"] }, "teammate")).toEqual(["t2", "t1"]);
    expect(typeQuestionIds(POOL, { teammate: [] }, "teammate")).toEqual([]);
    expect(hasOwnQuestions({ teammate: [] }, "teammate")).toBe(true);
    expect(hasOwnQuestions({}, "teammate")).toBe(false);
  });

  it("summarises the count and where the questions come from", () => {
    expect(typeQuestionsSummary(POOL, {}, "teammate")).toBe("3 soru · Soru havuzu");
    expect(typeQuestionsSummary(POOL, { teammate: ["t1", "t2"] }, "teammate")).toBe("2 soru · Seçilen sorular");
    expect(typeQuestionsSummary(POOL, {}, "technical")).toBe("Soru yok · Soru havuzu");
  });

  it("copies every selected type's questions once each, keeping every type's order, defaults included", () => {
    // Akran asks t1, s1, t2; Öz only s1: s1 is copied once, in its place in Akran.
    expect(questionIdsToCopy(["teammate", "self"], POOL, {})).toEqual(["t1", "s1", "t2"]);
    // An own list keeps its order; a type that is not selected is not copied.
    expect(questionIdsToCopy(["teammate"], POOL, { teammate: ["t2", "t1"], mentor: ["m1"] })).toEqual(["t2", "t1"]);
    // Every question taken out: nothing for that type.
    expect(questionIdsToCopy(["teammate"], POOL, { teammate: [] })).toEqual([]);
  });

  it("the picker offers the type's relations; İlerleme anketi, Lead and Teknik cannot pick", () => {
    expect(pickerRelations("self")).toEqual(["self"]);
    expect(pickerRelations("teammate")).toEqual(["teammate"]);
    expect(pickerRelations("mentor")).toEqual(["mentor", "member_to_mentor"]);
    for (const key of ["progress_survey", "lead", "technical"] as const) {
      expect(pickerRelations(key)).toEqual([]);
      expect(canPickQuestions(key)).toBe(false);
    }
  });

  it("leaves out picks that do not fit the type or left the active bank: not counted, not copied", () => {
    const picked = { lead: ["s1"], technical: ["t1"], self: ["t1", "s1", "gone"], mentor: ["m1", "t2"] };
    expect(typeQuestionIds(POOL, picked, "lead")).toEqual([]);
    expect(typeQuestionIds(POOL, picked, "self")).toEqual(["s1"]);
    expect(typeQuestionIds(POOL, picked, "mentor")).toEqual(["m1"]);
    expect(questionIdsToCopy(["self", "lead", "technical", "mentor"], POOL, picked)).toEqual(["s1", "m1"]);
    expect(typesWithoutQuestions(POOL, picked, ["self", "lead", "technical"])).toEqual(["lead", "technical"]);
  });
});

// Kontrol step edits (Efe, 21 Ara).
describe("editing a type's questions", () => {
  it("moves a question up or down; the type's default becomes its own list", () => {
    const shown = ["t1", "s1", "t2"];
    expect(moveShownQuestion(POOL, {}, "teammate", shown, "s1", -1)).toEqual({ teammate: ["s1", "t1", "t2"] });
    expect(moveShownQuestion(POOL, { teammate: ["t2", "t1"] }, "teammate", ["t2", "t1"], "t2", 1)).toEqual({
      teammate: ["t1", "t2"],
    });
  });

  it("swaps with the shown neighbour, skipping questions of the other relation", () => {
    // Mentor: m1 is Üye → Mentor; f1 and f2 are Mentor → Üye. Shown: the Mentor → Üye ones.
    const pool = [...POOL, { id: "f1", raterTypes: ["mentor"] }, { id: "f2", raterTypes: ["mentor"] }];
    const selected = { mentor: ["f1", "m1", "f2"] };
    expect(moveShownQuestion(pool, selected, "mentor", ["f1", "f2"], "f2", -1)).toEqual({ mentor: ["f2", "m1", "f1"] });
  });

  it("swaps a shared question in every type that asks both (one position per period)", () => {
    const shared: SprintWizardQuestionPool = [
      { id: "a", raterTypes: ["self", "teammate"] },
      { id: "b", raterTypes: ["self", "teammate"] },
      { id: "o", raterTypes: ["teammate"] },
    ];
    // Moved in Akran: Öz follows, and the copy keeps the new order (E1, test 21 Ara).
    const moved = moveShownQuestion(shared, {}, "teammate", ["a", "b", "o"], "a", 1);
    expect(moved).toEqual({ self: ["b", "a"], teammate: ["b", "a", "o"] });
    expect(questionIdsToCopy(["self", "teammate"], shared, moved)).toEqual(["b", "a", "o"]);
  });

  it("does nothing at an end or for a question that is not shown", () => {
    const selected = { teammate: ["t1", "t2"] };
    const shown = ["t1", "t2"];
    expect(moveShownQuestion(POOL, selected, "teammate", shown, "t1", -1)).toBe(selected);
    expect(moveShownQuestion(POOL, selected, "teammate", shown, "t2", 1)).toBe(selected);
    expect(moveShownQuestion(POOL, selected, "teammate", shown, "m1", 1)).toBe(selected);
  });

  it("takes a question out of every type that asks it; other types keep their default", () => {
    // s1 is asked by Öz and Akran (both by default): both get their own list without it.
    expect(removeQuestionFromEvaluation(POOL, {}, "s1")).toEqual({ self: [], teammate: ["t1", "t2"] });
    // An own list loses it too; Mentor never asked it and stays on the default.
    expect(removeQuestionFromEvaluation(POOL, { teammate: ["s1", "t2"] }, "s1")).toEqual({ self: [], teammate: ["t2"] });
    expect(questionIdsToCopy(["self", "teammate", "mentor"], POOL, removeQuestionFromEvaluation(POOL, {}, "s1"))).toEqual([
      "t1",
      "t2",
      "m1",
    ]);
  });
});

// A period has one copy of a question, asked by every type it fits.
describe("questions shared by several types", () => {
  it("a question asked in one selected type is in the other selected types it fits", () => {
    // Akran's own list has no s1, but Öz asks it and s1 also has the Akran relation.
    const selected = { teammate: ["t1"] };
    expect(shareQuestionsAcrossTypes(POOL, selected, ["self", "teammate"])).toEqual({ teammate: ["t1", "s1"] });
    // Öz not selected: s1 is not copied, so Akran does not get it.
    expect(shareQuestionsAcrossTypes(POOL, selected, ["teammate"])).toBe(selected);
    expect(shareQuestionsAcrossTypes(POOL, {}, ["self", "teammate"])).toEqual({});
  });

  it("unticking a shared question in the picker takes it out of every type", () => {
    const next = applyPickedQuestions(POOL, {}, "teammate", ["t2", "t1"]);
    expect(next).toEqual({ teammate: ["t2", "t1"], self: [] });
    expect(questionIdsToCopy(["self", "teammate"], POOL, shareQuestionsAcrossTypes(POOL, next, ["self", "teammate"]))).toEqual(["t2", "t1"]);
  });

  it("does not pick for a type without a bank relation", () => {
    const selected = {};
    expect(applyPickedQuestions(POOL, selected, "lead", ["t1"])).toBe(selected);
  });

  it("keeps a picked question that was added to the bank after the page was opened", () => {
    const pool = extendQuestionPool(POOL, [{ id: "new", raterTypes: ["self"] }, POOL[0]]);
    expect(pool.map((question) => question.id)).toEqual(["t1", "s1", "m1", "t2", "new"]);
    expect(typeQuestionIds(pool, applyPickedQuestions(pool, {}, "self", ["s1", "new"]), "self")).toEqual(["s1", "new"]);
    expect(extendQuestionPool(POOL, [POOL[0]])).toBe(POOL);
  });
});

describe("toQuestionPool", () => {
  it("leaves out questions of a competency that is no longer used: a period cannot take them", () => {
    const row = (id: string, competency_id: string | null) => ({
      id,
      rater_types: ["self"],
      question_type: "scale",
      competency_id,
      body: `Soru ${id}`,
    });
    const pool = toQuestionPool(
      [row("q1", "active"), row("q2", "passive"), row("q3", null)],
      [
        { id: "active", name: "İletişim", is_active: true },
        { id: "passive", name: "Eski", is_active: false },
      ],
    );
    expect(pool).toEqual([
      { id: "q1", raterTypes: ["self"], questionType: "scale", competencyId: "active", competencyName: "İletişim", body: "Soru q1" },
    ]);
  });
});

describe("loadSprintWizardQuestionPool", () => {
  it("checks permission before reading", async () => {
    const readPool = vi.fn();
    const result = await loadSprintWizardQuestionPool({
      authorize: async () => ({ ok: false, message: "Yetkin yok." }),
      readPool,
    });
    expect(result).toEqual({ ok: false, message: "Yetkin yok." });
    expect(readPool).not.toHaveBeenCalled();
  });

  it("returns the bank", async () => {
    const result = await loadSprintWizardQuestionPool({ authorize: async () => ({ ok: true }), readPool: async () => POOL });
    expect(result).toEqual({ ok: true, data: POOL });
  });

  it("hides read errors behind a Turkish message", async () => {
    const logError = vi.fn();
    const result = await loadSprintWizardQuestionPool({
      authorize: async () => ({ ok: true }),
      readPool: async () => {
        throw new Error("relation does not exist");
      },
      logError,
    });
    expect(result).toEqual({ ok: false, message: SPRINT_WIZARD_FORMS_MESSAGES.unexpected });
    expect(logError).toHaveBeenCalledOnce();
  });
});

describe("form preview (Efe, 21 Ara)", () => {
  const ID = "0b6f3c2e-6d1a-4c1e-9a52-3f1d2b7c8e90";
  const q = (id: string, raterTypes: string[] = ["teammate"]) => ({
    id,
    body: `Soru ${id}`,
    position: 1,
    question_type: "scale" as const,
    competencyName: null,
    options: [],
    raterTypes,
  });

  it("previewRelations / previewQuestionsFor: one relation's questions, numbered again", () => {
    const questions = [q("r1", ["member_to_mentor"]), q("f1", ["mentor"]), q("f2", ["mentor"])];
    // The type's order: forward (mentor → üye) first.
    expect(previewRelations("mentor", questions)).toEqual(["mentor", "member_to_mentor"]);
    const forward = previewQuestionsFor(questions, "mentor");
    expect(forward.map((item) => [item.id, item.position])).toEqual([
      ["f1", 1],
      ["f2", 2],
    ]);
    expect(forward[0]).not.toHaveProperty("raterTypes");
    expect(previewQuestionsFor(questions, "member_to_mentor").map((item) => item.id)).toEqual(["r1"]);
    expect(previewRelations("technical", questions)).toEqual([]);
  });

  it("loadSprintWizardFormPreview: permission first, then the input, then only the type's questions", async () => {
    const readQuestions = vi.fn(async () => [q("t1"), q("m1", ["mentor"]), q("s1", ["self", "teammate"])]);
    const ok = await loadSprintWizardFormPreview(
      { typeKey: "teammate", questionIds: [ID] },
      { authorize: async () => ({ ok: true }), readQuestions },
    );
    expect(readQuestions).toHaveBeenCalledWith({ typeKey: "teammate", questionIds: [ID] });
    expect(ok.ok && ok.data.map((item) => item.id)).toEqual(["t1", "s1"]);

    // Denied: nothing is read, the guard's message is returned.
    const denied = vi.fn();
    expect(
      await loadSprintWizardFormPreview({ typeKey: "mentor", questionIds: [ID] }, {
        authorize: async () => ({ ok: false, message: "Yetkin yok." }),
        readQuestions: denied,
      }),
    ).toEqual({ ok: false, message: "Yetkin yok." });
    expect(denied).not.toHaveBeenCalled();

    // Bad input (unknown type, id not a uuid, no ids): a message, nothing read.
    for (const input of [
      { typeKey: "nope", questionIds: [ID] },
      { typeKey: "self", questionIds: ["x"] },
      { typeKey: "self", questionIds: [] },
    ]) {
      expect(
        await loadSprintWizardFormPreview(input, { authorize: async () => ({ ok: true }), readQuestions: denied }),
      ).toEqual({ ok: false, message: SPRINT_WIZARD_FORM_PREVIEW_MESSAGES.invalid });
    }
    expect(denied).not.toHaveBeenCalled();

    // A read error is logged and becomes a Turkish message without details.
    const logError = vi.fn();
    expect(
      await loadSprintWizardFormPreview({ typeKey: "self", questionIds: [ID] }, {
        authorize: async () => ({ ok: true }),
        readQuestions: async () => {
          throw new Error("db");
        },
        logError,
      }),
    ).toEqual({ ok: false, message: SPRINT_WIZARD_FORM_PREVIEW_MESSAGES.unexpected });
    expect(logError).toHaveBeenCalledOnce();
  });
});

describe("typesWithoutQuestions / noQuestionsBlocker (PR #209 review K-7)", () => {
  it("names the selected types that would ask no question", () => {
    const pool = [{ id: "t1", raterTypes: ["teammate"] }];
    expect(typesWithoutQuestions(pool, {}, ["teammate", "technical"])).toEqual(["technical"]);
    // Every question taken out of a type: it asks none.
    expect(typesWithoutQuestions(pool, { teammate: [] }, ["teammate"])).toEqual(["teammate"]);
    expect(noQuestionsBlocker([])).toBeNull();
    expect(noQuestionsBlocker(["technical"])).toContain("Soru havuzunda aktif sorusu olmayan tür: Teknik");
    // Nothing can be picked for Teknik, so the way out is the Türler step; Akran can pick.
    expect(noQuestionsBlocker(["teammate", "technical"])).toContain("Teknik için soru seçilemez; Türler adımında");
    expect(noQuestionsBlocker(["teammate"])).not.toContain("Türler adımında");
  });
});

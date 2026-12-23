import { describe, expect, it, vi } from "vitest";

import { type AddQuestionDeps, addQuestionToSet, ADD_QUESTION_MESSAGES } from "./question-set";
import { newInventoryQuestion } from "./inventory-question-form";

const existing = {
  locked_at: null,
  inventory_set_questions: [
    { position: 1, section: "Teknik", body: "Kod yazarken testi önceden düşünürüm.", question_type: "multiple_choice",
      allow_multiple: false, is_scored: true, options: [1, 2, 3, 4, 5].map((s) => ({ label: String(s), score: s })) },
  ],
};

function deps(overrides: Partial<Omit<AddQuestionDeps, "saveSet" | "appendQuestions">> = {}) {
  return {
    authorize: vi.fn<AddQuestionDeps["authorize"]>(async () => ({ ok: true })),
    getSet: vi.fn<AddQuestionDeps["getSet"]>(async () => existing),
    logError: vi.fn<AddQuestionDeps["logError"]>(),
    ...overrides,
    saveSet: vi.fn<AddQuestionDeps["saveSet"]>(async () => {}),
    appendQuestions: vi.fn<AddQuestionDeps["appendQuestions"]>(async () => {}),
  };
}

const question = { ...newInventoryQuestion("İletişim"), body: "Fikrimi toplantıda açıkça söylerim." };

describe("addQuestionToSet", () => {
  it("saves the existing questions with the new one at the end", async () => {
    const d = deps();
    expect(await addQuestionToSet(2, { questions: [question] }, d)).toEqual({ ok: true, data: undefined });
    const saved = d.saveSet.mock.calls[0][1];
    expect(saved.map((q) => q.body)).toEqual(["Kod yazarken testi önceden düşünürüm.", "Fikrimi toplantıda açıkça söylerim."]);
    expect(saved[1]).toMatchObject({ section: "İletişim", question_type: "multiple_choice", is_scored: true });
    expect(saved[1].options.map((o) => o.score)).toEqual([1, 2, 3, 4, 5]);
  });

  it("starts a set when the iteration has none", async () => {
    const d = deps({ getSet: async () => null });
    expect((await addQuestionToSet(2, { questions: [question] }, d)).ok).toBe(true);
    expect(d.saveSet.mock.calls[0][1]).toHaveLength(1);
  });

  it("adds only the new question to a locked set, without saving the existing ones again", async () => {
    const d = deps({ getSet: async () => ({ ...existing, locked_at: "2026-11-16T06:00:00Z" }) });
    expect(await addQuestionToSet(2, { questions: [question] }, d)).toEqual({ ok: true, data: undefined });
    expect(d.saveSet).not.toHaveBeenCalled();
    expect(d.appendQuestions.mock.calls[0][0]).toBe(2);
    expect(d.appendQuestions.mock.calls[0][1].map((q) => q.body)).toEqual([question.body]);
  });

  it("returns a field error when the text is already in the set", async () => {
    const d = deps();
    const result = await addQuestionToSet(2, { questions: [{ ...question, body: "Kod yazarken testi önceden düşünürüm." }] }, d);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.fieldErrors?.body?.length).toBeGreaterThan(0);
    expect(d.saveSet).not.toHaveBeenCalled();
  });

  it("returns field errors for an empty section and text", async () => {
    const result = await addQuestionToSet(2, { questions: [{ ...question, section: "", body: "" }] }, deps());
    expect(!result.ok && Object.keys(result.fieldErrors ?? {}).toSorted()).toEqual(["body", "section"]);
  });

  it("checks access and the iteration first", async () => {
    const denied = deps({ authorize: async () => ({ ok: false, message: "Yetkin yok." }) });
    expect(await addQuestionToSet(2, { questions: [question] }, denied)).toEqual({ ok: false, message: "Yetkin yok." });
    expect(await addQuestionToSet("x", { questions: [question] }, deps())).toEqual({
      ok: false,
      message: ADD_QUESTION_MESSAGES.noIteration,
    });
  });
});

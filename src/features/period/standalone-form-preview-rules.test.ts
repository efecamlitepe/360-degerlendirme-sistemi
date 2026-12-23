import { describe, expect, it, vi } from "vitest";

import { parseStoredOptions } from "@/features/question-bank/schemas";

import { CANNOT_EVALUATE_LABEL, type EvaluationOption, type QuestionType } from "./evaluation-form-types";
import type { SprintWizardPreviewQuestion } from "./sprint-wizard-forms";
import {
  answeredLabel,
  answerQuestion,
  arrowTarget,
  CHOICE_QUESTION_LABEL,
  compactPreviewCategories,
  isAnswered,
  isOptionAnswer,
  loadStandaloneFormPreview,
  uniqueQuestionIds,
  OPEN_ANSWER_PLACEHOLDER,
  OPEN_QUESTION_LABEL,
  optionLetter,
  textAnswer,
  toggleCollapsed,
  TRUE_FALSE_QUESTION_LABEL,
  UNCATEGORIZED_LABEL,
  UNKNOWN_ANSWER_LABEL,
} from "./standalone-form-preview-rules";

const question = (
  id: string,
  competencyName: string | null,
  raterTypes: string[] = ["self"],
  questionType: QuestionType = "scale",
  options: EvaluationOption[] = [],
): SprintWizardPreviewQuestion => ({
  id,
  body: `Soru ${id}`,
  position: 1,
  question_type: questionType,
  competencyName,
  options,
  raterTypes,
});

const option = (id: string, label: string, position: number): EvaluationOption => ({
  id,
  label,
  position,
  score: null,
  next_question_id: null,
  ends_form: false,
});

const SELF = { kind: "type", typeKey: "self" } as const;
const scale = (id: string) => ({ id, body: `Soru ${id}`, kind: "scale" as const });

describe("compactPreviewCategories", () => {
  it("groups the form's real 1–5 questions by competency, in the order they appear", () => {
    const categories = compactPreviewCategories(SELF, [
      question("1", "İletişim"),
      question("2", "Sorumluluk"),
      question("3", "İletişim"),
      question("4", " Gelişim "),
      question("5", null),
      question("6", "Takım çalışması", ["self"], "open_ended"),
      question("7", "Takım çalışması", ["teammate"]),
    ]);
    expect(categories).toEqual([
      { name: "İletişim", questions: [scale("1"), scale("3")] },
      { name: "Sorumluluk", questions: [scale("2")] },
      { name: "Gelişim", questions: [scale("4")] },
      { name: UNCATEGORIZED_LABEL, questions: [scale("5")] },
      // 062: open ended questions are shown too.
      { name: "Takım çalışması", questions: [{ id: "6", body: "Soru 6", kind: "open" }] },
    ]);
  });

  it("shows the type's first relation with questions (Mentor → Üye before Üye → Mentor)", () => {
    const categories = compactPreviewCategories({ kind: "type", typeKey: "mentor" }, [
      question("b", "Geri bildirim", ["member_to_mentor"]),
      question("a", "Teknik", ["mentor"]),
    ]);
    expect(categories.map((category) => category.name)).toEqual(["Teknik"]);
  });

  it("is empty without questions; a multiple choice question without options is left out", () => {
    expect(compactPreviewCategories(SELF, [])).toEqual([]);
    expect(compactPreviewCategories(SELF, [question("3", "İletişim", ["self"], "multiple_choice")])).toEqual([]);
  });

  it("shows open ended and true/false questions with the others, in order (062)", () => {
    const categories = compactPreviewCategories(SELF, [
      question("1", "İletişim"),
      question("2", "İletişim", ["self"], "open_ended"),
      question("3", "İletişim", ["self"], "true_false", [option("f", "Yanlış", 2), option("t", "Doğru", 1)]),
      question("4", "İletişim", ["self"], "multiple_choice", [option("a", "Evet", 1)]),
    ]);
    expect(categories).toEqual([
      {
        name: "İletişim",
        questions: [
          scale("1"),
          { id: "2", body: "Soru 2", kind: "open" },
          {
            id: "3",
            body: "Soru 3",
            kind: "true_false",
            options: [
              { id: "t", label: "Doğru" },
              { id: "f", label: "Yanlış" },
            ],
          },
          { id: "4", body: "Soru 4", kind: "choice", options: [{ id: "a", label: "Evet" }] },
        ],
      },
    ]);
    expect(TRUE_FALSE_QUESTION_LABEL).toBe("Doğru / Yanlış");
    expect(OPEN_QUESTION_LABEL).toBe("Açık uçlu");
    expect(OPEN_ANSWER_PLACEHOLDER).toBe("Yanıtını yaz");
  });

  it("gives a true/false question without option rows the two answers Doğru and Yanlış", () => {
    const [category] = compactPreviewCategories(SELF, [question("1", null, ["self"], "true_false")]);
    expect(category?.questions).toEqual([
      {
        id: "1",
        body: "Soru 1",
        kind: "true_false",
        options: [
          { id: "true", label: "Doğru" },
          { id: "false", label: "Yanlış" },
        ],
      },
    ]);
  });

  it("shows multiple choice questions with their real options in order (060), next to scale ones", () => {
    const categories = compactPreviewCategories(SELF, [
      question("1", "İletişim"),
      question("2", "İletişim", ["self"], "multiple_choice", [
        option("o3", "Bazen", 3),
        option("o1", "Her zaman", 1),
        option("o2", "Çoğu zaman", 2),
        option("o4", "Nadiren", 4),
      ]),
    ]);
    expect(categories).toEqual([
      {
        name: "İletişim",
        questions: [
          scale("1"),
          {
            id: "2",
            body: "Soru 2",
            kind: "choice",
            options: [
              { id: "o1", label: "Her zaman" },
              { id: "o2", label: "Çoğu zaman" },
              { id: "o3", label: "Bazen" },
              { id: "o4", label: "Nadiren" },
            ],
          },
        ],
      },
    ]);
    expect(CHOICE_QUESTION_LABEL).toBe("Çoktan seçmeli");
  });

  it("shows a form's picked questions of every relation, or only the subject's (060)", () => {
    const loaded = [
      question("t", "İletişim", ["teammate"]),
      question("m", "İletişim", ["mentor"], "multiple_choice", [option("a", "Evet", 1)]),
      question("s", "İletişim", ["self", "teammate"]),
      question("t", "İletişim", ["teammate"]),
    ];
    const ids = (relation: string | null) =>
      compactPreviewCategories({ kind: "picked", relation }, loaded).flatMap((category) =>
        category.questions.map((item) => item.id),
      );
    expect(ids(null)).toEqual(["t", "m", "s"]);
    expect(ids("teammate")).toEqual(["t", "s"]);
    expect(ids("self")).toEqual(["s"]);
    // As a ready Öz form only the self questions would show.
    expect(compactPreviewCategories(SELF, loaded).flatMap((category) => category.questions.map((item) => item.id))).toEqual(["s"]);
  });

  it("shows a multiple choice question whose bank options are plain strings as A, B, C (064)", () => {
    // The wizard's reader (bankOptions) turns the stored options into rows like this.
    const id = "5eed7000-0000-4000-8000-0000000000b1";
    const options = parseStoredOptions(["Nadiren", "Bazen", "Sık sık"]).map((stored, index) =>
      option(`${id}:${index}`, stored.label, index + 1),
    );
    const categories = compactPreviewCategories({ kind: "picked", relation: null }, [
      question(id, "İletişim", ["teammate"], "multiple_choice", options),
    ]);
    const row = categories[0]?.questions[0];
    if (row?.kind !== "choice") throw new Error(`expected a choice row, got ${row?.kind}`);
    expect(row.options.map((item, index) => `${optionLetter(index)} ${item.label}`)).toEqual([
      "A Nadiren",
      "B Bazen",
      "C Sık sık",
    ]);
  });

  it("letters the options A, B, C…", () => {
    expect([0, 1, 2, 3].map(optionLetter)).toEqual(["A", "B", "C", "D"]);
    expect(optionLetter(25)).toBe("Z");
    expect(optionLetter(26)).toBe("27");
  });
});

describe("answers, counter and collapsing", () => {
  const CATEGORY = {
    name: "İletişim",
    questions: [
      { id: "1", body: "a", kind: "scale" as const },
      { id: "2", body: "b", kind: "scale" as const },
      { id: "3", body: "c", kind: "choice" as const, options: [{ id: "x", label: "Evet" }] },
    ],
  };

  it("names the 'can't evaluate' answer like the participant's form, from the same constant (070)", () => {
    expect(UNKNOWN_ANSWER_LABEL).toBe(CANNOT_EVALUATE_LABEL);
    expect(UNKNOWN_ANSWER_LABEL).toBe("Değerlendiremiyorum");
  });

  it("keeps one answer per question; 'Değerlendiremiyorum' counts as answered", () => {
    expect(answeredLabel(CATEGORY, {})).toBe("0 / 3");
    let answers = answerQuestion({}, "1", 4);
    answers = answerQuestion(answers, "1", 2);
    answers = answerQuestion(answers, "2", "unknown");
    answers = answerQuestion(answers, "other", 5);
    expect(answers).toEqual({ "1": 2, "2": "unknown", other: 5 });
    expect(answeredLabel(CATEGORY, answers)).toBe("2 / 3");
  });

  it("collapses and opens a category", () => {
    expect(toggleCollapsed([], "İletişim")).toEqual(["İletişim"]);
    expect(toggleCollapsed(["İletişim", "Gelişim"], "İletişim")).toEqual(["Gelişim"]);
  });

  it("moves along a row with the arrow keys, wrapping", () => {
    expect(arrowTarget("ArrowRight", 5, 6)).toBe(0);
    expect(arrowTarget("ArrowLeft", 0, 6)).toBe(5);
    expect(arrowTarget("ArrowDown", 1, 6)).toBe(2);
    expect(arrowTarget("Home", 3, 6)).toBe(0);
    expect(arrowTarget("End", 0, 6)).toBe(5);
    expect(arrowTarget("Enter", 0, 6)).toBeNull();
    expect(arrowTarget("ArrowRight", 0, 0)).toBeNull();
  });
});

describe("multiple choice answers (060)", () => {
  it("keeps one option per question and counts it", () => {
    const CATEGORY = {
      name: "İletişim",
      questions: [{ id: "c", body: "b", kind: "choice" as const, options: [{ id: "x", label: "Evet" }, { id: "y", label: "Hayır" }] }],
    };
    let answers = answerQuestion({}, "c", { optionId: "x" });
    answers = answerQuestion(answers, "c", { optionId: "y" });
    expect(isOptionAnswer(answers.c, "y")).toBe(true);
    expect(isOptionAnswer(answers.c, "x")).toBe(false);
    expect(isOptionAnswer(3, "x")).toBe(false);
    expect(answeredLabel(CATEGORY, answers)).toBe("1 / 1");
  });
});

describe("loadStandaloneFormPreview (060)", () => {
  const Q = "0b6f3c2e-6d1a-4c1e-9a52-3f1d2b7c8e90";
  const allowed = () => ({
    authorize: vi.fn(async () => ({ ok: true as const })),
    readQuestions: vi.fn(async () => [question(Q, "İletişim", ["mentor"])]),
  });

  it("checks permission first, then the input, and keeps every relation", async () => {
    const denied = { ...allowed(), authorize: vi.fn(async () => ({ ok: false as const, message: "Yetkin yok." })) };
    expect(await loadStandaloneFormPreview({ typeKey: "self", questionIds: [Q] }, denied)).toEqual({
      ok: false,
      message: "Yetkin yok.",
    });
    expect(denied.readQuestions).not.toHaveBeenCalled();

    const bad = allowed();
    expect(await loadStandaloneFormPreview({ typeKey: "self", questionIds: ["not-a-uuid"] }, bad)).toEqual({
      ok: false,
      message: "Bu formun önizlemesi açılamadı.",
    });
    expect(bad.readQuestions).not.toHaveBeenCalled();

    // A mentor question stays in a "self" request (the wizard's loader would drop it).
    const ok = allowed();
    const result = await loadStandaloneFormPreview({ typeKey: "self", questionIds: [Q] }, ok);
    expect(result).toMatchObject({ ok: true, data: [{ id: Q, raterTypes: ["mentor"] }] });
    expect(ok.readQuestions).toHaveBeenCalledWith({ typeKey: "self", questionIds: [Q] });
  });

  it("reads a repeated question id once, keeping the first-seen order (069)", async () => {
    const Q2 = "1c7f4d3f-7e2b-4d2f-8b63-4a2e3c8d9f01";
    const repeated = allowed();
    await loadStandaloneFormPreview({ typeKey: "self", questionIds: [Q2, Q, Q2, Q.toUpperCase(), Q] }, repeated);
    expect(repeated.readQuestions).toHaveBeenCalledWith({ typeKey: "self", questionIds: [Q2, Q] });
    expect(uniqueQuestionIds([])).toEqual([]);
    expect(uniqueQuestionIds([Q, Q2])).toEqual([Q, Q2]);
  });

  it("turns a read error into a message without details", async () => {
    const logError = vi.fn();
    const failing = { ...allowed(), readQuestions: vi.fn(async () => Promise.reject(new Error("db"))), logError };
    expect(await loadStandaloneFormPreview({ typeKey: "self", questionIds: [Q] }, failing)).toEqual({
      ok: false,
      message: "Önizleme yüklenemedi. Lütfen tekrar dene.",
    });
    expect(logError).toHaveBeenCalled();
  });
});

describe("true/false and open ended answers (062)", () => {
  const CATEGORY = {
    name: "İletişim",
    questions: [
      { id: "tf", body: "a", kind: "true_false" as const, options: [{ id: "t", label: "Doğru" }, { id: "f", label: "Yanlış" }] },
      { id: "o", body: "b", kind: "open" as const },
      { id: "s", body: "c", kind: "scale" as const },
    ],
  };

  it("keeps one true/false answer and counts it", () => {
    let answers = answerQuestion({}, "tf", { optionId: "t" });
    answers = answerQuestion(answers, "tf", { optionId: "f" });
    expect(isOptionAnswer(answers.tf, "f")).toBe(true);
    expect(isOptionAnswer(answers.tf, "t")).toBe(false);
    expect(answeredLabel(CATEGORY, answers)).toBe("1 / 3");
  });

  it("counts an open ended question once text is typed; blank text does not count", () => {
    let answers = answerQuestion({}, "o", { text: "   " });
    expect(answeredLabel(CATEGORY, answers)).toBe("0 / 3");
    answers = answerQuestion(answers, "o", { text: "Daha sık geri bildirim" });
    expect(textAnswer(answers.o)).toBe("Daha sık geri bildirim");
    expect(answeredLabel(CATEGORY, answers)).toBe("1 / 3");
    answers = answerQuestion(answers, "o", { text: "" });
    expect(answeredLabel(CATEGORY, answers)).toBe("0 / 3");
  });

  it("tells text from other answers", () => {
    expect(textAnswer(undefined)).toBe("");
    expect(textAnswer(4)).toBe("");
    expect(textAnswer({ optionId: "t" })).toBe("");
    expect(isOptionAnswer({ text: "x" }, "x")).toBe(false);
    expect(isAnswered(undefined)).toBe(false);
    expect(isAnswered("unknown")).toBe(true);
    expect(isAnswered({ optionId: "t" })).toBe(true);
    expect(isAnswered({ text: " a " })).toBe(true);
  });
});

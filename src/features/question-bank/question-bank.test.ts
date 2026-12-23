import { describe, expect, it, vi } from "vitest";

import {
  createBankQuestion,
  deleteBankQuestion,
  loadBankQuestionForEdit,
  loadNewBankQuestion,
  loadQuestionBank,
  QUESTION_BANK_MESSAGES,
  updateBankQuestion,
  type BankCompetency,
  saveQuestionToBank,
  setBankQuestionArchived,
  type BankQuestionRow,
  type CreateBankQuestionDeps,
  type DeleteBankQuestionDeps,
  type PeriodQuestionSource,
  type SaveToBankDeps,
  type SetArchivedDeps,
  type UpdateBankQuestionDeps,
} from "./question-bank";
import { BANK_MESSAGES, bankQuestionFormSchema, EMPTY_BANK_FILTER } from "./schemas";

const ACTIVE_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "33333333-3333-4333-8333-333333333333";
const INACTIVE_ID = "44444444-4444-4444-8444-444444444444";
const QUESTION_ID = "22222222-2222-4222-8222-222222222222";

const competencies: BankCompetency[] = [
  { id: OTHER_ID, name: "İletişim", isActive: true },
  { id: ACTIVE_ID, name: "Çözüm odaklılık", isActive: true },
  { id: INACTIVE_ID, name: "Eski yetkinlik", isActive: false },
];

const multipleChoiceRow: BankQuestionRow = {
  id: QUESTION_ID,
  body: "Toplantılara hazırlıklı gelir.",
  competencyId: ACTIVE_ID,
  questionType: "multiple_choice",
  raterTypes: ["mentor", "self", "future_value"],
  options: [
    { label: "Her zaman", score: 5 },
    { label: "Bazen", score: null },
  ],
  archivedAt: null,
};

const USER_ID = "66666666-6666-4666-8666-666666666666";
const allow = async () => ({ ok: true as const, userId: USER_ID });
const deny = async () => ({ ok: false as const, message: "Bu işlem için yetkin yok." });

describe("loadQuestionBank", () => {
  it("checks permission before reading", async () => {
    const listBankQuestions = vi.fn();
    const result = await loadQuestionBank(EMPTY_BANK_FILTER, {
      authorize: deny,
      listCompetencies: vi.fn(),
      listBankQuestions,
    });
    expect(result).toEqual({ ok: false, message: "Bu işlem için yetkin yok." });
    expect(listBankQuestions).not.toHaveBeenCalled();
  });

  it("passes the filter on and builds the list", async () => {
    const filter = { ...EMPTY_BANK_FILTER, competencyId: ACTIVE_ID, relation: "self" as const };
    const listBankQuestions = vi.fn(async () => [
      multipleChoiceRow,
      {
        ...multipleChoiceRow,
        id: "q2",
        questionType: "scale" as const,
        competencyId: "unknown",
        archivedAt: "2026-12-01T10:00:00Z",
      },
    ]);

    const result = await loadQuestionBank(filter, {
      authorize: allow,
      listCompetencies: async () => competencies,
      listBankQuestions,
    });

    expect(listBankQuestions).toHaveBeenCalledWith(filter);
    expect(result).toEqual({
      ok: true,
      data: {
        filter,
        competencies: [competencies[1], competencies[2], competencies[0]],
        questions: [
          {
            id: QUESTION_ID,
            body: "Toplantılara hazırlıklı gelir.",
            competencyName: "Çözüm odaklılık",
            questionType: "multiple_choice",
            questionTypeLabel: "Çoktan seçmeli",
            relationLabels: ["Öz", "Mentor → Üye"],
            optionLabels: ["Her zaman", "Bazen"],
            isArchived: false,
            commentKindLabel: null,
          },
          {
            id: "q2",
            body: "Toplantılara hazırlıklı gelir.",
            competencyName: "—",
            questionType: "scale",
            questionTypeLabel: "Ölçek (1–5)",
            relationLabels: ["Öz", "Mentor → Üye"],
            optionLabels: [],
            isArchived: true,
            commentKindLabel: null,
          },
        ],
      },
    });
  });

  it("ignores a competency id that is not in the list (inceleme K-10)", async () => {
    const filter = {
      ...EMPTY_BANK_FILTER,
      competencyId: "9b2f3c1e-0000-4000-8000-00000000dead",
      relation: "self" as const,
    };
    const listBankQuestions = vi.fn(async () => [multipleChoiceRow]);

    const result = await loadQuestionBank(filter, {
      authorize: allow,
      listCompetencies: async () => competencies,
      listBankQuestions,
    });

    // The other filters stay; the unknown competency is dropped from the query and the page.
    expect(listBankQuestions).toHaveBeenCalledWith({ ...filter, competencyId: null });
    expect(result.ok && result.data.filter).toEqual({ ...filter, competencyId: null });
    expect(result.ok && result.data.questions).toHaveLength(1);
  });

  it("logs unexpected errors and shows a generic message", async () => {
    const logError = vi.fn();
    const result = await loadQuestionBank(EMPTY_BANK_FILTER, {
      authorize: allow,
      listCompetencies: async () => competencies,
      listBankQuestions: async () => {
        throw new Error("db down");
      },
      logError,
    });
    expect(result).toEqual({ ok: false, message: QUESTION_BANK_MESSAGES.loadFailed });
    expect(logError).toHaveBeenCalledOnce();
  });
});

describe("loadBankQuestionForEdit", () => {
  const deps = {
    authorize: allow,
    getBankQuestion: async (id: string) => (id === QUESTION_ID ? multipleChoiceRow : null),
    listCompetencies: async () => competencies,
  };

  it("returns the question and the active competencies", async () => {
    const result = await loadBankQuestionForEdit(QUESTION_ID, deps);
    expect(result).toEqual({
      ok: true,
      data: {
        question: {
          id: QUESTION_ID,
          body: "Toplantılara hazırlıklı gelir.",
          competencyId: ACTIVE_ID,
          questionType: "multiple_choice",
          relations: ["self", "mentor"],
          optionLabels: ["Her zaman", "Bazen"],
          commentKind: "unspecified",
        },
        competencies: [competencies[1], competencies[0]],
      },
    });
  });

  it("keeps the question's own inactive competency in the list", async () => {
    const result = await loadBankQuestionForEdit(QUESTION_ID, {
      ...deps,
      getBankQuestion: async () => ({ ...multipleChoiceRow, competencyId: INACTIVE_ID }),
    });
    expect(result.ok && result.data.competencies.map((c) => c.id)).toEqual([
      ACTIVE_ID,
      INACTIVE_ID,
      OTHER_ID,
    ]);
  });

  it("leaves the type empty when the form does not offer it", async () => {
    const result = await loadBankQuestionForEdit(QUESTION_ID, {
      ...deps,
      getBankQuestion: async () => ({ ...multipleChoiceRow, questionType: "true_false" }),
    });
    expect(result.ok && result.data.question).toMatchObject({ questionType: "", optionLabels: [] });
  });

  it("says not found for an unknown or broken id", async () => {
    const notFound = { ok: false, message: QUESTION_BANK_MESSAGES.notFound };
    expect(await loadBankQuestionForEdit(OTHER_ID, deps)).toEqual(notFound);
    expect(await loadBankQuestionForEdit("abc", deps)).toEqual(notFound);
  });

  it("checks permission first", async () => {
    const getBankQuestion = vi.fn();
    await loadBankQuestionForEdit(QUESTION_ID, { ...deps, authorize: deny, getBankQuestion });
    expect(getBankQuestion).not.toHaveBeenCalled();
  });
});

describe("updateBankQuestion", () => {
  function makeDeps(overrides: Partial<UpdateBankQuestionDeps> = {}) {
    const deps = {
      authorize: allow,
      getBankQuestion: vi.fn(async (id: string) => (id === QUESTION_ID ? multipleChoiceRow : null)),
      listCompetencies: vi.fn(async () => competencies),
      updateBankQuestion: vi.fn(async () => true),
      logError: vi.fn(),
      ...overrides,
    };
    return deps;
  }

  const input = {
    id: QUESTION_ID,
    body: " Toplantılara  hazırlıklı gelir. ",
    competencyId: OTHER_ID,
    questionType: "multiple_choice",
    relations: ["member_to_mentor", "self"],
    options: [{ label: "her zaman" }, { label: "Hiç" }],
  };

  it("saves the cleaned values and keeps scores of kept options", async () => {
    const deps = makeDeps();
    expect(await updateBankQuestion(input, deps)).toEqual({ ok: true, data: undefined });
    expect(deps.updateBankQuestion).toHaveBeenCalledWith(QUESTION_ID, {
      body: "Toplantılara hazırlıklı gelir.",
      competency_id: OTHER_ID,
      question_type: "multiple_choice",
      rater_types: ["self", "member_to_mentor"],
      options: [
        { label: "her zaman", score: 5 },
        { label: "Hiç", score: null },
      ],
      comment_kind: null,
    });
  });

  it("checks permission before reading the input", async () => {
    const deps = makeDeps({ authorize: deny });
    expect(await updateBankQuestion({}, deps)).toEqual({
      ok: false,
      message: "Bu işlem için yetkin yok.",
    });
    expect(deps.getBankQuestion).not.toHaveBeenCalled();
  });

  it("returns field errors for an invalid form", async () => {
    const deps = makeDeps();
    const result = await updateBankQuestion({ ...input, body: " " }, deps);
    expect(result).toEqual({
      ok: false,
      message: QUESTION_BANK_MESSAGES.invalidForm,
      fieldErrors: { body: [BANK_MESSAGES.bodyRequired] },
    });
    expect(deps.updateBankQuestion).not.toHaveBeenCalled();
  });

  it("says not found when the question is gone", async () => {
    const notFound = { ok: false, message: QUESTION_BANK_MESSAGES.notFound };
    expect(await updateBankQuestion({ ...input, id: OTHER_ID }, makeDeps())).toEqual(notFound);
    expect(
      await updateBankQuestion(input, makeDeps({ updateBankQuestion: vi.fn(async () => false) })),
    ).toEqual(notFound);
  });

  it("does not move a question to an inactive or unknown competency", async () => {
    for (const competencyId of [INACTIVE_ID, "55555555-5555-4555-8555-555555555555"]) {
      const deps = makeDeps();
      const result = await updateBankQuestion({ ...input, competencyId }, deps);
      expect(result).toMatchObject({ ok: false, message: QUESTION_BANK_MESSAGES.competencyInactive });
      expect(deps.updateBankQuestion).not.toHaveBeenCalled();
    }
  });

  it("lets a question keep its own inactive competency", async () => {
    const deps = makeDeps({
      getBankQuestion: vi.fn(async () => ({ ...multipleChoiceRow, competencyId: INACTIVE_ID })),
    });
    const result = await updateBankQuestion({ ...input, competencyId: INACTIVE_ID }, deps);
    expect(result).toEqual({ ok: true, data: undefined });
  });

  it("logs unexpected errors and shows a generic message", async () => {
    const deps = makeDeps({
      updateBankQuestion: vi.fn(async () => {
        throw new Error("db down");
      }),
    });
    expect(await updateBankQuestion(input, deps)).toEqual({
      ok: false,
      message: QUESTION_BANK_MESSAGES.updateFailed,
    });
    expect(deps.logError).toHaveBeenCalledOnce();
  });
});

describe("saveQuestionToBank", () => {
  const PERIOD_QUESTION_ID = "77777777-7777-4777-8777-777777777777";
  const NEW_ID = "88888888-8888-4888-8888-888888888888";

  const source: PeriodQuestionSource = {
    body: "Toplantılara hazırlıklı gelir.",
    competencyId: ACTIVE_ID,
    questionType: "multiple_choice",
    raterTypes: ["teammate", "self"],
    options: [
      { label: "Her zaman", score: null },
      { label: "Bazen", score: 3 },
    ],
  };

  function makeDeps(overrides: Partial<SaveToBankDeps> = {}) {
    return {
      authorize: allow,
      getPeriodQuestion: vi.fn(async (id: string) => (id === PERIOD_QUESTION_ID ? source : null)),
      listSimilarBankQuestions: vi.fn(async () => [{ body: "Başka bir soru", archivedAt: null }]),
      insertBankQuestion: vi.fn(async () => {}),
      newId: () => NEW_ID,
      logError: vi.fn(),
      ...overrides,
    };
  }

  it("copies the question with relations and options", async () => {
    const deps = makeDeps();
    expect(await saveQuestionToBank(PERIOD_QUESTION_ID, deps)).toEqual({
      ok: true,
      data: { bankQuestionId: NEW_ID },
    });
    expect(deps.listSimilarBankQuestions).toHaveBeenCalledWith(ACTIVE_ID, "multiple_choice");
    expect(deps.insertBankQuestion).toHaveBeenCalledWith({
      id: NEW_ID,
      body: "Toplantılara hazırlıklı gelir.",
      competency_id: ACTIVE_ID,
      question_type: "multiple_choice",
      rater_types: ["self", "teammate"],
      options: [
        { label: "Her zaman", score: null },
        { label: "Bazen", score: 3 },
      ],
      created_by: USER_ID,
    });
  });

  it("does not store options for a scale question", async () => {
    const deps = makeDeps({
      getPeriodQuestion: vi.fn(async () => ({
        ...source,
        questionType: "scale" as const,
        options: [{ label: "1", score: 1 }],
      })),
    });
    await saveQuestionToBank(PERIOD_QUESTION_ID, deps);
    expect(deps.insertBankQuestion).toHaveBeenCalledWith(expect.objectContaining({ options: [] }));
  });

  it("checks permission first", async () => {
    const deps = makeDeps({ authorize: deny });
    expect(await saveQuestionToBank(PERIOD_QUESTION_ID, deps)).toEqual({
      ok: false,
      message: "Bu işlem için yetkin yok.",
    });
    expect(deps.getPeriodQuestion).not.toHaveBeenCalled();
  });

  it("says not found for an unknown or broken id", async () => {
    const notFound = { ok: false, message: QUESTION_BANK_MESSAGES.periodQuestionNotFound };
    expect(await saveQuestionToBank(OTHER_ID, makeDeps())).toEqual(notFound);
    expect(await saveQuestionToBank("abc", makeDeps())).toEqual(notFound);
  });

  it("refuses a question without known relations", async () => {
    const deps = makeDeps({
      getPeriodQuestion: vi.fn(async () => ({ ...source, raterTypes: ["future_value"] })),
    });
    expect(await saveQuestionToBank(PERIOD_QUESTION_ID, deps)).toEqual({
      ok: false,
      message: QUESTION_BANK_MESSAGES.noRelations,
    });
    expect(deps.insertBankQuestion).not.toHaveBeenCalled();
  });

  it("refuses a question already in the bank, ignoring case and spaces", async () => {
    const deps = makeDeps({
      listSimilarBankQuestions: vi.fn(async () => [
        { body: "toplantılara  hazırlıklı gelir.", archivedAt: "2026-12-01T10:00:00Z" },
        { body: "toplantılara  hazırlıklı gelir.", archivedAt: null },
      ]),
    });
    expect(await saveQuestionToBank(PERIOD_QUESTION_ID, deps)).toEqual({
      ok: false,
      message: QUESTION_BANK_MESSAGES.alreadyInBank,
    });
    expect(deps.insertBankQuestion).not.toHaveBeenCalled();
  });

  it("tells the user when the same question is only in the archive", async () => {
    const deps = makeDeps({
      listSimilarBankQuestions: vi.fn(async () => [
        { body: "Toplantılara hazırlıklı gelir.", archivedAt: "2026-12-01T10:00:00Z" },
      ]),
    });
    expect(await saveQuestionToBank(PERIOD_QUESTION_ID, deps)).toEqual({
      ok: false,
      message: QUESTION_BANK_MESSAGES.alreadyArchived,
    });
    expect(deps.insertBankQuestion).not.toHaveBeenCalled();
  });

  it("logs unexpected errors and shows a generic message", async () => {
    const deps = makeDeps({
      insertBankQuestion: vi.fn(async () => {
        throw new Error("db down");
      }),
    });
    expect(await saveQuestionToBank(PERIOD_QUESTION_ID, deps)).toEqual({
      ok: false,
      message: QUESTION_BANK_MESSAGES.saveToBankFailed,
    });
    expect(deps.logError).toHaveBeenCalledOnce();
  });
});

describe("setBankQuestionArchived", () => {
  const NOW = "2026-12-06T09:30:00.000Z";

  function makeDeps(overrides: Partial<SetArchivedDeps> = {}) {
    return {
      authorize: allow,
      setArchivedAt: vi.fn(async () => true),
      now: () => NOW,
      logError: vi.fn(),
      ...overrides,
    };
  }

  it("archives with the current time", async () => {
    const deps = makeDeps();
    expect(await setBankQuestionArchived({ id: QUESTION_ID, archived: true }, deps)).toEqual({
      ok: true,
      data: undefined,
    });
    expect(deps.setArchivedAt).toHaveBeenCalledWith(QUESTION_ID, NOW);
  });

  it("takes a question out of the archive", async () => {
    const deps = makeDeps();
    await setBankQuestionArchived({ id: QUESTION_ID, archived: false }, deps);
    expect(deps.setArchivedAt).toHaveBeenCalledWith(QUESTION_ID, null);
  });

  it("checks permission first", async () => {
    const deps = makeDeps({ authorize: deny });
    expect(await setBankQuestionArchived({ id: QUESTION_ID, archived: true }, deps)).toEqual({
      ok: false,
      message: "Bu işlem için yetkin yok.",
    });
    expect(deps.setArchivedAt).not.toHaveBeenCalled();
  });

  it("says not found for a broken input or a missing row", async () => {
    const notFound = { ok: false, message: QUESTION_BANK_MESSAGES.notFound };
    const deps = makeDeps();
    expect(await setBankQuestionArchived({ id: "abc", archived: true }, deps)).toEqual(notFound);
    expect(await setBankQuestionArchived({ id: QUESTION_ID }, deps)).toEqual(notFound);
    expect(deps.setArchivedAt).not.toHaveBeenCalled();
    expect(
      await setBankQuestionArchived(
        { id: QUESTION_ID, archived: true },
        makeDeps({ setArchivedAt: vi.fn(async () => false) }),
      ),
    ).toEqual(notFound);
  });

  it("logs unexpected errors and shows a generic message", async () => {
    const deps = makeDeps({
      setArchivedAt: vi.fn(async () => {
        throw new Error("db down");
      }),
    });
    expect(await setBankQuestionArchived({ id: QUESTION_ID, archived: true }, deps)).toEqual({
      ok: false,
      message: QUESTION_BANK_MESSAGES.archiveFailed,
    });
    expect(deps.logError).toHaveBeenCalledOnce();
  });
});

describe("loadNewBankQuestion", () => {
  it("lists only active competencies, by name", async () => {
    const result = await loadNewBankQuestion({ authorize: allow, listCompetencies: async () => competencies });
    expect(result).toEqual({
      ok: true,
      data: {
        competencies: [
          { id: ACTIVE_ID, name: "Çözüm odaklılık", isActive: true },
          { id: OTHER_ID, name: "İletişim", isActive: true },
        ],
      },
    });
  });

  it("checks permission before reading", async () => {
    const listCompetencies = vi.fn();
    expect(await loadNewBankQuestion({ authorize: deny, listCompetencies })).toEqual({
      ok: false,
      message: "Bu işlem için yetkin yok.",
    });
    expect(listCompetencies).not.toHaveBeenCalled();
  });

  it("returns a general message when reading fails", async () => {
    const logError = vi.fn();
    const result = await loadNewBankQuestion({
      authorize: allow,
      listCompetencies: async () => {
        throw new Error("db down");
      },
      logError,
    });
    expect(result).toEqual({ ok: false, message: QUESTION_BANK_MESSAGES.loadFailed });
    expect(logError).toHaveBeenCalled();
  });
});

describe("createBankQuestion", () => {
  const NEW_ID = "99999999-9999-4999-8999-999999999999";

  const validInput = {
    body: "  Toplantılara   hazırlıklı gelir. ",
    competencyId: ACTIVE_ID,
    questionType: "multiple_choice",
    relations: ["teammate", "self"],
    options: [{ label: " Her zaman " }, { label: "Bazen" }],
  };

  function makeDeps(overrides: Partial<CreateBankQuestionDeps> = {}) {
    return {
      authorize: allow,
      listCompetencies: vi.fn(async () => competencies),
      listSimilarBankQuestions: vi.fn(async () => [{ body: "Başka bir soru", archivedAt: null }]),
      insertBankQuestion: vi.fn(async () => {}),
      newId: () => NEW_ID,
      logError: vi.fn(),
      ...overrides,
    };
  }

  it("saves a new question with cleaned text, relations and unscored options", async () => {
    const deps = makeDeps();
    expect(await createBankQuestion(validInput, deps)).toEqual({ ok: true, data: { bankQuestionId: NEW_ID } });
    expect(deps.listSimilarBankQuestions).toHaveBeenCalledWith(ACTIVE_ID, "multiple_choice");
    expect(deps.insertBankQuestion).toHaveBeenCalledWith({
      id: NEW_ID,
      body: "Toplantılara hazırlıklı gelir.",
      competency_id: ACTIVE_ID,
      question_type: "multiple_choice",
      rater_types: ["self", "teammate"],
      options: [
        { label: "Her zaman", score: null },
        { label: "Bazen", score: null },
      ],
      created_by: USER_ID,
      comment_kind: null,
    });
  });

  it("stores no options for a scale question", async () => {
    const deps = makeDeps();
    await createBankQuestion({ ...validInput, questionType: "scale" }, deps);
    expect(deps.insertBankQuestion).toHaveBeenCalledWith(expect.objectContaining({ options: [] }));
  });

  it("checks permission first", async () => {
    const deps = makeDeps({ authorize: deny });
    expect(await createBankQuestion(validInput, deps)).toEqual({
      ok: false,
      message: "Bu işlem için yetkin yok.",
    });
    expect(deps.listCompetencies).not.toHaveBeenCalled();
    expect(deps.insertBankQuestion).not.toHaveBeenCalled();
  });

  it("returns field errors for an invalid form", async () => {
    const deps = makeDeps();
    const result = await createBankQuestion(
      { ...validInput, body: "  ", relations: [], options: [{ label: "Tek" }] },
      deps,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toBe(QUESTION_BANK_MESSAGES.invalidForm);
    expect(result.fieldErrors?.body).toEqual([BANK_MESSAGES.bodyRequired]);
    expect(result.fieldErrors?.relations).toEqual([BANK_MESSAGES.relationRequired]);
    expect(deps.insertBankQuestion).not.toHaveBeenCalled();
  });

  it("refuses an inactive or unknown competency", async () => {
    for (const competencyId of [INACTIVE_ID, QUESTION_ID]) {
      const deps = makeDeps();
      expect(await createBankQuestion({ ...validInput, competencyId }, deps)).toEqual({
        ok: false,
        message: QUESTION_BANK_MESSAGES.competencyInactive,
        fieldErrors: { competencyId: [QUESTION_BANK_MESSAGES.competencyInactive] },
      });
      expect(deps.insertBankQuestion).not.toHaveBeenCalled();
    }
  });

  it("refuses the same text already in the bank (case and spaces ignored)", async () => {
    const active = makeDeps({
      listSimilarBankQuestions: vi.fn(async () => [{ body: "toplantılara HAZIRLIKLI gelir.", archivedAt: null }]),
    });
    expect(await createBankQuestion(validInput, active)).toEqual({
      ok: false,
      message: QUESTION_BANK_MESSAGES.alreadyInBank,
      fieldErrors: { body: [QUESTION_BANK_MESSAGES.alreadyInBank] },
    });
    expect(active.insertBankQuestion).not.toHaveBeenCalled();

    const archived = makeDeps({
      listSimilarBankQuestions: vi.fn(async () => [
        { body: "Toplantılara hazırlıklı gelir.", archivedAt: "2026-12-01T00:00:00Z" },
      ]),
    });
    expect(await createBankQuestion(validInput, archived)).toEqual({
      ok: false,
      message: QUESTION_BANK_MESSAGES.alreadyArchived,
      fieldErrors: { body: [QUESTION_BANK_MESSAGES.alreadyArchived] },
    });
  });

  it("returns a general message when saving fails", async () => {
    const deps = makeDeps({
      insertBankQuestion: vi.fn(async () => {
        throw new Error("insert failed");
      }),
    });
    expect(await createBankQuestion(validInput, deps)).toEqual({
      ok: false,
      message: QUESTION_BANK_MESSAGES.createFailed,
    });
    expect(deps.logError).toHaveBeenCalled();
  });
});

describe("deleteBankQuestion", () => {
  function makeDeps(overrides: Partial<DeleteBankQuestionDeps> = {}) {
    return {
      authorize: allow,
      deleteQuestion: vi.fn(async () => true),
      logError: vi.fn(),
      ...overrides,
    };
  }

  it("deletes the question", async () => {
    const deps = makeDeps();
    expect(await deleteBankQuestion({ id: QUESTION_ID }, deps)).toEqual({ ok: true, data: undefined });
    expect(deps.deleteQuestion).toHaveBeenCalledWith(QUESTION_ID);
  });

  it("checks permission first", async () => {
    const deps = makeDeps({ authorize: deny });
    expect(await deleteBankQuestion({ id: QUESTION_ID }, deps)).toEqual({
      ok: false,
      message: "Bu işlem için yetkin yok.",
    });
    expect(deps.deleteQuestion).not.toHaveBeenCalled();
  });

  it("says not found for a broken id or a missing row", async () => {
    const notFound = { ok: false, message: QUESTION_BANK_MESSAGES.notFound };
    const deps = makeDeps();
    expect(await deleteBankQuestion({ id: "abc" }, deps)).toEqual(notFound);
    expect(await deleteBankQuestion(QUESTION_ID, deps)).toEqual(notFound);
    expect(await deleteBankQuestion(undefined, deps)).toEqual(notFound);
    expect(deps.deleteQuestion).not.toHaveBeenCalled();
    expect(
      await deleteBankQuestion({ id: QUESTION_ID }, makeDeps({ deleteQuestion: vi.fn(async () => false) })),
    ).toEqual(notFound);
  });

  it("logs unexpected errors and shows a generic message", async () => {
    const deps = makeDeps({
      deleteQuestion: vi.fn(async () => {
        throw new Error("db down");
      }),
    });
    expect(await deleteBankQuestion({ id: QUESTION_ID }, deps)).toEqual({
      ok: false,
      message: QUESTION_BANK_MESSAGES.deleteFailed,
    });
    expect(deps.logError).toHaveBeenCalledOnce();
  });
});

// Efe (21 Ara) "Havuza ekle does nothing": the form sends the schema's own output
// (commentKind null unless an open-ended kind is chosen) and the Server Action
// parses it again. A null kind was refused there, on a field not on screen.
describe("bank question form payload (regression)", () => {
  /** What BankQuestionForm sends: the resolver output, options back as { label }. */
  function formPayload(values: Record<string, unknown>) {
    const output = bankQuestionFormSchema.parse(values);
    return { ...output, options: output.options.map((label) => ({ label })) };
  }

  const base = {
    body: "deneme",
    competencyId: ACTIVE_ID,
    relations: ["self"],
    options: [{ label: "" }, { label: "" }],
    commentKind: "unspecified",
  };

  it.each([
    ["scale", "unspecified", null],
    ["multiple_choice", "unspecified", null],
    ["open_ended", "unspecified", null],
    ["open_ended", "strength", "strength"],
  ] as const)("creates a %s question (kind %s) from the form payload", async (questionType, kind, stored) => {
    const values = {
      ...base,
      questionType,
      commentKind: kind,
      options: questionType === "multiple_choice" ? [{ label: "Evet" }, { label: "Hayır" }] : base.options,
    };
    const payload = formPayload(values);
    const insertBankQuestion = vi.fn(async () => {});
    const result = await createBankQuestion(payload, {
      authorize: allow,
      listCompetencies: async () => competencies,
      listSimilarBankQuestions: async () => [],
      insertBankQuestion,
      newId: () => "99999999-9999-4999-8999-999999999999",
      logError: vi.fn(),
    });
    expect(result.ok).toBe(true);
    expect(insertBankQuestion).toHaveBeenCalledWith(expect.objectContaining({ question_type: questionType, comment_kind: stored }));
  });

  it("updates a question from the form payload", async () => {
    const payload = formPayload({ ...base, questionType: "scale" });
    expect(payload.commentKind).toBeNull();
    const updateFn = vi.fn(async () => true);
    const result = await updateBankQuestion(
      { id: QUESTION_ID, ...payload },
      {
        authorize: allow,
        getBankQuestion: async () => multipleChoiceRow,
        listCompetencies: async () => competencies,
        updateBankQuestion: updateFn,
        logError: vi.fn(),
      },
    );
    expect(result).toEqual({ ok: true, data: undefined });
    expect(updateFn).toHaveBeenCalledWith(QUESTION_ID, expect.objectContaining({ comment_kind: null }));
  });

  it("parses its own output again (null or missing kind = unspecified)", () => {
    for (const commentKind of [null, undefined]) {
      expect(bankQuestionFormSchema.safeParse({ ...base, questionType: "scale", commentKind }).success).toBe(true);
    }
  });
});

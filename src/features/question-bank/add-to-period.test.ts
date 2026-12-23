import { describe, expect, it, vi } from "vitest";

import { MESSAGES as PERIOD_MESSAGES } from "@/features/period-question/messages";

import {
  ADD_TO_PERIOD_MESSAGES,
  addBankQuestionsToPeriod,
  loadBankPicker,
  MAX_QUESTIONS_PER_ADD,
  type AddToPeriodDeps,
  type CopiedOptionRow,
} from "./add-to-period";
import { QUESTION_BANK_MESSAGES, type BankCompetency, type BankQuestionRow } from "./question-bank";

const PERIOD_ID = "99999999-9999-4999-8999-999999999999";
const ACTIVE_ID = "11111111-1111-4111-8111-111111111111";
const INACTIVE_ID = "44444444-4444-4444-8444-444444444444";
const MC_ID = "22222222-2222-4222-8222-222222222222";
const SCALE_ID = "33333333-3333-4333-8333-333333333333";
const OPEN_ID = "55555555-5555-4555-8555-555555555555";
const USER_ID = "66666666-6666-4666-8666-666666666666";

const allow = async () => ({ ok: true as const, userId: USER_ID });
const deny = async () => ({ ok: false as const, message: "Bu işlem için yetkin yok." });

const mcRow: BankQuestionRow = {
  id: MC_ID,
  body: "Toplantılara hazırlıklı gelir.",
  competencyId: ACTIVE_ID,
  questionType: "multiple_choice",
  raterTypes: ["mentor", "self"],
  options: [
    { label: "Her zaman", score: 5 },
    { label: "Bazen" },
  ],
  archivedAt: null,
};
const scaleRow: BankQuestionRow = {
  ...mcRow,
  id: SCALE_ID,
  body: "Geri bildirime açıktır.",
  questionType: "scale",
  options: [],
};
const openRow: BankQuestionRow = {
  ...mcRow,
  id: OPEN_ID,
  body: "En güçlü yanı nedir?",
  questionType: "open_ended",
  options: [],
};

describe("addBankQuestionsToPeriod", () => {
  function makeDeps(overrides: Partial<AddToPeriodDeps> = {}) {
    let next = 0;
    return {
      authorize: allow,
      getPeriodStatus: vi.fn(async () => "draft" as const),
      getBankQuestions: vi.fn(async () => [mcRow, scaleRow, openRow]),
      listActiveCompetencyIds: vi.fn(async () => [ACTIVE_ID]),
      listLinkedBankQuestionIds: vi.fn(async () => []),
      getMaxPosition: vi.fn(async () => 3),
      insertQuestions: vi.fn(async () => {}),
      insertOptions: vi.fn(async () => {}),
      deleteQuestions: vi.fn(async () => {}),
      newId: () => `copy-${(next += 1)}`,
      logError: vi.fn(),
      ...overrides,
    };
  }

  const input = { periodId: PERIOD_ID, bankQuestionIds: [MC_ID, SCALE_ID, OPEN_ID] };

  it("copies the questions to the end of the period with their options", async () => {
    const insertOptions = vi.fn(async (rows: CopiedOptionRow[]) => {
      void rows;
    });
    const deps = makeDeps({ insertOptions });
    expect(await addBankQuestionsToPeriod(input, deps)).toEqual({ ok: true, data: { addedCount: 3 } });

    expect(deps.insertQuestions).toHaveBeenCalledWith([
      {
        id: "copy-1",
        period_id: PERIOD_ID,
        bank_question_id: MC_ID,
        competency_id: ACTIVE_ID,
        body: "Toplantılara hazırlıklı gelir.",
        question_type: "multiple_choice",
        position: 4,
        rater_types: ["self", "mentor"],
      },
      expect.objectContaining({ id: "copy-2", bank_question_id: SCALE_ID, position: 5 }),
      expect.objectContaining({ id: "copy-3", bank_question_id: OPEN_ID, position: 6 }),
    ]);

    const options = insertOptions.mock.calls[0]?.[0];
    expect(options?.filter((option) => option.period_question_id === "copy-1")).toEqual([
      { period_question_id: "copy-1", label: "Her zaman", position: 1, score: 5 },
      { period_question_id: "copy-1", label: "Bazen", position: 2, score: null },
    ]);
    expect(
      options?.filter((option) => option.period_question_id === "copy-2").map((option) => option.score),
    ).toEqual([1, 2, 3, 4, 5]);
    expect(options?.some((option) => option.period_question_id === "copy-3")).toBe(false);
  });

  it("copies a multiple choice question's plain string options (064)", async () => {
    const insertOptions = vi.fn(async (rows: CopiedOptionRow[]) => {
      void rows;
    });
    const deps = makeDeps({
      getBankQuestions: vi.fn(async () => [{ ...mcRow, options: ["Nadiren", "Bazen", "Sık sık"] }]),
      insertOptions,
    });
    await addBankQuestionsToPeriod({ periodId: PERIOD_ID, bankQuestionIds: [MC_ID] }, deps);
    expect(insertOptions.mock.calls[0]?.[0]).toEqual([
      { period_question_id: "copy-1", label: "Nadiren", position: 1, score: null },
      { period_question_id: "copy-1", label: "Bazen", position: 2, score: null },
      { period_question_id: "copy-1", label: "Sık sık", position: 3, score: null },
    ]);
  });

  it("never writes behavior definitions into the labels of a scale question (DB decision 7 Dec)", async () => {
    const behaviors = [1, 2, 3, 4, 5].map((score) => ({ label: `Davranış ${score}`, score }));
    const insertOptions = vi.fn(async (rows: CopiedOptionRow[]) => {
      void rows;
    });
    const deps = makeDeps({
      getBankQuestions: vi.fn(async () => [{ ...scaleRow, options: behaviors }]),
      insertOptions,
    });
    await addBankQuestionsToPeriod({ periodId: PERIOD_ID, bankQuestionIds: [SCALE_ID] }, deps);

    expect(insertOptions.mock.calls[0]?.[0]).toEqual(
      [1, 2, 3, 4, 5].map((score, index) => ({
        period_question_id: "copy-1",
        label: String(score),
        position: index + 1,
        score,
      })),
    );
  });

  it("starts at position 1 in an empty period and ignores repeated ids", async () => {
    const deps = makeDeps({ getMaxPosition: vi.fn(async () => null) });
    const result = await addBankQuestionsToPeriod(
      { periodId: PERIOD_ID, bankQuestionIds: [OPEN_ID, OPEN_ID] },
      deps,
    );
    expect(result).toEqual({ ok: true, data: { addedCount: 1 } });
    expect(deps.insertQuestions).toHaveBeenCalledWith([
      expect.objectContaining({ bank_question_id: OPEN_ID, position: 1 }),
    ]);
    expect(deps.insertOptions).not.toHaveBeenCalled();
  });

  it("checks permission first", async () => {
    const deps = makeDeps({ authorize: deny });
    expect(await addBankQuestionsToPeriod(input, deps)).toEqual({
      ok: false,
      message: "Bu işlem için yetkin yok.",
    });
    expect(deps.getPeriodStatus).not.toHaveBeenCalled();
  });

  it("asks for at least one question and at most the limit", async () => {
    const deps = makeDeps();
    expect(await addBankQuestionsToPeriod({ periodId: PERIOD_ID, bankQuestionIds: [] }, deps)).toEqual({
      ok: false,
      message: ADD_TO_PERIOD_MESSAGES.selectRequired,
    });
    const tooMany = Array.from({ length: MAX_QUESTIONS_PER_ADD + 1 }, () => MC_ID);
    expect(await addBankQuestionsToPeriod({ periodId: PERIOD_ID, bankQuestionIds: tooMany }, deps)).toEqual({
      ok: false,
      message: ADD_TO_PERIOD_MESSAGES.tooMany,
    });
    expect(await addBankQuestionsToPeriod({ ...input, periodId: "x" }, deps)).toEqual({
      ok: false,
      message: PERIOD_MESSAGES.periodNotFound,
    });
    expect(deps.insertQuestions).not.toHaveBeenCalled();
  });

  it("adds only to a draft period", async () => {
    expect(
      await addBankQuestionsToPeriod(input, makeDeps({ getPeriodStatus: vi.fn(async () => null) })),
    ).toEqual({ ok: false, message: PERIOD_MESSAGES.periodNotFound });
    expect(
      await addBankQuestionsToPeriod(input, makeDeps({ getPeriodStatus: vi.fn(async () => "active" as const) })),
    ).toEqual({ ok: false, message: PERIOD_MESSAGES.periodNotDraft });
  });

  it("refuses the whole request when one question cannot be added", async () => {
    const cases: [Partial<AddToPeriodDeps>, string][] = [
      [{ getBankQuestions: vi.fn(async () => [mcRow, scaleRow]) }, ADD_TO_PERIOD_MESSAGES.notFound],
      [
        { getBankQuestions: vi.fn(async () => [mcRow, scaleRow, { ...openRow, archivedAt: "2026-12-01T10:00:00Z" }]) },
        ADD_TO_PERIOD_MESSAGES.archived("En güçlü yanı nedir?"),
      ],
      [
        { getBankQuestions: vi.fn(async () => [mcRow, { ...scaleRow, competencyId: INACTIVE_ID }, openRow]) },
        ADD_TO_PERIOD_MESSAGES.competencyInactive("Geri bildirime açıktır."),
      ],
      [
        { getBankQuestions: vi.fn(async () => [{ ...mcRow, raterTypes: ["future_value"] }, scaleRow, openRow]) },
        ADD_TO_PERIOD_MESSAGES.noRelations("Toplantılara hazırlıklı gelir."),
      ],
      [
        { listLinkedBankQuestionIds: vi.fn(async () => [SCALE_ID]) },
        ADD_TO_PERIOD_MESSAGES.alreadyInPeriod("Geri bildirime açıktır."),
      ],
    ];

    for (const [overrides, message] of cases) {
      const deps = makeDeps(overrides);
      expect(await addBankQuestionsToPeriod(input, deps)).toEqual({ ok: false, message });
      expect(deps.insertQuestions).not.toHaveBeenCalled();
    }
  });

  it("retries once when another question took the same position", async () => {
    const clash = Object.assign(new Error("duplicate"), { code: "23505" });
    const insertQuestions = vi.fn().mockRejectedValueOnce(clash).mockResolvedValueOnce(undefined);
    const getMaxPosition = vi.fn().mockResolvedValueOnce(3).mockResolvedValueOnce(4);
    const deps = makeDeps({ insertQuestions, getMaxPosition });

    expect(await addBankQuestionsToPeriod(input, deps)).toEqual({ ok: true, data: { addedCount: 3 } });
    expect(insertQuestions).toHaveBeenCalledTimes(2);
    expect(insertQuestions.mock.calls[1]?.[0][0]).toMatchObject({ position: 5 });
  });

  it("removes the copied questions when their options could not be saved", async () => {
    const deps = makeDeps({
      insertOptions: vi.fn(async () => {
        throw new Error("db down");
      }),
    });
    expect(await addBankQuestionsToPeriod(input, deps)).toEqual({
      ok: false,
      message: ADD_TO_PERIOD_MESSAGES.addFailed,
    });
    expect(deps.deleteQuestions).toHaveBeenCalledWith(["copy-1", "copy-2", "copy-3"]);
    expect(deps.logError).toHaveBeenCalledOnce();
  });
});

describe("loadBankPicker", () => {
  const competencies: BankCompetency[] = [
    { id: ACTIVE_ID, name: "İletişim", isActive: true },
    { id: INACTIVE_ID, name: "Eski yetkinlik", isActive: false },
    { id: "77777777-7777-4777-8777-777777777777", name: "Boş yetkinlik", isActive: true },
  ];

  const deps = {
    authorize: allow,
    listActiveBankQuestions: async () => [
      mcRow,
      { ...scaleRow, competencyId: INACTIVE_ID },
      { ...openRow, archivedAt: "2026-12-01T10:00:00Z" },
    ],
    listCompetencies: async () => competencies,
    listLinkedBankQuestionIds: async () => [MC_ID],
  };

  it("lists questions that are not archived and marks what cannot be added", async () => {
    const result = await loadBankPicker(PERIOD_ID, deps);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.competencies).toEqual([competencies[0]]);
    expect(
      result.data.questions.map(({ id, competencyName, isAdded, hasInactiveCompetency }) => ({
        id,
        competencyName,
        isAdded,
        hasInactiveCompetency,
      })),
    ).toEqual([
      { id: MC_ID, competencyName: "İletişim", isAdded: true, hasInactiveCompetency: false },
      { id: SCALE_ID, competencyName: "Eski yetkinlik", isAdded: false, hasInactiveCompetency: true },
    ]);
  });

  it("checks permission first and hides database errors", async () => {
    const listActiveBankQuestions = vi.fn();
    expect(await loadBankPicker(PERIOD_ID, { ...deps, authorize: deny, listActiveBankQuestions })).toEqual({
      ok: false,
      message: "Bu işlem için yetkin yok.",
    });
    expect(listActiveBankQuestions).not.toHaveBeenCalled();

    const logError = vi.fn();
    const result = await loadBankPicker(PERIOD_ID, {
      ...deps,
      listCompetencies: async () => {
        throw new Error("db down");
      },
      logError,
    });
    expect(result).toEqual({ ok: false, message: QUESTION_BANK_MESSAGES.loadFailed });
    expect(logError).toHaveBeenCalledOnce();
  });
});

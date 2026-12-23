import { describe, expect, it, vi } from "vitest";

import { SAVE_MESSAGES, saveQuestionImport, type SaveQuestionImportDeps } from "./save";

type Deps = SaveQuestionImportDeps;

const IMPORT_ID = "3f1c2b9e-6a4d-4e8f-9b2a-1c3d5e7f9a0b";
const PERIOD_ID = "7b2d4f6a-8c1e-4a3b-9d5f-0e2c4a6b8d1f";

const header = "Soru metni;Soru türü;Yetkinlik;İlişkiler;Seçenekler";
const file = (lines: string[]) => new TextEncoder().encode([header, ...lines].join("\r\n"));

const goodFile = file([
  "Geri bildirim verir;Ölçek;İletişim;Öz;",
  "Sunum yapar;Çoktan seçmeli;İletişim;Akran;\"Her zaman=5; Bazen=3\"",
  "Plan yapar;Ölçek;Liderlik;Öz;",
  "Takıma yardım eder;Ölçek;İletişim;Öz;",
]);

function fakeDeps(overrides: Partial<Deps> = {}) {
  let count = 0;
  const base = {
    authorize: vi.fn(async () => ({ ok: true as const, userId: "u1" })),
    isDraftPeriod: vi.fn(async () => true),
    canWriteBank: vi.fn(async () => true),
    downloadFile: vi.fn(async (): Promise<Uint8Array | null> => goodFile),
    listCompetencies: vi.fn(async () => [{ id: "c1", name: "İletişim" }]),
    listPeriodQuestions: vi.fn(async () => [{ body: "Takıma yardım eder", competencyId: "c1", position: 3 }]),
    listBankQuestions: vi.fn<Deps["listBankQuestions"]>(async () => []),
    insertImport: vi.fn<Deps["insertImport"]>(async () => {}),
    insertBankQuestions: vi.fn<Deps["insertBankQuestions"]>(async () => {}),
    insertPeriodQuestions: vi.fn<Deps["insertPeriodQuestions"]>(async () => {}),
    insertOptions: vi.fn<Deps["insertOptions"]>(async () => {}),
    insertImportRows: vi.fn<Deps["insertImportRows"]>(async () => {}),
    setImportStatus: vi.fn<Deps["setImportStatus"]>(async () => {}),
    newId: () => `id${++count}`,
    logError: vi.fn(),
  };
  // Object.assign keeps the mock types of the fakes that are not overridden.
  return Object.assign(base, overrides);
}

const request = { importId: IMPORT_ID, periodId: PERIOD_ID, fileName: "sorular.csv", saveToBank: false };

describe("saveQuestionImport", () => {
  it("checks the file again and writes the import, questions, options and problem rows", async () => {
    const deps = fakeDeps();

    const result = await saveQuestionImport(request, deps);

    expect(result).toEqual({ ok: true, data: { added: 2, addedToBank: 0, failedRows: 1, skippedRows: 1 } });
    expect(deps.downloadFile).toHaveBeenCalledWith(`questions/${IMPORT_ID}.csv`);
    expect(deps.insertImport).toHaveBeenCalledWith({
      id: IMPORT_ID,
      kind: "questions",
      source: null,
      period_id: PERIOD_ID,
      file_name: "sorular.csv",
      file_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
      storage_path: `questions/${IMPORT_ID}.csv`,
      row_count: 4,
      status: "processing",
      uploaded_by: "u1",
    });
    expect(deps.insertBankQuestions).not.toHaveBeenCalled();
    expect(deps.insertPeriodQuestions.mock.calls[0][0].map((question) => [question.body, question.position])).toEqual([
      ["Geri bildirim verir", 4],
      ["Sunum yapar", 5],
    ]);
    // Scale 1–5 for the first question, two options for the multiple choice one.
    expect(deps.insertOptions.mock.calls[0][0]).toHaveLength(7);
    expect(deps.insertImportRows.mock.calls[0][0].map((row) => [row.row_number, row.status])).toEqual([
      [4, "unmatched"],
      [5, "skipped"],
    ]);
    expect(deps.setImportStatus).toHaveBeenCalledWith(IMPORT_ID, "done");
  });

  it("writes to the bank only when there is no period", async () => {
    const deps = fakeDeps();

    const result = await saveQuestionImport({ ...request, periodId: "" }, deps);

    expect(result).toMatchObject({ ok: true, data: { added: 3, addedToBank: 3, skippedRows: 0 } });
    expect(deps.isDraftPeriod).not.toHaveBeenCalled();
    expect(deps.listPeriodQuestions).not.toHaveBeenCalled();
    expect(deps.insertPeriodQuestions).not.toHaveBeenCalled();
    expect(deps.insertBankQuestions.mock.calls[0][0]).toHaveLength(3);
  });

  it("checks permission before anything else", async () => {
    const deps = fakeDeps({ authorize: async () => ({ ok: false, message: "Bu işlem için yetkin yok." }) });

    expect(await saveQuestionImport(request, deps)).toEqual({ ok: false, message: "Bu işlem için yetkin yok." });
    expect(deps.downloadFile).not.toHaveBeenCalled();
  });

  it("needs the bank permission only when saving to the bank", async () => {
    const deps = fakeDeps({ canWriteBank: async () => false });

    expect(await saveQuestionImport(request, deps)).toMatchObject({ ok: true });
    expect(await saveQuestionImport({ ...request, saveToBank: true }, deps)).toEqual({
      ok: false,
      message: SAVE_MESSAGES.bankForbidden,
    });
  });

  it("refuses a period that is not a draft", async () => {
    const deps = fakeDeps({ isDraftPeriod: async () => false });
    expect(await saveQuestionImport(request, deps)).toEqual({ ok: false, message: SAVE_MESSAGES.periodNotDraft });
  });

  it("asks for a new upload when the file is gone", async () => {
    const deps = fakeDeps({ downloadFile: async () => null });
    expect(await saveQuestionImport(request, deps)).toEqual({ ok: false, message: SAVE_MESSAGES.fileNotFound });
  });

  it("writes nothing when no row can be added", async () => {
    const deps = fakeDeps({ downloadFile: async () => file(["Plan yapar;Ölçek;Liderlik;Öz;"]) });

    expect(await saveQuestionImport(request, deps)).toEqual({ ok: false, message: SAVE_MESSAGES.nothingToAdd });
    expect(deps.insertImport).not.toHaveBeenCalled();
  });

  it("does not save the same file twice", async () => {
    const deps = fakeDeps({
      insertImport: async () => {
        throw Object.assign(new Error("duplicate key"), { code: "23505" });
      },
    });

    expect(await saveQuestionImport(request, deps)).toEqual({ ok: false, message: SAVE_MESSAGES.alreadySaved });
    expect(deps.insertPeriodQuestions).not.toHaveBeenCalled();
  });

  it("tells when the same file was already imported for the period", async () => {
    const deps = fakeDeps({
      insertImport: async () => {
        throw Object.assign(new Error("duplicate key value violates unique constraint \"imports_same_file_once\""), {
          code: "23505",
        });
      },
    });

    expect(await saveQuestionImport(request, deps)).toEqual({ ok: false, message: SAVE_MESSAGES.sameFile });
  });

  it("marks the import failed and warns about a partial save", async () => {
    const deps = fakeDeps({
      insertOptions: async () => {
        throw new Error("network");
      },
    });

    expect(await saveQuestionImport(request, deps)).toEqual({ ok: false, message: SAVE_MESSAGES.partlySaved });
    expect(deps.setImportStatus).toHaveBeenCalledWith(IMPORT_ID, "failed");
    expect(deps.logError).toHaveBeenCalled();
  });

  it("still reports success when only the status update fails", async () => {
    const deps = fakeDeps({
      setImportStatus: async () => {
        throw new Error("no update permission");
      },
    });

    expect(await saveQuestionImport(request, deps)).toMatchObject({ ok: true });
    expect(deps.logError).toHaveBeenCalled();
  });

  it("rejects a request without the bank choice", async () => {
    const deps = fakeDeps();
    const result = await saveQuestionImport({ ...request, saveToBank: undefined }, deps);
    expect(result).toMatchObject({ ok: false, message: "Soru havuzu seçimi eksik." });
  });
});

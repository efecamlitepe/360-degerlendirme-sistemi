import { describe, expect, it, vi } from "vitest";

import { checkImportFile } from "@/lib/import/check-file";
import { DUPLICATE_IMPORT_MESSAGE } from "@/lib/import/duplicate";
import {
  type ImportStore,
  type NewImport,
  prepareImportUploadWith,
  type SavedRow,
  saveImportWith,
} from "@/lib/import/import-flow";
import type { ImportIssue } from "@/lib/import/types";

import type { InventoryItem, InventoryRow } from "./schemas";
import {
  buildInventoryAssignments,
  type InventorySaveContext,
  InventorySaveError,
  type SaveDeps,
  saveInventoryUpload,
  toImportResponseRows,
} from "./save";

// Örnek veri; gerçek kişi değildir.
const items: InventoryItem[] = [
  { code: "M1", competencyId: "c-a", scored: true },
  { code: "M2", competencyId: "c-a", scored: false },
];

const questions = {
  M1: { periodQuestionId: "q1", optionIdByScore: { 1: "o1", 2: "o2", 3: "o3", 4: "o4", 5: "o5" }, optionIdByLabel: {} },
  M2: { periodQuestionId: "q2", optionIdByScore: {}, optionIdByLabel: {} },
};

const PERIOD_ID = "00000000-0000-4000-8000-0000000000a1";

const context: InventorySaveContext = {
  periodId: PERIOD_ID,
  periodStatus: "draft",
  participants: [
    { id: "p-ayse", email: "ayse@example.com" },
    { id: "p-mehmet", email: "mehmet@example.com" },
  ],
  items,
  questions,
  existingParticipantIds: [],
  assignedParticipantIds: [],
  resultsPublished: false,
};

const PATH = "baseline_inventory/00000000-0000-4000-8000-000000000001.csv";

function savedRow(rowNumber: number, data: InventoryRow): SavedRow<InventoryRow> {
  return { rowNumber, data, cells: {}, importRowId: `ir-${rowNumber}` };
}

describe("buildInventoryAssignments", () => {
  it("opens a self assignment only for participants without one", () => {
    expect(buildInventoryAssignments(["p-ayse", "p-mehmet", "p-ayse"], [{ ratee_id: "p-mehmet" }])).toEqual([
      { rater_id: "p-ayse", ratee_id: "p-ayse", rater_type: "self" },
    ]);
  });
});

describe("toImportResponseRows", () => {
  const assignments = new Map([["p-ayse", "a-ayse"]]);

  it("writes scores as options and texts as answers, linked to their import row", () => {
    const rows = toImportResponseRows(
      [savedRow(2, { participantId: "p-ayse", scores: { M1: 4 }, choices: {}, texts: { M2: "Açık cevap" } })],
      items,
      questions,
      assignments,
    );

    expect(rows).toEqual([
      { assignment_id: "a-ayse", period_question_id: "q1", option_id: "o4", text_answer: null, import_row_id: "ir-2" },
      { assignment_id: "a-ayse", period_question_id: "q2", option_id: null, text_answer: "Açık cevap", import_row_id: "ir-2" },
    ]);
  });

  it("writes 'cannot evaluate' and empty answers without a score, so an update clears the old one", () => {
    const rows = toImportResponseRows(
      [savedRow(2, { participantId: "p-ayse", scores: { M1: "cannotEvaluate" }, choices: {}, texts: { M2: "  " } })],
      items,
      questions,
      assignments,
    );
    // Bütün cevapları boş olan katılımcı için de satır yazılır: görevi tamamlanır.
    expect(rows).toEqual([
      { assignment_id: "a-ayse", period_question_id: "q1", option_id: null, text_answer: null, import_row_id: "ir-2" },
      { assignment_id: "a-ayse", period_question_id: "q2", option_id: null, text_answer: null, import_row_id: "ir-2" },
    ]);
  });

  it("writes a multiple choice answer as the option with that name", () => {
    const choiceItems: InventoryItem[] = [
      { code: "M1", competencyId: "c-a", scored: false, choices: [{ label: "Evet", score: 1 }, { label: "Hayır", score: 0 }] },
    ];
    const rows = toImportResponseRows(
      [
        savedRow(2, { participantId: "p-ayse", scores: {}, choices: { M1: "Hayır" }, texts: {} }),
        savedRow(3, { participantId: "p-ayse", scores: {}, choices: { M1: "cannotEvaluate" }, texts: {} }),
      ],
      choiceItems,
      { M1: { periodQuestionId: "q1", optionIdByScore: { 1: "o-evet", 0: "o-hayir" }, optionIdByLabel: { Evet: "o-evet", Hayır: "o-hayir" } } },
      assignments,
    );
    expect(rows.map((row) => row.option_id)).toEqual(["o-hayir", null]);
  });

  it("fails loudly when a participant has no assignment", () => {
    expect(() =>
      toImportResponseRows([savedRow(2, { participantId: "p-mehmet", scores: {}, choices: {}, texts: {} })], items, questions, assignments),
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------

/** saveImport'un sahtesi: dosyayı ortak kontrolden geçirir ve classify'ı çağırır. */
function fakeSaveFile(lines: string[]): SaveDeps["saveFile"] {
  return async (_path, spec, options) => {
    const check = await checkImportFile(
      { name: PATH, bytes: new TextEncoder().encode(lines.join("\r\n")) },
      spec,
    );
    if (!check.ok) return { ok: false, reason: "invalid", issues: check.issues };
    const extra: ImportIssue[] = options.classify ? await options.classify(check.valid, check.table) : [];
    const leftOut = new Set(extra.filter((issue) => issue.severity !== "info").map((issue) => issue.rowNumber));
    return {
      ok: true,
      importId: "import-1",
      valid: check.valid
        .filter((row) => !leftOut.has(row.rowNumber))
        .map((row) => ({ ...row, importRowId: `ir-${row.rowNumber}` })),
      issues: [...check.issues, ...extra],
    };
  };
}

function deps(lines: string[], overrides: Partial<SaveDeps> = {}): SaveDeps {
  return {
    authorize: async () => ({ ok: true }),
    loadContext: async () => context,
    saveFile: fakeSaveFile(lines),
    ensureAssignments: async (_periodId, ids) => new Map(ids.map((id) => [id, `a-${id}`])),
    importResponses: async (rows) => ({ inserted: rows.length, updated: 0, skipped: 0 }),
    finish: vi.fn(async () => {}),
    logError: vi.fn(),
    ...overrides,
  };
}

function form(mode = "skip") {
  const data = new FormData();
  data.set("periodId", PERIOD_ID);
  data.set("path", PATH);
  data.set("fileName", "envanter.csv");
  data.set("mode", mode);
  return data;
}

const header = "E-posta;M1;M2";

describe("saveInventoryUpload", () => {
  it("checks the permission before anything else", async () => {
    const loadContext = vi.fn();
    const result = await saveInventoryUpload(
      form(),
      deps([header], { authorize: async () => ({ ok: false, message: "Yetkin yok." }), loadContext }),
    );

    expect(result).toEqual({ status: "error", message: "Yetkin yok.", issueList: null });
    expect(loadContext).not.toHaveBeenCalled();
  });

  it("saves the file, opens assignments, writes responses and closes the import", async () => {
    const importResponses = vi.fn(async (rows: unknown[]) => ({ inserted: rows.length, updated: 0, skipped: 0 }));
    const finish = vi.fn(async () => {});
    const ensureAssignments = vi.fn(deps([]).ensureAssignments);

    const result = await saveInventoryUpload(
      form(),
      deps([header, "ayse@example.com;4;Not", "mehmet@example.com;5;"], { importResponses, finish, ensureAssignments }),
    );

    expect(ensureAssignments).toHaveBeenCalledWith(PERIOD_ID, ["p-ayse", "p-mehmet"]);
    expect(importResponses).toHaveBeenCalledWith(expect.any(Array), false);
    // İki katılımcı × iki madde; Mehmet'in boş metni de (puansız) yazılır.
    expect(importResponses.mock.calls[0][0]).toHaveLength(4);
    expect(finish).toHaveBeenCalledWith("import-1", "done");
    expect(result).toMatchObject({ status: "saved", importId: "import-1", savedRows: 2, responses: { inserted: 4 } });
  });

  it("overwrites existing answers when update is chosen", async () => {
    const importResponses = vi.fn(async () => ({ inserted: 0, updated: 1, skipped: 0 }));
    await saveInventoryUpload(
      form("update"),
      deps([header, "ayse@example.com;4;"], {
        loadContext: async () => ({ ...context, existingParticipantIds: ["p-ayse"] }),
        importResponses,
      }),
    );

    expect(importResponses).toHaveBeenCalledWith(expect.any(Array), true);
  });

  it("skips duplicates and registered participants before import rows are written", async () => {
    const ensureAssignments = vi.fn(deps([]).ensureAssignments);
    const result = await saveInventoryUpload(
      form("skip"),
      deps([header, "ayse@example.com;4;", "ayse@example.com;3;", "mehmet@example.com;2;"], {
        loadContext: async () => ({ ...context, existingParticipantIds: ["p-mehmet"] }),
        ensureAssignments,
      }),
    );

    expect(ensureAssignments).toHaveBeenCalledWith(PERIOD_ID, ["p-ayse"]);
    expect(result).toMatchObject({ status: "saved", savedRows: 1 });
    if (result.status !== "saved") return;
    expect(result.issueList.rows.filter((row) => row.severity === "warning").map((row) => row.rowNumber)).toEqual([3, 4]);
  });

  it("rejects a score that is not one of the question's options", async () => {
    const result = await saveInventoryUpload(
      form(),
      deps([header, "ayse@example.com;5;"], {
        loadContext: async () => ({
          ...context,
          questions: { ...questions, M1: { periodQuestionId: "q1", optionIdByScore: { 1: "o1", 2: "o2" }, optionIdByLabel: {} } },
        }),
      }),
    );

    expect(result).toMatchObject({ status: "saved", savedRows: 0 });
    if (result.status !== "saved") return;
    expect(result.issueList.rows.filter((row) => row.severity === "error")).toEqual([
      expect.objectContaining({ rowNumber: 2, column: "M1" }),
    ]);
  });

  it("shows the duplicate file message", async () => {
    const result = await saveInventoryUpload(
      form(),
      deps([], { saveFile: async () => ({ ok: false, reason: "duplicate", message: "Bu dosya zaten aktarıldı." }) }),
    );
    expect(result).toEqual({ status: "error", message: "Bu dosya zaten aktarıldı.", issueList: null });
  });

  it("marks the import failed when writing responses fails", async () => {
    const finish = vi.fn(async () => {});
    const logError = vi.fn();
    const result = await saveInventoryUpload(
      form(),
      deps([header, "ayse@example.com;4;"], {
        importResponses: async () => {
          throw new Error("permission denied");
        },
        finish,
        logError,
      }),
    );

    expect(finish).toHaveBeenCalledWith("import-1", "failed");
    expect(logError).toHaveBeenCalled();
    expect(result).toMatchObject({ status: "error", message: expect.stringContaining("hiçbir cevap yazılmadı") });
  });

  it("skips a later row of a participant whose first row is invalid", async () => {
    const ensureAssignments = vi.fn(deps([]).ensureAssignments);
    const result = await saveInventoryUpload(
      form(),
      deps([header, "ayse@example.com;9;", "ayse@example.com;4;", "mehmet@example.com;2;"], { ensureAssignments }),
    );

    expect(ensureAssignments).toHaveBeenCalledWith(PERIOD_ID, ["p-mehmet"]);
    if (result.status !== "saved") throw new Error(result.status);
    expect(result.issueList.rows.filter((row) => row.severity === "warning").map((row) => row.rowNumber)).toEqual([3]);
  });

  it("does not write anything when the period's results are published", async () => {
    const saveFile = vi.fn(deps([]).saveFile);
    const result = await saveInventoryUpload(
      form(),
      deps([header, "ayse@example.com;4;"], {
        loadContext: async () => ({ ...context, resultsPublished: true }),
        saveFile,
      }),
    );

    expect(saveFile).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status: "error", message: expect.stringContaining("yayımlanmış") });
  });

  it("stops when the period is not a draft and a participant has no assignment yet", async () => {
    const finish = vi.fn(async () => {});
    const importResponses = vi.fn(deps([]).importResponses);
    const result = await saveInventoryUpload(
      form(),
      deps([header, "ayse@example.com;4;"], {
        loadContext: async () => ({ ...context, periodStatus: "active" }),
        finish,
        importResponses,
      }),
    );

    expect(importResponses).not.toHaveBeenCalled();
    expect(finish).toHaveBeenCalledWith("import-1", "failed");
    expect(result).toMatchObject({ status: "error", message: expect.stringContaining("taslak") });
  });

  it("writes to a period that is not a draft when every participant already has an assignment", async () => {
    const result = await saveInventoryUpload(
      form("update"),
      deps([header, "ayse@example.com;4;"], {
        loadContext: async () => ({ ...context, periodStatus: "active", assignedParticipantIds: ["p-ayse"] }),
      }),
    );
    expect(result).toMatchObject({ status: "saved", savedRows: 1 });
  });

  it("shows a user-facing reason such as a period that is not a draft", async () => {
    const result = await saveInventoryUpload(
      form(),
      deps([header, "ayse@example.com;4;"], {
        ensureAssignments: async () => {
          throw new InventorySaveError("Envanter dönemi taslak durumda değil.");
        },
      }),
    );
    expect(result).toMatchObject({ status: "error", message: "Envanter dönemi taslak durumda değil." });
  });

  it("saves an end inventory upload with end_inventory path, source and duplicate protection", async () => {
    const endContext: InventorySaveContext = { ...context, periodId: PERIOD_ID };
    const csvBytes = new TextEncoder().encode([header, "ayse@example.com;5;Bitiş notu"].join("\r\n"));
    const insertedImports: NewImport[] = [];
    const seenKeys = new Set<string>();
    const ids = [
      "00000000-0000-4000-8000-000000000010",
      "00000000-0000-4000-8000-000000000011",
      "00000000-0000-4000-8000-000000000012",
    ];
    let idIndex = 0;

    const store: ImportStore = {
      createUploadToken: async () => "signed-token",
      download: async () => csvBytes,
      hasImported: async (kind, periodId, hash) => seenKeys.has(`${kind}:${periodId}:${hash}`),
      insertImport: async (row) => {
        insertedImports.push(row);
        seenKeys.add(`${row.kind}:${row.period_id}:${row.file_hash}`);
        return null;
      },
      insertImportRows: async (rows) => rows.map((row) => ({ id: `ir-${row.row_number}`, row_number: row.row_number })),
      setImportStatus: async () => {},
      newId: () => ids[idIndex++] ?? "00000000-0000-4000-8000-000000000099",
    };

    const upload = await prepareImportUploadWith(store, {
      kind: "end_inventory",
      fileName: "bitis-envanteri.csv",
      sizeBytes: csvBytes.byteLength,
    });
    expect(upload).toEqual({
      ok: true,
      path: "end_inventory/00000000-0000-4000-8000-000000000010.csv",
      token: "signed-token",
    });
    if (!upload.ok) return;

    const endForm = new FormData();
    endForm.set("periodId", PERIOD_ID);
    endForm.set("path", upload.path);
    endForm.set("fileName", "bitis-envanteri.csv");
    endForm.set("mode", "skip");

    const ensureAssignments = vi.fn(deps([]).ensureAssignments);
    const finish = vi.fn(async () => {});
    const endDeps = deps([], {
      loadContext: async () => endContext,
      saveFile: (path, spec, options) => saveImportWith(store, path, spec, { ...options, kind: "end_inventory" }),
      ensureAssignments,
      finish,
    });

    const first = await saveInventoryUpload(endForm, endDeps, "end_inventory");
    expect(first).toMatchObject({ status: "saved", savedRows: 1, responses: { inserted: 2 } });
    expect(insertedImports).toHaveLength(1);
    expect(insertedImports[0]).toMatchObject({
      kind: "end_inventory",
      source: "end_inventory",
      period_id: PERIOD_ID,
      storage_path: upload.path,
    });
    expect(ensureAssignments).toHaveBeenCalledWith(PERIOD_ID, ["p-ayse"]);
    expect(finish).toHaveBeenCalledWith(insertedImports[0].id, "done");

    // Aynı dosya aynı döneme ikinci kez aktarılamaz.
    const second = await saveInventoryUpload(endForm, endDeps, "end_inventory");
    expect(second).toMatchObject({ status: "error", message: DUPLICATE_IMPORT_MESSAGE });
  });

  it("writes nothing without a period or with a period of another kind", async () => {
    const saveFile = vi.fn(fakeSaveFile([]));
    const noPeriod = form();
    noPeriod.delete("periodId");
    expect(await saveInventoryUpload(noPeriod, deps([], { saveFile }))).toMatchObject({
      status: "error",
      message: "Dosyanın ait olduğu dönemi seç.",
    });

    const loadContext = vi.fn(async () => null);
    expect(await saveInventoryUpload(form(), deps([], { loadContext, saveFile }))).toMatchObject({
      status: "error",
      message: expect.stringContaining("dönemi bulunamadı"),
    });
    expect(loadContext).toHaveBeenCalledWith(PERIOD_ID);
    expect(saveFile).not.toHaveBeenCalled();
  });

  it("shows an end-inventory specific error when end inventory items are missing", async () => {
    const result = await saveInventoryUpload(
      form(),
      deps([], { loadContext: async () => ({ ...context, items: [] }) }),
      "end_inventory",
    );
    expect(result).toMatchObject({
      status: "error",
      message: expect.stringContaining("Bitiş envanteri maddeleri bulunamadı"),
    });
  });
});

import { describe, expect, it, vi } from "vitest";

import type { InventoryItem } from "@/features/baseline-inventory-import/schemas";
import { checkImportFile } from "@/lib/import/check-file";
import type { SavedRow } from "@/lib/import/import-flow";
import type { ImportIssue } from "@/lib/import/types";

import { PERIOD_NOT_DRAFT, type PeerImportContext } from "./process";
import {
  PERIOD_NOT_FOUND,
  PeerSaveError,
  type PeerSaveDeps,
  savePeerUpload,
  toPeerResponseRows,
} from "./save";
import type { PeerRow } from "./schemas";

// Örnek veri; gerçek kişi değildir.
const Q1 = "Sorumluluk alır.";
const Q2 = "Yorum";

const items: InventoryItem[] = [
  { code: Q1, competencyId: "c-a", scored: true },
  { code: Q2, competencyId: "c-a", scored: false },
];

const questions = {
  [Q1]: { periodQuestionId: "q1", optionIdByScore: { 1: "o1", 2: "o2", 3: "o3", 4: "o4", 5: "o5" }, optionIdByLabel: {} },
  [Q2]: { periodQuestionId: "q2", optionIdByScore: {}, optionIdByLabel: {} },
};

const context: PeerImportContext = {
  period: { id: "00000000-0000-4000-8000-0000000000aa", status: "draft", resultsPublished: false },
  participants: [
    { id: "p-ayse", email: "ayse@example.com" },
    { id: "p-mehmet", email: "mehmet@example.com" },
  ],
  items,
  questions,
  assignments: [],
  importedAnonymousKeys: new Set(),
};

const PATH = "peer_import/00000000-0000-4000-8000-000000000001.csv";

function savedRow(rowNumber: number, data: PeerRow): SavedRow<PeerRow> {
  return { rowNumber, data, cells: {}, importRowId: `ir-${rowNumber}` };
}

function form(values: Record<string, string> = {}) {
  const data = new FormData();
  const all = { periodId: context.period.id, path: PATH, fileName: "akran.csv", mode: "skip", ...values };
  for (const [key, value] of Object.entries(all)) data.set(key, value);
  return data;
}

const lines = [
  `Değerlendirilen (e-posta);Değerlendiren (e-posta);${Q1};${Q2}`,
  "ayse@example.com;mehmet@example.com;4;Yardımcı oldu.",
  "ayse@example.com;;3;",
];

/** Ortak akışın saveImport'unu taklit eder: dosyayı gerçekten doğrular, satırlara kimlik verir. */
function deps(overrides: Partial<PeerSaveDeps> = {}): PeerSaveDeps {
  return {
    authorize: async () => ({ ok: true }),
    loadContext: async () => context,
    async saveFile(_path, spec, options) {
      const check = await checkImportFile({ name: "akran.csv", bytes: new TextEncoder().encode(lines.join("\r\n")) }, spec);
      if (!check.ok) return { ok: false, reason: "invalid", issues: check.issues };
      const extra: ImportIssue[] = (await options.classify?.(check.valid, check.table)) ?? [];
      // Ortak akış gibi: "info" satırı dışarıda bırakmaz.
      const left = new Set(extra.filter((issue) => issue.severity !== "info").map((issue) => issue.rowNumber));
      return {
        ok: true,
        importId: "import-1",
        valid: check.valid.filter((row) => !left.has(row.rowNumber)).map((row) => ({ ...row, importRowId: `ir-${row.rowNumber}` })),
        issues: [...check.issues, ...extra],
      };
    },
    ensureAssignments: async (_periodId, pairs) => new Map(pairs.map((pair) => [pair.rowNumber, `a-${pair.rowNumber}`])),
    importResponses: async (rows) => ({ inserted: rows.length, updated: 0, skipped: 0 }),
    finish: async () => {},
    logError: () => {},
    ...overrides,
  };
}

describe("toPeerResponseRows", () => {
  it("writes every question of each row to that row's assignment and import row", () => {
    const rows = toPeerResponseRows(
      [savedRow(2, { rateeId: "p-ayse", raterId: null, submittedAt: null, scores: { [Q1]: 4 }, choices: {}, texts: { [Q2]: "Not" } })],
      items,
      questions,
      new Map([[2, "a-2"]]),
    );

    expect(rows).toEqual([
      { assignment_id: "a-2", period_question_id: "q1", option_id: "o4", text_answer: null, import_row_id: "ir-2" },
      { assignment_id: "a-2", period_question_id: "q2", option_id: null, text_answer: "Not", import_row_id: "ir-2" },
    ]);
  });
});

describe("savePeerUpload", () => {
  it("saves the file, opens assignments for both rows and writes their answers", async () => {
    const ensureAssignments = vi.fn(deps().ensureAssignments);
    const importResponses = vi.fn(deps().importResponses);
    const finish = vi.fn(async () => {});

    const result = await savePeerUpload(form(), deps({ ensureAssignments, importResponses, finish }));

    expect(result).toMatchObject({ status: "saved", importId: "import-1", savedRows: 2, responses: { inserted: 4 } });
    expect(ensureAssignments).toHaveBeenCalledWith(context.period.id, [
      { rowNumber: 2, raterId: "p-mehmet", rateeId: "p-ayse" },
      { rowNumber: 3, raterId: null, rateeId: "p-ayse" },
    ]);
    expect(importResponses).toHaveBeenCalledWith(expect.any(Array), false);
    expect(finish).toHaveBeenCalledWith("import-1", "done");
  });

  it("stops before anything is read when permission is missing", async () => {
    const loadContext = vi.fn(async () => context);
    const result = await savePeerUpload(form(), deps({ authorize: async () => ({ ok: false, message: "Yetkin yok." }), loadContext }));

    expect(result).toEqual({ status: "error", message: "Yetkin yok.", issueList: null });
    expect(loadContext).not.toHaveBeenCalled();
  });

  it("asks for a period when none is chosen", async () => {
    const result = await savePeerUpload(form({ periodId: "" }), deps());
    expect(result).toMatchObject({ status: "error", message: "Dosyanın ait olduğu dönemi seç." });
  });

  it("refuses a period that is not a peer import period", async () => {
    const result = await savePeerUpload(form(), deps({ loadContext: async () => null }));
    expect(result).toMatchObject({ status: "error", message: PERIOD_NOT_FOUND });
  });

  it("closes the import as failed and shows the reason when assignments cannot be opened", async () => {
    const finish = vi.fn(async () => {});
    const result = await savePeerUpload(
      form(),
      deps({
        ensureAssignments: async () => {
          throw new PeerSaveError(PERIOD_NOT_DRAFT);
        },
        finish,
      }),
    );

    expect(result).toMatchObject({ status: "error", message: PERIOD_NOT_DRAFT });
    expect(finish).toHaveBeenCalledWith("import-1", "failed");
  });

  it("does not leak database errors to the screen", async () => {
    const result = await savePeerUpload(
      form(),
      deps({
        importResponses: async () => {
          throw new Error("database is down");
        },
      }),
    );

    expect(result).toMatchObject({ status: "error", message: "Cevaplar kaydedilemedi; hiçbir cevap yazılmadı. Lütfen tekrar dene." });
  });
});

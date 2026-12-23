import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { ImportSpec } from "./check-file";
import { DUPLICATE_IMPORT_MESSAGE } from "./duplicate";
import {
  finishImportWith,
  type ImportStore,
  type NewImport,
  prepareImportUploadWith,
  previewImportWith,
  saveImportWith,
} from "./import-flow";
import type { ImportRowInsert } from "./import-rows";

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const PATH = `peer_import/${ID}.csv`;
const PERIOD = "5eed3000-0000-4000-8000-0000000000a1";

type Row = { email: string; score: number };

const spec: ImportSpec<"email" | "score", Row> = {
  limits: { maxFileSizeBytes: 1024 * 1024, maxRows: 100 },
  columns: {
    email: { header: "E-posta", required: true },
    score: { header: "Puan", required: true },
  },
  schema: z.object({
    email: z.email({ error: "Geçerli bir e-posta yaz." }),
    score: z.coerce.number().int().min(1).max(5, { error: "Puan 1–5 arasında olmalı." }),
  }),
};

const FILE = "E-posta;Puan\nayse@example.com;4\nyanlis;3\nmehmet@example.com;5\n";

function makeStore(overrides: Partial<ImportStore> = {}, content = FILE) {
  const imports: NewImport[] = [];
  const rows: ImportRowInsert[] = [];
  const statuses: [string, string][] = [];
  const store = {
    createUploadToken: vi.fn(async () => "token-1"),
    download: vi.fn(async () => new TextEncoder().encode(content)),
    hasImported: vi.fn(async () => false),
    insertImport: vi.fn(async (row: NewImport) => {
      imports.push(row);
      return null;
    }),
    insertImportRows: vi.fn(async (inserts: ImportRowInsert[]) => {
      rows.push(...inserts);
      return inserts.map((r) => ({ id: `row-${r.row_number}`, row_number: r.row_number }));
    }),
    setImportStatus: vi.fn(async (importId: string, status: string) => {
      statuses.push([importId, status]);
    }),
    newId: vi.fn(() => ID),
    ...overrides,
  } satisfies ImportStore;
  return { store, imports, rows, statuses };
}

const options = { kind: "peer_import" as const, periodId: PERIOD, fileName: "Akran Mayıs.csv" };

describe("prepareImportUploadWith", () => {
  it("builds the Storage path on the server and returns an upload token", async () => {
    const { store } = makeStore();

    const result = await prepareImportUploadWith(store, { kind: "peer_import", fileName: "Akran.XLSX", sizeBytes: 2048 });

    expect(result).toEqual({ ok: true, path: `peer_import/${ID}.xlsx`, token: "token-1" });
    expect(store.createUploadToken).toHaveBeenCalledWith(`peer_import/${ID}.xlsx`);
  });

  it("rejects a file the bucket would not take, before asking Storage", async () => {
    const { store } = makeStore();

    const result = await prepareImportUploadWith(store, { kind: "peer_import", fileName: "a.pdf", sizeBytes: 10 });

    expect(result).toEqual({ ok: false, fieldErrors: { fileName: ["Yalnızca .csv ve .xlsx dosyaları yüklenebilir."] } });
    expect(store.createUploadToken).not.toHaveBeenCalled();
  });
});

describe("previewImportWith", () => {
  it("checks the file and says whether it was imported before, writing nothing", async () => {
    const { store } = makeStore({ hasImported: vi.fn(async () => true) });

    const { check, alreadyImported } = await previewImportWith(store, PATH, spec, options);

    expect(alreadyImported).toBe(true);
    expect(check.ok && check.valid.map((r) => r.rowNumber)).toEqual([2, 4]);
    expect(store.insertImport).not.toHaveBeenCalled();
  });

  it("refuses a path the server did not build", async () => {
    const { store } = makeStore();

    const { check } = await previewImportWith(store, "../secret.csv", spec, options);

    expect(check.ok).toBe(false);
    expect(store.download).not.toHaveBeenCalled();
  });

  it("refuses a path of another import kind", async () => {
    const { store } = makeStore();

    const { check } = await previewImportWith(store, `baseline_inventory/${ID}.csv`, spec, options);

    expect(check.ok).toBe(false);
  });
});

describe("saveImportWith", () => {
  it("opens the import, writes every data row and returns the valid rows with their row id", async () => {
    const { store, imports, rows } = makeStore();

    const result = await saveImportWith(store, PATH, spec, options);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(imports).toEqual([
      expect.objectContaining({
        id: ID,
        kind: "peer_import",
        period_id: PERIOD,
        source: "peer_import",
        file_name: "Akran Mayıs.csv",
        storage_path: PATH,
        row_count: 3,
        status: "processing",
        file_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
      }),
    ]);
    expect(rows.map((r) => [r.row_number, r.status])).toEqual([
      [2, "valid"],
      [3, "invalid"],
      [4, "valid"],
    ]);
    expect(result.valid.map((r) => [r.rowNumber, r.importRowId, r.data.email])).toEqual([
      [2, "row-2", "ayse@example.com"],
      [4, "row-4", "mehmet@example.com"],
    ]);
  });

  it("writes rows that classify leaves out as skipped and does not return them (Buğra, US 2.1.1)", async () => {
    const { store, rows } = makeStore();
    const classify = vi.fn(async () => [
      { rowNumber: 4, column: "E-posta", message: "Katılımcı dosyada iki kez geçiyor.", severity: "warning" as const },
    ]);

    const result = await saveImportWith(store, PATH, spec, { ...options, classify });

    expect(classify).toHaveBeenCalledWith(
      [expect.objectContaining({ rowNumber: 2 }), expect.objectContaining({ rowNumber: 4 })],
      // Bütün dosya da verilir (ilk satırı hatalı katılımcı gibi kurallar için).
      expect.objectContaining({ rows: expect.any(Array) }),
    );
    expect(rows.find((r) => r.row_number === 4)).toMatchObject({
      status: "skipped",
      issues: [expect.objectContaining({ message: "Katılımcı dosyada iki kez geçiyor.", severity: "warning" })],
    });
    expect(result.ok && result.valid.map((r) => r.rowNumber)).toEqual([2]);
    expect(result.ok && result.issues.some((i) => i.rowNumber === 4)).toBe(true);
  });

  it("refuses classify issues for rows that are not valid", async () => {
    const { store } = makeStore();
    const classify = async () => [{ rowNumber: 3, column: null, message: "x", severity: "warning" as const }];

    await expect(saveImportWith(store, PATH, spec, { ...options, classify })).rejects.toThrow(/row 3/);
    expect(store.insertImport).not.toHaveBeenCalled();
  });

  it("stops before writing when the same file was imported for this period", async () => {
    const { store } = makeStore({ hasImported: vi.fn(async () => true) });

    expect(await saveImportWith(store, PATH, spec, options)).toEqual({
      ok: false,
      reason: "duplicate",
      message: DUPLICATE_IMPORT_MESSAGE,
    });
    expect(store.insertImport).not.toHaveBeenCalled();
  });

  it("turns a duplicate caught by the unique index into the same message", async () => {
    const { store } = makeStore({
      insertImport: vi.fn(async () => ({ code: "23505", message: 'violates unique constraint "imports_same_file_once"' })),
    });

    expect(await saveImportWith(store, PATH, spec, options)).toMatchObject({ ok: false, reason: "duplicate" });
    expect(store.insertImportRows).not.toHaveBeenCalled();
  });

  it("writes nothing for a file that cannot be imported", async () => {
    const { store } = makeStore({}, "Ad;Soyad\nAyşe;Kaya\n");

    const result = await saveImportWith(store, PATH, spec, options);

    expect(result).toMatchObject({ ok: false, reason: "invalid" });
    expect(store.insertImport).not.toHaveBeenCalled();
  });

  it("marks the import failed when its rows cannot be written", async () => {
    const { store, statuses } = makeStore({ insertImportRows: vi.fn(async () => Promise.reject(new Error("down"))) });

    await expect(saveImportWith(store, PATH, spec, options)).rejects.toThrow("down");
    expect(statuses).toEqual([[ID, "failed"]]);
  });
});

describe("finishImportWith", () => {
  it("sets the import's final status", async () => {
    const { store, statuses } = makeStore();

    await finishImportWith(store, ID, "done");

    expect(statuses).toEqual([[ID, "done"]]);
  });
});

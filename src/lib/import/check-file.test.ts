import { describe, expect, it } from "vitest";
import { z } from "zod";

import { checkImportFile, type ImportSpec } from "./check-file";

const limits = { maxFileSizeBytes: 1024 * 1024, maxRows: 100 };

const spec: ImportSpec<"email" | "score" | "note", { email: string; score: number; note?: string }> = {
  limits,
  columns: {
    email: { header: "E-posta", required: true },
    score: { header: "Puan", required: true },
    note: { header: "Not", required: false },
  },
  schema: z.object({
    email: z.email({ error: "Geçerli bir e-posta yaz." }),
    score: z.coerce.number().int().min(1).max(5, { error: "Puan 1–5 arasında olmalı." }),
    note: z.string().optional(),
  }),
};

const csv = (text: string) => ({ name: "akran.csv", bytes: new TextEncoder().encode(text) });

describe("checkImportFile", () => {
  it("returns valid rows with parsed data and the cells as read (AC2: answers kept as they were)", async () => {
    // The reader trims spaces around a cell; nothing else in the cell changes.
    const result = await checkImportFile(csv("E-posta;Puan;Not\nayse@example.com; 4 ;İyi iş"), spec);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.valid).toEqual([
      {
        rowNumber: 2,
        data: { email: "ayse@example.com", score: 4, note: "İyi iş" },
        cells: { "E-posta": "ayse@example.com", Puan: "4", Not: "İyi iş" },
      },
    ]);
  });

  it("keeps row problems next to the valid rows, for the preview", async () => {
    const result = await checkImportFile(
      csv("E-posta;Puan;Not\nayse@example.com;4;\nbozuk;9;"),
      spec,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.valid.map((row) => row.rowNumber)).toEqual([2]);
    expect(result.issues.filter((i) => i.severity === "error").map((i) => i.rowNumber)).toEqual([3, 3]);
    expect(result.table.rows).toHaveLength(2);
  });

  it("stops the whole file when a required column is missing", async () => {
    const result = await checkImportFile(csv("E-posta;Not\nayse@example.com;x"), spec);

    expect(result).toEqual({
      ok: false,
      issues: [expect.objectContaining({ column: "Puan", severity: "error" })],
    });
  });

  it("stops the whole file when it cannot be read", async () => {
    const result = await checkImportFile({ name: "akran.pdf", bytes: new Uint8Array([1, 2, 3]) }, spec);

    expect(result.ok).toBe(false);
  });
});

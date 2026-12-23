import { readFile } from "node:fs/promises";

import { describe, expect, it, vi } from "vitest";

import { readImportFile } from "./read-file";

const limits = { maxFileSizeBytes: 64 * 1024, maxRows: 100 };
const utf8 = (text: string) => new TextEncoder().encode(text);

describe("readImportFile", () => {
  it("reads a CSV with ';' and a UTF-8 BOM", async () => {
    const result = await readImportFile(
      { name: "sorular.CSV", bytes: utf8("﻿Soru metni;Yetkinlik\nİşi sahiplenir;Sorumluluk\n") },
      limits,
    );

    expect(result).toEqual({
      ok: true,
      table: {
        headers: ["Soru metni", "Yetkinlik"],
        rows: [{ rowNumber: 2, cells: { "Soru metni": "İşi sahiplenir", Yetkinlik: "Sorumluluk" } }],
      },
    });
  });

  it("reads a CSV saved as Windows-1254 by Turkish Excel", async () => {
    // "Soru;Ş\nğ;ı" in Windows-1254: Ş=0xDE, ğ=0xF0, ı=0xFD
    const bytes = new Uint8Array([0x53, 0x6f, 0x72, 0x75, 0x3b, 0xde, 0x0a, 0xf0, 0x3b, 0xfd]);
    const result = await readImportFile({ name: "a.csv", bytes }, limits);

    expect(result.ok && result.table.rows[0].cells).toEqual({ Soru: "ğ", Ş: "ı" });
  });

  it("keeps commas inside quoted cells", async () => {
    const result = await readImportFile(
      { name: "a.csv", bytes: utf8('Soru,Seçenekler\nNe sıklıkla?,"Her zaman=5;Bazen=3"\n') },
      limits,
    );

    expect(result.ok && result.table.rows[0].cells.Seçenekler).toBe("Her zaman=5;Bazen=3");
  });

  it("reports a broken quote with its row number", async () => {
    const result = await readImportFile(
      { name: "a.csv", bytes: utf8('A,B\n1,2\n"3,4\n') },
      limits,
    );

    expect(result.ok).toBe(false);
    expect(!result.ok && result.issues[0].rowNumber).toBe(3);
  });

  it("rejects a file over the size limit", async () => {
    const fiveMegabytes = 5 * 1024 * 1024;
    const result = await readImportFile(
      { name: "a.csv", bytes: new Uint8Array(fiveMegabytes + 1).fill(65) },
      { maxFileSizeBytes: fiveMegabytes, maxRows: 5000 },
    );

    expect(!result.ok && result.issues[0].message).toBe("Dosya en fazla 5 MB olabilir.");
  });

  it("rejects an empty file", async () => {
    const result = await readImportFile({ name: "a.csv", bytes: new Uint8Array() }, limits);

    expect(!result.ok && result.issues[0].message).toBe("Dosya boş.");
  });

  it("rejects other file types", async () => {
    const result = await readImportFile({ name: "sorular.xls", bytes: utf8("x") }, limits);

    expect(!result.ok && result.issues[0].message).toBe(
      "Yalnızca .csv ve .xlsx dosyaları yüklenebilir.",
    );
  });

  it("reads the first sheet of an XLSX with Excel row numbers", async () => {
    // fixtures/sample.xlsx: sheet "Sorular" with an empty row 3, and a
    // second sheet "Açıklama" that must be ignored.
    const bytes = await readFile(new URL("./fixtures/sample.xlsx", import.meta.url));
    const result = await readImportFile({ name: "sorular.xlsx", bytes }, limits);

    expect(result).toEqual({
      ok: true,
      table: {
        headers: ["Soru metni", "Puan"],
        rows: [
          { rowNumber: 2, cells: { "Soru metni": "İşi sahiplenir, ğüşöç", Puan: "4" } },
          { rowNumber: 4, cells: { "Soru metni": "Geri bildirim verir", Puan: "5" } },
        ],
      },
    });
  });

  it("reports a broken XLSX without technical details", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await readImportFile({ name: "a.xlsx", bytes: utf8("not a zip") }, limits);

    expect(!result.ok && result.issues[0].message).toBe(
      "Excel dosyası okunamadı. Dosyanın bozuk olmadığından emin ol.",
    );
  });
});

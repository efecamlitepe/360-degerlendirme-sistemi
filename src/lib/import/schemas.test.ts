import { describe, expect, it } from "vitest";

import { IMPORT_BUCKET_MAX_BYTES, importExtension, importUploadSchema } from "./schemas";

const valid = { kind: "peer_import", fileName: "akran-sonuclari.xlsx", sizeBytes: 2048 };

function messages(input: unknown): string[] {
  const result = importUploadSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe("importExtension", () => {
  it.each([
    ["envanter.csv", ".csv"],
    ["ENVANTER.XLSX", ".xlsx"],
    ["sonuç.v2.xlsx", ".xlsx"],
  ])("reads %s as %s", (fileName, extension) => {
    expect(importExtension(fileName)).toBe(extension);
  });

  it.each(["envanter", "envanter.xls", "envanter.pdf", ".csv.exe"])("returns null for %s", (fileName) => {
    expect(importExtension(fileName)).toBeNull();
  });
});

describe("importUploadSchema", () => {
  it("accepts a CSV or XLSX file up to 5 MB", () => {
    expect(importUploadSchema.parse(valid)).toEqual(valid);
    expect(importUploadSchema.safeParse({ ...valid, sizeBytes: IMPORT_BUCKET_MAX_BYTES }).success).toBe(true);
  });

  it("rejects other file types", () => {
    expect(messages({ ...valid, fileName: "sonuclar.pdf" })).toEqual([
      "Yalnızca .csv ve .xlsx dosyaları yüklenebilir.",
    ]);
  });

  it("rejects a file over 5 MB", () => {
    expect(messages({ ...valid, sizeBytes: IMPORT_BUCKET_MAX_BYTES + 1 })).toEqual(["Dosya en fazla 5 MB olabilir."]);
  });

  it("rejects an empty file", () => {
    expect(messages({ ...valid, sizeBytes: 0 })).toEqual(["Dosya boş."]);
  });

  it("rejects a missing file name", () => {
    expect(messages({ ...valid, fileName: "  " })).toContain("Dosya seç.");
  });

  it("rejects an unknown import kind", () => {
    expect(messages({ ...valid, kind: "gunluk" })).toEqual(["Geçersiz aktarım türü."]);
  });
});

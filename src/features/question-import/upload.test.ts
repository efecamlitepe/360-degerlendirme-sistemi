import { describe, expect, it } from "vitest";

import {
  importContentType,
  questionImportPath,
  questionPreviewSchema,
  questionUploadSchema,
} from "./upload";

const id = "3f1c2b9e-6a4d-4e8f-9b2a-1c3d5e7f9a0b";

function messages(input: Record<string, unknown>) {
  const result = questionUploadSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => [issue.path[0], issue.message]);
}

describe("questionUploadSchema", () => {
  it("turns the empty period choice into a bank-only upload", () => {
    expect(questionUploadSchema.parse({ periodId: "", fileName: "sorular.CSV", fileSize: 10 })).toEqual({
      periodId: null,
      fileName: "sorular.CSV",
      fileSize: 10,
    });
  });

  it("keeps a period id", () => {
    expect(questionUploadSchema.parse({ periodId: id, fileName: "s.xlsx", fileSize: 1 }).periodId).toBe(id);
  });

  it("rejects a missing file, a wrong type and a big file", () => {
    expect(messages({ periodId: "", fileName: "", fileSize: 0 })).toEqual([
      ["fileName", "Bir dosya seç."],
      ["fileName", "Yalnızca .csv ve .xlsx dosyaları yüklenebilir."],
      ["fileSize", "Dosya boş."],
    ]);
    expect(messages({ periodId: "", fileName: "sorular.xls", fileSize: 6 * 1024 * 1024 })).toEqual([
      ["fileName", "Yalnızca .csv ve .xlsx dosyaları yüklenebilir."],
      ["fileSize", "Dosya en fazla 5 MB olabilir."],
    ]);
  });

  it("rejects a period that is not an id", () => {
    expect(messages({ periodId: "1; drop", fileName: "s.csv", fileSize: 1 })).toEqual([
      ["periodId", "Geçerli bir dönem seç."],
    ]);
  });
});

describe("questionPreviewSchema", () => {
  it("needs the import id from the upload step", () => {
    const result = questionPreviewSchema.safeParse({ importId: "../x", periodId: null, fileName: "s.csv" });
    expect(result.success).toBe(false);
  });
});

describe("questionImportPath", () => {
  it("uses <kind>/<import_id>.<ext> without the original name", () => {
    expect(questionImportPath(id, "Dönem 3 soruları.XLSX")).toBe(`questions/${id}.xlsx`);
    expect(questionImportPath(id, "a.csv")).toBe(`questions/${id}.csv`);
  });

  it("refuses other file types", () => {
    expect(() => questionImportPath(id, "a.txt")).toThrow();
  });
});

describe("importContentType", () => {
  it("sends only the two types the bucket accepts", () => {
    expect(importContentType("a.csv")).toBe("text/csv");
    expect(importContentType("a.xlsx")).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
  });
});

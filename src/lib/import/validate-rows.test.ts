import { describe, expect, it } from "vitest";
import { z } from "zod";

import { competencyName, participantEmail, score } from "./rules";
import type { ImportTable } from "./types";
import { validateRows } from "./validate-rows";

const columns = {
  body: { header: "Soru metni", required: true },
  score: { header: "Puan", required: true },
  note: { header: "Not", required: false },
};

const schema = z.object({
  body: z.string({ error: "Soru metni zorunludur." }),
  score: z.coerce
    .number({ error: "Puan bir sayı olmalıdır." })
    .int({ error: "Puan bir tam sayı olmalıdır." })
    .min(1, { error: "Puan 1 ile 5 arasında olmalıdır." })
    .max(5, { error: "Puan 1 ile 5 arasında olmalıdır." }),
  note: z.string().optional(),
});

function table(headers: string[], rows: string[][]): ImportTable {
  return {
    headers,
    rows: rows.map((values, index) => ({
      rowNumber: index + 2,
      cells: Object.fromEntries(headers.map((header, column) => [header, values[column]])),
    })),
  };
}

describe("validateRows", () => {
  it("returns valid rows with their row numbers", () => {
    const result = validateRows(table(["Soru metni", "Puan"], [["Takıma yardım eder", "4"]]), columns, schema);

    expect(result).toEqual({
      valid: [{ rowNumber: 2, data: { body: "Takıma yardım eder", score: 4 } }],
      issues: [],
    });
  });

  it("matches headers without case and spaces", () => {
    const result = validateRows(table([" SORU METNİ ", "puan"], [["A", "1"]]), columns, schema);

    expect(result.valid).toHaveLength(1);
  });

  it("lists each wrong cell with row number, column and reason", () => {
    const result = validateRows(
      table(["Soru metni", "Puan", "Not"], [
        ["A", "3", ""],
        ["", "7", ""],
        ["C", "x", ""],
      ]),
      columns,
      schema,
    );

    expect(result.valid.map((row) => row.rowNumber)).toEqual([2]);
    expect(result.issues.filter((issue) => issue.severity === "error")).toEqual([
      {
        rowNumber: 3,
        column: "Soru metni",
        message: "Soru metni zorunludur.",
        severity: "error",
        problem: "invalid",
        missing: "required",
      },
      {
        rowNumber: 3,
        column: "Puan",
        message: "Puan 1 ile 5 arasında olmalıdır.",
        severity: "error",
        problem: "invalid",
      },
      { rowNumber: 4, column: "Puan", message: "Puan bir sayı olmalıdır.", severity: "error", problem: "invalid" },
    ]);
  });

  it("lists empty required and optional fields separately (US 2.4.2 AC2)", () => {
    const result = validateRows(
      table(["Soru metni", "Puan", "Not"], [
        ["A", "3", ""],
        ["", "2", "iyi"],
      ]),
      columns,
      schema,
    );

    expect(result.valid.map((row) => row.rowNumber)).toEqual([2]);
    expect(result.issues.map(({ rowNumber, severity, missing }) => ({ rowNumber, severity, missing }))).toEqual([
      { rowNumber: 2, severity: "info", missing: "optional" },
      { rowNumber: 3, severity: "error", missing: "required" },
    ]);
    expect(result.issues[0]).toMatchObject({ column: "Not", message: "Not boş bırakılmış (isteğe bağlı)." });
  });

  it("does not list an optional column that is not in the file", () => {
    const result = validateRows(table(["Soru metni", "Puan"], [["A", "3"]]), columns, schema);

    expect(result.issues).toEqual([]);
  });

  it("treats a cell with only spaces as empty", () => {
    const result = validateRows(table(["Soru metni", "Puan", "Not"], [["A", "3", "   "]]), columns, schema);

    expect(result.issues).toMatchObject([{ rowNumber: 2, column: "Not", severity: "info", missing: "optional" }]);
  });

  it("stops when a required column is missing", () => {
    const result = validateRows(table(["Soru metni"], [["A"]]), columns, schema);

    expect(result.valid).toEqual([]);
    expect(result.issues).toEqual([
      {
        rowNumber: 1,
        column: "Puan",
        message: '"Puan" sütunu dosyada yok. Şablondaki başlıkları değiştirme.',
        severity: "error",
        problem: "invalid",
      },
    ]);
  });
});

describe("validateRows with the shared rules (US 2.4.2)", () => {
  const participants = [{ id: "p1", email: "ayse@ornek.com" }];
  const competencies = [{ id: "c1", name: "İletişim" }];
  const ruleColumns = {
    email: { header: "E-posta", required: true },
    competency: { header: "Yetkinlik", required: true },
    score: { header: "Puan", required: true },
  };
  const ruleSchema = z.object({
    email: participantEmail(participants),
    competency: competencyName(competencies),
    score: score(),
  });
  const headers = ["E-posta", "Yetkinlik", "Puan"];

  it("marks a row unmatched when only a person or competency is not found", () => {
    const result = validateRows(
      table(headers, [["yok@ornek.com", "Liderlik", "4"]]),
      ruleColumns,
      ruleSchema,
    );

    expect(result.valid).toEqual([]);
    expect(result.issues.map((issue) => [issue.column, issue.problem])).toEqual([
      ["E-posta", "unmatched"],
      ["Yetkinlik", "unmatched"],
    ]);
  });

  it("marks the whole row invalid when a value is also wrong", () => {
    const result = validateRows(table(headers, [["yok@ornek.com", "İletişim", "7"]]), ruleColumns, ruleSchema);

    expect(result.issues.map((issue) => [issue.column, issue.problem])).toEqual([
      ["E-posta", "invalid"],
      ["Puan", "invalid"],
    ]);
  });

  it("keeps problem rows out of the result instead of scoring them as zero (AC3)", () => {
    const result = validateRows(
      table(headers, [
        ["ayse@ornek.com", "iletişim", "4"],
        ["ayse@ornek.com", "İletişim", "0"],
        ["ayse@ornek.com", "İletişim", ""],
        ["ayse@ornek.com", "İletişim", "Değerlendiremiyorum"],
      ]),
      ruleColumns,
      ruleSchema,
    );

    expect(result.valid).toEqual([
      { rowNumber: 2, data: { email: "p1", competency: "c1", score: 4 } },
      { rowNumber: 5, data: { email: "p1", competency: "c1", score: "cannotEvaluate" } },
    ]);
    expect(result.valid.map((row) => row.data.score)).not.toContain(0);
    expect(result.issues.map((issue) => issue.rowNumber)).toEqual([3, 4]);
  });
});

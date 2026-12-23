// Checks every row of an ImportTable with a Zod schema (ADR-0007).
// Each import defines its own columns and schema; this file only maps
// rows to objects and turns Zod errors into "row number + reason" issues.
import type { z } from "zod";

import { rowProblem } from "./rules";
import { normalizeHeader } from "./table";
import type { ImportIssue, ImportTable } from "./types";

export type ImportColumn = {
  /** The header text in the template, e.g. "Soru metni". */
  header: string;
  /** If true, the file must have this column (the cell may still be empty). */
  required: boolean;
};

export type ImportColumns<Key extends string> = Record<Key, ImportColumn>;

export type ValidRow<T> = { rowNumber: number; data: T };

export type ValidateRowsResult<T> = {
  valid: ValidRow<T>[];
  issues: ImportIssue[];
};

export function validateRows<Key extends string, T>(
  table: ImportTable,
  columns: ImportColumns<Key>,
  schema: z.ZodType<T>,
): ValidateRowsResult<T> {
  const fileHeaders = new Map(table.headers.map((header) => [normalizeHeader(header), header]));
  const entries = Object.entries(columns) as [Key, ImportColumn][];

  const missing = entries.filter(
    ([, column]) => column.required && !fileHeaders.has(normalizeHeader(column.header)),
  );
  if (missing.length > 0) {
    return {
      valid: [],
      issues: missing.map(([, column]) => ({
        rowNumber: 1,
        column: column.header,
        message: `"${column.header}" sütunu dosyada yok. Şablondaki başlıkları değiştirme.`,
        severity: "error" as const,
        problem: "invalid" as const,
      })),
    };
  }

  const headerByKey = new Map<string, string>(entries.map(([key, column]) => [key, column.header]));
  const valid: ValidRow<T>[] = [];
  const issues: ImportIssue[] = [];

  for (const row of table.rows) {
    const input: Record<string, string | undefined> = {};
    for (const [key, column] of entries) {
      const fileHeader = fileHeaders.get(normalizeHeader(column.header));
      const value = fileHeader === undefined ? "" : (row.cells[fileHeader] ?? "");
      // Empty cells become undefined so `.optional()` works in schemas.
      input[key] = value === "" ? undefined : value;
    }

    const isEmpty = (key: PropertyKey | undefined) =>
      typeof key === "string" && (input[key] ?? "").trim() === "";

    const result = schema.safeParse(input);
    const failedKeys = new Set<PropertyKey>();

    if (result.success) {
      valid.push({ rowNumber: row.rowNumber, data: result.data });
    } else {
      // One status for the whole row: deg360.import_rows keeps a status per row.
      const problem = rowProblem(result.error.issues);
      for (const issue of result.error.issues) {
        const key = issue.path[0];
        if (key !== undefined) failedKeys.add(key);
        issues.push({
          rowNumber: row.rowNumber,
          column: typeof key === "string" ? (headerByKey.get(key) ?? null) : null,
          message: issue.message,
          severity: "error",
          problem,
          ...(isEmpty(key) ? { missing: "required" as const } : {}),
        });
      }
    }

    // An empty cell the schema accepted is an optional field: listed, but the row is imported.
    // Columns that are not in the file at all are not listed row by row.
    for (const [key, column] of entries) {
      if (!fileHeaders.has(normalizeHeader(column.header))) continue;
      if (!isEmpty(key) || failedKeys.has(key)) continue;
      issues.push({
        rowNumber: row.rowNumber,
        column: column.header,
        message: `${column.header} boş bırakılmış (isteğe bağlı).`,
        severity: "info",
        missing: "optional",
      });
    }
  }

  return { valid, issues };
}

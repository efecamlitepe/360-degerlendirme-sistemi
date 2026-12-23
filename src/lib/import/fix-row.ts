// Fixing an import row by hand (US 2.4.4, T2.4.4-1): the user fills in an empty field or
// picks the person from a list, the row is checked again with the import's own schema and,
// if it is valid now, written by the import's own code and marked "resolved".
//
// Shared by every import (ADR-0012). Each import passes its columns, schema and `apply`
// (what it does with a valid row: inventory scores, past peer answers…).
// The rules talk to the database through `FixRowStore`, so they can be tested with a fake.
// The caller's Server Action checks the session and permission first.
//
// Order, so a row is never imported twice (AC3):
//   1. claim: the row is set to "resolved" only if it is still unmatched/invalid;
//      a second fix of the same row (another tab, another person) stops here;
//   2. apply: the import writes the data; if it fails, the row is put back as it was;
//   3. audit: who changed which cells, from what to what (deg360.audit_log).
// The steps are not one transaction; if the audit write fails after apply, the error is thrown.
import { z } from "zod";

import type { Json } from "@/types/database";

import type { CheckedRow } from "./check-file";
import type { SavedRow } from "./import-flow";
import { type ImportRowStatus, rowStatus, toStoredIssue } from "./import-rows";
import type { ImportKind } from "./schemas";
import { normalizeHeader } from "./table";
import type { ImportIssue } from "./types";
import { type ImportColumns, validateRows } from "./validate-rows";

/** Rows that can be fixed here. "skipped" rows (e.g. duplicates) are left out on purpose. */
export const FIXABLE_ROW_STATUSES = ["unmatched", "invalid"] as const satisfies readonly ImportRowStatus[];
export type FixableRowStatus = (typeof FIXABLE_ROW_STATUSES)[number];

/** One row on the fix screen: its cells as read from the file and the stored issues. */
export type FixableRow = {
  id: string;
  rowNumber: number;
  status: FixableRowStatus;
  cells: Record<string, string>;
  issues: { column: string | null; message: string; kind: string }[];
};

export const FIX_ROW_MESSAGES = {
  notFound: "Kayıt bulunamadı.",
  notFixable: "Bu kayıt zaten düzeltilmiş ya da düzeltilecek bir sorunu yok. Listeyi yenile.",
  importNotDone: "Aktarım tamamlanmadığı için kayıt düzeltilemez.",
  stillInvalid: "Kayıt hâlâ sorunlu. Aşağıdaki alanları düzelt.",
  tooLong: "Hücre değeri en fazla 1000 karakter olabilir.",
  noteTooLong: "Not en fazla 500 karakter olabilir.",
} as const;

const MAX_CELL_LENGTH = 1000;
const MAX_NOTE_LENGTH = 500;

/** What the browser sends: the row, the corrected cells by column header, and an optional note. */
export const fixRowInputSchema = z.object({
  importRowId: z.guid({ error: FIX_ROW_MESSAGES.notFound }),
  cells: z.record(z.string(), z.string().max(MAX_CELL_LENGTH, { error: FIX_ROW_MESSAGES.tooLong })),
  note: z
    .string()
    .trim()
    .max(MAX_NOTE_LENGTH, { error: FIX_ROW_MESSAGES.noteTooLong })
    .optional()
    .transform((value) => (value ? value : null)),
});
export type FixRowInput = z.input<typeof fixRowInputSchema>;

/** One import_rows row with what the rules need from its import. */
export type StoredImportRow = {
  id: string;
  importId: string;
  rowNumber: number;
  raw: Record<string, string>;
  status: ImportRowStatus;
  issues: Json;
  correctionNote: string | null;
  correctedBy: string | null;
  correctedAt: string | null;
  import: { kind: ImportKind; periodId: string | null; status: string };
};

export type ImportRowUpdate = {
  raw: Record<string, string>;
  status: ImportRowStatus;
  issues: Json;
  correction_note: string | null;
  corrected_by: string | null;
  corrected_at: string | null;
};

export type CorrectionAudit = {
  period_id: string | null;
  entity: "import_rows";
  entity_id: string;
  action: "correct";
  old_value: Json;
  new_value: Json;
  reason: string | null;
  actor_id: string;
};

export interface FixRowStore {
  getRow(importRowId: string): Promise<StoredImportRow | null>;
  /**
   * Writes `update` only if the row's status is still one of `fromStatuses`.
   * Returns false when it was not (someone else fixed it first).
   */
  claimRow(importRowId: string, fromStatuses: readonly ImportRowStatus[], update: ImportRowUpdate): Promise<boolean>;
  /** Puts the row back as it was when `apply` fails. */
  restoreRow(importRowId: string, update: ImportRowUpdate): Promise<void>;
  logCorrection(entry: CorrectionAudit): Promise<void>;
  now(): Date;
}

export type FixRowOptions<Key extends string, T> = {
  kind: ImportKind;
  columns: ImportColumns<Key>;
  schema: z.ZodType<T>;
  /** The same extra check the import ran on save (e.g. a participant twice); optional. */
  classify?(valid: CheckedRow<T>[]): Promise<ImportIssue[]>;
  /**
   * Writes the valid row (e.g. responses with import_row_id). Called once per fixed row;
   * it should still not create a second record for the same importRowId.
   */
  apply(row: SavedRow<T>): Promise<void>;
};

export type FixRowResult =
  | { ok: true; issues: ImportIssue[] }
  | { ok: false; reason: "not_found" | "not_fixable" | "import_not_done"; message: string }
  /** The corrected row is still not valid; nothing was changed (AC4). */
  | { ok: false; reason: "invalid"; message: string; issues: ImportIssue[] }
  | { ok: false; reason: "input"; message: string; fieldErrors: Record<string, string[]> };

function isFixable(status: ImportRowStatus): status is FixableRowStatus {
  return (FIXABLE_ROW_STATUSES as readonly ImportRowStatus[]).includes(status);
}

/** Only the import's own columns can be changed; other keys are ignored. Matched by header. */
function mergeCells<Key extends string>(
  raw: Record<string, string>,
  corrected: Record<string, string>,
  columns: ImportColumns<Key>,
): Record<string, string> {
  const rawHeaderByNormalized = new Map(Object.keys(raw).map((header) => [normalizeHeader(header), header]));
  const allowed = new Map(
    Object.values<{ header: string }>(columns).map((column) => [normalizeHeader(column.header), column.header]),
  );

  const merged = { ...raw };
  for (const [header, value] of Object.entries(corrected)) {
    const normalized = normalizeHeader(header);
    const columnHeader = allowed.get(normalized);
    if (columnHeader === undefined) continue;
    // Keep the file's own spelling of the header so the row stays as it was read.
    merged[rawHeaderByNormalized.get(normalized) ?? columnHeader] = value.trim();
  }
  return merged;
}

function changedCells(before: Record<string, string>, after: Record<string, string>) {
  const oldValue: Record<string, string> = {};
  const newValue: Record<string, string> = {};
  for (const [header, value] of Object.entries(after)) {
    const previous = before[header] ?? "";
    if (previous !== value) {
      oldValue[header] = previous;
      newValue[header] = value;
    }
  }
  return { oldValue, newValue };
}

export async function fixImportRowWith<Key extends string, T>(
  store: FixRowStore,
  input: unknown,
  options: FixRowOptions<Key, T>,
  actorId: string,
): Promise<FixRowResult> {
  const parsed = fixRowInputSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      (fieldErrors[key] ??= []).push(issue.message);
    }
    if (fieldErrors.importRowId) {
      return { ok: false, reason: "not_found", message: FIX_ROW_MESSAGES.notFound };
    }
    return {
      ok: false,
      reason: "input",
      message: parsed.error.issues[0]?.message ?? FIX_ROW_MESSAGES.stillInvalid,
      fieldErrors,
    };
  }
  const { importRowId, cells, note } = parsed.data;

  const row = await store.getRow(importRowId);
  // A row of another import kind is "not found": this screen must not change it.
  if (row === null || row.import.kind !== options.kind) {
    return { ok: false, reason: "not_found", message: FIX_ROW_MESSAGES.notFound };
  }
  if (row.import.status !== "done") {
    return { ok: false, reason: "import_not_done", message: FIX_ROW_MESSAGES.importNotDone };
  }
  if (!isFixable(row.status)) {
    return { ok: false, reason: "not_fixable", message: FIX_ROW_MESSAGES.notFixable };
  }

  // Check again with the import's own columns and schema, as if the row came from the file.
  const merged = mergeCells(row.raw, cells, options.columns);
  const table = { headers: Object.keys(merged), rows: [{ rowNumber: row.rowNumber, cells: merged }] };
  const checked = validateRows(table, options.columns, options.schema);
  const validRow = checked.valid[0];

  let issues = checked.issues;
  if (validRow !== undefined && options.classify) {
    issues = [...issues, ...(await options.classify([{ ...validRow, cells: merged }]))];
  }
  if (validRow === undefined || rowStatus(issues) !== "valid") {
    return { ok: false, reason: "invalid", message: FIX_ROW_MESSAGES.stillInvalid, issues };
  }

  const claimed = await store.claimRow(row.id, FIXABLE_ROW_STATUSES, {
    raw: merged,
    status: "resolved",
    // Only notes are left (e.g. an empty optional field); they stay visible.
    issues: issues.map(toStoredIssue),
    correction_note: note,
    corrected_by: actorId,
    corrected_at: store.now().toISOString(),
  });
  if (!claimed) return { ok: false, reason: "not_fixable", message: FIX_ROW_MESSAGES.notFixable };

  try {
    await options.apply({ rowNumber: row.rowNumber, data: validRow.data, cells: merged, importRowId: row.id });
  } catch (error) {
    await store.restoreRow(row.id, {
      raw: row.raw,
      status: row.status,
      issues: row.issues,
      correction_note: row.correctionNote,
      corrected_by: row.correctedBy,
      corrected_at: row.correctedAt,
    });
    throw error;
  }

  const { oldValue, newValue } = changedCells(row.raw, merged);
  await store.logCorrection({
    period_id: row.import.periodId,
    entity: "import_rows",
    entity_id: row.id,
    action: "correct",
    old_value: oldValue,
    new_value: newValue,
    reason: note,
    actor_id: actorId,
  });

  return { ok: true, issues };
}

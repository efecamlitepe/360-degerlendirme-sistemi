// Shared import flow (ADR-0012, CU-z8r3fe9xz3): upload → preview → save → finish.
// Every import (baseline/end inventory, past peer answers) uses these steps; only the
// columns, the row schema and what is done with the valid rows differ.
//
// The rules live here and talk to the database through `ImportStore`, so they can be
// tested with a fake. The Supabase-backed versions with the agreed signatures are in
// import-supabase.ts. The caller's Server Action checks the session and permission first.
import { type CheckedRow, checkImportFile, type ImportCheck, type ImportSpec } from "./check-file";
import { DUPLICATE_IMPORT_MESSAGE, isDuplicateImportError } from "./duplicate";
import { hashFileContent } from "./file-hash";
import { type ImportRowInsert, toImportRowInserts } from "./import-rows";
import { type ImportKind, type ImportUploadInput, importUploadSchema } from "./schemas";
import { buildImportPath, parseImportPath } from "./storage-path";
import type { ImportIssue, ImportTable } from "./types";

export type ImportSource = "baseline_inventory" | "end_inventory" | "peer_import";
export type ImportStatus = "uploaded" | "processing" | "done" | "failed";

/** deg360.imports.source: the period source the imported data stands for. Questions have none. */
export const IMPORT_SOURCE: Record<ImportKind, ImportSource | null> = {
  questions: null,
  baseline_inventory: "baseline_inventory",
  end_inventory: "end_inventory",
  peer_import: "peer_import",
};

export type NewImport = {
  id: string;
  kind: ImportKind;
  period_id: string | null;
  source: ImportSource | null;
  file_name: string;
  storage_path: string;
  file_hash: string;
  row_count: number;
  status: ImportStatus;
};

export type DatabaseErrorLike = { code?: string; message?: string };

/** What the flow needs from the database and Storage. Failures throw, except where noted. */
export interface ImportStore {
  /** A signed upload URL token for the private bucket. */
  createUploadToken(path: string): Promise<string>;
  download(path: string): Promise<Uint8Array>;
  /** True when a not-failed import with this kind, period and file hash exists. */
  hasImported(kind: ImportKind, periodId: string | null, fileHash: string): Promise<boolean>;
  /** Returns the database error instead of throwing, so a duplicate can be told apart. */
  insertImport(row: NewImport): Promise<DatabaseErrorLike | null>;
  /** Returns the new rows' ids by row number. */
  insertImportRows(rows: ImportRowInsert[]): Promise<{ id: string; row_number: number }[]>;
  setImportStatus(importId: string, status: ImportStatus): Promise<void>;
  newId(): string;
}

export type ImportOptions = {
  kind: ImportKind;
  periodId: string | null;
};

export type SaveImportOptions<T> = ImportOptions & {
  /** Original file name, kept only in deg360.imports.file_name (the path has a random id). */
  fileName: string;
  /**
   * Called with the valid rows before import_rows are written. Returns extra issues for
   * rows the import decides to leave out (e.g. a participant twice in the file, or one
   * that already has data while "skip" is chosen). A "warning" makes the row "skipped",
   * an "error" makes it "invalid"; either way the row is not in the returned `valid`.
   * Async, because it may read the database. `table` is the whole file, for rules that
   * also look at rows that failed the schema (e.g. a participant whose first row is invalid);
   * fixing a single row (fix-row.ts) does not pass it.
   */
  classify?(valid: CheckedRow<T>[], table?: ImportTable): Promise<ImportIssue[]>;
};

/** A valid row after saving: it points to its import_rows row (e.g. responses.import_row_id). */
export type SavedRow<T> = CheckedRow<T> & { importRowId: string };

export type SaveImportResult<T> =
  | { ok: true; importId: string; valid: SavedRow<T>[]; issues: ImportIssue[] }
  /** The file cannot be imported: unreadable, a required column is missing, or the path is not ours. */
  | { ok: false; reason: "invalid"; issues: ImportIssue[] }
  | { ok: false; reason: "duplicate"; message: string };

export type PreviewImportResult<T> = {
  check: ImportCheck<T>;
  /** The same file was already imported for this kind and period (DUPLICATE_IMPORT_MESSAGE). */
  alreadyImported: boolean;
};

const PATH_ISSUE: ImportIssue = {
  rowNumber: null,
  column: null,
  message: "Dosya bulunamadı. Dosyayı yeniden yükle.",
  severity: "error",
};

export class ImportFlowError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportFlowError";
  }
}

/** Step 1: where the browser uploads the file, and the token to do it with. */
export async function prepareImportUploadWith(
  store: ImportStore,
  input: ImportUploadInput,
): Promise<{ ok: true; path: string; token: string } | { ok: false; fieldErrors: Record<string, string[]> }> {
  const parsed = importUploadSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      (fieldErrors[key] ??= []).push(issue.message);
    }
    return { ok: false, fieldErrors };
  }
  const path = buildImportPath(parsed.data.kind, parsed.data.fileName, store.newId());
  return { ok: true, path, token: await store.createUploadToken(path) };
}

async function readUploaded(store: ImportStore, path: string, kind: ImportKind) {
  const parsed = parseImportPath(path);
  if (parsed === null || parsed.kind !== kind) return null;
  const bytes = await store.download(path);
  return { bytes, name: path, hash: await hashFileContent(bytes) };
}

/** Step 2: reads and checks the file; writes nothing. */
export async function previewImportWith<Key extends string, T>(
  store: ImportStore,
  path: string,
  spec: ImportSpec<Key, T>,
  options: ImportOptions,
): Promise<PreviewImportResult<T>> {
  const file = await readUploaded(store, path, options.kind);
  if (file === null) return { check: { ok: false, issues: [PATH_ISSUE] }, alreadyImported: false };

  const [check, alreadyImported] = await Promise.all([
    checkImportFile({ name: file.name, bytes: file.bytes }, spec),
    store.hasImported(options.kind, options.periodId, file.hash),
  ]);
  return { check, alreadyImported };
}

/** Rows the import's own classify call left out: any issue that is not "info". */
function leftOutRows(issues: readonly ImportIssue[]): Set<number> {
  return new Set(
    issues.flatMap((issue) => (issue.rowNumber !== null && issue.severity !== "info" ? [issue.rowNumber] : [])),
  );
}

/**
 * Step 3: reads and checks the file again (a preview sent back by the browser is not
 * trusted), opens deg360.imports with status "processing" and writes every data row to
 * import_rows. Returns the valid rows with their import_rows id for the import's own code.
 * Call finishImport afterwards with "done" or "failed".
 */
export async function saveImportWith<Key extends string, T>(
  store: ImportStore,
  path: string,
  spec: ImportSpec<Key, T>,
  options: SaveImportOptions<T>,
): Promise<SaveImportResult<T>> {
  const file = await readUploaded(store, path, options.kind);
  if (file === null) return { ok: false, reason: "invalid", issues: [PATH_ISSUE] };

  const check = await checkImportFile({ name: file.name, bytes: file.bytes }, spec);
  if (!check.ok) return { ok: false, reason: "invalid", issues: check.issues };

  if (await store.hasImported(options.kind, options.periodId, file.hash)) {
    return { ok: false, reason: "duplicate", message: DUPLICATE_IMPORT_MESSAGE };
  }

  const validRowNumbers = new Set(check.valid.map((row) => row.rowNumber));
  const extra = options.classify ? await options.classify(check.valid, check.table) : [];
  for (const issue of extra) {
    if (issue.rowNumber === null || !validRowNumbers.has(issue.rowNumber)) {
      throw new ImportFlowError(`classify returned an issue for row ${issue.rowNumber}, which is not a valid row.`);
    }
  }
  const issues = [...check.issues, ...extra];
  const leftOut = leftOutRows(extra);

  const importId = store.newId();
  const insertError = await store.insertImport({
    id: importId,
    kind: options.kind,
    period_id: options.periodId,
    source: IMPORT_SOURCE[options.kind],
    file_name: options.fileName,
    storage_path: path,
    file_hash: file.hash,
    row_count: check.table.rows.length,
    status: "processing",
  });
  if (insertError) {
    // The early check can race with another upload of the same file; the unique index catches it.
    if (isDuplicateImportError(insertError)) {
      return { ok: false, reason: "duplicate", message: DUPLICATE_IMPORT_MESSAGE };
    }
    throw new ImportFlowError(`Could not create the import: ${insertError.message ?? "unknown error"}`);
  }

  let saved: { id: string; row_number: number }[];
  try {
    saved = await store.insertImportRows(toImportRowInserts(importId, check.table, issues));
  } catch (error) {
    await store.setImportStatus(importId, "failed");
    throw error;
  }

  const idByRow = new Map(saved.map((row) => [row.row_number, row.id]));
  const valid = check.valid.flatMap((row): SavedRow<T>[] => {
    if (leftOut.has(row.rowNumber)) return [];
    const importRowId = idByRow.get(row.rowNumber);
    if (importRowId === undefined) throw new ImportFlowError(`Row ${row.rowNumber} was not saved to import_rows.`);
    return [{ ...row, importRowId }];
  });

  return { ok: true, importId, valid, issues };
}

/** Step 4: closes the import once the import's own rows are written (or have failed). */
export async function finishImportWith(store: ImportStore, importId: string, status: "done" | "failed") {
  await store.setImportStatus(importId, status);
}

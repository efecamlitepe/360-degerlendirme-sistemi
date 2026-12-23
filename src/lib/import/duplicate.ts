// The same file cannot be imported twice for the same kind and period
// (deg360.imports unique index imports_same_file_once on kind, period_id, file_hash).
// A failed import does not count, so it can be retried. A changed file has a
// different hash and goes through, so "update" flows upload the new file.

export const DUPLICATE_IMPORT_MESSAGE =
  "Bu dosya bu dönem için daha önce aktarıldı. Değişiklik yaptıysan güncel dosyayı yükle.";

const UNIQUE_VIOLATION = "23505";
const DUPLICATE_INDEX = "imports_same_file_once";

/**
 * True when inserting into deg360.imports failed because the file was already imported.
 * The early check before saving can race with another upload; this catches that case.
 */
export function isDuplicateImportError(error: { code?: string; message?: string } | null): boolean {
  return error?.code === UNIQUE_VIOLATION && (error.message ?? "").includes(DUPLICATE_INDEX);
}

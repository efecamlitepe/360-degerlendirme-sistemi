// Saving an approved inventory question upload. Rules only: every database call comes in through `deps`
// (real ones in actions.ts), so the flow can be tested with fakes. The file is read and checked again here;
// the preview the browser saw is never trusted.
//
// Recorded like the sprint question upload (ADR-0012): deg360.imports with kind "questions" and no period
// (an inventory set belongs to an iteration, which imports has no column for), the rows that were not added
// in deg360.import_rows. The questions go to the end of the set with save_inventory_question_set.
import { z } from "zod";

import { parseSetRow, QUESTION_SET_MESSAGES, RAISE_EXCEPTION } from "@/features/inventory-questions/question-set";
import { type QuestionPayload, questionSetSchema } from "@/features/inventory-questions/schemas";
import { buildImportRows, type ImportRowInsert } from "@/features/question-import/records";
import type { ImportInsert } from "@/features/question-import/save";
import type { ActionResult } from "@/lib/action-result";

import { processInventoryQuestionFile } from "./process";
import { inventoryPreviewSchema, QUESTION_IMPORT_KIND, questionImportPath } from "./upload";

const UNIQUE_VIOLATION = "23505";
const SAME_FILE_INDEX = "imports_same_file_once";

export const INVENTORY_SAVE_MESSAGES = {
  fileNotFound: "Yüklenen dosya bulunamadı. Dosyayı yeniden yükle.",
  fileUnreadable: "Dosya okunamadı. Dosyayı düzeltip yeniden yükle.",
  nothingToAdd: "Eklenebilecek soru yok. Dosyadaki sorunları düzeltip yeniden yükle.",
  alreadySaved: "Bu dosyadaki sorular zaten kaydedildi.",
  sameFile: "Bu dosya daha önce aktarıldı. Değişiklik yaptıysan güncel dosyayı yükle.",
  unexpected: "Sorular kaydedilemedi. Biraz sonra yeniden dene.",
} as const;

export type InventorySaveSummary = { added: number; failedRows: number; skippedRows: number };

export interface SaveInventoryImportDeps {
  /** Session and permission; runs before anything else. */
  authorize(): Promise<{ ok: true; userId: string } | { ok: false; message: string }>;
  downloadFile(path: string): Promise<ArrayBuffer | Uint8Array | null>;
  /** The iteration's set as a raw row; null when it has none yet. */
  getSet(iterationId: number): Promise<unknown>;
  /** Must throw an error carrying `code` ("23505" when this import id or file was saved before). */
  insertImport(row: ImportInsert): Promise<void>;
  /** deg360.save_inventory_question_set: replaces the whole set. */
  saveSet(iterationId: number, questions: QuestionPayload[]): Promise<void>;
  insertImportRows(rows: ImportRowInsert[]): Promise<void>;
  setImportStatus(importId: string, status: "done" | "failed"): Promise<void>;
  logError?(error: unknown): void;
}

export async function saveInventoryQuestionImport(
  input: unknown,
  deps: SaveInventoryImportDeps,
): Promise<ActionResult<InventorySaveSummary>> {
  let importId: string | null = null;
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return auth;

    const parsed = inventoryPreviewSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message: parsed.error.issues[0]?.message ?? INVENTORY_SAVE_MESSAGES.unexpected,
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }
    const { iterationId, fileName } = parsed.data;

    const set = parseSetRow(await deps.getSet(iterationId));
    if (set.isLocked) return { ok: false, message: QUESTION_SET_MESSAGES.locked };

    const storagePath = questionImportPath(parsed.data.importId, fileName);
    const bytes = await deps.downloadFile(storagePath);
    if (bytes === null) return { ok: false, message: INVENTORY_SAVE_MESSAGES.fileNotFound };

    const checked = await processInventoryQuestionFile({ name: fileName, bytes }, set.questions);
    if (!checked.ok) return { ok: false, message: INVENTORY_SAVE_MESSAGES.fileUnreadable };
    if (checked.rows.length === 0) return { ok: false, message: INVENTORY_SAVE_MESSAGES.nothingToAdd };

    const payload = questionSetSchema.parse({ questions: [...set.questions, ...checked.rows.map((row) => row.data)] });

    // The import row first: its id (and the file hash) are unique, so a second click cannot save twice.
    try {
      await deps.insertImport({
        id: parsed.data.importId,
        kind: QUESTION_IMPORT_KIND,
        source: null,
        period_id: null,
        file_name: fileName,
        file_hash: await sha256(bytes),
        storage_path: storagePath,
        row_count: checked.totalRows,
        status: "processing",
        uploaded_by: auth.userId,
      });
    } catch (error) {
      if (hasCode(error, UNIQUE_VIOLATION)) {
        const sameFile = error instanceof Error && error.message.includes(SAME_FILE_INDEX);
        return { ok: false, message: sameFile ? INVENTORY_SAVE_MESSAGES.sameFile : INVENTORY_SAVE_MESSAGES.alreadySaved };
      }
      throw error;
    }
    importId = parsed.data.importId;

    // One call writes the whole set, so the questions are added all together or not at all.
    await deps.saveSet(iterationId, payload);
    const importRows = buildImportRows(importId, [...checked.errors, ...checked.warnings], checked.sourceRows);
    try {
      if (importRows.length > 0) await deps.insertImportRows(importRows);
    } catch (error) {
      // The questions are saved; only the record of skipped rows is missing.
      deps.logError?.(error);
    }
    await setStatusQuietly(deps, importId, "done");

    const failedRows = new Set(checked.errors.map((issue) => issue.rowNumber).filter((row) => row !== null));
    return { ok: true, data: { added: checked.rows.length, failedRows: failedRows.size, skippedRows: checked.warnings.length } };
  } catch (error) {
    if (importId !== null) await setStatusQuietly(deps, importId, "failed");
    if (error instanceof Error && hasCode(error, RAISE_EXCEPTION)) return { ok: false, message: error.message };
    deps.logError?.(error);
    return { ok: false, message: INVENTORY_SAVE_MESSAGES.unexpected };
  }
}

async function setStatusQuietly(deps: SaveInventoryImportDeps, importId: string, status: "done" | "failed") {
  try {
    await deps.setImportStatus(importId, status);
  } catch (error) {
    deps.logError?.(error);
  }
}

/** Lowercase hex SHA-256 of the file (same as the sprint question upload). */
async function sha256(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hasCode(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

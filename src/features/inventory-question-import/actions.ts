"use server";

// Server Actions of the inventory question upload (same steps as the sprint question upload, US 1.2.6).
// Each one checks the session and permission first (ADR-0005).
//
//   1. startInventoryUploadAction   → id + one-time upload address (the set must still be changeable)
//   2. the browser uploads the file to Storage with that address
//   3. previewInventoryImportAction → reads the file from Storage and checks it against the set
//   4. saveInventoryImportAction    → checks it again and saves (rules in save.ts)
import "server-only";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { parseSetRow, QUESTION_SET_MESSAGES, QUESTION_SET_PATH } from "@/features/inventory-questions/question-set";
import type { ActionResult } from "@/lib/action-result";
import { requirePermission, type ServerClient } from "@/lib/auth/guard";

import * as queries from "./data";
import { type InventoryPreviewView, toInventoryPreviewView } from "./preview-view";
import { processInventoryQuestionFile } from "./process";
import { type InventorySaveSummary, saveInventoryQuestionImport } from "./save";
import {
  IMPORT_BUCKET,
  importContentType,
  inventoryPreviewSchema,
  inventoryUploadSchema,
  questionImportPath,
} from "./upload";

const FAILED_MESSAGE = "İşlem tamamlanamadı. Biraz sonra yeniden dene.";
const FILE_NOT_FOUND_MESSAGE = "Yüklenen dosya bulunamadı. Dosyayı yeniden yükle.";

export type InventoryUploadTicket = { importId: string; uploadUrl: string; contentType: string };

function invalid(error: z.ZodError): Extract<ActionResult<never>, { ok: false }> {
  return { ok: false, message: error.issues[0]?.message ?? FAILED_MESSAGE, fieldErrors: z.flattenError(error).fieldErrors };
}

/** Questions of the set, or a message when the set no longer takes questions. */
async function changeableSet(supabase: ServerClient, iterationId: number) {
  const set = parseSetRow(await queries.readSet(supabase, iterationId));
  return set.isLocked ? null : set.questions;
}

export async function startInventoryUploadAction(input: unknown): Promise<ActionResult<InventoryUploadTicket>> {
  try {
    const auth = await requirePermission("period_questions", "update");
    if (!auth.ok) return auth;

    const parsed = inventoryUploadSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    if ((await changeableSet(auth.supabase, parsed.data.iterationId)) === null) {
      return { ok: false, message: QUESTION_SET_MESSAGES.locked };
    }

    const importId = crypto.randomUUID();
    const { data, error } = await auth.supabase.storage
      .from(IMPORT_BUCKET)
      .createSignedUploadUrl(questionImportPath(importId, parsed.data.fileName));
    if (error) throw new Error(`Could not create upload URL: ${error.message}`);

    return { ok: true, data: { importId, uploadUrl: data.signedUrl, contentType: importContentType(parsed.data.fileName) } };
  } catch (error) {
    console.error("[startInventoryUploadAction]", error);
    return { ok: false, message: FAILED_MESSAGE };
  }
}

export async function previewInventoryImportAction(input: unknown): Promise<ActionResult<InventoryPreviewView>> {
  try {
    const auth = await requirePermission("period_questions", "update");
    if (!auth.ok) return auth;

    const parsed = inventoryPreviewSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { importId, iterationId, fileName } = parsed.data;

    const existing = await changeableSet(auth.supabase, iterationId);
    if (existing === null) return { ok: false, message: QUESTION_SET_MESSAGES.locked };

    // The path is rebuilt from the id; a path sent by the browser is never used.
    const bytes = await queries.downloadImportFile(auth.supabase, questionImportPath(importId, fileName));
    if (bytes === null) return { ok: false, message: FILE_NOT_FOUND_MESSAGE };

    return { ok: true, data: toInventoryPreviewView(await processInventoryQuestionFile({ name: fileName, bytes }, existing)) };
  } catch (error) {
    console.error("[previewInventoryImportAction]", error);
    return { ok: false, message: FAILED_MESSAGE };
  }
}

export async function saveInventoryImportAction(input: unknown): Promise<ActionResult<InventorySaveSummary>> {
  // Set by authorize(), which save.ts always calls first.
  let client: ServerClient | undefined;
  const db = () => {
    if (!client) throw new Error("saveInventoryQuestionImport used the database before authorize()");
    return client;
  };

  const result = await saveInventoryQuestionImport(input, {
    async authorize() {
      const auth = await requirePermission("period_questions", "update");
      if (!auth.ok) return auth;
      client = auth.supabase;
      return { ok: true, userId: auth.user.id };
    },
    downloadFile: (path) => queries.downloadImportFile(db(), path),
    getSet: (iterationId) => queries.readSet(db(), iterationId),
    insertImport: (row) => queries.insertImport(db(), row),
    saveSet: (iterationId, questions) => queries.writeSet(db(), iterationId, questions),
    insertImportRows: (rows) => queries.insertImportRows(db(), rows),
    setImportStatus: (importId, status) => queries.setImportStatus(db(), importId, status),
    logError: (error) => console.error("[saveInventoryImportAction]", error),
  });

  if (result.ok) {
    revalidatePath(QUESTION_SET_PATH);
    revalidatePath("/soru-havuzu");
    // The database copies the saved questions into the iteration's draft inventory periods.
    revalidatePath("/donemler/[periodId]/sorular", "page");
  }
  return result;
}

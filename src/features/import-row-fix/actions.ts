"use server";

// Sorunlu aktarım satırını düzelten Server Action (US 2.4.4, T2.4.4-1). İnce tutulur:
// kurallar src/lib/import/fix-row.ts (ortak) ve fix-spec.ts'de (aktarıma özgü).
import "server-only";

import { revalidatePath } from "next/cache";

import { RESULT_MESSAGES } from "@/features/results/messages";
import { recalculateResults } from "@/features/results/recalculate-results";
import { recalculateResultsDeps } from "@/features/results/recalculate-results-deps";
import type { ActionResult } from "@/lib/action-result";
import { requirePermission } from "@/lib/auth/guard";
import { FIX_ROW_MESSAGES, type FixRowResult, fixRowInputSchema } from "@/lib/import/fix-row";

import { isUserFacingSaveError, loadFixSpec } from "./fix-spec";
import { loadFixableImport, rowBelongsToImport } from "./load-import";

export type FixRowActionResult =
  | (Extract<FixRowResult, { ok: true }> & {
      /** Satır aktarıldı ama sonuçlar yeniden hesaplanamadı; ekranda uyarı olarak gösterilir. */
      resultsWarning: string | null;
    })
  | Exclude<FixRowResult, { ok: true }>
  | Extract<ActionResult<never>, { ok: false }>;

const GENERIC_ERROR = "Kayıt düzeltilemedi. Lütfen tekrar dene.";
const RESULTS_WARNING =
  "Kayıt aktarıldı ama sonuçlar güncellenemedi. Sonuçları dönemin sonuç ekranından yeniden hesapla.";

/**
 * Düzeltilen satır geçerliyse aktarımın kendi kuralıyla yazılır (görev, cevap) ve
 * değerlendirilen katılımcının sonuçları yeniden hesaplanır (AC2).
 */
export async function fixImportRowAction(importId: string, input: unknown): Promise<FixRowActionResult> {
  // Satır durumu ve denetim kaydı (import_rows, audit_log) ile cevap ve görev (responses, assignments) yazılır.
  const auth = await requirePermission("import_rows", "update");
  if (!auth.ok) return auth;
  const supabase = auth.supabase;
  for (const [resource, action] of [
    ["audit_log", "create"],
    ["responses", "create"],
    ["assignments", "create"],
  ] as const) {
    const more = await requirePermission(resource, action, { supabase });
    if (!more.ok) return more;
  }

  try {
    const importRecord = await loadFixableImport(supabase, importId);
    if (importRecord === null) return { ok: false, reason: "not_found", message: FIX_ROW_MESSAGES.notFound };

    const parsed = fixRowInputSchema.safeParse(input);
    if (parsed.success && !(await rowBelongsToImport(supabase, parsed.data.importRowId, importId))) {
      return { ok: false, reason: "not_found", message: FIX_ROW_MESSAGES.notFound };
    }

    const spec = await loadFixSpec(supabase, importRecord);
    if (spec === null) return { ok: false, reason: "not_found", message: FIX_ROW_MESSAGES.notFound };

    const result = await spec.fix(input, auth.user.id);
    if (!result.ok) return result;

    let resultsWarning: string | null = null;
    const participantIds = spec.touchedParticipantIds();
    if (participantIds.length > 0) {
      const recalculated = await recalculateResults(
        { periodId: importRecord.periodId, participantIds },
        recalculateResultsDeps(),
      );
      // Dönem kapanmadıysa sonuç hiç hesaplanmamıştır; güncellenecek bir şey yok, uyarı gösterilmez.
      if (!recalculated.ok && recalculated.message !== RESULT_MESSAGES.periodNotClosed) {
        console.error("[fixImportRowAction] results", recalculated.message);
        resultsWarning = RESULTS_WARNING;
      }
    }

    revalidatePath(`/aktarim/${importId}`);
    return { ...result, resultsWarning };
  } catch (error) {
    // Yalnızca sunucu günlüğü; tarayıcıya gönderilmez.
    console.error("[fixImportRowAction]", error);
    return { ok: false, message: isUserFacingSaveError(error) ? error.message : GENERIC_ERROR };
  }
}

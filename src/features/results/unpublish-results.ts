// Program ekibinin yayımlanmış dönem sonuçlarını yayından kaldırması (US 3.1.7). Yalnızca kurallar; gerçek `deps` actions.ts'dedir.
// Kaldırma tek sorguda yazılır (`status = 'closed' and result_status = 'published'`), böylece iki kişi aynı anda
// kaldırsa bile yalnızca biri başarılı olur (AC1). Durum "Onaylandı"ya döner; onay bilgisi korunur (AC4).
// Katılımcının erişimi veritabanında `period_is_published` ile kapanır (AC2); program ekibi görmeye devam eder (AC3).
// Bildirim gönderilmez ve gönderilmiş `results_published` bildirimleri silinmez.
import { z } from "zod";

import type { PeriodAuthorization } from "@/features/period/period-access";
import type { ActionResult } from "@/lib/action-result";

import { type AccessDeniedDeps, recordAuthDenial } from "./access-denied";
import { RESULT_MESSAGES } from "./messages";

export interface UnpublishResultsDeps extends AccessDeniedDeps {
  /** Oturum ve `periods.update` izni (lib/auth requirePermission). */
  authorize(): Promise<PeriodAuthorization>;
  /**
   * Dönem kapalı ve sonucu yayımlanmışsa result_status = 'approved' ve published_at = null yazar;
   * approved_by ve approved_at'e dokunmaz. Hiçbir satır değişmediyse (dönem yok, görünmüyor ya da
   * yayımlanmamış) null döner.
   */
  unpublishPeriodResults(periodId: string): Promise<{ id: string } | null>;
  /** Teknik ayrıntı yalnızca sunucu günlüğüne yazılır; kullanıcıya gösterilmez. */
  logError?(error: unknown): void;
}

// load-results.ts ile aynı: tohum verisindeki kimlikler de geçer.
const periodIdSchema = z.guid();

export async function unpublishResults(
  periodId: unknown,
  deps: UnpublishResultsDeps,
): Promise<ActionResult<{ id: string }>> {
  try {
    // 1. Oturum ve yetki, veritabanına dokunmadan önce.
    const auth = await deps.authorize();
    if (!auth.ok) {
      // Reddedilen istek kayda geçer (US 3.2.3 AC3); kayıt hatası reddi değiştirmez.
      await recordAuthDenial(deps, auth.message, "unpublish_results", periodId);
      return { ok: false, message: auth.message };
    }

    // 2. Kimlik tarayıcıdan gelir; uuid değilse dönem olamaz.
    const id = periodIdSchema.safeParse(periodId);
    if (!id.success) return { ok: false, message: RESULT_MESSAGES.periodNotFound };

    // 3. Kaldırma: yalnızca kapanmış ve yayımlanmış dönem (AC1, AC4).
    const unpublished = await deps.unpublishPeriodResults(id.data);
    if (!unpublished) return { ok: false, message: RESULT_MESSAGES.unpublishNotAllowed };

    return { ok: true, data: { id: unpublished.id } };
  } catch (error) {
    // 4. Beklenmeyen hata: ayrıntı günlüğe, kullanıcıya genel mesaj.
    deps.logError?.(error);
    return { ok: false, message: RESULT_MESSAGES.unexpected };
  }
}

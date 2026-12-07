// Program ekibinin dönem sonuçlarını onaylaması (US 3.1.5). Yalnızca kurallar; gerçek `deps` actions.ts'dedir.
// Onay tek sorguda yazılır (`status = 'closed' and result_status = 'pending'`), böylece iki kişi
// aynı anda onaylasa bile yalnızca biri başarılı olur (AC1, AC3).
import { z } from "zod";

import type { PeriodAuthorization } from "@/features/period/period-access";
import type { ActionResult } from "@/lib/action-result";

import { type AccessDeniedDeps, recordAuthDenial } from "./access-denied";
import { RESULT_MESSAGES } from "./messages";

export interface ApproveResultsDeps extends AccessDeniedDeps {
  /** Oturum ve `periods.update` izni (lib/auth requirePermission). */
  authorize(): Promise<PeriodAuthorization>;
  /**
   * Dönem için kaydedilmiş sonuç var mı (participant_results, participant_type_scores ya da
   * period_results satırı). Ölçüt load-results.ts'deki "hesaplandı" (computedAt) ile aynıdır.
   */
  hasComputedResults(periodId: string): Promise<boolean>;
  /**
   * Dönem kapalı ve sonucu henüz onaylanmamışsa result_status = 'approved', approved_by ve
   * approved_at yazar. Hiçbir satır değişmediyse (dönem yok, görünmüyor, kapalı değil ya da
   * zaten onaylı) null döner.
   */
  approvePeriodResults(periodId: string, userId: string): Promise<{ id: string } | null>;
  /** Teknik ayrıntı yalnızca sunucu günlüğüne yazılır; kullanıcıya gösterilmez. */
  logError?(error: unknown): void;
}

// load-results.ts ile aynı: tohum verisindeki kimlikler de geçer.
const periodIdSchema = z.guid();

export async function approveResults(
  periodId: unknown,
  deps: ApproveResultsDeps,
): Promise<ActionResult<{ id: string }>> {
  try {
    // 1. Oturum ve yetki, veritabanına dokunmadan önce.
    const auth = await deps.authorize();
    if (!auth.ok) {
      // Reddedilen istek kayda geçer (US 3.2.3 AC3); kayıt hatası reddi değiştirmez.
      await recordAuthDenial(deps, auth.message, "approve_results", periodId);
      return { ok: false, message: auth.message };
    }

    // 2. Kimlik tarayıcıdan gelir; uuid değilse dönem olamaz.
    const id = periodIdSchema.safeParse(periodId);
    if (!id.success) return { ok: false, message: RESULT_MESSAGES.periodNotFound };

    // 3. Hesaplanmamış sonuç onaylanmaz: onaydan sonra yeniden hesaplama kapalıdır.
    if (!(await deps.hasComputedResults(id.data))) {
      return { ok: false, message: RESULT_MESSAGES.resultsNotComputed };
    }

    // 4. Onay: yalnızca kapanmış ve onay bekleyen dönem (AC1, AC3).
    const approved = await deps.approvePeriodResults(id.data, auth.userId);
    if (!approved) return { ok: false, message: RESULT_MESSAGES.approveNotAllowed };

    return { ok: true, data: { id: approved.id } };
  } catch (error) {
    // 5. Beklenmeyen hata: ayrıntı günlüğe, kullanıcıya genel mesaj.
    deps.logError?.(error);
    return { ok: false, message: RESULT_MESSAGES.unexpected };
  }
}

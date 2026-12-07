// Program ekibinin onaylanmış dönem sonuçlarını yayımlaması (US 3.1.6). Yalnızca kurallar; gerçek `deps` actions.ts'dedir.
// Yayın tek sorguda yazılır (`status = 'closed' and result_status = 'approved'`), böylece iki kişi aynı anda
// yayımlasa bile yalnızca biri başarılı olur ve bildirimler bir kez gider (AC1, AC3).
// Bildirim yayından sonra yazılır; bildirim hatası yayını geri almaz, kullanıcıya uyarı olarak döner.
// Bildirim gönderimi idempotenttir: bu dönem için `results_published` bildirimi zaten olan kişiye ikincisi eklenmez.
import { z } from "zod";

import type { PeriodAuthorization } from "@/features/period/period-access";
import type { ActionResult } from "@/lib/action-result";

import { type AccessDeniedDeps, recordAuthDenial } from "./access-denied";
import { RESULT_MESSAGES } from "./messages";

export type PublishSummary = {
  id: string;
  /**
   * Bu çağrıda yeni bildirim eklenen katılımcı sayısı; bu dönem için bildirimi zaten olanlar sayılmaz.
   * Bildirimler gönderilemediyse null.
   */
  notifiedCount: number | null;
  /** Yayın oldu ama bildirim gitmediyse kullanıcıya gösterilecek uyarı. */
  warning: string | null;
};

export interface PublishResultsDeps extends AccessDeniedDeps {
  /** Oturum ve `periods.update` izni (lib/auth requirePermission). */
  authorize(): Promise<PeriodAuthorization>;
  /**
   * Dönem kapalı ve sonucu onaylıysa result_status = 'published' ve published_at yazar.
   * Hiçbir satır değişmediyse (dönem yok, görünmüyor ya da onaylı değil) null döner.
   */
  publishPeriodResults(periodId: string): Promise<{ id: string } | null>;
  /** Dönemde değerlendirilen katılımcılar: kaldırılmamış atamaların ratee_id'si (tekrar edebilir). */
  listParticipantIds(periodId: string): Promise<string[]>;
  /** Bu dönem için kind = 'results_published' bildirimi zaten olan kullanıcılar (tekrar edebilir). */
  listNotifiedUserIds(periodId: string): Promise<string[]>;
  /** deg360.notifications'a kind = 'results_published' satırları ekler. */
  insertResultsPublishedNotifications(periodId: string, userIds: string[]): Promise<void>;
  /** Teknik ayrıntı yalnızca sunucu günlüğüne yazılır; kullanıcıya gösterilmez. */
  logError?(error: unknown): void;
}

// load-results.ts ile aynı: tohum verisindeki kimlikler de geçer.
const periodIdSchema = z.guid();

export async function publishResults(
  periodId: unknown,
  deps: PublishResultsDeps,
): Promise<ActionResult<PublishSummary>> {
  let published: { id: string } | null;
  try {
    // 1. Oturum ve yetki, veritabanına dokunmadan önce.
    const auth = await deps.authorize();
    if (!auth.ok) {
      // Reddedilen istek kayda geçer (US 3.2.3 AC3); kayıt hatası reddi değiştirmez.
      await recordAuthDenial(deps, auth.message, "publish_results", periodId);
      return { ok: false, message: auth.message };
    }

    // 2. Kimlik tarayıcıdan gelir; uuid değilse dönem olamaz.
    const id = periodIdSchema.safeParse(periodId);
    if (!id.success) return { ok: false, message: RESULT_MESSAGES.periodNotFound };

    // 3. Yayın: yalnızca kapanmış ve onaylanmış dönem (AC1, AC3).
    published = await deps.publishPeriodResults(id.data);
    if (!published) return { ok: false, message: RESULT_MESSAGES.publishNotAllowed };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: RESULT_MESSAGES.unexpected };
  }

  // 4. Katılımcılara bildirim (AC3). Yayın yapıldı; buradaki hata yayını geri almaz.
  // Yalnızca bu dönem için henüz `results_published` bildirimi olmayanlara eklenir; aynı kişiye ikinci bildirim gitmez.
  try {
    const participantIds = new Set(await deps.listParticipantIds(published.id));
    const alreadyNotified = new Set(participantIds.size > 0 ? await deps.listNotifiedUserIds(published.id) : []);
    const missing = [...participantIds].filter((userId) => !alreadyNotified.has(userId));
    if (missing.length > 0) await deps.insertResultsPublishedNotifications(published.id, missing);
    return { ok: true, data: { id: published.id, notifiedCount: missing.length, warning: null } };
  } catch (error) {
    deps.logError?.(error);
    return {
      ok: true,
      data: { id: published.id, notifiedCount: null, warning: RESULT_MESSAGES.notificationsFailed },
    };
  }
}

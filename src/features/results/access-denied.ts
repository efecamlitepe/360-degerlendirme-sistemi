// Reddedilen erişimin kaydı (US 3.2.3 AC3). Yalnızca kurallar; gerçek kayıt supabase-deps.ts'deki
// logAccessDeniedWith ile deg360.log_access_denied fonksiyonuna gider (audit_log, yalnızca ekleme).
//
// - Oturum açmamış kişi kaydedilmez: fonksiyon yalnızca oturum açmış kullanıcıya (authenticated) açıktır ve
//   kayıt kişiyi auth.uid() ile tanır.
// - Kayıt hatası kullanıcıyı engellemez: günlüğe yazılır, reddin kendisi aynen döner.
// - Tarayıcıdan gelen değer kayda yalnızca geçerli bir uuid ise girer.
import { z } from "zod";

import { AUTH_MESSAGES } from "@/lib/auth/roles";

/** Reddedilen ekran ya da işlem. deg360.audit_log.new_value.resource alanına yazılır. */
export type AccessDeniedResource =
  | "results_page"
  | "completion_page"
  | "compute_results"
  | "approve_results"
  | "publish_results"
  | "unpublish_results";

/** no_role: kişinin bu uygulamada rolü yok; forbidden: rolü var ama izni yok. */
export type AccessDeniedReason = "no_role" | "forbidden";

export type AccessDeniedEntry = {
  resource: AccessDeniedResource;
  reason: AccessDeniedReason;
  /** İstenen dönem; geçerli bir uuid değilse null. */
  periodId: string | null;
};

export interface AccessDeniedDeps {
  /** deg360.log_access_denied ile kayıt. Verilmezse kayıt yapılmaz (ör. eski testler). */
  logAccessDenied?(entry: AccessDeniedEntry): Promise<void>;
  /** Teknik ayrıntı yalnızca sunucu günlüğüne yazılır. */
  logError?(error: unknown): void;
}

const periodIdSchema = z.guid();

/** Kayda girecek dönem kimliği: yalnızca geçerli uuid, yoksa null. */
export function periodIdForLog(periodId: unknown): string | null {
  const parsed = periodIdSchema.safeParse(periodId);
  return parsed.success ? parsed.data : null;
}

/**
 * lib/auth reddinin mesajından kayıt nedeni. Oturum açılmamışsa null: kaydedilemez.
 * Bilinmeyen bir mesaj da yetki reddi sayılır (kayıt eksik kalmasın).
 */
export function denialReasonFromAuthMessage(message: string): AccessDeniedReason | null {
  if (message === AUTH_MESSAGES.notSignedIn) return null;
  if (message === AUTH_MESSAGES.noRole) return "no_role";
  return "forbidden";
}

/** Reddi kaydeder; kayıt hatası yalnızca günlüğe yazılır, çağıranın akışı değişmez. */
export async function recordAccessDenied(deps: AccessDeniedDeps, entry: AccessDeniedEntry): Promise<void> {
  if (!deps.logAccessDenied) return;
  try {
    await deps.logAccessDenied(entry);
  } catch (error) {
    deps.logError?.(error);
  }
}

/**
 * lib/auth reddini (mesajıyla) kaydeder: oturum açılmamışsa kayıt yoktur.
 * Server Action'ların yetki reddi noktasında kullanılır.
 */
export async function recordAuthDenial(
  deps: AccessDeniedDeps,
  message: string,
  resource: AccessDeniedResource,
  periodId: unknown,
): Promise<void> {
  const reason = denialReasonFromAuthMessage(message);
  if (reason === null) return;
  await recordAccessDenied(deps, { resource, reason, periodId: periodIdForLog(periodId) });
}

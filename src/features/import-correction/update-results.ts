// Düzeltme sonrası puanları güncelleme (US 2.4.5, T2.4.5-2, AC4).
// Yalnızca kurallar: Supabase'e gereken her şey `deps` ile gelir. Gerçek `deps` actions.ts'dedir.
//
// Cevap düzeltildikten sonra yalnızca o cevabın değerlendirilen katılımcısının sonuçları yeniden
// hesaplanır (recalculateResults, US 3.1.4); diğer katılımcıların satırları değişmez. Karşılaştırma ve
// gelişim ekranları aynı sonuç tablolarından okuduğu için onlar da güncellenir.
//
// Düzeltme veritabanında tek işlemde kaydedilir, yeniden hesaplama ayrı çağrılarla yapılır (supabase-js
// iki işi tek işlemde birleştiremez). Hesaplama başarısız olursa düzeltme geri alınmaz: kullanıcıya
// söylenir ve "Sonuçları yeniden hesapla" ile tekrar denenir (retryResultsUpdate). Hesaplama
// tekrar çalıştırılınca güncel cevaplardan baştan yazar, yarım kalan durum düzelir.
import { z } from "zod";

import { RESULT_MESSAGES } from "@/features/results/messages";
import type { RecalculateSummary } from "@/features/results/recalculate-results";
import type { ActionResult } from "@/lib/action-result";

import { CORRECT_MESSAGES } from "./messages";

export const UPDATE_RESULTS_MESSAGES = {
  targetNotFound: "Düzeltilen cevabın katılımcısı bulunamadı; sonuçlar güncellenemedi.",
  failed: "Sonuçlar güncellenemedi. Lütfen tekrar dene.",
} as const;

/** Düzeltmeden sonra sonuçlara ne olduğu. */
export type ResultsUpdate =
  /** Katılımcının sonuçları yeniden hesaplandı. */
  | { status: "updated" }
  /** Dönemin sonuçları henüz hesaplanmamış: ilk hesaplama düzeltilmiş cevabı zaten kullanır. */
  | { status: "not-needed" }
  /** Düzeltme kaydedildi ama sonuçlar güncellenemedi; `message` kullanıcıya gösterilir. */
  | { status: "failed"; message: string };

export type CorrectionTarget = { periodId: string; participantId: string };

export interface UpdateResultsDeps {
  /** Düzeltilen cevabın dönemi ve değerlendirilen katılımcısı; cevap bu aktarımda yoksa null. */
  findTarget(responseId: string): Promise<CorrectionTarget | null>;
  /** recalculateResults (US 3.1.4); oturum ve participant_results:create iznini kendisi de kontrol eder. */
  recalculate(input: { periodId: string; participantIds: string[] }): Promise<ActionResult<RecalculateSummary>>;
  logError?(error: unknown): void;
}

export async function updateResultsAfterCorrection(responseId: string, deps: UpdateResultsDeps): Promise<ResultsUpdate> {
  try {
    const target = await deps.findTarget(responseId);
    if (target === null) return { status: "failed", message: UPDATE_RESULTS_MESSAGES.targetNotFound };

    const result = await deps.recalculate({ periodId: target.periodId, participantIds: [target.participantId] });
    if (result.ok) return { status: result.data.recalculated ? "updated" : "not-needed" };
    // Dönem kapanmadıysa sonuç hiç hesaplanmamıştır (sonuç yalnızca kapanmış dönemde hesaplanır).
    if (result.message === RESULT_MESSAGES.periodNotClosed) return { status: "not-needed" };
    return { status: "failed", message: result.message };
  } catch (error) {
    deps.logError?.(error);
    return { status: "failed", message: UPDATE_RESULTS_MESSAGES.failed };
  }
}

export interface RetryResultsUpdateDeps extends UpdateResultsDeps {
  getUserId(): Promise<string | null>;
  /** imports:update izni (düzeltmeyle aynı izin). */
  canCorrect(): Promise<boolean>;
}

const retryInputSchema = z.object({ responseId: z.guid() });

/** "Sonuçları yeniden hesapla" butonu: düzeltme kaydedilmiş ama sonuçlar güncellenememişse. */
export async function retryResultsUpdate(input: unknown, deps: RetryResultsUpdateDeps): Promise<ActionResult<ResultsUpdate>> {
  try {
    // Oturum ve yetki, girdiden ve veritabanından önce.
    if (!(await deps.getUserId())) return { ok: false, message: CORRECT_MESSAGES.notSignedIn };
    if (!(await deps.canCorrect())) return { ok: false, message: CORRECT_MESSAGES.forbidden };

    const parsed = retryInputSchema.safeParse(input);
    if (!parsed.success) return { ok: false, message: UPDATE_RESULTS_MESSAGES.targetNotFound };

    return { ok: true, data: await updateResultsAfterCorrection(parsed.data.responseId, deps) };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: UPDATE_RESULTS_MESSAGES.failed };
  }
}

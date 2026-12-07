"use server";

// Sonuç Server Action'ları (US 3.1.2, US 3.1.5, US 3.1.6, US 3.1.7). İnce tutulur: kurallar compute-results.ts,
// approve-results.ts, publish-results.ts ve unpublish-results.ts'de,
// bu dosya onları Supabase'e bağlar.
import "server-only";

import { revalidatePath } from "next/cache";

import { toPeriodAuthorization } from "@/features/period/period-access";
import type { ActionResult } from "@/lib/action-result";
import { requirePermission } from "@/lib/auth/guard";

import { approveResults, type ApproveResultsDeps } from "./approve-results";
import { type ComputeResultsDeps, computeResults, type ComputeSummary } from "./compute-results";
import { RESULT_MESSAGES } from "./messages";
import { publishResults, type PublishResultsDeps, type PublishSummary } from "./publish-results";
import { check, lazyClient, logAccessDeniedWith, logTo, sessionDeps } from "./supabase-deps";
import { unpublishResults, type UnpublishResultsDeps } from "./unpublish-results";

export async function computeResultsAction(periodId: string): Promise<ActionResult<ComputeSummary>> {
  const result = await computeResults(periodId, computeResultsDeps());
  if (result.ok) revalidatePath(`/donemler/${periodId}/sonuclar`);
  return result;
}

// Program ekibi dönem sonuçlarını onaylar (US 3.1.5).
export async function approveResultsAction(periodId: unknown): Promise<ActionResult<{ id: string }>> {
  const result = await approveResults(periodId, approveResultsDeps());
  // Başarıda liste "Onaylandı" olur. Dönem başka biri tarafından değiştirildiği için reddedildiyse de
  // ekran yenilenir; yoksa eski buton kalır ve kullanıcı aynı hatayı tekrar alır.
  const periodChanged =
    !result.ok &&
    (result.message === RESULT_MESSAGES.approveNotAllowed || result.message === RESULT_MESSAGES.resultsNotComputed);
  if ((result.ok || periodChanged) && typeof periodId === "string") {
    revalidatePath(`/donemler/${periodId}/sonuclar`);
    revalidatePath("/donemler");
  }
  return result;
}

// Program ekibi onaylanmış dönem sonuçlarını yayımlar ve katılımcılara bildirir (US 3.1.6).
export async function publishResultsAction(periodId: unknown): Promise<ActionResult<PublishSummary>> {
  const result = await publishResults(periodId, publishResultsDeps());
  // Başarıda durum "Yayımlandı" olur; dönem başka biri tarafından değiştirildiyse de ekran yenilenir.
  const periodChanged = !result.ok && result.message === RESULT_MESSAGES.publishNotAllowed;
  if ((result.ok || periodChanged) && typeof periodId === "string") {
    revalidatePath(`/donemler/${periodId}/sonuclar`);
    revalidatePath("/donemler");
  }
  return result;
}

// Program ekibi yayımlanmış dönem sonuçlarını yayından kaldırır (US 3.1.7). Bildirim gönderilmez.
export async function unpublishResultsAction(periodId: unknown): Promise<ActionResult<{ id: string }>> {
  const result = await unpublishResults(periodId, unpublishResultsDeps());
  // Başarıda durum "Onaylandı"ya döner; dönem başka biri tarafından değiştirildiyse de ekran yenilenir.
  const periodChanged = !result.ok && result.message === RESULT_MESSAGES.unpublishNotAllowed;
  if ((result.ok || periodChanged) && typeof periodId === "string") {
    revalidatePath(`/donemler/${periodId}/sonuclar`);
    revalidatePath("/donemler");
  }
  return result;
}

function unpublishResultsDeps(): UnpublishResultsDeps {
  const supabase = lazyClient();

  return {
    async authorize() {
      return toPeriodAuthorization(await requirePermission("periods", "update", { supabase: await supabase() }));
    },

    async unpublishPeriodResults(periodId) {
      // Tek sorgu: koşul sağlanmıyorsa hiçbir satır değişmez ve null döner (AC1).
      // approved_by ve approved_at yazılmaz, böylece onay bilgisi korunur (AC4).
      return check(
        await (await supabase())
          .schema("deg360")
          .from("periods")
          .update({ result_status: "approved", published_at: null })
          .eq("id", periodId)
          .eq("status", "closed")
          .eq("result_status", "published")
          .select("id")
          .maybeSingle(),
      );
    },

    logAccessDenied: logAccessDeniedWith(supabase),
    logError: logTo("unpublishResultsAction"),
  };
}

function publishResultsDeps(): PublishResultsDeps {
  const supabase = lazyClient();
  const deg360 = async () => (await supabase()).schema("deg360");

  return {
    async authorize() {
      return toPeriodAuthorization(await requirePermission("periods", "update", { supabase: await supabase() }));
    },

    async publishPeriodResults(periodId) {
      // Tek sorgu: koşul sağlanmıyorsa hiçbir satır değişmez ve null döner (AC1, AC3).
      return check(
        await (await deg360())
          .from("periods")
          .update({ result_status: "published", published_at: new Date().toISOString() })
          .eq("id", periodId)
          .eq("status", "closed")
          .eq("result_status", "approved")
          .select("id")
          .maybeSingle(),
      );
    },

    async listParticipantIds(periodId) {
      // Değerlendirilen katılımcılar: katılımcıyı değerlendiren ilişkiler (load-results ile aynı).
      // member_to_* ilişkilerinde değerlendirilen mentor ya da program ekibidir; onlar bildirim almaz.
      const rows = check(
        await (await deg360())
          .from("assignments")
          .select("ratee_id")
          .eq("period_id", periodId)
          .is("removed_at", null)
          .in("rater_type", ["self", "teammate", "mentor", "program_team"]),
      );
      return (rows ?? []).map((row) => row.ratee_id);
    },

    async listNotifiedUserIds(periodId) {
      // Program ekibi notifications:read izniyle ("notifications: read izni" RLS) herkesin bildirimini okur.
      const rows = check(
        await (await deg360())
          .from("notifications")
          .select("user_id")
          .eq("period_id", periodId)
          .eq("kind", "results_published"),
      );
      return (rows ?? []).map((row) => row.user_id);
    },

    async insertResultsPublishedNotifications(periodId, userIds) {
      check(
        await (await deg360())
          .from("notifications")
          .insert(userIds.map((userId) => ({ user_id: userId, period_id: periodId, kind: "results_published" as const }))),
      );
    },

    logAccessDenied: logAccessDeniedWith(supabase),
    logError: logTo("publishResultsAction"),
  };
}

function approveResultsDeps(): ApproveResultsDeps {
  const supabase = lazyClient();

  return {
    async authorize() {
      return toPeriodAuthorization(await requirePermission("periods", "update", { supabase: await supabase() }));
    },

    async hasComputedResults(periodId) {
      // load-results.ts'deki computedAt ile aynı ölçüt: üç sonuç tablosundan birinde satır olması.
      const db = (await supabase()).schema("deg360");
      for (const table of ["period_results", "participant_type_scores", "participant_results"] as const) {
        const rows = check(await db.from(table).select("period_id").eq("period_id", periodId).limit(1));
        if (rows && rows.length > 0) return true;
      }
      return false;
    },

    async approvePeriodResults(periodId, userId) {
      // Tek sorgu: koşul sağlanmıyorsa hiçbir satır değişmez ve null döner (AC1, AC3).
      return check(
        await (await supabase())
          .schema("deg360")
          .from("periods")
          .update({ result_status: "approved", approved_by: userId, approved_at: new Date().toISOString() })
          .eq("id", periodId)
          .eq("status", "closed")
          .eq("result_status", "pending")
          .select("id")
          .maybeSingle(),
      );
    },

    logAccessDenied: logAccessDeniedWith(supabase),
    logError: logTo("approveResultsAction"),
  };
}

function computeResultsDeps(): ComputeResultsDeps {
  const supabase = lazyClient();
  const session = sessionDeps(supabase);
  const deg360 = async () => (await supabase()).schema("deg360");

  return {
    getUserId: session.getUserId,
    canWriteResults: () => session.hasPermission("participant_results", "create"),

    async getPeriod(periodId) {
      return check(
        await (await deg360()).from("periods").select("status, result_status").eq("id", periodId).maybeSingle(),
      );
    },

    async listScores(periodId) {
      return check(await (await deg360()).rpc("get_period_scores", { p_period_id: periodId }));
    },

    async listQuestionWeights(periodId) {
      return check(await (await deg360()).from("period_questions").select("id, weight").eq("period_id", periodId));
    },

    async listScoreLevels(periodId) {
      return check(
        await (await deg360()).from("score_levels").select("id, label, min_score, max_score").eq("period_id", periodId),
      );
    },

    async listTypeWeights(periodId) {
      return check(
        await (await deg360()).from("period_type_weights").select("evaluation_type, weight").eq("period_id", periodId),
      );
    },

    async listParticipantIds(periodId) {
      // Katılımcıyı değerlendiren ilişkiler; member_to_* mentoru ve program ekibini değerlendirir.
      return check(
        await (await deg360())
          .from("assignments")
          .select("ratee_id")
          .eq("period_id", periodId)
          .is("removed_at", null)
          .in("rater_type", ["self", "teammate", "mentor", "program_team"]),
      );
    },

    async replaceResults(periodId, rows) {
      // supabase-js tek işlem (transaction) açamaz: önce eskiler silinir, sonra yeniler yazılır.
      // Yazma yarıda kalırsa ekran eksik sonuç gösterir; buton tekrar çalıştırılınca düzelir.
      const db = await deg360();
      check(await db.from("participant_results").delete().eq("period_id", periodId));
      check(await db.from("participant_type_scores").delete().eq("period_id", periodId));
      if (rows.participantResults.length > 0) {
        check(await db.from("participant_results").insert(rows.participantResults));
      }
      if (rows.typeScores.length > 0) {
        check(await db.from("participant_type_scores").insert(rows.typeScores));
      }
      // Dönem başına tek satır: yeniden hesaplamada güncellenir.
      check(
        await db
          .from("period_results")
          .upsert({ ...rows.periodResult, computed_at: new Date().toISOString() }, { onConflict: "period_id" }),
      );
    },

    logAccessDenied: logAccessDeniedWith(supabase),
    logError: logTo("computeResultsAction"),
  };
}

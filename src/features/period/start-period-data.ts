// Data for the "start period" button on the questions page (US 1.4.1, T1.4.1-01 AC2).
// Reads whether the person may start periods (periods:update) and, for a draft
// period, how many assignments are still active (not removed). The questions
// and the period status come from getQuestionPageData; this only adds what the
// start check needs on top. The start itself is checked again on the server
// (startPeriodAction); this only decides what the page shows.
import "server-only";

import { connection } from "next/server";

import type { ActionResult } from "@/lib/action-result";
import { checkPermission } from "@/lib/auth/guard";

import { createLazyClient, DatabaseError } from "./supabase-deps";

export type StartPeriodInfo = {
  /** periods:update: the button is shown only to people who may start a period. */
  canStart: boolean;
  /** deg360.period_source; import periods are never started (US 2.2.1). Null when not read. */
  source: string | null;
  /** Active (not removed) assignments; null when not read (no permission or not a draft). */
  activeAssignmentCount: number | null;
};

export const START_INFO_MESSAGES = {
  loadFailed: "Dönem başlatma bilgisi yüklenemedi. Lütfen sayfayı yenile.",
} as const;

export async function getStartPeriodInfo(
  periodId: string,
  status: "draft" | "active" | "closed",
): Promise<ActionResult<StartPeriodInfo>> {
  // Per-request data: wait for a real request (see period-form-options.ts).
  await connection();

  const supabase = createLazyClient();
  try {
    // Only decides whether the button is shown, so a "no" is not logged as a denial.
    // startPeriodAction checks (and logs) on its own.
    const canStart = await checkPermission("periods", "update", { supabase: await supabase() });
    if (!canStart) return { ok: true, data: { canStart: false, source: null, activeAssignmentCount: null } };

    // Only a draft period can be started (AC1); no need to count otherwise.
    if (status !== "draft") return { ok: true, data: { canStart: true, source: null, activeAssignmentCount: null } };

    const period = await (await supabase())
      .schema("deg360")
      .from("periods")
      .select("source")
      .eq("id", periodId)
      .maybeSingle();
    if (period.error) throw new DatabaseError(period.error);
    const source = period.data?.source ?? null;

    const { count, error } = await (await supabase())
      .schema("deg360")
      .from("assignments")
      .select("id", { count: "exact", head: true })
      .eq("period_id", periodId)
      .is("removed_at", null);
    if (error) throw new DatabaseError(error);

    return { ok: true, data: { canStart: true, source, activeAssignmentCount: count ?? 0 } };
  } catch (error) {
    // Server log only (Vercel, ADR-0013); the page shows a plain message.
    console.error("[getStartPeriodInfo]", error);
    return { ok: false, message: START_INFO_MESSAGES.loadFailed };
  }
}

// Server-only Supabase query adapter for program-wide evaluation completion (US 3.4.1).
import "server-only";

import { connection } from "next/server";

import type { ActionResult } from "@/lib/action-result";
import { getCurrentUser } from "@/lib/auth/guard";
import { createClient } from "@/lib/supabase/server";

import {
  loadOverallCompletion,
  type AssignmentCounts,
  type DbPeriodStatus,
  type OverallCompletionData,
  type RawPeriodRow,
} from "./completion";
import { logAccessDeniedWith, logTo } from "./supabase-deps";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export async function getOverallCompletion(
  requestedPeriodId?: string,
): Promise<ActionResult<OverallCompletionData>> {
  // Always read fresh data per request so newly submitted forms update the rate immediately (AC3).
  await connection();

  let clientPromise: Promise<SupabaseServerClient> | undefined;
  const getSupabase = () => (clientPromise ??= createClient());

  return loadOverallCompletion(requestedPeriodId, {
    // US 3.2.3 AC3: reddedilen erişim deg360.log_access_denied ile kayda geçer.
    logAccessDenied: logAccessDeniedWith(getSupabase),
    logError: logTo("getOverallCompletion"),

    async getCurrentUser() {
      const supabase = await getSupabase();
      return getCurrentUser(supabase);
    },

    async fetchPeriods(): Promise<RawPeriodRow[]> {
      const supabase = await getSupabase();
      const { data, error } = await supabase
        .schema("deg360")
        .from("periods")
        .select("id, title, status, starts_at")
        .neq("status", "draft")
        .order("starts_at", { ascending: false });

      if (error) {
        throw new Error(`Could not read periods: ${error.message}`);
      }

      return (data ?? []).map((row) => ({
        id: row.id,
        title: row.title,
        status: row.status as DbPeriodStatus,
        startsAt: row.starts_at,
      }));
    },

    async fetchAssignmentCounts(periodId: string): Promise<AssignmentCounts> {
      const supabase = await getSupabase();
      const [assignedResult, completedResult] = await Promise.all([
        supabase
          .schema("deg360")
          .from("assignments")
          .select("id", { count: "exact", head: true })
          .eq("period_id", periodId)
          .is("removed_at", null),
        supabase
          .schema("deg360")
          .from("assignments")
          .select("id", { count: "exact", head: true })
          .eq("period_id", periodId)
          .eq("status", "completed")
          .is("removed_at", null),
      ]);

      if (assignedResult.error) {
        throw new Error(
          `Could not count assigned evaluations: ${assignedResult.error.message}`,
        );
      }
      if (completedResult.error) {
        throw new Error(
          `Could not count completed evaluations: ${completedResult.error.message}`,
        );
      }

      return {
        assigned: assignedResult.count ?? 0,
        completed: completedResult.count ?? 0,
      };
    },
  });
}

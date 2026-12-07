// Sonuç ekranının verisini Supabase'den okur (US 3.1.2, T3.1.2-2). İnce tutulur: kurallar load-results.ts'de.
import "server-only";

import { connection } from "next/server";

import type { ActionResult } from "@/lib/action-result";

import { loadResults, type ResultsPageData } from "./load-results";
import { check, lazyClient, logAccessDeniedWith, logTo, sessionDeps } from "./supabase-deps";

export async function getResultsPageData(periodId: string): Promise<ActionResult<ResultsPageData>> {
  // Kişiye özel veri: gerçek bir istek beklenir (bkz. period-form-options.ts).
  await connection();

  const supabase = lazyClient();
  const session = sessionDeps(supabase);
  const deg360 = async () => (await supabase()).schema("deg360");

  return loadResults(periodId, {
    getUserId: session.getUserId,
    canReadResults: () => session.hasPermission("participant_results", "read"),
    canWriteResults: () => session.hasPermission("participant_results", "create"),
    canApproveResults: () => session.hasPermission("periods", "update"),

    async getPeriod(id) {
      return check(
        await (await deg360())
          .from("periods")
          .select("id, title, status, result_status, approved_by, approved_at, published_at")
          .eq("id", id)
          .maybeSingle(),
      );
    },

    async listParticipantResults(id) {
      return check(
        await (await deg360())
          .from("participant_results")
          .select("participant_id, competency_id, rater_type, rater_id, avg_score, rater_count, computed_at")
          .eq("period_id", id),
      );
    },

    async listTypeScores(id) {
      return check(
        await (await deg360())
          .from("participant_type_scores")
          .select("participant_id, evaluation_type, score, computed_at")
          .eq("period_id", id),
      );
    },

    async getPeriodResult(id) {
      return check(
        await (await deg360())
          .from("period_results")
          .select("total_score, average_score, scored_count, unscored_count, computed_at")
          .eq("period_id", id)
          .maybeSingle(),
      );
    },

    async listTypeWeights(id) {
      return check(
        await (await deg360()).from("period_type_weights").select("evaluation_type, weight").eq("period_id", id),
      );
    },

    async listParticipantIds(id) {
      return check(
        await (await deg360())
          .from("assignments")
          .select("ratee_id")
          .eq("period_id", id)
          .is("removed_at", null)
          .in("rater_type", ["self", "teammate", "mentor", "program_team"]),
      );
    },

    async listComments(id) {
      return check(await (await deg360()).rpc("get_period_comments", { p_period_id: id }));
    },

    async listCompetencies(ids) {
      return check(await (await deg360()).from("competencies").select("id, name").in("id", ids));
    },

    async listUsers(ids) {
      return check(await (await supabase()).schema("ortak").from("users").select("id, name, surname").in("id", ids));
    },

    logAccessDenied: logAccessDeniedWith(supabase),
    logError: logTo("getResultsPageData"),
  });
}

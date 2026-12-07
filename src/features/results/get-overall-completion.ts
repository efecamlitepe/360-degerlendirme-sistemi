// Server-only Supabase query adapter for program-wide evaluation completion
// and team-grouped incomplete participants (US 3.4.1, US 3.4.4).
import "server-only";

import { connection } from "next/server";

import type { ActionResult } from "@/lib/action-result";
import { getCurrentUser } from "@/lib/auth/guard";
import { createClient } from "@/lib/supabase/server";

import {
  loadOverallCompletion,
  type CompletionAssignmentRow,
  type DbAssignmentStatus,
  type DbPeriodStatus,
  type OverallCompletionData,
  type PeriodCompletionSnapshot,
  type RawPeriodRow,
} from "./completion";
import { logAccessDeniedWith, logTo } from "./supabase-deps";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export async function getOverallCompletion(
  requestedPeriodId?: string,
): Promise<ActionResult<OverallCompletionData>> {
  // Always read fresh data per request so newly submitted forms update rates and lists immediately (AC3).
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

    async fetchPeriodCompletionSnapshot(
      periodId: string,
    ): Promise<PeriodCompletionSnapshot> {
      const supabase = await getSupabase();
      const { data: assignmentRows, error: assignmentsError } = await supabase
        .schema("deg360")
        .from("assignments")
        .select("rater_id, rater_team_id, status, removed_at")
        .eq("period_id", periodId)
        .is("removed_at", null);

      if (assignmentsError) {
        throw new Error(
          `Could not read period assignments: ${assignmentsError.message}`,
        );
      }

      const assignments: CompletionAssignmentRow[] = (assignmentRows ?? []).map(
        (row) => ({
          raterId: row.rater_id,
          raterTeamId: row.rater_team_id,
          status: row.status as DbAssignmentStatus,
          removedAt: row.removed_at,
        }),
      );

      const teamIds = [
        ...new Set(
          assignments
            .map((row) => row.raterTeamId)
            .filter((id): id is number => id !== null),
        ),
      ];
      const userIds = [
        ...new Set(
          assignments
            .map((row) => row.raterId)
            .filter((id): id is string => id !== null),
        ),
      ];

      const [squadsResult, usersResult] = await Promise.all([
        teamIds.length > 0
          ? supabase
              .schema("ortak")
              .from("squads")
              .select("id, name")
              .in("id", teamIds)
          : Promise.resolve({ data: [] as { id: number; name: string }[], error: null }),
        userIds.length > 0
          ? supabase
              .schema("ortak")
              .from("users")
              .select("id, name, surname")
              .in("id", userIds)
          : Promise.resolve({
              data: [] as { id: string; name: string; surname: string }[],
              error: null,
            }),
      ]);

      if (squadsResult.error) {
        throw new Error(`Could not read squads: ${squadsResult.error.message}`);
      }
      if (usersResult.error) {
        throw new Error(`Could not read users: ${usersResult.error.message}`);
      }

      const teamNamesById = new Map<number, string>();
      for (const squad of squadsResult.data ?? []) {
        teamNamesById.set(squad.id, squad.name);
      }

      const userNamesById = new Map<string, string>();
      for (const user of usersResult.data ?? []) {
        userNamesById.set(user.id, `${user.name} ${user.surname}`.trim());
      }

      return { assignments, teamNamesById, userNamesById };
    },
  });
}

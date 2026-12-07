// Thin server-only Supabase wiring for the participant's "Sonuçlarım" pages (US 3.2.2).
// Business rules, threshold masking, identity stripping, and comment shuffling live in
// load-my-results.ts and rater-identity.ts.
import "server-only";

import { connection } from "next/server";

import type { ActionResult } from "@/lib/action-result";
import { requireRole } from "@/lib/auth/guard";
import type { Role } from "@/lib/auth/roles";

import {
  loadMyPeriodResults,
  loadMyResultPeriods,
  type LoadMyPeriodResultsDeps,
  type LoadMyResultPeriodsDeps,
  type MyPeriodResultView,
  type MyResultPeriodListItem,
  type MyResultsAuthorization,
} from "./load-my-results";
import { check, lazyClient, logTo } from "./supabase-deps";

const MY_RESULTS_ROLES: readonly Role[] = ["katilimci", "mentor", "program_ekibi"];

export async function getMyResultPeriodsData(): Promise<
  ActionResult<MyResultPeriodListItem[]>
> {
  // Per-request user data: wait for a real request outside try/catch under cacheComponents.
  await connection();
  return loadMyResultPeriods(createPeriodListDeps());
}

export async function getMyPeriodResultsData(
  periodId: string,
): Promise<ActionResult<MyPeriodResultView>> {
  // Per-request user data: wait for a real request outside try/catch under cacheComponents.
  await connection();
  return loadMyPeriodResults(periodId, createPeriodDetailDeps());
}

function createAuthorize(
  supabase: ReturnType<typeof lazyClient>,
): () => Promise<MyResultsAuthorization> {
  return async () => {
    const auth = await requireRole(MY_RESULTS_ROLES, {
      supabase: await supabase(),
    });
    if (!auth.ok) return { ok: false, message: auth.message };
    // User ID always comes from the verified session token, never from URL params.
    return { ok: true, userId: auth.user.id };
  };
}

function createPeriodListDeps(): LoadMyResultPeriodsDeps {
  const supabase = lazyClient();
  const deg360 = async () => (await supabase()).schema("deg360");
  const ortak = async () => (await supabase()).schema("ortak");

  return {
    authorize: createAuthorize(supabase),

    async listMyResultPeriodRows(userId) {
      return check(
        await (await deg360())
          .from("participant_results")
          .select("period_id, participant_id")
          .eq("participant_id", userId),
      );
    },

    async listPublishedPeriods(periodIds) {
      return check(
        await (await deg360())
          .from("periods")
          .select(
            "id, title, sprint_id, team_id, ends_at, published_at, status, result_status",
          )
          .in("id", periodIds)
          .eq("result_status", "published"),
      );
    },

    async listSprints(ids) {
      return check(await (await ortak()).from("sprints").select("id, name").in("id", ids));
    },

    async listTeams(ids) {
      return check(await (await ortak()).from("squads").select("id, name").in("id", ids));
    },

    logError: logTo("getMyResultPeriodsData"),
  };
}

function createPeriodDetailDeps(): LoadMyPeriodResultsDeps {
  const supabase = lazyClient();
  const deg360 = async () => (await supabase()).schema("deg360");
  const ortak = async () => (await supabase()).schema("ortak");

  return {
    authorize: createAuthorize(supabase),

    async getPeriod(id) {
      return check(
        await (await deg360())
          .from("periods")
          .select("id, title, sprint_id, team_id, status, result_status, source")
          .eq("id", id)
          .maybeSingle(),
      );
    },

    async listSprints(ids) {
      return check(await (await ortak()).from("sprints").select("id, name").in("id", ids));
    },

    async listTeams(ids) {
      return check(await (await ortak()).from("squads").select("id, name").in("id", ids));
    },

    async listMyParticipantResults(id, userId) {
      return check(
        await (await deg360())
          .from("participant_results")
          .select(
            "participant_id, competency_id, rater_type, rater_id, avg_score, rater_count, hidden_by_threshold, level_id",
          )
          .eq("period_id", id)
          .eq("participant_id", userId),
      );
    },

    async listMyComments(id) {
      return check(await (await deg360()).rpc("get_my_comments", { p_period_id: id }));
    },

    async listScoreLevels(id) {
      return check(
        await (await deg360())
          .from("score_levels")
          .select("id, label")
          .eq("period_id", id),
      );
    },

    async listCompetencies(ids) {
      return check(
        await (await deg360())
          .from("competencies")
          .select("id, name")
          .in("id", ids),
      );
    },

    async listUsers(ids) {
      // Select strictly id, name, surname — never email or avatar_url (US 3.2.1 AC1).
      return check(
        await (await ortak())
          .from("users")
          .select("id, name, surname")
          .in("id", ids),
      );
    },

    logError: logTo("getMyPeriodResultsData"),
  };
}

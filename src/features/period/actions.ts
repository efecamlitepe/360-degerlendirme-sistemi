"use server";

// Server Actions for periods (create, update, delete). Kept thin: the rules
// live in pure modules, and this file only connects them to Supabase (server
// client, RLS applies).
import "server-only";

import { revalidatePath } from "next/cache";

import { computeResultsAction } from "@/features/results/actions";
import type { ActionResult } from "@/lib/action-result";
import { requirePermission, requireRole } from "@/lib/auth/guard";
import { RATER_TYPES } from "@/lib/rater-types";
import type { Json } from "@/types/database";

import {
  createPeriod,
  type CreatePeriodDeps,
  type CreatePeriodResult,
  type NewPeriodRow,
} from "./create-period";
import {
  type ClosePeriodData,
  type ClosePeriodDeps,
  closePeriod,
  type CloseSummaryDeps,
  getOpenAssignmentSummary,
  type OpenAssignmentSummary,
} from "./close-period";
import { deletePeriod, type DeletePeriodDeps } from "./delete-period";
import {
  updatePeriod,
  type UpdatePeriodDeps,
  type UpdatePeriodResult,
} from "./edit-period";
import {
  generatePeriodAssignments,
  type GenerateAssignmentsData,
  type GenerateAssignmentsDeps,
} from "./generate-assignments";
import {
  addManualAssignment,
  removeAssignment,
  type AddManualAssignmentDeps,
  type RemoveAssignmentDeps,
} from "./manage-assignments";
import { toPeriodAuthorization } from "./period-access";
import { PERIOD_LIST_PATH } from "./period-list-filters";
import { CLOSE_MESSAGES } from "./period-messages";
import { EDITABLE_DB_STATUS } from "./period-status";
import {
  START_PERIOD_MESSAGES,
  startPeriod,
  type StartPeriodDeps,
} from "./start-period";
import { createLazyClient, DatabaseError } from "./supabase-deps";

export async function createPeriodAction(
  input: unknown,
): Promise<CreatePeriodResult> {
  const result = await createPeriod(input, createSupabaseDeps());
  if (result.ok) {
    // The list must show the new draft without a manual reload (US 1.1.2 AC5,
    // ADR-0013 Server Action step 4). In a Server Action this also drops the
    // client router's copy of a /donemler visit made earlier in the session.
    revalidatePath(PERIOD_LIST_PATH);
  }
  return result;
}

function createSupabaseDeps(): CreatePeriodDeps {
  const supabase = createLazyClient();

  return {
    async authorize() {
      return toPeriodAuthorization(
        await requirePermission("periods", "create", {
          supabase: await supabase(),
        }),
      );
    },

    async findOpenPeriod(sprintId, teamId) {
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("periods")
        .select("id")
        .eq("sprint_id", sprintId)
        .eq("team_id", teamId)
        .in("status", ["draft", "active"])
        .limit(1)
        .maybeSingle();
      if (error) throw new DatabaseError(error);
      return data === null ? null : { id: readId(data) };
    },

    async insertPeriod(row: NewPeriodRow) {
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("periods")
        .insert(row)
        .select("id")
        .single();
      if (error) throw new DatabaseError(error);
      return { id: readId(data) };
    },

    now: () => new Date(),

    logError(error) {
      // Server log only (Vercel logs, ADR-0013). Never sent to the browser.
      console.error("[createPeriodAction]", error);
    },
  };
}

// Editing and deleting a draft period (US 1.1.3). Session and permission
// come from lib/auth. The database does not stop changes to non-draft
// periods, so each query carries `status = draft` itself (AC4): checking
// first and writing afterwards would leave a gap for a race.

export async function updatePeriodAction(
  periodId: unknown,
  input: unknown,
): Promise<UpdatePeriodResult> {
  const result = await updatePeriod(periodId, input, createUpdateDeps());
  if (result.ok) revalidatePath(PERIOD_LIST_PATH);
  return result;
}

export async function deletePeriodAction(periodId: unknown): Promise<ActionResult> {
  const result = await deletePeriod(periodId, createDeleteDeps());
  if (result.ok) revalidatePath(PERIOD_LIST_PATH);
  return result;
}

// Manually starting a prepared draft period (US 1.4.1, T1.4.1-01).
export async function startPeriodAction(
  periodId: unknown,
): Promise<ActionResult<{ notified: number; notifyFailed: boolean }>> {
  const result = await startPeriod(periodId, createStartPeriodDeps());
  const periodChanged =
    !result.ok && result.message === START_PERIOD_MESSAGES.changedConcurrently;
  if ((result.ok || periodChanged) && typeof periodId === "string") {
    revalidatePath(PERIOD_LIST_PATH);
    revalidatePath(`${PERIOD_LIST_PATH}/${periodId}/sorular`);
  }
  return result;
}

// Default assignment generation for a draft period (US 1.3.1).
export async function generatePeriodAssignmentsAction(
  periodId: unknown,
): Promise<ActionResult<GenerateAssignmentsData>> {
  const result = await generatePeriodAssignments(
    periodId,
    createGenerateAssignmentsDeps(),
  );
  if (result.ok && typeof periodId === "string") {
    revalidatePath(`${PERIOD_LIST_PATH}/${periodId}/atamalar`);
  }
  return result;
}

// Exceptional manual assignment addition & removal (US 1.3.3, T1.3.3-01).
export async function addManualAssignmentAction(
  periodId: unknown,
  input: unknown,
): Promise<ActionResult<{ created: number }>> {
  const result = await addManualAssignment(
    periodId,
    input,
    createAddManualAssignmentDeps(),
  );
  if (result.ok && typeof periodId === "string") {
    revalidatePath(`${PERIOD_LIST_PATH}/${periodId}/atamalar`);
  }
  return result;
}

export async function removeAssignmentAction(
  periodId: unknown,
  assignmentId: unknown,
): Promise<ActionResult> {
  const result = await removeAssignment(
    periodId,
    assignmentId,
    createRemoveAssignmentDeps(),
  );
  if (result.ok && typeof periodId === "string") {
    revalidatePath(`${PERIOD_LIST_PATH}/${periodId}/atamalar`);
  }
  return result;
}

function createUpdateDeps(): UpdatePeriodDeps {
  const supabase = createLazyClient();

  return {
    async authorize() {
      return toPeriodAuthorization(
        await requirePermission("periods", "update", { supabase: await supabase() }),
      );
    },

    async findOpenPeriod(sprintId, teamId, excludePeriodId) {
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("periods")
        .select("id")
        .eq("sprint_id", sprintId)
        .eq("team_id", teamId)
        .in("status", ["draft", "active"])
        .neq("id", excludePeriodId)
        .limit(1)
        .maybeSingle();
      if (error) throw new DatabaseError(error);
      return data === null ? null : { id: readId(data) };
    },

    async updateDraftPeriod(periodId, changes) {
      // One query: the row changes only if it is still a draft. No row back
      // means it does not exist, RLS hides it, or it is no longer a draft.
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("periods")
        .update(changes)
        .eq("id", periodId)
        .eq("status", EDITABLE_DB_STATUS)
        .select("id")
        .maybeSingle();
      if (error) throw new DatabaseError(error);
      return data === null ? null : { id: readId(data) };
    },

    now: () => new Date(),

    logError(error) {
      // Server log only (Vercel logs, ADR-0013). Never sent to the browser.
      console.error("[updatePeriodAction]", error);
    },
  };
}

function createDeleteDeps(): DeletePeriodDeps {
  const supabase = createLazyClient();

  return {
    async authorize() {
      return toPeriodAuthorization(
        await requirePermission("periods", "delete", { supabase: await supabase() }),
      );
    },

    async deleteDraftPeriod(periodId) {
      // One query, same reason as updateDraftPeriod. Questions, assignments
      // and results of the period go with it (on delete cascade).
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("periods")
        .delete()
        .eq("id", periodId)
        .eq("status", EDITABLE_DB_STATUS)
        .select("id");
      if (error) throw new DatabaseError(error);
      if (!Array.isArray(data)) throw new Error("Unexpected result: not a list");
      return data.length > 0;
    },

    logError(error) {
      // Server log only (Vercel logs, ADR-0013). Never sent to the browser.
      console.error("[deletePeriodAction]", error);
    },
  };
}

function createStartPeriodDeps(): StartPeriodDeps {
  const supabase = createLazyClient();

  return {
    async authorize() {
      return toPeriodAuthorization(
        await requirePermission("periods", "update", {
          supabase: await supabase(),
        }),
      );
    },

    async getPeriod(periodId) {
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("periods")
        .select("id, status")
        .eq("id", periodId)
        .maybeSingle();
      if (error) throw new DatabaseError(error);
      return data === null ? null : { id: data.id, status: data.status };
    },

    async listQuestions(periodId) {
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("period_questions")
        .select(
          "id, position, question_type, rater_types, question_options!question_options_period_question_id_fkey(id, position, next_question_id, ends_form, score)",
        )
        .eq("period_id", periodId)
        .order("position");
      if (error) throw new DatabaseError(error);
      return (data ?? []).map((row) => ({
        id: row.id,
        position: row.position,
        questionType: row.question_type,
        relations: RATER_TYPES.filter((relation) =>
          row.rater_types.includes(relation),
        ),
        options: [...(row.question_options ?? [])]
          .sort((a, b) => a.position - b.position)
          .map((option) => ({
            id: option.id,
            nextQuestionId: option.next_question_id,
            endsForm: option.ends_form,
            score: option.score,
          })),
      }));
    },

    async countActiveAssignments(periodId) {
      const { count, error } = await (await supabase())
        .schema("deg360")
        .from("assignments")
        .select("id", { count: "exact", head: true })
        .eq("period_id", periodId)
        .is("removed_at", null);
      if (error) throw new DatabaseError(error);
      return count ?? 0;
    },

    async activateDraftPeriod(periodId) {
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("periods")
        .update({ status: "active" })
        .eq("id", periodId)
        .eq("status", EDITABLE_DB_STATUS)
        .select("id")
        .maybeSingle();
      if (error) throw new DatabaseError(error);
      return data === null ? null : { id: readId(data) };
    },

    async listActiveRaterIds(periodId) {
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("assignments")
        .select("rater_id")
        .eq("period_id", periodId)
        .is("removed_at", null);
      if (error) throw new DatabaseError(error);
      return (data ?? []).flatMap((row) => (row.rater_id ? [row.rater_id] : []));
    },

    async listNotifiedUserIds(periodId) {
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("notifications")
        .select("user_id")
        .eq("period_id", periodId)
        .eq("kind", "period_started");
      if (error) throw new DatabaseError(error);
      return (data ?? []).map((row) => row.user_id);
    },

    async insertPeriodStartedNotifications(periodId, userIds) {
      const { error } = await (await supabase())
        .schema("deg360")
        .from("notifications")
        .insert(
          userIds.map((userId) => ({
            user_id: userId,
            period_id: periodId,
            kind: "period_started" as const,
          })),
        );
      if (error) throw new DatabaseError(error);
    },

    logError(error) {
      // Server log only (Vercel logs, ADR-0013). Never sent to the browser.
      console.error("[startPeriodAction]", error);
    },
  };
}

function createGenerateAssignmentsDeps(): GenerateAssignmentsDeps {
  const supabase = createLazyClient();

  return {
    async authorize() {
      return toPeriodAuthorization(
        await requireRole(["program_ekibi"], { supabase: await supabase() }),
      );
    },

    async getPeriod(periodId) {
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("periods")
        .select("id, status, team_id, peer_count, assignment_rater_types")
        .eq("id", periodId)
        .maybeSingle();
      if (error) throw new DatabaseError(error);
      if (!data) return null;

      return {
        id: data.id,
        status: data.status,
        teamId: data.team_id,
        peerCount: data.peer_count,
        assignmentRaterTypes: data.assignment_rater_types,
      };
    },

    async listSquadMembers(teamId) {
      const { data, error } = await (await supabase())
        .schema("ortak")
        .from("squad_members")
        .select("user_id, member_role, left_on")
        .eq("squad_id", teamId)
        .is("left_on", null);
      if (error) throw new DatabaseError(error);

      return data.map((row) => ({
        userId: row.user_id,
        memberRole: row.member_role,
        leftOn: row.left_on,
      }));
    },

    async insertAssignments(periodId, rows) {
      const { data, error } = await (await supabase())
        .schema("deg360")
        .rpc("insert_assignments", {
          p_period_id: periodId,
          p_rows: rows as unknown as Json,
        });
      if (error) throw new DatabaseError(error);
      if (typeof data !== "number") {
        throw new Error("Unexpected insert_assignments result: expected number");
      }
      return data;
    },

    logError(error) {
      // Server log only (Vercel logs, ADR-0013). Never sent to the browser.
      console.error("[generatePeriodAssignmentsAction]", error);
    },
  };
}

function createAddManualAssignmentDeps(): AddManualAssignmentDeps {
  const supabase = createLazyClient();

  return {
    async authorize() {
      return toPeriodAuthorization(
        await requireRole(["program_ekibi"], { supabase: await supabase() }),
      );
    },

    async getPeriod(periodId) {
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("periods")
        .select("id, status, result_status, team_id")
        .eq("id", periodId)
        .maybeSingle();
      if (error) throw new DatabaseError(error);
      if (!data) return null;

      return {
        id: data.id,
        status: data.status,
        resultStatus: data.result_status,
        teamId: data.team_id,
      };
    },

    async listActiveAssignments(periodId) {
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("assignments")
        .select("rater_id, ratee_id, rater_type, removed_at")
        .eq("period_id", periodId)
        .is("removed_at", null);
      if (error) throw new DatabaseError(error);

      return data.map((row) => ({
        raterId: row.rater_id,
        rateeId: row.ratee_id,
        raterType: row.rater_type,
        removedAt: row.removed_at,
      }));
    },

    async insertManualAssignment(periodId, row) {
      const { data, error } = await (await supabase())
        .schema("deg360")
        .rpc("insert_assignments", {
          p_period_id: periodId,
          p_rows: [row] as unknown as Json,
        });
      if (error) throw new DatabaseError(error);
      if (typeof data !== "number") {
        throw new Error("Unexpected insert_assignments result: expected number");
      }
      return data;
    },

    logError(error) {
      console.error("[addManualAssignmentAction]", error);
    },
  };
}

function createRemoveAssignmentDeps(): RemoveAssignmentDeps {
  const supabase = createLazyClient();

  return {
    async authorize() {
      return toPeriodAuthorization(
        await requireRole(["program_ekibi"], { supabase: await supabase() }),
      );
    },

    async getPeriod(periodId) {
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("periods")
        .select("id, status, result_status, team_id")
        .eq("id", periodId)
        .maybeSingle();
      if (error) throw new DatabaseError(error);
      if (!data) return null;

      return {
        id: data.id,
        status: data.status,
        resultStatus: data.result_status,
        teamId: data.team_id,
      };
    },

    async getAssignment(periodId, assignmentId) {
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("assignments")
        .select("id, period_id, rater_id, ratee_id, rater_type, status, removed_at")
        .eq("id", assignmentId)
        .eq("period_id", periodId)
        .maybeSingle();
      if (error) throw new DatabaseError(error);
      if (!data) return null;

      return {
        id: data.id,
        periodId: data.period_id,
        raterId: data.rater_id,
        rateeId: data.ratee_id,
        raterType: data.rater_type,
        status: data.status,
        removedAt: data.removed_at,
      };
    },

    async softRemoveAssignment(periodId, assignmentId, removedBy, removedAtIso) {
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("assignments")
        .update({ removed_at: removedAtIso, removed_by: removedBy })
        .eq("id", assignmentId)
        .eq("period_id", periodId)
        .is("removed_at", null)
        .select("id");
      if (error) throw new DatabaseError(error);
      return Array.isArray(data) && data.length > 0;
    },

    async logRemovalAudit(entry) {
      const { error } = await (await supabase())
        .schema("deg360")
        .from("audit_log")
        .insert({
          action: "remove",
          actor_id: entry.actorId,
          entity: "assignments",
          entity_id: entry.assignmentId,
          period_id: entry.periodId,
          old_value: entry.oldValue as unknown as Json,
        });
      if (error) throw new DatabaseError(error);
    },

    now: () => new Date(),

    logError(error) {
      console.error("[removeAssignmentAction]", error);
    },
  };
}

/** Database types are not generated yet (src/types/database.ts), so check the shape here. */
function readId(row: unknown): string {
  if (
    typeof row === "object" &&
    row !== null &&
    "id" in row &&
    typeof row.id === "string"
  ) {
    return row.id;
  }
  throw new Error("Unexpected row shape: missing string id");
}

// Closing an active period by hand (US 1.4.3). The list shows the new status
// after a close; a refused close (closed by someone else meanwhile) refreshes
// it too, so the stale "Dönemi kapat" button goes away.
export async function closePeriodAction(
  periodId: unknown,
): Promise<ActionResult<ClosePeriodData>> {
  const result = await closePeriod(periodId, createCloseDeps());
  const periodChanged = !result.ok && result.message === CLOSE_MESSAGES.notActive;
  if (result.ok || periodChanged) revalidatePath(PERIOD_LIST_PATH);
  return result;
}

// Unsubmitted tasks of the period, read when the close dialog opens (US 1.4.3 AC1, AC2).
export async function getCloseSummaryAction(
  periodId: unknown,
): Promise<ActionResult<OpenAssignmentSummary>> {
  return getOpenAssignmentSummary(periodId, createCloseSummaryDeps());
}

/** Unsubmitted task statuses: Atandı and Taslak (AGENTS.md, Görev durumları). */
const UNSUBMITTED_ASSIGNMENT_STATUSES = ["pending", "draft"] as const;

function createCloseDeps(): ClosePeriodDeps {
  const supabase = createLazyClient();

  return {
    async authorize() {
      return toPeriodAuthorization(
        await requirePermission("periods", "update", { supabase: await supabase() }),
      );
    },

    async closeActivePeriod(periodId) {
      // One query: when the period is not active (any more) no row changes
      // and null comes back (AC3). Submitting is refused by the database
      // functions once the status is not active.
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("periods")
        .update({ status: "closed", closed_at: new Date().toISOString() })
        .eq("id", periodId)
        .eq("status", "active")
        .select("id")
        .maybeSingle();
      if (error) throw new DatabaseError(error);
      return data;
    },

    async markUnsubmittedNotCompleted(periodId) {
      // Program team action under the assignments:update permission (RLS).
      // Removed tasks are left as they are: they count nowhere anyway.
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("assignments")
        .update({ status: "not_completed" })
        .eq("period_id", periodId)
        .in("status", [...UNSUBMITTED_ASSIGNMENT_STATUSES])
        .is("removed_at", null)
        .select("id");
      if (error) throw new DatabaseError(error);
      if (!Array.isArray(data)) throw new Error("Unexpected result: not a list");
      return data.length;
    },

    async listProgramTeamRoleRows() {
      // degerlendirme program_ekibi role rows; other people's rows are visible
      // through degerlendirme user_roles:read (divizyon-veri PR #167). Expiry and
      // is_active are checked in pickProgramTeamRecipients (same rule as the DB).
      const { data, error } = await (await supabase())
        .schema("ortak")
        .from("user_roles")
        .select("user_id, expires_at, roles!inner(app_id, key), users!user_roles_user_id_fkey(is_active)")
        .eq("roles.app_id", "degerlendirme")
        .eq("roles.key", "program_ekibi");
      if (error) throw new DatabaseError(error);
      return (data ?? []).map((row) => {
        const role = Array.isArray(row.roles) ? (row.roles[0] ?? null) : row.roles;
        const user = Array.isArray(row.users) ? (row.users[0] ?? null) : row.users;
        return {
          userId: row.user_id,
          expiresAt: row.expires_at,
          appId: role?.app_id ?? null,
          roleKey: role?.key ?? null,
          isActive: user?.is_active ?? null,
        };
      });
    },

    async listPeriodClosedNotifiedUserIds(periodId) {
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("notifications")
        .select("user_id")
        .eq("period_id", periodId)
        .eq("kind", "period_closed");
      if (error) throw new DatabaseError(error);
      return (data ?? []).map((row) => row.user_id);
    },

    async insertPeriodClosedNotifications(periodId, userIds) {
      const { error } = await (await supabase())
        .schema("deg360")
        .from("notifications")
        .insert(userIds.map((userId) => ({ user_id: userId, period_id: periodId, kind: "period_closed" as const })));
      if (error) throw new DatabaseError(error);
    },

    now: () => new Date(),

    async computeResults(periodId) {
      // Same computation and checks as the results page button (US 3.1.2).
      const result = await computeResultsAction(periodId);
      return result.ok ? { ok: true } : { ok: false, message: result.message };
    },

    logError(error) {
      // Server log only (Vercel logs, ADR-0013). Never sent to the browser.
      console.error("[closePeriodAction]", error);
    },
  };
}

function createCloseSummaryDeps(): CloseSummaryDeps {
  const supabase = createLazyClient();

  return {
    async authorize() {
      return toPeriodAuthorization(
        await requirePermission("periods", "update", { supabase: await supabase() }),
      );
    },

    async getPeriodStatus(periodId) {
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("periods")
        .select("status")
        .eq("id", periodId)
        .maybeSingle();
      if (error) throw new DatabaseError(error);
      return data?.status ?? null;
    },

    async listOpenAssignmentRaterTypes(periodId) {
      const { data, error } = await (await supabase())
        .schema("deg360")
        .from("assignments")
        .select("rater_type")
        .eq("period_id", periodId)
        .in("status", [...UNSUBMITTED_ASSIGNMENT_STATUSES])
        .is("removed_at", null);
      if (error) throw new DatabaseError(error);
      return (data ?? []).map((row) => row.rater_type);
    },

    logError(error) {
      console.error("[getCloseSummaryAction]", error);
    },
  };
}

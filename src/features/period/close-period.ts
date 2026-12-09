// Closing an active period by hand (US 1.4.3, T1.4.3-01).
// Business rules only, no database access: Supabase comes in through `deps`
// (built in actions.ts), so the rules can be unit tested with fakes.
//
// Order: permission → id → close (one query) → unsubmitted tasks become
// not_completed → the program team is notified → results are computed.
// - The close is one conditional update (`id = periodId and status = 'active'`),
//   so when two people close at the same time only one of them succeeds and
//   the later steps run once (AC3).
// - A later step that fails does not undo the close (supabase-js cannot open a
//   transaction, and undoing could fail half way too). The person is told which
//   step is left and the error goes to the server log.
// - The program team notification (AC5) uses the same recipients as the
//   database rule (divizyon-veri close_period_now, create_auto_draft_periods):
//   degerlendirme program_ekibi role, not expired, active user. People who
//   already have a period_closed notification for this period are skipped.
//   Reading other people's roles needs degerlendirme user_roles:read
//   (divizyon-veri PR #167).
import type { ActionResult } from "@/lib/action-result";
import { RATER_TYPES, type RaterType } from "@/lib/rater-types";

import type { PeriodAuthorization } from "./period-access";
import { CLOSE_MESSAGES } from "./period-messages";
import { periodIdSchema } from "./schemas";

/** A step after the close that did not finish, with what to tell the person. */
export type CloseStepProblem = {
  step: "mark_not_completed" | "notify_program_team" | "compute_results";
  message: string;
};

export type ClosePeriodData = {
  id: string;
  /** Tasks set to not_completed (AC4); null when that step failed. */
  notCompletedCount: number | null;
  /** Program team members sent a period_closed notification now (AC5); null when that step failed. */
  notifiedCount: number | null;
  /** Steps left after the close (empty when everything finished). */
  problems: CloseStepProblem[];
};

/** Result of the results computation (US 3.1.2), as computeResultsAction returns it. */
export type ComputeOutcome = { ok: true } | { ok: false; message: string };

/** One ortak.user_roles row with its role and user, as the notification step reads it. */
export type ProgramTeamRoleRow = {
  userId: string;
  expiresAt: string | null;
  appId: string | null;
  roleKey: string | null;
  isActive: boolean | null;
};

/**
 * People to notify when a period closes: degerlendirme program_ekibi role that
 * has not expired, active user, each once. Same rule as the database
 * (close_period_now, create_auto_draft_periods).
 */
export function pickProgramTeamRecipients(rows: readonly ProgramTeamRoleRow[], now: Date): string[] {
  const recipients = new Set<string>();
  for (const row of rows) {
    if (row.appId !== "degerlendirme" || row.roleKey !== "program_ekibi") continue;
    if (row.isActive !== true) continue;
    if (row.expiresAt !== null && !(Date.parse(row.expiresAt) > now.getTime())) continue;
    recipients.add(row.userId);
  }
  return [...recipients];
}

export interface ClosePeriodDeps {
  /** Session and `periods.update` permission (lib/auth requirePermission). */
  authorize(): Promise<PeriodAuthorization>;
  /**
   * Sets status = 'closed' and closed_at = now() only while the period is
   * active, in one query. Returns null when no row changed: the period does
   * not exist, is not visible, or is not active (any more).
   */
  closeActivePeriod(periodId: string): Promise<{ id: string } | null>;
  /**
   * Sets status = 'not_completed' on the period's unsubmitted tasks
   * (status pending or draft, removed_at null). Returns how many changed.
   */
  markUnsubmittedNotCompleted(periodId: string): Promise<number>;
  /** degerlendirme program_ekibi role rows with the user's is_active (ortak.user_roles, roles, users). */
  listProgramTeamRoleRows(): Promise<ProgramTeamRoleRow[]>;
  /** User ids that already have a period_closed notification for this period. */
  listPeriodClosedNotifiedUserIds(periodId: string): Promise<string[]>;
  /** Inserts kind = 'period_closed' rows into deg360.notifications. */
  insertPeriodClosedNotifications(periodId: string, userIds: readonly string[]): Promise<void>;
  now(): Date;
  /** Computes the period results with the existing computation (results feature). */
  computeResults(periodId: string): Promise<ComputeOutcome>;
  /** Writes technical details to the server log. Never shown to the user. */
  logError?(error: unknown): void;
}

export async function closePeriod(
  periodId: unknown,
  deps: ClosePeriodDeps,
): Promise<ActionResult<ClosePeriodData>> {
  let closed: { id: string } | null;
  try {
    // 1. Session and permission, before touching the database.
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };

    // 2. The id comes from the browser; anything but a uuid cannot be a period.
    const id = periodIdSchema.safeParse(periodId);
    if (!id.success) return { ok: false, message: CLOSE_MESSAGES.periodNotFound };

    // 3. Close, only while the period is active (AC3).
    closed = await deps.closeActivePeriod(id.data);
    if (!closed) return { ok: false, message: CLOSE_MESSAGES.notActive };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: CLOSE_MESSAGES.unexpected };
  }

  const problems: CloseStepProblem[] = [];

  // 4. Unsubmitted tasks become not_completed (AC4). The computation reads only
  //    completed tasks, so a failure here does not change the results.
  let notCompletedCount: number | null = null;
  try {
    notCompletedCount = await deps.markUnsubmittedNotCompleted(closed.id);
  } catch (error) {
    deps.logError?.(error);
    problems.push({ step: "mark_not_completed", message: CLOSE_MESSAGES.markNotCompletedStep });
  }

  // 5. Program team notification (AC5). Independent of the computation; a
  //    failure does not undo the close.
  let notifiedCount: number | null = null;
  try {
    const recipients = pickProgramTeamRecipients(await deps.listProgramTeamRoleRows(), deps.now());
    const alreadyNotified = new Set(
      recipients.length > 0 ? await deps.listPeriodClosedNotifiedUserIds(closed.id) : [],
    );
    const missing = recipients.filter((userId) => !alreadyNotified.has(userId));
    if (missing.length > 0) await deps.insertPeriodClosedNotifications(closed.id, missing);
    notifiedCount = missing.length;
  } catch (error) {
    deps.logError?.(error);
    problems.push({ step: "notify_program_team", message: CLOSE_MESSAGES.notifyStep });
  }

  // 6. Results (AC5), with the same computation as the results page.
  try {
    const computed = await deps.computeResults(closed.id);
    if (!computed.ok) {
      problems.push({
        step: "compute_results",
        message: `${CLOSE_MESSAGES.computeResultsStep} ${computed.message} ${CLOSE_MESSAGES.computeRetryHint}`,
      });
    }
  } catch (error) {
    deps.logError?.(error);
    problems.push({
      step: "compute_results",
      message: `${CLOSE_MESSAGES.computeResultsStep} ${CLOSE_MESSAGES.computeRetryHint}`,
    });
  }

  return { ok: true, data: { id: closed.id, notCompletedCount, notifiedCount, problems } };
}

/** What the person sees after a close (AC5): success, or the steps left. */
export type CloseOutcome = { kind: "success" | "warning"; text: string; steps: string[] };

export function closeOutcome(data: ClosePeriodData): CloseOutcome {
  if (data.problems.length > 0) {
    return { kind: "warning", text: CLOSE_MESSAGES.stepsLeft, steps: data.problems.map((p) => p.message) };
  }
  const marked =
    data.notCompletedCount !== null && data.notCompletedCount > 0
      ? ` ${data.notCompletedCount} görev “Tamamlanmadı” olarak işaretlendi.`
      : "";
  return { kind: "success", text: `Dönem kapatıldı.${marked} Sonuçlar hesaplandı.`, steps: [] };
}

// ---------------------------------------------------------------------------
// Summary shown in the close dialog (AC1, AC2): read when the dialog opens.

export type OpenAssignmentSummary = {
  /** Unsubmitted tasks (pending or draft, not removed). */
  total: number;
  /** Count per relation, in the RATER_TYPES order; relations with no task are left out. */
  byRaterType: { raterType: RaterType; count: number }[];
};

export interface CloseSummaryDeps {
  /** Session and `periods.update` permission (lib/auth requirePermission). */
  authorize(): Promise<PeriodAuthorization>;
  /** The period's status, or null when it does not exist or is not visible. */
  getPeriodStatus(periodId: string): Promise<string | null>;
  /** rater_type of each unsubmitted task (status pending or draft, removed_at null). */
  listOpenAssignmentRaterTypes(periodId: string): Promise<string[]>;
  logError?(error: unknown): void;
}

/** Counts tasks per relation. Unknown values are counted in the total only. */
export function summarizeOpenAssignments(raterTypes: readonly string[]): OpenAssignmentSummary {
  const counts = new Map<string, number>();
  for (const raterType of raterTypes) counts.set(raterType, (counts.get(raterType) ?? 0) + 1);
  return {
    total: raterTypes.length,
    byRaterType: RATER_TYPES.filter((raterType) => counts.has(raterType)).map((raterType) => ({
      raterType,
      count: counts.get(raterType) ?? 0,
    })),
  };
}

export async function getOpenAssignmentSummary(
  periodId: unknown,
  deps: CloseSummaryDeps,
): Promise<ActionResult<OpenAssignmentSummary>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };

    const id = periodIdSchema.safeParse(periodId);
    if (!id.success) return { ok: false, message: CLOSE_MESSAGES.periodNotFound };

    const status = await deps.getPeriodStatus(id.data);
    if (status === null) return { ok: false, message: CLOSE_MESSAGES.periodNotFound };
    if (status !== "active") return { ok: false, message: CLOSE_MESSAGES.notActive };

    return { ok: true, data: summarizeOpenAssignments(await deps.listOpenAssignmentRaterTypes(id.data)) };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: CLOSE_MESSAGES.summaryFailed };
  }
}

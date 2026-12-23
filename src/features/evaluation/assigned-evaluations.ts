// Pure business logic for listing a participant's assigned evaluations (US 1.3.2).
// No direct database/Next.js imports so all rules and edge cases can be unit-tested.

import type { ActionResult } from "@/lib/action-result";
import { isRaterType, type RaterType } from "@/lib/rater-types";
import {
  ASSIGNMENT_STATUS_META,
  assignmentStatusLabel,
  visibleAssignmentStatus,
  type AssignmentProgress,
} from "@/lib/status-labels";
import type { Database } from "@/types/database";

export type DbAssignmentStatus = Database["deg360"]["Enums"]["assignment_status"];
export type DbPeriodStatus = Database["deg360"]["Enums"]["period_status"];
export type DbRaterType = Database["deg360"]["Enums"]["rater_type"];
/**
 * Relation of a task in the list: one of the six relations that have a form.
 * Prototype relations in the local database (progress survey, lead, technical
 * lead) have no form, so they never reach the list.
 */
export type TaskRelation = RaterType;

export type EvaluationTaskStatus = "assigned" | "draft" | "submitted" | "not_completed";

/** Names come from the shared task status labels (lib/status-labels). */
export const EVALUATION_TASK_STATUS_LABELS: Record<EvaluationTaskStatus, string> = {
  assigned: ASSIGNMENT_STATUS_META.pending.label,
  draft: ASSIGNMENT_STATUS_META.draft.label,
  submitted: ASSIGNMENT_STATUS_META.completed.label,
  not_completed: ASSIGNMENT_STATUS_META.not_completed.label,
};

export const RATER_TYPE_LABELS: Record<TaskRelation, string> = {
  self: "Öz değerlendirme",
  teammate: "Akran değerlendirmesi",
  mentor: "Mentor",
  member_to_mentor: "Mentoru değerlendirme",
  program_team: "Program ekibi",
  member_to_program_team: "Program ekibini değerlendirme",
};

export type RawAssignmentRow = {
  id: string;
  raterId: string | null;
  rateeId: string;
  rateeName: string | null;
  raterType: DbRaterType;
  status: DbAssignmentStatus;
  removedAt?: string | null;
  periodId: string;
  periodTitle: string | null;
  periodStatus: DbPeriodStatus;
  periodEndsAt: string;
  periodStartsAt?: string | null;
  /** When the task was submitted (assignments.completed_at), if known. */
  completedAt?: string | null;
  /** Answered / total questions of a task in progress, if known. */
  progress?: AssignmentProgress | null;
};

export type AssignedEvaluationItem = {
  id: string;
  rateeName: string;
  relation: TaskRelation;
  relationLabel: string;
  periodId: string;
  periodTitle: string;
  periodStatus: Exclude<DbPeriodStatus, "draft">;
  periodEndsAt: string;
  /** Dönemin açılış zamanı; okunamadıysa null. */
  periodStartsAt: string | null;
  /** Gönderim zamanı; gönderilmediyse ya da okunamadıysa null. */
  completedAt: string | null;
  status: EvaluationTaskStatus;
  statusLabel: string;
  /** Yanıtlanan / toplam soru; okunamadıysa null. */
  progress: AssignmentProgress | null;
};

export type AssignedEvaluationsSummary = {
  completedCount: number;
  totalCount: number;
  items: AssignedEvaluationItem[];
};

export type LoadAssignedEvaluationsDeps = {
  authorize: () => Promise<
    | { ok: true; userId: string }
    | { ok: false; message: string }
  >;
  fetchAssignmentsForRater: (userId: string) => Promise<RawAssignmentRow[]>;
};

/** Maps DB `deg360.assignments.status` directly to the user-facing task status (AC3). */
export function deriveEvaluationTaskStatus(
  status: DbAssignmentStatus,
): EvaluationTaskStatus {
  switch (status) {
    case "completed":
      return "submitted";
    case "draft":
      return "draft";
    case "not_completed":
      return "not_completed";
    case "pending":
      return "assigned";
  }
}

/**
 * Filters and transforms raw assignment rows for a signed-in user:
 * - AC1: Keeps only rows belonging to `currentUserId`
 * - AC5: Excludes rows whose period is in `"draft"` status
 * - Excludes prototype relations (no form to fill in, see TaskRelation)
 * - AC2/AC3: Maps evaluatee name, relation label, period end date-time, and task status
 * - AC4: Computes `completedCount` and `totalCount`
 * - Tasarım Uyum 10 AC4: an unfinished task past its period's end time shows as
 *   "Süresi geçti" while the period is still open (PO, 17 Dec)
 */
export function buildAssignedEvaluations(
  rows: readonly RawAssignmentRow[],
  currentUserId: string,
  now: Date = new Date(),
): AssignedEvaluationsSummary {
  const items: AssignedEvaluationItem[] = [];

  for (const row of rows) {
    // Defense in depth: never expose another user's assignment (AC1).
    if (row.raterId !== currentUserId) continue;
    // Draft periods must not appear in the participant's list (AC5).
    if (row.periodStatus === "draft") continue;
    // Soft-removed assignments must not appear in the participant's list or counts.
    if (row.removedAt != null) continue;
    // Prototype relations have no form: nothing to fill in, not counted.
    const relation = row.raterType;
    if (!isRaterType(relation)) continue;

    const shownStatus = visibleAssignmentStatus(
      row.status,
      { status: row.periodStatus, endsAt: row.periodEndsAt },
      now,
    );
    const status = deriveEvaluationTaskStatus(shownStatus);
    const rateeName = row.rateeName?.trim() || "Bilinmeyen katılımcı";
    const periodTitle = row.periodTitle?.trim() || "Değerlendirme dönemi";

    items.push({
      id: row.id,
      rateeName,
      relation,
      relationLabel: RATER_TYPE_LABELS[relation],
      periodId: row.periodId,
      periodTitle,
      periodStatus: row.periodStatus,
      periodEndsAt: row.periodEndsAt,
      periodStartsAt: row.periodStartsAt ?? null,
      completedAt: row.completedAt ?? null,
      status,
      statusLabel: assignmentStatusLabel(shownStatus, row.progress),
      progress: row.progress ?? null,
    });
  }

  // Show pending/draft tasks before completed or closed (not_completed) ones, then earliest deadline first.
  items.sort((a, b) => {
    const aDone = a.status === "submitted" || a.status === "not_completed" ? 1 : 0;
    const bDone = b.status === "submitted" || b.status === "not_completed" ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;

    const timeDiff = Date.parse(a.periodEndsAt) - Date.parse(b.periodEndsAt);
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) return timeDiff;

    return a.rateeName.localeCompare(b.rateeName, "tr");
  });

  const completedCount = items.filter((item) => item.status === "submitted").length;

  return {
    completedCount,
    totalCount: items.length,
    items,
  };
}

/** Loads and validates the current user's assigned evaluations. */
export async function loadAssignedEvaluations(
  deps: LoadAssignedEvaluationsDeps,
): Promise<ActionResult<AssignedEvaluationsSummary>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) {
      return { ok: false, message: auth.message };
    }

    const rows = await deps.fetchAssignmentsForRater(auth.userId);
    return {
      ok: true,
      data: buildAssignedEvaluations(rows, auth.userId),
    };
  } catch (error) {
    console.error("Failed to load assigned evaluations", error);
    return {
      ok: false,
      message: "Değerlendirme görevleri yüklenemedi. Lütfen tekrar dene.",
    };
  }
}

const ISTANBUL_DATE_TIME_FORMATTER = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** Formats an ISO timestamp in Turkey time (DD.MM.YYYY HH:mm) for display (AC2). */
export function formatEvaluationDeadline(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return ISTANBUL_DATE_TIME_FORMATTER.format(date);
}

// US 1.4.4 AC1 – after the period ends the form is not sent and the rater sees
// "Dönem kapandı.". Pure: no database or Next.js imports, so it is used both on
// the server (evaluation-answer-save.ts, evaluation-submit.ts) and in the
// browser (evaluation-form.tsx).

import {
  deriveReadOnlyReason,
  deriveTaskStatus,
  findRaterAssignment,
  type EvaluationReadDeps,
  type EvaluationReadOnlyReason,
  type RaterAssignment,
} from "./evaluation-form-data";

export const PERIOD_CLOSED_MESSAGE = "Dönem kapandı.";

/** Why answers can no longer be saved or sent, or null if they still can. */
export function readLockReason(found: RaterAssignment, now: Date): EvaluationReadOnlyReason | null {
  return deriveReadOnlyReason(deriveTaskStatus(found.assignment.status), found.period, now);
}

/**
 * The lock comes from the period: it is closed or past its end time. A task
 * that was closed without being sent (not_completed) is locked for the same
 * reason. A sent form is locked for another reason.
 */
export function isPeriodClosedReason(reason: EvaluationReadOnlyReason | null): boolean {
  return reason === "periodClosed" || reason === "notCompleted";
}

function readErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  return typeof error.code === "string" ? error.code : undefined;
}

/**
 * P0001 errors of the database functions that mean the period has ended:
 * submit_assignment "Dönem kapandı." and submit_response
 * "Form gönderildi ya da dönem kapandı; cevap değiştirilemez.".
 */
export function isPeriodClosedDbError(error: unknown): boolean {
  if (readErrorCode(error) !== "P0001" || !(error instanceof Error)) return false;
  return error.message.toLocaleLowerCase("tr-TR").includes("dönem kapandı");
}

export type PeriodClosedCheckDeps = Pick<EvaluationReadDeps, "fetchAssignment" | "fetchPeriod"> & {
  now: () => Date;
};

/**
 * True when a failed submit_response / submit_assignment call failed because
 * the period ended between our check and the call. submit_response answers a
 * closed period with 42501 ("yanıt yazma izni yok"), which it also uses for
 * other refusals; so on 42501 the assignment and period are read again and the
 * answer depends on what they say now. A failure while reading again counts as
 * "not closed" (the generic message is shown).
 */
export async function failedBecausePeriodClosed(
  error: unknown,
  assignmentId: string,
  userId: string,
  deps: PeriodClosedCheckDeps,
): Promise<boolean> {
  if (isPeriodClosedDbError(error)) return true;
  if (readErrorCode(error) !== "42501") return false;
  try {
    const found = await findRaterAssignment(assignmentId, userId, deps);
    return found !== null && isPeriodClosedReason(readLockReason(found, deps.now()));
  } catch {
    return false;
  }
}

/** In the browser: an autosave or submit failed with the "Dönem kapandı." message. */
export function isPeriodClosedFailure(error: unknown): boolean {
  return error instanceof Error && error.message === PERIOD_CLOSED_MESSAGE;
}

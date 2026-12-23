// Starting a draft evaluation period (US 1.4.1, T1.4.1-01).
// Pure business rules only: no database or Next.js imports so Client and Server
// Components can import `findStartBlockers` and unit tests can run with fakes.
// The real Supabase `deps` live in `actions.ts`.

import { z } from "zod";

import {
  findStartProblems,
  type ReadinessQuestion,
  type StartProblemKind,
} from "@/features/question-order/start-readiness";
import type { ActionResult } from "@/lib/action-result";

import type { PeriodAuthorization } from "./period-access";
import { isInventorySource } from "./schemas";

export type StartBlockerKind = StartProblemKind | "no_assignments" | "not_draft" | "import_period";

export type StartBlocker = {
  kind: StartBlockerKind;
  message: string;
};

export const START_PERIOD_MESSAGES = {
  notFound: "Dönem bulunamadı.",
  notDraft: "Yalnızca taslak durumundaki dönemler başlatılabilir.",
  /** US 2.2.1: a peer import period's answers come from a file; it is never started. */
  importPeriod: "Aktarım dönemleri başlatılmaz; cevapları dosyadan aktarılır.",
  noAssignments: "Dönemde hiç atama yok. Atama yapmadan dönem başlatılamaz.",
  /** Assignments of an inventory are opened by the import, and only while it is a draft. */
  noInventoryAnswers:
    "Dönemde aktarılmış cevap yok. Dönem başlayınca yeni katılımcı aktarılamaz; önce cevapları aktar.",
  changedConcurrently:
    "Dönem başka biri tarafından değiştirildi. Sayfayı yenileyip tekrar dene.",
  triggerBlocked:
    "Dönemde puanı eksik sorular olduğu için dönem başlatılamadı.",
  notifyFailed: "Dönem başlatıldı ancak bildirim gönderilemedi.",
  unexpected: "Dönem başlatılamadı. Lütfen tekrar dene.",
} as const;

/** Postgres error code raised by PL/pgSQL `RAISE EXCEPTION` triggers (e.g. `assert_true_false_scored`). */
export const RAISE_EXCEPTION = "P0001";

// Same as `load-questions.ts` and `publish-results.ts`: accepts seed UUIDs as well as v4 UUIDs.
const periodIdSchema = z.guid();

export function findStartBlockers(input: {
  /** deg360.period_source; left out means a system period. */
  source?: string;
  status: "draft" | "active" | "closed";
  questions: readonly ReadinessQuestion[];
  activeAssignmentCount: number;
}): StartBlocker[] {
  const isInventory = input.source !== undefined && isInventorySource(input.source);
  if (input.source !== undefined && input.source !== "system" && !isInventory) {
    return [{ kind: "import_period", message: START_PERIOD_MESSAGES.importPeriod }];
  }
  if (input.status !== "draft") {
    return [{ kind: "not_draft", message: START_PERIOD_MESSAGES.notDraft }];
  }

  const problems = findStartProblems(input.questions, { isInventory });
  const blockers: StartBlocker[] = problems.map(
    (problem) => ({
      kind: problem.kind,
      message: problem.message,
    }),
  );

  if (input.activeAssignmentCount <= 0) {
    blockers.push({
      kind: "no_assignments",
      message: isInventory
        ? START_PERIOD_MESSAGES.noInventoryAnswers
        : START_PERIOD_MESSAGES.noAssignments,
    });
  }

  return blockers;
}

export interface StartPeriodDeps {
  /** Checks session and `periods:update` permission (`lib/auth` requirePermission). */
  authorize(): Promise<PeriodAuthorization>;
  /** Current status of the period, or null when missing / hidden by RLS. */
  getPeriod(
    periodId: string,
  ): Promise<{ id: string; source: string; status: "draft" | "active" | "closed" } | null>;
  /** Questions of the period with their options, for `findStartBlockers`. */
  listQuestions(periodId: string): Promise<readonly ReadinessQuestion[]>;
  /** Count of non-removed (`removed_at is null`) assignments of the period. */
  countActiveAssignments(periodId: string): Promise<number>;
  /**
   * Atomically sets `status = 'active'` in one query (`id = periodId and status = 'draft'`).
   * Returns null when no row changed (deleted, hidden, or no longer a draft).
   * Throws an error carrying `code` (e.g. `"P0001"`) on database failure.
   */
  activateDraftPeriod(periodId: string): Promise<{ id: string } | null>;
  /** Rater user ids (`rater_id` not null) of non-removed (`removed_at is null`) assignments. */
  listActiveRaterIds(periodId: string): Promise<string[]>;
  /** Raters whose form is not filled in yet (status pending). An imported inventory has none. */
  listWaitingRaterIds(periodId: string): Promise<string[]>;
  /** User ids that already have a `kind = 'period_started'` notification for this period. */
  listNotifiedUserIds(periodId: string): Promise<string[]>;
  /** Inserts `kind = 'period_started'` rows into `deg360.notifications`. */
  insertPeriodStartedNotifications(
    periodId: string,
    userIds: string[],
  ): Promise<void>;
  /** Writes technical details to the server log. Never shown to the user. */
  logError?(error: unknown): void;
}

export async function startPeriod(
  periodId: unknown,
  deps: StartPeriodDeps,
): Promise<ActionResult<{ notified: number; notifyFailed: boolean }>> {
  let activated: { id: string } | null;
  let isInventory = false;

  try {
    // 1. Session and permission check first (ADR-0005).
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };

    // 2. Validate id before touching the database.
    const id = periodIdSchema.safeParse(periodId);
    if (!id.success) return { ok: false, message: START_PERIOD_MESSAGES.notFound };

    // 3. Period must exist and still be a draft (AC1).
    const period = await deps.getPeriod(id.data);
    if (!period) return { ok: false, message: START_PERIOD_MESSAGES.notFound };
    isInventory = isInventorySource(period.source);
    if (period.source !== "system" && !isInventory) {
      return { ok: false, message: START_PERIOD_MESSAGES.importPeriod };
    }

    if (period.status !== "draft") {
      const [blocker] = findStartBlockers({
        status: period.status,
        questions: [],
        activeAssignmentCount: 0,
      });
      return { ok: false, message: blocker.message };
    }

    // 4. Question readiness (US 1.2.8) and active assignments check (AC2).
    const [questions, activeAssignmentCount] = await Promise.all([
      deps.listQuestions(id.data),
      deps.countActiveAssignments(id.data),
    ]);

    const blockers = findStartBlockers({
      source: period.source,
      status: period.status,
      questions,
      activeAssignmentCount,
    });
    if (blockers.length > 0) {
      return {
        ok: false,
        message: blockers.map((blocker) => blocker.message).join(" "),
      };
    }

    // 5. Conditional transition draft -> active in one query (AC1, AC3).
    try {
      activated = await deps.activateDraftPeriod(id.data);
    } catch (error) {
      if (hasErrorCode(error, RAISE_EXCEPTION)) {
        return { ok: false, message: START_PERIOD_MESSAGES.triggerBlocked };
      }
      throw error;
    }

    if (!activated) {
      return { ok: false, message: START_PERIOD_MESSAGES.changedConcurrently };
    }
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: START_PERIOD_MESSAGES.unexpected };
  }

  // 6. Notify distinct raters of non-removed assignments (AC4). In an inventory only those who still have
  // the form to fill in: imported answers are complete, their owners are not called.
  // The period is already active; a notification failure does not roll back the start.
  try {
    const raterIds = new Set(
      (isInventory
        ? await deps.listWaitingRaterIds(activated.id)
        : await deps.listActiveRaterIds(activated.id)
      ).filter(
        (userId) => userId.length > 0,
      ),
    );
    const alreadyNotified = new Set(
      raterIds.size > 0 ? await deps.listNotifiedUserIds(activated.id) : [],
    );
    const missing = [...raterIds].filter(
      (userId) => !alreadyNotified.has(userId),
    );
    if (missing.length > 0) {
      await deps.insertPeriodStartedNotifications(activated.id, missing);
    }
    return { ok: true, data: { notified: missing.length, notifyFailed: false } };
  } catch (error) {
    deps.logError?.(error);
    return { ok: true, data: { notified: 0, notifyFailed: true } };
  }
}

function hasErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === code
  );
}

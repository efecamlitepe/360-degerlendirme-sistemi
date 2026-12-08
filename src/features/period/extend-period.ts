// Extending the end date of an active evaluation period (US 1.4.2, T1.4.2-01).
// Pure business rules and Zod schemas only: no database or Next.js imports so
// both Client Components (the extension dialog) and Server Actions (`actions.ts`)
// share the exact same validation rules (ADR-0007).

import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";

import {
  addIstanbulBusinessDays,
  formatIstanbulDateTime,
  parseIstanbulDateTime,
} from "./date-time";
import type { PeriodAuthorization } from "./period-access";

/** Maximum cumulative extension allowed from `original_ends_at` (US 1.4.2 AC2). */
export const MAX_EXTENSION_BUSINESS_DAYS = 2;

export const EXTEND_PERIOD_MESSAGES = {
  notFound: "Dönem bulunamadı.",
  notActive: "Yalnızca açık durumundaki dönemlerin süresi uzatılabilir.",
  endsAtRequired: "Yeni bitiş tarihi zorunludur.",
  endsAtInvalid: "Geçerli bir tarih ve saat girin.",
  mustBeAfterCurrent:
    "Yeni bitiş tarihi mevcut bitiş tarihinden ileri olmalıdır.",
  mustBeAfterNow: "Yeni bitiş şu andan sonra olmalı.",
  exceedsMaxLimitPrefix:
    "Bitiş tarihi ilk bitişten itibaren en fazla 2 iş günü uzatılabilir",
  alreadyAtLimit:
    "Bu dönem ilk bitiş tarihinden itibaren en fazla 2 iş günü uzatma sınırına ulaştı.",
  changedConcurrently:
    "Dönem başka biri tarafından değiştirildi. Sayfayı yenileyip tekrar deneyin.",
  notificationsFailed:
    "Dönem süresi uzatıldı ancak bildirimler gönderilemedi.",
  auditFailed: "Dönem süresi uzatıldı ancak denetim kaydı yazılamadı.",
  auditAndNotificationsFailed:
    "Dönem süresi uzatıldı ancak denetim kaydı ve bildirimler tamamlanamadı.",
  unexpected: "Dönem süresi uzatılamadı. Lütfen tekrar deneyin.",
} as const;

/** Latest permissible end timestamp (`original_ends_at` + 2 Istanbul business days). */
export function maxPeriodExtensionDate(originalEndsAt: Date): Date {
  return addIstanbulBusinessDays(originalEndsAt, MAX_EXTENSION_BUSINESS_DAYS);
}

export function exceedsMaxLimitMessage(maxEndsAt: Date): string {
  return `${EXTEND_PERIOD_MESSAGES.exceedsMaxLimitPrefix} (en geç ${formatIstanbulDateTime(maxEndsAt)}).`;
}

/** Success text shown under the button after an extension without warnings. */
export function extendedOutcomeMessage(notifiedCount: number | null): string {
  return notifiedCount && notifiedCount > 0
    ? `Dönem süresi uzatıldı; ${notifiedCount} kişiye bildirim gönderildi.`
    : "Dönem süresi uzatıldı.";
}

/** Syntactic form validation (`"YYYY-MM-DDTHH:mm"` in Turkey time). */
export const extendPeriodInputSchema = z.object({
  endsAt: z
    .string({ error: EXTEND_PERIOD_MESSAGES.endsAtRequired })
    .trim()
    .min(1, { error: EXTEND_PERIOD_MESSAGES.endsAtRequired })
    .refine(
      (value) => value === "" || parseIstanbulDateTime(value) !== null,
      { error: EXTEND_PERIOD_MESSAGES.endsAtInvalid },
    ),
});

export type ExtendPeriodFormValues = z.infer<typeof extendPeriodInputSchema>;

/**
 * Full form & server schema checking AC1 (`endsAt > currentEndsAt`),
 * `endsAt > now` (an active period past its end time cannot be "extended" to
 * another past moment) and AC2 (`endsAt <= originalEndsAt + 2 business days`).
 * `now` is read when the value is checked, not when the schema is built.
 */
export function createExtendPeriodSchema(bounds: {
  currentEndsAt: Date;
  originalEndsAt: Date;
  now: () => Date;
}) {
  const maxEndsAt = maxPeriodExtensionDate(bounds.originalEndsAt);

  return extendPeriodInputSchema.superRefine((values, ctx) => {
    const nextEndsAt = parseIstanbulDateTime(values.endsAt);
    if (!nextEndsAt) return;

    if (nextEndsAt.getTime() <= bounds.currentEndsAt.getTime()) {
      ctx.addIssue({
        code: "custom",
        path: ["endsAt"],
        message: EXTEND_PERIOD_MESSAGES.mustBeAfterCurrent,
      });
      return;
    }

    if (nextEndsAt.getTime() <= bounds.now().getTime()) {
      ctx.addIssue({
        code: "custom",
        path: ["endsAt"],
        message: EXTEND_PERIOD_MESSAGES.mustBeAfterNow,
      });
      return;
    }

    if (nextEndsAt.getTime() > maxEndsAt.getTime()) {
      ctx.addIssue({
        code: "custom",
        path: ["endsAt"],
        message: exceedsMaxLimitMessage(maxEndsAt),
      });
    }
  });
}

export type PeriodForExtension = {
  id: string;
  status: "draft" | "active" | "closed";
  endsAt: string;
  originalEndsAt: string;
};

export type PeriodExtensionAuditEntry = {
  periodId: string;
  actorId: string;
  oldEndsAt: string;
  newEndsAt: string;
};

export type ExtendPeriodSummary = {
  id: string;
  endsAt: string;
  /** Distinct incomplete raters notified, or null when notification insert failed. */
  notifiedCount: number | null;
  /** Turkish warning if extension succeeded but audit log or notifications failed. */
  warning: string | null;
};

export interface ExtendPeriodDeps {
  /** Checks session and `periods:update` permission (`lib/auth` requirePermission). */
  authorize(): Promise<PeriodAuthorization>;
  /** Current status, `ends_at`, and `original_ends_at` of the period, or null if missing. */
  getPeriod(periodId: string): Promise<PeriodForExtension | null>;
  /**
   * Updates `ends_at = newEndsAtIso` in one query (`id = periodId and status = 'active' and ends_at = expectedEndsAtIso`).
   * Returns null when no row matched (concurrently closed, deleted, or modified).
   */
  updateActivePeriodEnd(
    periodId: string,
    expectedEndsAtIso: string,
    newEndsAtIso: string,
  ): Promise<{ id: string } | null>;
  /** Writes an `action = 'extend'` entry to `deg360.audit_log` (AC5). */
  logExtensionAudit(entry: PeriodExtensionAuditEntry): Promise<void>;
  /** Rater user ids (`rater_id` not null) of non-removed incomplete (`pending` / `draft`) assignments (AC4). */
  listIncompleteRaterIds(periodId: string): Promise<string[]>;
  /** Inserts `kind = 'period_extended'` rows into `deg360.notifications` (AC4). */
  insertPeriodExtendedNotifications(
    periodId: string,
    userIds: string[],
  ): Promise<void>;
  /** Current time; the new end must be after it. */
  now(): Date;
  /** Writes technical details to the server log. Never shown to the user. */
  logError?(error: unknown): void;
}

// Accepts both v4 and seed UUIDs (consistent with `load-questions.ts` and `publish-results.ts`).
const periodIdSchema = z.guid();

export async function extendPeriod(
  periodId: unknown,
  input: unknown,
  deps: ExtendPeriodDeps,
): Promise<ActionResult<ExtendPeriodSummary>> {
  let actorId: string;
  let oldEndsAt: string;
  let newEndsAtIso: string;
  let updated: { id: string } | null;

  try {
    // 1. Session and permission check first (ADR-0005).
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };
    actorId = auth.userId;

    // 2. Validate period id and syntactic date input before touching the database.
    const id = periodIdSchema.safeParse(periodId);
    if (!id.success) return { ok: false, message: EXTEND_PERIOD_MESSAGES.notFound };

    const rawParsed = extendPeriodInputSchema.safeParse(input);
    if (!rawParsed.success) {
      const fieldErrors = z.flattenError(rawParsed.error).fieldErrors;
      const firstMessage =
        rawParsed.error.issues[0]?.message ?? EXTEND_PERIOD_MESSAGES.endsAtInvalid;
      return { ok: false, message: firstMessage, fieldErrors };
    }

    // 3. Period must exist and be active (AC3).
    const period = await deps.getPeriod(id.data);
    if (!period) return { ok: false, message: EXTEND_PERIOD_MESSAGES.notFound };
    if (period.status !== "active") {
      return { ok: false, message: EXTEND_PERIOD_MESSAGES.notActive };
    }

    const currentEndsAt = new Date(period.endsAt);
    const originalEndsAt = new Date(period.originalEndsAt);
    if (
      Number.isNaN(currentEndsAt.getTime()) ||
      Number.isNaN(originalEndsAt.getTime())
    ) {
      throw new Error(`Invalid stored dates on period ${period.id}`);
    }

    // 4. Validate AC1 (new > current), new > now and AC2 (new <= original + 2 business days).
    const bounded = createExtendPeriodSchema({
      currentEndsAt,
      originalEndsAt,
      now: () => deps.now(),
    }).safeParse(input);
    if (!bounded.success) {
      const fieldErrors = z.flattenError(bounded.error).fieldErrors;
      const firstMessage =
        bounded.error.issues[0]?.message ?? EXTEND_PERIOD_MESSAGES.endsAtInvalid;
      return { ok: false, message: firstMessage, fieldErrors };
    }

    const nextEndsAt = parseIstanbulDateTime(bounded.data.endsAt);
    if (!nextEndsAt) {
      throw new Error("Invalid endsAt after schema validation");
    }

    oldEndsAt = period.endsAt;
    newEndsAtIso = nextEndsAt.toISOString();

    // 5. Conditional update in one query (`id`, `status = 'active'`, `ends_at = oldEndsAt`).
    updated = await deps.updateActivePeriodEnd(id.data, oldEndsAt, newEndsAtIso);
    if (!updated) {
      return { ok: false, message: EXTEND_PERIOD_MESSAGES.changedConcurrently };
    }
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: EXTEND_PERIOD_MESSAGES.unexpected };
  }

  // 6. Audit log (AC5) and incomplete-rater notifications (AC4).
  // The period's end date is already updated; failures here are logged and returned as warnings.
  let auditFailed = false;
  try {
    await deps.logExtensionAudit({
      periodId: updated.id,
      actorId,
      oldEndsAt,
      newEndsAt: newEndsAtIso,
    });
  } catch (error) {
    auditFailed = true;
    deps.logError?.(error);
  }

  let notifyFailed = false;
  let notifiedCount: number | null = null;
  try {
    const raterIds = [
      ...new Set(
        (await deps.listIncompleteRaterIds(updated.id)).filter(
          (userId) => userId.length > 0,
        ),
      ),
    ];
    if (raterIds.length > 0) {
      await deps.insertPeriodExtendedNotifications(updated.id, raterIds);
    }
    notifiedCount = raterIds.length;
  } catch (error) {
    notifyFailed = true;
    deps.logError?.(error);
  }

  const warning =
    auditFailed && notifyFailed
      ? EXTEND_PERIOD_MESSAGES.auditAndNotificationsFailed
      : auditFailed
        ? EXTEND_PERIOD_MESSAGES.auditFailed
        : notifyFailed
          ? EXTEND_PERIOD_MESSAGES.notificationsFailed
          : null;

  return {
    ok: true,
    data: {
      id: updated.id,
      endsAt: newEndsAtIso,
      notifiedCount,
      warning,
    },
  };
}

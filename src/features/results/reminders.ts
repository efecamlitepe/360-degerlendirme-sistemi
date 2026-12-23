// Manual and bulk evaluation reminder rules (US 3.4.5, T3.4.5-1, US 8.2.1).
// Pure business logic only: everything touching Supabase comes through `deps`.

import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { isParticipantRaterType } from "@/lib/rater-types";
import type { Database } from "@/types/database";

export type DbPeriodStatus = Database["deg360"]["Enums"]["period_status"];
export type DbAssignmentStatus = Database["deg360"]["Enums"]["assignment_status"];

export const REMINDER_MESSAGES = {
  invalidInput: "Geçersiz dönem veya katılımcı bilgisi.",
  periodNotFound: "Dönem bulunamadı.",
  onlyActiveAllowed: "Hatırlatma yalnızca açık dönemlerde gönderilebilir.",
  noPendingParticipantTasks: "Bu kişinin bekleyen değerlendirmesi yok.",
  noOneToRemind: "Hatırlatma gönderilecek bekleyen katılımcı yok.",
  sendFailed: "Hatırlatma gönderilemedi. Lütfen tekrar dene.",
  sent: "Hatırlatma gönderildi.",
} as const;

export const sendReminderInputSchema = z.object({
  periodId: z.uuid({ error: REMINDER_MESSAGES.invalidInput }),
  userId: z.uuid({ error: REMINDER_MESSAGES.invalidInput }),
});

const periodIdSchema = z.uuid({ error: REMINDER_MESSAGES.invalidInput });

/**
 * Team reminder input (Efe rev47): the period and the team key of the team detail page,
 * a team id or "none" (people without a team; `teamFilterKey`). Gives `teamId: null` for "none".
 */
export const teamReminderInputSchema = z
  .object({
    periodId: z.uuid({ error: REMINDER_MESSAGES.invalidInput }),
    teamId: z.union([z.literal("none"), z.number().int().positive(), z.string().regex(/^[1-9][0-9]*$/)]),
  })
  .transform(({ periodId, teamId }) => ({
    periodId,
    teamId: teamId === "none" ? null : Number(teamId),
  }));

export type ReminderAuthorization =
  | { ok: true; userId: string }
  | { ok: false; message: string };

export type ReminderAssignmentRow = {
  id: string;
  raterType: string;
  status: DbAssignmentStatus;
  removedAt: string | null;
};

export type SendReminderResult = {
  remainingCount: number;
  sentAt: string;
};

export interface SendManualReminderDeps {
  /** Checks session and `program_ekibi` role (`requireRole(["program_ekibi"])`). The guard logs a denial once; `periodId` is the raw value from the browser (US 3.2.3 AC3). */
  authorize(periodId: unknown): Promise<ReminderAuthorization>;
  getPeriod(periodId: string): Promise<{ id: string; status: DbPeriodStatus } | null>;
  /** Lists active (`removed_at IS NULL`) assignments of `userId` in `periodId`. */
  listUserAssignments(
    periodId: string,
    userId: string,
  ): Promise<readonly ReminderAssignmentRow[]>;
  /** Inserts a `kind: "reminder"` notification row for `userId` with `remainingCount`. */
  insertReminderNotification(input: {
    userId: string;
    periodId: string;
    remainingCount: number;
  }): Promise<void>;
  /** Sets `last_reminded_at` on the participant's unsubmitted assignments. */
  markAssignmentsReminded(
    assignmentIds: readonly string[],
    remindedAtIso: string,
  ): Promise<void>;
  now(): Date;
  logError?(error: unknown): void;
}

export type BulkReminderAssignmentRow = {
  id: string;
  raterId: string | null;
  /** The rater's team in the period (`assignments.rater_team_id`); used by the team reminder. */
  raterTeamId?: number | null;
  raterType: string;
  status: DbAssignmentStatus;
  removedAt: string | null;
  lastRemindedAt: string | null;
};

export type BulkReminderNotificationRow = {
  userId: string;
  createdAt: string;
};

export type SendBulkRemindersResult = {
  sent: number;
  skipped: number;
};

export interface SendBulkRemindersDeps {
  authorize(periodId: unknown): Promise<ReminderAuthorization>;
  getPeriod(periodId: string): Promise<{ id: string; status: DbPeriodStatus } | null>;
  listPeriodAssignments(periodId: string): Promise<readonly BulkReminderAssignmentRow[]>;
  listPeriodReminderNotifications(
    periodId: string,
    sinceIso: string,
  ): Promise<readonly BulkReminderNotificationRow[]>;
  insertReminderNotifications(
    rows: readonly { userId: string; periodId: string; remainingCount: number }[],
  ): Promise<void>;
  markParticipantTasksReminded(input: {
    periodId: string;
    raterIds: readonly string[];
    remindedAtIso: string;
  }): Promise<void>;
  now(): Date;
  logError?(error: unknown): void;
}

const ISTANBUL_UTC_OFFSET = "+03:00";

const ISTANBUL_DATE_KEY_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Istanbul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function toIstanbulDateKey(value: Date | string): string | null {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return null;
  return ISTANBUL_DATE_KEY_FORMATTER.format(date);
}

/** Start of the Europe/Istanbul calendar day for `value`, as a UTC ISO timestamp. */
export function startOfIstanbulDayIso(value: Date): string {
  const dateKey = toIstanbulDateKey(value);
  if (!dateKey) return value.toISOString();
  return new Date(`${dateKey}T00:00:00.000${ISTANBUL_UTC_OFFSET}`).toISOString();
}

function isPendingParticipantTask(row: {
  raterType: string;
  status: DbAssignmentStatus;
  removedAt: string | null;
}): boolean {
  return (
    row.removedAt === null &&
    (row.status === "pending" || row.status === "draft") &&
    isParticipantRaterType(row.raterType)
  );
}

export async function sendManualReminder(
  input: unknown,
  deps: SendManualReminderDeps,
): Promise<ActionResult<SendReminderResult>> {
  try {
    // 1. Session and role check first (ADR-0005, ADR-0013).
    // A denial is logged once by lib/auth under "send_reminder" (US 3.2.3 AC3).
    const rawPeriodId =
      typeof input === "object" && input !== null && "periodId" in input
        ? (input as { periodId?: unknown }).periodId
        : undefined;
    const auth = await deps.authorize(rawPeriodId);
    if (!auth.ok) return { ok: false, message: auth.message };

    // 2. Validate periodId and userId.
    const parsed = sendReminderInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, message: REMINDER_MESSAGES.invalidInput };
    }
    const { periodId, userId } = parsed.data;

    // 3. Verify period exists and is active.
    const period = await deps.getPeriod(periodId);
    if (!period) {
      return { ok: false, message: REMINDER_MESSAGES.periodNotFound };
    }
    if (period.status !== "active") {
      return { ok: false, message: REMINDER_MESSAGES.onlyActiveAllowed };
    }

    // 4. US 8.2.1: count only pending/draft non-removed participant tasks.
    const assignments = await deps.listUserAssignments(periodId, userId);
    const incompleteIds = assignments
      .filter(isPendingParticipantTask)
      .map((row) => row.id);

    if (incompleteIds.length === 0) {
      return { ok: false, message: REMINDER_MESSAGES.noPendingParticipantTasks };
    }

    const sentAt = deps.now().toISOString();

    // 5. AC1 & AC4: insert reminder notification and stamp last_reminded_at.
    await deps.insertReminderNotification({
      userId,
      periodId,
      remainingCount: incompleteIds.length,
    });
    await deps.markAssignmentsReminded(incompleteIds, sentAt);

    return {
      ok: true,
      data: { remainingCount: incompleteIds.length, sentAt },
    };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: REMINDER_MESSAGES.sendFailed };
  }
}

/** Assignment rows of one team (by the rater's team); `teamId: null` = people without a team. */
export function assignmentsOfTeam<T extends { raterTeamId?: number | null }>(
  rows: readonly T[],
  teamId: number | null,
): T[] {
  return rows.filter((row) => (row.raterTeamId ?? null) === teamId);
}

export async function sendBulkReminders(
  periodId: unknown,
  deps: SendBulkRemindersDeps,
): Promise<ActionResult<SendBulkRemindersResult>> {
  try {
    // 1. Session and role check first (ADR-0005, ADR-0013).
    const auth = await deps.authorize(periodId);
    if (!auth.ok) return { ok: false, message: auth.message };

    // 2. Validate periodId.
    const parsed = periodIdSchema.safeParse(periodId);
    if (!parsed.success) {
      return { ok: false, message: REMINDER_MESSAGES.invalidInput };
    }

    return await remindPendingParticipants(parsed.data, deps, (rows) => rows, { skipRemindedToday: true });
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: REMINDER_MESSAGES.sendFailed };
  }
}

/**
 * Reminds only the people of one team who have pending tasks (Efe rev47, team detail page).
 * Same rules as the bulk reminder (active period, participant tasks only), except that people
 * already reminded today get it again (Efe rev51). The people are chosen on the server from the team id.
 */
export async function sendTeamReminders(
  input: unknown,
  deps: SendBulkRemindersDeps,
): Promise<ActionResult<SendBulkRemindersResult>> {
  try {
    // 1. Session and role check first (ADR-0005, ADR-0013).
    const rawPeriodId =
      typeof input === "object" && input !== null && "periodId" in input
        ? (input as { periodId?: unknown }).periodId
        : undefined;
    const auth = await deps.authorize(rawPeriodId);
    if (!auth.ok) return { ok: false, message: auth.message };

    // 2. Validate periodId and teamId.
    const parsed = teamReminderInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, message: REMINDER_MESSAGES.invalidInput };
    }
    const { periodId, teamId } = parsed.data;

    // Efe rev51: the team reminder goes out again even if someone was reminded today.
    return await remindPendingParticipants(periodId, deps, (rows) => assignmentsOfTeam(rows, teamId), {
      skipRemindedToday: false,
    });
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: REMINDER_MESSAGES.sendFailed };
  }
}

/**
 * Steps 3+ of the bulk and team reminders; `scope` picks the assignment rows to remind.
 * `skipRemindedToday`: the period-wide reminder skips people already reminded today; the team
 * reminder sends again on the same day (Efe rev51).
 */
async function remindPendingParticipants(
  periodId: string,
  deps: SendBulkRemindersDeps,
  scope: (rows: readonly BulkReminderAssignmentRow[]) => readonly BulkReminderAssignmentRow[],
  { skipRemindedToday }: { skipRemindedToday: boolean },
): Promise<ActionResult<SendBulkRemindersResult>> {
  // 3. Verify period exists and is active.
  const period = await deps.getPeriod(periodId);
  if (!period) {
    return { ok: false, message: REMINDER_MESSAGES.periodNotFound };
  }
  if (period.status !== "active") {
    return { ok: false, message: REMINDER_MESSAGES.onlyActiveAllowed };
  }

  // 4. Read period assignments and today's reminder notifications.
  const now = deps.now();
  const sinceIso = startOfIstanbulDayIso(now);
  const [allAssignments, notifications] = await Promise.all([
    deps.listPeriodAssignments(periodId),
    skipRemindedToday ? deps.listPeriodReminderNotifications(periodId, sinceIso) : Promise.resolve([]),
  ]);
  const assignments = scope(allAssignments);

  const todayKey = toIstanbulDateKey(now);
  const remindedToday = new Set<string>();
  const pendingCountByUser = new Map<string, number>();

  for (const row of assignments) {
    if (row.removedAt !== null || row.raterId === null) continue;

    if (
      row.lastRemindedAt &&
      todayKey !== null &&
      toIstanbulDateKey(row.lastRemindedAt) === todayKey
    ) {
      remindedToday.add(row.raterId);
    }

    if (isPendingParticipantTask(row)) {
      pendingCountByUser.set(
        row.raterId,
        (pendingCountByUser.get(row.raterId) ?? 0) + 1,
      );
    }
  }

  for (const notification of notifications) {
    if (todayKey !== null && toIstanbulDateKey(notification.createdAt) === todayKey) {
      remindedToday.add(notification.userId);
    }
  }

  if (pendingCountByUser.size === 0) {
    return { ok: false, message: REMINDER_MESSAGES.noOneToRemind };
  }

  const toInsert: { userId: string; periodId: string; remainingCount: number }[] = [];
  let skipped = 0;

  const sortedEntries = [...pendingCountByUser.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  );
  for (const [userId, remainingCount] of sortedEntries) {
    if (skipRemindedToday && remindedToday.has(userId)) {
      skipped += 1;
      continue;
    }
    toInsert.push({
      userId,
      periodId,
      remainingCount,
    });
  }

  if (toInsert.length > 0) {
    await deps.insertReminderNotifications(toInsert);
    // supabase-js cannot wrap insert + update in one transaction; notifications
    // are already sent, so log a stamp failure without reporting send failure.
    try {
      await deps.markParticipantTasksReminded({
        periodId,
        raterIds: toInsert.map((row) => row.userId),
        remindedAtIso: now.toISOString(),
      });
    } catch (error) {
      deps.logError?.(error);
    }
  }

  return { ok: true, data: { sent: toInsert.length, skipped } };
}

/**
 * 049: bulk reminders sent to several periods one by one, as one result. Counts
 * are added up (a person with tasks in two periods counts twice). An error only
 * when no period accepted it; then the first error is returned.
 */
export function combineBulkReminderResults(
  results: readonly ActionResult<SendBulkRemindersResult>[],
): ActionResult<SendBulkRemindersResult> {
  const succeeded = results.filter(
    (result): result is { ok: true; data: SendBulkRemindersResult } => result.ok,
  );
  if (succeeded.length === 0) {
    const failed = results.find((result) => !result.ok);
    return failed ?? { ok: true, data: { sent: 0, skipped: 0 } };
  }
  return {
    ok: true,
    data: {
      sent: succeeded.reduce((sum, result) => sum + result.data.sent, 0),
      skipped: succeeded.reduce((sum, result) => sum + result.data.skipped, 0),
    },
  };
}

export function formatBulkReminderResultMessage({
  sent,
  skipped,
}: SendBulkRemindersResult): string {
  if (sent > 0 && skipped > 0) {
    return `${sent} kişiye hatırlatma gönderildi. ${skipped} kişi bugün zaten hatırlatılmıştı.`;
  }
  if (sent > 0) {
    return `${sent} kişiye hatırlatma gönderildi.`;
  }
  if (skipped > 0) {
    return `Hatırlatma gönderilmedi. ${skipped} kişi bugün zaten hatırlatılmıştı.`;
  }
  return REMINDER_MESSAGES.noOneToRemind;
}

const ISTANBUL_DATE_TIME_FORMATTER = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** Formats a reminder timestamp in Turkey time (DD.MM.YYYY HH:mm), or "—" if none. */
export function formatReminderDateTime(isoString: string | null): string {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return ISTANBUL_DATE_TIME_FORMATTER.format(date);
}

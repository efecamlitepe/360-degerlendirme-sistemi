// "Sonuçlarınız yayımlandı" bildirimleri ("Sonuçlarım" ekranı, CU-z8r3fedfq7). Yalnızca saf kurallar;
// Supabase bağlantısı result-notifications-data.ts'dedir.
import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";

import type { MyResultPeriodListItem, MyResultsAuthorization } from "./load-my-results";
import { RESULT_MESSAGES } from "./messages";

export type ResultNotificationItem = {
  id: string;
  periodId: string;
  /** Ör. "Sprint 2 değerlendirme sonuçlarınız yayımlandı." */
  title: string;
  description: string;
  createdAt: string;
};

export interface LoadResultNotificationsDeps {
  authorize(): Promise<MyResultsAuthorization>;
  /** Kişinin verilen dönemlere ait kind = 'results_published' bildirimleri. */
  listNotifications(userId: string, periodIds: string[]): Promise<unknown>;
  logError?(error: unknown): void;
}

const notificationRowsSchema = z.array(
  z.object({ id: z.string(), user_id: z.string(), period_id: z.string(), created_at: z.string() }),
);

/** `republished`: bu dönem için kişinin daha eski bir yayın bildirimi var (CU-z8r3fedfq9). */
export function formatResultNotification(
  periodTitle: string,
  republished = false,
): Pick<ResultNotificationItem, "title" | "description"> {
  if (republished) {
    return {
      title: `${periodTitle} değerlendirme sonuçların yeniden yayımlandı.`,
      description: "Güncel sonuçlarını inceleyebilirsin.",
    };
  }
  return {
    title: `${periodTitle} değerlendirme sonuçların yayımlandı.`,
    description: "Sonuçlarını inceleyebilirsin.",
  };
}

/**
 * Dönem başına yalnızca en son bildirim, yeniden eskiye. `periods` kişinin şu an yayımda olan dönemleridir (loadMyResultPeriods);
 * yayından kaldırılan dönem bu listede olmadığı için bildirimi de gösterilmez (AC5).
 */
export async function loadResultNotifications(
  periods: readonly MyResultPeriodListItem[],
  deps: LoadResultNotificationsDeps,
): Promise<ActionResult<ResultNotificationItem[]>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };
    if (periods.length === 0) return { ok: true, data: [] };

    const titles = new Map(periods.map((period) => [period.id, period.title]));
    const rows = notificationRowsSchema.parse(await deps.listNotifications(auth.userId, [...titles.keys()]));

    // Eskiden yeniye gezilir: dönemin sonraki bildirimi öncekinin yerine geçer ve "yeniden yayımlandı" olur.
    const latestByPeriod = new Map<string, ResultNotificationItem>();
    const ownRows = rows
      // Program ekibi RLS'te herkesin bildirimini okuyabilir; burada yalnızca kişinin kendisininki kalır (AC4).
      .filter((row) => row.user_id === auth.userId)
      .toSorted((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    for (const row of ownRows) {
      const title = titles.get(row.period_id);
      if (title === undefined) continue;
      latestByPeriod.set(row.period_id, {
        id: row.id,
        periodId: row.period_id,
        ...formatResultNotification(title, latestByPeriod.has(row.period_id)),
        createdAt: row.created_at,
      });
    }
    const items = [...latestByPeriod.values()].toSorted((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    return { ok: true, data: items };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: RESULT_MESSAGES.loadFailed };
  }
}

// Detail page of a program-wide inventory period (/donemler/[periodId] when the
// source is baseline_inventory or end_inventory). Pure helpers only: texts,
// date parts, the participant count, the form version and the one header
// action. No database; the data comes from period-detail-data.ts and
// inventory-period-data.ts.

import { formatIstanbulDateTime } from "./date-time";
import { inventoryAnswersHref } from "./inventory-answers";
import { countParticipation, type AssignmentStatusRow } from "./load-period-list";
import { periodDetailPath } from "./period-detail";
import { PERIOD_LIST_PATH, periodListHref } from "./period-list-filters";
import type { PeriodListStatus } from "./period-status";
import type { InventorySource } from "./schemas";

const INVENTORY_PERIOD_TEXTS: Record<InventorySource, { name: string; subtitle: string }> = {
  baseline_inventory: { name: "Başlangıç envanteri", subtitle: "Program başı envanteri" },
  end_inventory: { name: "Bitiş envanteri", subtitle: "Program sonu envanteri" },
};

/** "Program geneli • Başlangıç Envanteri" (h1). */
export function inventoryPeriodTitle(source: InventorySource): string {
  return `Program geneli • ${INVENTORY_PERIOD_TEXTS[source].name}`;
}

/** "Program başı envanteri" / "Program sonu envanteri". */
export function inventoryPeriodSubtitle(source: InventorySource): string {
  return INVENTORY_PERIOD_TEXTS[source].subtitle;
}

export const INVENTORY_BACK_LABEL = "Değerlendirme dönemleri";

/** "← Değerlendirme dönemleri": the period list of the period's iteration. */
export function inventoryBackHref(iterationId: number | null): string {
  return iterationId === null ? PERIOD_LIST_PATH : periodListHref({ iterationId });
}

/** "16.11.2026" and "09:00" in Turkey time; "—" twice for an invalid value. */
export function splitIstanbulDateTime(value: string): { date: string; time: string } {
  const text = formatIstanbulDateTime(value);
  if (text === "—") return { date: "—", time: "—" };
  const [date = "—", time = "—"] = text.split(" ");
  return { date, time };
}

type ParticipantRow = Pick<AssignmentStatusRow, "status" | "raterType" | "raterId" | "rateeId">;

function distinctParticipants(rows: readonly ParticipantRow[]): number {
  // Same participant rule as the period list (load-period-list.ts → countParticipation).
  const byPeriod = countParticipation(rows.map((row) => ({ ...row, periodId: "all" })));
  return byPeriod.all?.participantIds?.length ?? 0;
}

/**
 * "Kapsam": the same count as the overview table's inventory row (035 EK 2).
 * The inventory's own tasks when it has any; otherwise the program period's
 * participants, i.e. the distinct participants of the iteration's squad periods.
 */
export function inventoryScopeCount(
  ownRows: readonly ParticipantRow[],
  squadPeriodRows: readonly ParticipantRow[],
): number {
  const own = distinctParticipants(ownRows);
  return own > 0 ? own : distinctParticipants(squadPeriodRows);
}

/** The one action in the header, chosen by the period's status. Only existing actions. */
export type InventoryPeriodAction =
  | { kind: "edit"; href: string; label: "Düzenle" }
  | { kind: "close" }
  | { kind: "results"; href: string; label: "Sonuçları gör" }
  | { kind: "unpublish" }
  | null;

export function inventoryPeriodAction(
  periodId: string,
  status: PeriodListStatus,
  canUpdatePeriods: boolean,
): InventoryPeriodAction {
  const base = periodDetailPath(periodId);
  switch (status) {
    case "draft":
      return { kind: "edit", href: `${base}/duzenle`, label: "Düzenle" };
    case "active":
      // "Doldurmayı kapat" (close-period); the action checks periods:update itself.
      return canUpdatePeriods ? { kind: "close" } : null;
    case "published":
      // "Yayından kaldır" (unpublish-results), same permission as the results page.
      return canUpdatePeriods ? { kind: "unpublish" } : { kind: "results", href: `${base}/sonuclar`, label: "Sonuçları gör" };
    case "closed":
    case "approved":
      return { kind: "results", href: `${base}/sonuclar`, label: "Sonuçları gör" };
    default:
      return null;
  }
}

export const INVENTORY_RECORD_TEXT =
  "Başlangıç ve bitiş envanteri aynı form sürümünü kullanır. Sonuçlar Envanter sonuçları ekranında eşleşmiş ölçümlerle incelenir.";

/** "Envanter kayıtlarını aç": the inventory answers page of this period. */
export function inventoryRecordsHref(periodId: string): string {
  return inventoryAnswersHref(periodId);
}

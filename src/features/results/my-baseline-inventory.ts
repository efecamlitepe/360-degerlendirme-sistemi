// US 3.3.5 AC1 – the participant's Başlangıç Envanteri (baseline inventory) as one
// more choosable "period" on the progress page. Pure: no React or database imports.
// The scores come from deg360.get_my_baseline_competency_scores, which returns only
// the signed-in user's own rows of a published inventory period (AC5).

import type { Relation } from "./calculate-results";
import type { MyResultPeriodListItem, MyPeriodResultView } from "./load-my-results";

export const BASELINE_INVENTORY_TITLE = "Başlangıç envanteri";

export type BaselineCompetencyScore = {
  periodId: string;
  competencyId: string;
  score: number | null;
};

export type BaselinePeriodDate = { id: string; endsAt: string };

/**
 * The inventory period to show. Normally there is one; if there are several,
 * the one that ended last. Null when the participant has no inventory scores.
 */
export function pickBaselinePeriodId(
  rows: readonly BaselineCompetencyScore[],
  periodDates: readonly BaselinePeriodDate[],
): string | null {
  const ids = [...new Set(rows.map((row) => row.periodId))];
  if (ids.length <= 1) return ids[0] ?? null;
  const endsAt = new Map(periodDates.map((period) => [period.id, period.endsAt]));
  return ids.toSorted(
    (a, b) => (endsAt.get(b) ?? "").localeCompare(endsAt.get(a) ?? "") || a.localeCompare(b),
  )[0];
}

/**
 * Result periods newest first by when the period ended (B-20), not by when its
 * results were published: a period re-published after a correction stays where
 * it was. A period without a known end goes last; ties keep a stable id order.
 */
export function orderByPeriodEnd(
  periods: readonly MyResultPeriodListItem[],
  periodDates: readonly BaselinePeriodDate[],
): MyResultPeriodListItem[] {
  const endsAt = new Map(periodDates.map((period) => [period.id, period.endsAt]));
  return periods.toSorted((a, b) => {
    const aEnd = endsAt.get(a.id);
    const bEnd = endsAt.get(b.id);
    if (aEnd === undefined || bEnd === undefined) {
      return (aEnd === undefined ? 1 : 0) - (bEnd === undefined ? 1 : 0) || a.id.localeCompare(b.id);
    }
    return new Date(bEnd).getTime() - new Date(aEnd).getTime() || a.id.localeCompare(b.id);
  });
}

/**
 * Adds the inventory as the oldest choice (the list is newest first) and drops
 * its own entry from the result periods, so it is not listed twice.
 */
export function withBaselineOption(
  periods: readonly MyResultPeriodListItem[],
  baselinePeriodId: string | null,
): MyResultPeriodListItem[] {
  if (baselinePeriodId === null) return [...periods];
  return [
    ...periods.filter((period) => period.id !== baselinePeriodId),
    { id: baselinePeriodId, title: BASELINE_INVENTORY_TITLE },
  ];
}

/**
 * The inventory in the shape of a result period, so the progress chart can put
 * it next to the chosen periods. The inventory is one score per competency (no
 * relations), so the same score is used whichever relation is chosen.
 * A competency without a score is left out: it shows as "no data" (AC4).
 */
export function buildBaselineInventoryView(
  periodId: string,
  rows: readonly BaselineCompetencyScore[],
  competencyNames: ReadonlyMap<string, string>,
  relation: Relation,
): MyPeriodResultView {
  return {
    period: { id: periodId, title: BASELINE_INVENTORY_TITLE },
    competencies: rows
      .filter(
        (row) =>
          row.periodId === periodId && typeof row.score === "number" && Number.isFinite(row.score),
      )
      .map((row) => ({
        id: row.competencyId,
        name: competencyNames.get(row.competencyId) ?? "",
        relations: [{ relation, status: "scored", score: row.score, raterCount: null, raters: [] }],
        comments: [],
      })),
  };
}

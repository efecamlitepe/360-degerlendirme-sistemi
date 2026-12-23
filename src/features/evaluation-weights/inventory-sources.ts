// Inventory source period of an inventory weight (Efe karar #94, #95; REV27 column
// period_type_weights.source_period_id). The program team picks, on the weights page, which
// inventory period of the same team gives the baseline / end inventory score. A weighted inventory
// type must have one (Claude Test finding): the form and the server refuse to save without it.
// (Should a row still lack one, the results computation gives that type no score, karar #95.)
// Pure: no database.
import { z } from "zod";

import type { EvaluationType } from "./schemas";

export const INVENTORY_TYPES = ["baseline_inventory", "end_inventory"] as const satisfies readonly EvaluationType[];
export type InventoryType = (typeof INVENTORY_TYPES)[number];

export function isInventoryType(type: string): type is InventoryType {
  return (INVENTORY_TYPES as readonly string[]).includes(type);
}

export const INVENTORY_SOURCE_MESSAGES = {
  required: "Envanter dönemi seç.",
  noPeriods: "Bu ekibin bu türde envanter dönemi yok.",
  invalid: "Seçilen envanter dönemi bu türde değil ya da bu dönemin ekibine ait değil.",
  onlyInventory: "Kaynak dönem yalnızca envanter türlerinde seçilir.",
} as const;

export type InventoryOption = { id: string; label: string };
export type InventoryOptions = Record<InventoryType, InventoryOption[]>;

/** deg360.periods rows of the team's inventory periods. */
export const inventoryPeriodRowsSchema = z.array(
  z.object({
    id: z.string(),
    title: z.string().nullable(),
    source: z.string(),
    status: z.string(),
    starts_at: z.string().nullable(),
  }),
);

/** Options per inventory type, newest first; a period not closed yet says so (its score is not ready). */
export function toInventoryOptions(rows: z.infer<typeof inventoryPeriodRowsSchema>): InventoryOptions {
  const options: InventoryOptions = { baseline_inventory: [], end_inventory: [] };
  const sorted = rows.toSorted(
    (a, b) => (b.starts_at ?? "").localeCompare(a.starts_at ?? "") || a.id.localeCompare(b.id),
  );
  for (const row of sorted) {
    if (!isInventoryType(row.source)) continue;
    const title = row.title?.trim() || "Adsız envanter dönemi";
    options[row.source].push({ id: row.id, label: row.status === "closed" ? title : `${title} (henüz kapanmadı)` });
  }
  return options;
}

/**
 * A chosen source must be one of the options of its own type (same team, right kind); the database
 * checks the same (check_weight_source_period). Returns the error message, or null when fine.
 */
export function checkInventorySources(
  weights: readonly { evaluationType: EvaluationType; sourcePeriodId?: string | null }[],
  options: InventoryOptions,
): string | null {
  for (const weight of weights) {
    if (!weight.sourcePeriodId) continue;
    if (!isInventoryType(weight.evaluationType)) return INVENTORY_SOURCE_MESSAGES.onlyInventory;
    if (!options[weight.evaluationType].some((option) => option.id === weight.sourcePeriodId)) {
      return INVENTORY_SOURCE_MESSAGES.invalid;
    }
  }
  return null;
}

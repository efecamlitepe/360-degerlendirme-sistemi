// Dönemin genel puan ağırlıklarını kaydetme (US 1.2.3, T1.2.3-02, AC3–AC6).
// Yalnızca kurallar: Supabase'e gereken her şey `deps` ile gelir. Gerçek `deps` actions.ts'dedir.
import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";

import { checkInventorySources, type InventoryOptions } from "./inventory-sources";
import { checkWeightsEditable } from "./rules";
import { type EvaluationType, evaluationWeightsSchema } from "./schemas";

export const WEIGHT_MESSAGES = {
  notSignedIn: "Bu işlem için giriş yapmalısın.",
  forbidden: "Bu işlem için yetkin yok.",
  periodNotFound: "Dönem bulunamadı.",
  invalidForm: "Formdaki hataları düzelt.",
  saveFailed: "Ağırlıklar kaydedilemedi. Lütfen tekrar dene.",
  loadFailed: "Ağırlıklar yüklenemedi. Lütfen sayfayı yenile.",
} as const;

/** deg360.period_type_weights satırı. */
export type TypeWeightRow = {
  period_id: string;
  evaluation_type: EvaluationType;
  weight: number;
  /** Inventory types only (karar #94); null otherwise and when none is chosen. */
  source_period_id: string | null;
};

export interface SaveWeightsDeps {
  getUserId(): Promise<string | null>;
  /** period_type_weights için create, update ve delete izinlerinin hepsi. */
  canEditWeights(): Promise<boolean>;
  /** Dönemin sonuç durumu (deg360.periods.result_status); dönem yoksa ya da okunamıyorsa null. */
  getPeriodResultStatus(periodId: string): Promise<{ resultStatus: string | null } | null>;
  /**
   * Gelen türleri yazar (period_id + evaluation_type üzerinde upsert), listede olmayan
   * türlerin satırlarını siler. Veritabanı da yayımlanmış dönemde reddeder (REV24).
   */
  replaceWeights(periodId: string, rows: TypeWeightRow[]): Promise<void>;
  /** The team's inventory periods the program team may choose (only read when a source is chosen). */
  listInventoryOptions?(periodId: string): Promise<InventoryOptions>;
  /**
   * rev25b: computes the period's results again with the new weights
   * (results/compute-results.ts → recomputeAfterWeightChange). Returns whether rows were rewritten;
   * a draft/active period or one not computed yet has nothing to rewrite.
   */
  recalculate?(periodId: string): Promise<ActionResult<{ recalculated: boolean }>>;
  logError?(error: unknown): void;
}

/** What happened to the scores after saving. */
export type WeightsSaveSummary = {
  /** done: results rewritten; none: nothing computed yet; failed: weights saved, scores not updated. */
  recalculation: "done" | "none" | "failed";
};

const periodIdSchema = z.guid();

export async function saveWeights(
  periodId: unknown,
  input: unknown,
  deps: SaveWeightsDeps,
): Promise<ActionResult<WeightsSaveSummary>> {
  try {
    // 1. Oturum ve yetki, girdiden ve veritabanından önce.
    if (!(await deps.getUserId())) return { ok: false, message: WEIGHT_MESSAGES.notSignedIn };
    if (!(await deps.canEditWeights())) return { ok: false, message: WEIGHT_MESSAGES.forbidden };

    const id = periodIdSchema.safeParse(periodId);
    if (!id.success) return { ok: false, message: WEIGHT_MESSAGES.periodNotFound };

    // 2. Formla aynı şema (ADR-0007): en az bir tür, tekrar yok, toplam %100 (AC3–AC5).
    const parsed = evaluationWeightsSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, message: parsed.error.issues[0]?.message ?? WEIGHT_MESSAGES.invalidForm };
    }

    // 3. Sonuçlar yayımlanana kadar.
    const period = await deps.getPeriodResultStatus(id.data);
    if (period === null) return { ok: false, message: WEIGHT_MESSAGES.periodNotFound };
    const editable = checkWeightsEditable(period.resultStatus);
    if (!editable.ok) return { ok: false, message: editable.message };

    // Chosen inventory periods: right kind and same team (the database checks it too).
    if (parsed.data.weights.some((w) => w.sourcePeriodId)) {
      const options = deps.listInventoryOptions
        ? await deps.listInventoryOptions(id.data)
        : { baseline_inventory: [], end_inventory: [] };
      const sourceError = checkInventorySources(parsed.data.weights, options);
      if (sourceError) return { ok: false, message: sourceError };
    }

    await deps.replaceWeights(
      id.data,
      parsed.data.weights.map((w) => ({
        period_id: id.data,
        evaluation_type: w.evaluationType,
        weight: w.weight,
        source_period_id: w.sourcePeriodId ?? null,
      })),
    );

    // 4. Scores follow the new weights. The weights stay saved even if this fails;
    // the user is told and can recompute from the results page.
    if (!deps.recalculate) return { ok: true, data: { recalculation: "none" } };
    try {
      const recalculated = await deps.recalculate(id.data);
      if (!recalculated.ok) {
        deps.logError?.(new Error(`recalculate after weights: ${recalculated.message}`));
        return { ok: true, data: { recalculation: "failed" } };
      }
      return { ok: true, data: { recalculation: recalculated.data.recalculated ? "done" : "none" } };
    } catch (error) {
      deps.logError?.(error);
      return { ok: true, data: { recalculation: "failed" } };
    }
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: WEIGHT_MESSAGES.saveFailed };
  }
}

// Saving the order of a period's questions (US 1.2.8 AC1).
// Business rules only; the real `deps` are in actions.ts.
//
// The order comes as the full list of question ids. It must be exactly the
// period's questions: a missing or extra id means the list is stale (someone
// added or removed a question meanwhile) or was tampered with.
//
// Moving a question can make a routing rule point back. Such rules are not
// changed here: the question page marks them and the period cannot start
// until they are fixed (T1.2.2-01 AC5).

import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";

export const ORDER_MESSAGES = {
  notSignedIn: "Bu işlem için giriş yapmalısın.",
  forbidden: "Bu işlem için yetkin yok.",
  periodNotFound: "Dönem bulunamadı.",
  periodNotDraft: "Soru sırası yalnızca taslak dönemde değiştirilebilir.",
  invalid: "Sıralama bilgileri geçersiz.",
  stale: "Sorular başka biri tarafından değiştirilmiş. Sayfayı yenileyip tekrar dene.",
  saveFailed: "Sıra kaydedilemedi. Lütfen tekrar dene.",
} as const;

export const orderInputSchema = z.object({
  questionIds: z
    .array(z.guid({ error: ORDER_MESSAGES.invalid }), { error: ORDER_MESSAGES.invalid })
    .min(1, { error: ORDER_MESSAGES.invalid }),
});

export type OrderInput = z.input<typeof orderInputSchema>;

export type PeriodOrderState = {
  status: "draft" | "active" | "closed";
  /** Ids of the period's questions now. */
  questionIds: string[];
  /** Highest position used now (0 without questions). */
  maxPosition: number;
};

export interface SaveOrderDeps {
  getUserId(): Promise<string | null>;
  /** ortak.has_permission('degerlendirme', 'period_questions', 'update'). */
  canEditQuestions(): Promise<boolean>;
  /** Null when the period does not exist or the user cannot read it. */
  getPeriodOrder(periodId: string): Promise<PeriodOrderState | null>;
  /** Writes period_questions.position of one question of the period. */
  setPosition(periodId: string, questionId: string, position: number): Promise<void>;
  logError?(error: unknown): void;
}

const periodIdSchema = z.guid();

export async function saveOrder(
  periodId: unknown,
  input: unknown,
  deps: SaveOrderDeps,
): Promise<ActionResult<{ questionIds: string[] }>> {
  try {
    if (!(await deps.getUserId())) return { ok: false, message: ORDER_MESSAGES.notSignedIn };
    if (!(await deps.canEditQuestions())) return { ok: false, message: ORDER_MESSAGES.forbidden };

    const id = periodIdSchema.safeParse(periodId);
    if (!id.success) return { ok: false, message: ORDER_MESSAGES.periodNotFound };

    const parsed = orderInputSchema.safeParse(input);
    if (!parsed.success) return { ok: false, message: ORDER_MESSAGES.invalid };
    const { questionIds } = parsed.data;
    if (new Set(questionIds).size !== questionIds.length) {
      return { ok: false, message: ORDER_MESSAGES.invalid };
    }

    const period = await deps.getPeriodOrder(id.data);
    if (!period) return { ok: false, message: ORDER_MESSAGES.periodNotFound };
    if (period.status !== "draft") return { ok: false, message: ORDER_MESSAGES.periodNotDraft };

    const saved = new Set(period.questionIds);
    if (
      questionIds.length !== saved.size ||
      questionIds.some((questionId) => !saved.has(questionId))
    ) {
      return { ok: false, message: ORDER_MESSAGES.stale };
    }

    // (period_id, position) is unique, so moving straight to 1..n could clash
    // (A takes 2 while B still holds it). Park every question above the current
    // maximum first, then write 1..n. If the second pass stops half way, the
    // order is still right and saving again fixes the numbers.
    for (const [index, questionId] of questionIds.entries()) {
      await deps.setPosition(id.data, questionId, period.maxPosition + index + 1);
    }
    for (const [index, questionId] of questionIds.entries()) {
      await deps.setPosition(id.data, questionId, index + 1);
    }

    return { ok: true, data: { questionIds } };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: ORDER_MESSAGES.saveFailed };
  }
}

/** Moves the item at `from` to `to` (for the ↑ ↓ buttons and drag and drop). */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return [...items];
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

// US 1.2.6 – what the upload page needs before the form is shown.
import "server-only";

import { connection } from "next/server";

import type { ActionResult } from "@/lib/action-result";
import { requirePermission } from "@/lib/auth/guard";

import { listActiveCompetencies, listDraftPeriods } from "./data";
import type { PeriodOption } from "./period-option";

export type QuestionImportOptions = {
  periods: PeriodOption[];
  /** Used in the template's example rows; null when no competency exists yet. */
  exampleCompetency: string | null;
};

export const LOAD_FAILED_MESSAGE = "Sayfa yüklenemedi. Biraz sonra yeniden dene.";

export async function getQuestionImportOptions(): Promise<ActionResult<QuestionImportOptions>> {
  // Depends on the signed-in person, so wait for a real request (cacheComponents).
  await connection();

  try {
    const auth = await requirePermission("period_questions", "create");
    if (!auth.ok) return auth;

    const [periods, competencies] = await Promise.all([
      listDraftPeriods(auth.supabase),
      listActiveCompetencies(auth.supabase),
    ]);
    return { ok: true, data: { periods, exampleCompetency: competencies[0]?.name ?? null } };
  } catch (error) {
    // Server log only; the browser gets the general message.
    console.error("[getQuestionImportOptions]", error);
    return { ok: false, message: LOAD_FAILED_MESSAGE };
  }
}

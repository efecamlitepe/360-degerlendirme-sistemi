// Dönem sonuçlarını hesaplayıp kaydetme (US 3.1.2, T3.1.2-1 ve T3.1.2-3).
// Yalnızca kurallar: Supabase'e gereken her şey `deps` ile gelir, testte sahtesi verilir.
// Gerçek `deps` actions.ts'dedir.
//
// Program ekibi dönem kapandıktan sonra sonuç ekranındaki butonla başlatır. Onaylanmış ya da
// yayımlanmış dönem yeniden hesaplanmaz (düzeltme T3.1.4'ün işi).
import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";

import { type AccessDeniedDeps, periodIdForLog, recordAccessDenied } from "./access-denied";
import {
  buildPeriodResults,
  type ParticipantTypeScoreInsert,
  type PeriodResultInsert,
} from "./build-period-results";
import { RESULT_MESSAGES } from "./messages";
import type { PeriodScoreRow } from "./period-scores";
import type { ParticipantResultInsert } from "./result-rows";

export type ComputedRows = {
  participantResults: ParticipantResultInsert[];
  typeScores: ParticipantTypeScoreInsert[];
  /** Sprint toplamı, ortalaması ve katılımcı sayıları (deg360.period_results, AC8). */
  periodResult: PeriodResultInsert;
};

export interface ComputeResultsDeps extends AccessDeniedDeps {
  getUserId(): Promise<string | null>;
  /** ortak.has_permission('degerlendirme', 'participant_results', 'create'). */
  canWriteResults(): Promise<boolean>;
  /** Dönem satırı (status, result_status); yoksa ya da okunamıyorsa null. */
  getPeriod(periodId: string): Promise<unknown>;
  /** deg360.get_period_scores satırları. */
  listScores(periodId: string): Promise<unknown>;
  /** Dönem soruları: id, weight. */
  listQuestionWeights(periodId: string): Promise<unknown>;
  /** deg360.score_levels satırları. */
  listScoreLevels(periodId: string): Promise<unknown>;
  /** deg360.period_type_weights satırları. */
  listTypeWeights(periodId: string): Promise<unknown>;
  /** Dönemde değerlendirilen katılımcılar: kaldırılmamış atamaların ratee_id'si. */
  listParticipantIds(periodId: string): Promise<unknown>;
  /** Dönemin eski sonuçlarını silip yenilerini yazar. */
  replaceResults(periodId: string, rows: ComputedRows): Promise<void>;
  logError?(error: unknown): void;
}

export type ComputeSummary = { participantCount: number; scoredCount: number };

const periodIdSchema = z.guid();

const periodSchema = z.object({
  status: z.enum(["draft", "active", "closed"]),
  result_status: z.enum(["pending", "approved", "published"]),
});

const raterTypeSchema = z.enum([
  "self",
  "teammate",
  "mentor",
  "program_team",
  "member_to_mentor",
  "member_to_program_team",
]);

const scoreRowsSchema = z.array(
  z.object({
    participant_id: z.string(),
    rater_type: raterTypeSchema,
    rater_key: z.string(),
    competency_id: z.string(),
    period_question_id: z.string(),
    score: z.coerce.number(),
    // Yalnız mentor ve program_team'de dolu; akranda boş gelir (tip "string" dese de).
    rater_id: z.string().nullish(),
  }),
);

const questionWeightRowsSchema = z.array(z.object({ id: z.string(), weight: z.coerce.number() }));

const levelRowsSchema = z.array(
  z.object({ id: z.string(), label: z.string(), min_score: z.coerce.number(), max_score: z.coerce.number() }),
);

const typeWeightRowsSchema = z.array(
  z.object({ evaluation_type: z.string(), weight: z.coerce.number() }),
);

const participantRowsSchema = z.array(z.object({ ratee_id: z.string() }));

export async function computeResults(
  periodId: unknown,
  deps: ComputeResultsDeps,
): Promise<ActionResult<ComputeSummary>> {
  try {
    // 1. Oturum ve yetki, girdiden ve veritabanından önce.
    if (!(await deps.getUserId())) return { ok: false, message: RESULT_MESSAGES.notSignedIn };
    if (!(await deps.canWriteResults())) {
      // Reddedilen istek kayda geçer (US 3.2.3 AC3); kayıt hatası reddi değiştirmez.
      await recordAccessDenied(deps, { resource: "compute_results", reason: "forbidden", periodId: periodIdForLog(periodId) });
      return { ok: false, message: RESULT_MESSAGES.forbidden };
    }

    const id = periodIdSchema.safeParse(periodId);
    if (!id.success) return { ok: false, message: RESULT_MESSAGES.periodNotFound };

    // 2. Dönem kapanmış ve sonuçları henüz onaylanmamış olmalı.
    const periodRow = await deps.getPeriod(id.data);
    if (periodRow === null) return { ok: false, message: RESULT_MESSAGES.periodNotFound };
    const period = periodSchema.parse(periodRow);
    if (period.status !== "closed") return { ok: false, message: RESULT_MESSAGES.periodNotClosed };
    if (period.result_status !== "pending") return { ok: false, message: RESULT_MESSAGES.resultsLocked };

    const [scoreRows, questionRows, levelRows, typeWeightRows, participantRows] = await Promise.all([
      deps.listScores(id.data),
      deps.listQuestionWeights(id.data),
      deps.listScoreLevels(id.data),
      deps.listTypeWeights(id.data),
      deps.listParticipantIds(id.data),
    ]);

    const typeWeights = typeWeightRowsSchema
      .parse(typeWeightRows)
      .map((w) => ({ typeId: w.evaluation_type, weight: w.weight }));
    if (typeWeights.length === 0) return { ok: false, message: RESULT_MESSAGES.noTypeWeights };

    // 3. Hesaplama (saf fonksiyon).
    const results = buildPeriodResults({
      periodId: id.data,
      participantIds: participantRowsSchema.parse(participantRows).map((r) => r.ratee_id),
      scoreRows: scoreRowsSchema.parse(scoreRows) as PeriodScoreRow[],
      questionWeights: new Map(questionWeightRowsSchema.parse(questionRows).map((q) => [q.id, q.weight])),
      levels: levelRowsSchema
        .parse(levelRows)
        .map((l) => ({ id: l.id, label: l.label, minScore: l.min_score, maxScore: l.max_score })),
      typeWeights,
    });

    // 4. Kaydetme.
    await deps.replaceResults(id.data, {
      participantResults: results.participantResults,
      typeScores: results.typeScores,
      periodResult: results.periodResult,
    });

    return {
      ok: true,
      data: {
        participantCount: results.overall.length,
        scoredCount: results.overall.filter((o) => o.overall.status === "scored").length,
      },
    };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: RESULT_MESSAGES.computeFailed };
  }
}

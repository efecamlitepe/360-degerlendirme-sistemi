// Evaluation type page of a period (/donemler/{periodId}/tur/<tur>, task 029,
// prototype "İlerleme anketi" screen). Pure helpers only: tabs, subtitle,
// question averages, open answers, the people table and the "… hakkında"
// cards. No database; the data comes from evaluation-type-page-data.ts.
//
// Anonymity (AGENTS.md §6): rater names are never part of the output. Scores
// come with a per-period rater key only. There is no minimum number of answers:
// an average is shown from the first answer on (PO, 22 Aralık 2026).

import { formatScore } from "@/features/results/calculate-results";

import {
  EVALUATION_TYPES,
  evaluationTypeHref,
  evaluationTypeOf,
  summarizeEvaluationTypes,
  type EvaluationTypeKey,
  type EvaluationTypeRowData,
} from "./evaluation-types";
import { inventoryAnswersHref } from "./inventory-answers";
import { periodDetailPath, periodSprintLabel } from "./period-detail";
import { isInventorySource } from "./schemas";

export const TYPE_PAGE_MESSAGES = {
  loadFailed: "Değerlendirme türü yüklenemedi. Lütfen sayfayı yenile.",
  noResponses: "Henüz yanıt yok.",
} as const;

/** Query parameter of the two-way types: `hak` (about the participants) or `den` (about the lead/mentor). */
export const TYPE_DIRECTION_PARAM = "yon";

export type TypeDirection = "hak" | "den";

/** Reads `?yon=`; anything else is the default, "Katılımcılar hakkında". */
export function parseTypeDirection(value: unknown): TypeDirection {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === "den" ? "den" : "hak";
}

export function typeDirectionHref(periodId: string, key: EvaluationTypeKey, direction: TypeDirection): string {
  const base = evaluationTypeHref(periodId, key);
  return direction === "hak" ? base : `${base}?${TYPE_DIRECTION_PARAM}=den`;
}

/** Segment labels: "Katılımcılar hakkında" | "Lead hakkında". */
export function typeDirectionLabels(key: EvaluationTypeKey): Record<TypeDirection, string> {
  return { hak: "Katılımcılar hakkında", den: `${evaluationTypeOf(key).label} hakkında` };
}

/** True for the types with a "member → …" direction (Lead, Teknik, Mentor). */
export function isTwoWayType(key: EvaluationTypeKey): boolean {
  return evaluationTypeOf(key).raterTypes.length > 1;
}

type TypeAssignment = {
  raterType: string;
  status: string;
  raterId: string | null;
  rateeId: string;
  rateeName: string;
};

type EvaluationTypeTab = EvaluationTypeRowData & { icon: (typeof EVALUATION_TYPES)[number]["icon"] };

/**
 * Tabs of the page: all six types, always, in prototype order (user decision,
 * task 031: İlerleme anketi · Öz · Akran · Lead · Teknik · Mentor; never
 * Program ekibi). A type without tasks gets 0 / 0.
 */
export function typePageTabs(assignments: readonly TypeAssignment[]): EvaluationTypeTab[] {
  const withTasks = new Map(summarizeEvaluationTypes(assignments).rows.map((row) => [row.key, row]));
  return EVALUATION_TYPES.map(
    (type) => ({
      key: type.key,
      label: type.label,
      description: type.description,
      assigned: 0,
      completed: 0,
      percent: 0,
      ...withTasks.get(type.key),
      icon: type.icon,
    }),
  );
}

/** "SPR-01 · Divizyon Günlüğü · 14 / 14 tamamlandı". */
export function typePageSubtitle(
  period: Parameters<typeof periodSprintLabel>[0],
  row: Pick<EvaluationTypeRowData, "completed" | "assigned">,
): string {
  return [periodSprintLabel(period), `${row.completed} / ${row.assigned} tamamlandı`]
    .filter(Boolean)
    .join(" · ");
}

/** "Formu gör": the period's questions; for an inventory period its answers. */
export function typeFormHref(period: { id: string; source: string }): string {
  return isInventorySource(period.source)
    ? inventoryAnswersHref(period.id)
    : `${periodDetailPath(period.id)}/sorular`;
}

/** One scored answer (deg360.get_period_scores): no rater identity, only a per-period key. */
export type TypeScoreRow = {
  participantId: string;
  raterType: string;
  raterKey: string;
  questionId: string;
  score: number;
};

export type TypeQuestion = {
  id: string;
  body: string;
  position: number;
  questionType: string;
  raterTypes: readonly string[];
};

/** Open answers of one group (deg360.get_period_comments), without any rater. */
export type TypeCommentRow = { raterType: string; texts: readonly string[] };

function average(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** "4,1"; "–" when there is no value. */
export function formatAverage(value: number | null): string {
  return value === null ? "–" : formatScore(value);
}

/** Bar width in percent on the 0–5 scale. */
export function averagePercent(value: number | null): number {
  if (value === null) return 0;
  return Math.min(100, Math.max(0, (value / 5) * 100));
}

export type QuestionAverage = { questionId: string; body: string; average: number | null };

/**
 * "Soru ortalamaları": every closed question of the relation, in form order,
 * with the mean of all its scores. Open questions are left out.
 */
export function questionAverages(
  questions: readonly TypeQuestion[],
  scores: readonly TypeScoreRow[],
  raterType: string,
): QuestionAverage[] {
  return questions
    .filter((question) => question.questionType !== "open_ended" && question.raterTypes.includes(raterType))
    .sort((a, b) => a.position - b.position)
    .map((question) => ({
      questionId: question.id,
      body: question.body,
      average: average(
        scores
          .filter((row) => row.raterType === raterType && row.questionId === question.id)
          .map((row) => row.score),
      ),
    }));
}

/** "Öneriler": the open answers of the relation, trimmed, in Turkish alphabetical order (never by person). */
export function suggestionTexts(comments: readonly TypeCommentRow[], raterType: string): string[] {
  return comments
    .filter((row) => row.raterType === raterType)
    .flatMap((row) => row.texts.map((text) => text.trim()))
    .filter((text) => text.length > 0)
    .sort((a, b) => a.localeCompare(b, "tr"));
}

export type RateeRow = {
  rateeId: string;
  name: string;
  assigned: number;
  completed: number;
  /** "Tamamlandı" / "Bekliyor" for one task, "x / y" for several (always "x / y" for peers). */
  responseLabel: string;
  /** Null when there is no score. */
  average: number | null;
};

/**
 * People table (Öz, Akran and the "Katılımcılar hakkında" side of Lead, Teknik
 * and Mentor): one row per evaluated participant.
 */
export function rateeRows(
  assignments: readonly TypeAssignment[],
  scores: readonly TypeScoreRow[],
  raterType: string,
): RateeRow[] {
  const byRatee = new Map<string, { name: string; assigned: number; completed: number }>();
  for (const row of assignments) {
    if (row.raterType !== raterType) continue;
    const entry = byRatee.get(row.rateeId) ?? { name: row.rateeName, assigned: 0, completed: 0 };
    entry.assigned += 1;
    if (row.status === "completed") entry.completed += 1;
    byRatee.set(row.rateeId, entry);
  }

  const isPeer = raterType === "teammate";
  return [...byRatee.entries()]
    .map(([rateeId, entry]): RateeRow => {
      const value = average(
        scores
          .filter((row) => row.raterType === raterType && row.participantId === rateeId)
          .map((row) => row.score),
      );
      const responseLabel =
        isPeer || entry.assigned > 1
          ? `${entry.completed} / ${entry.assigned}`
          : entry.completed === 1
            ? "Tamamlandı"
            : "Bekliyor";
      return { rateeId, ...entry, responseLabel, average: value };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "tr"));
}

export type PartnerCard = {
  partnerId: string;
  name: string;
  answered: number;
  total: number;
  /** Question averages that have answers; empty when nobody answered yet. */
  criteria: QuestionAverage[];
};

/**
 * "<Tür> hakkında": one card per lead / mentor, from the "member → …" tasks.
 * Averages per question from the first answer on (no minimum, PO, 22 Aralık 2026).
 */
export function partnerCards(
  assignments: readonly TypeAssignment[],
  scores: readonly TypeScoreRow[],
  questions: readonly TypeQuestion[],
  reverseRaterType: string,
): PartnerCard[] {
  const byPartner = new Map<string, { name: string; answered: number; total: number }>();
  for (const row of assignments) {
    if (row.raterType !== reverseRaterType) continue;
    const entry = byPartner.get(row.rateeId) ?? { name: row.rateeName, answered: 0, total: 0 };
    entry.total += 1;
    if (row.status === "completed") entry.answered += 1;
    byPartner.set(row.rateeId, entry);
  }

  return [...byPartner.entries()]
    .map(([partnerId, entry]): PartnerCard => {
      const own = scores.filter((row) => row.participantId === partnerId);
      const criteria = questionAverages(questions, own, reverseRaterType).filter(
        (question) => question.average !== null,
      );
      return { partnerId, ...entry, criteria };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "tr"));
}

/** get_period_scores row → TypeScoreRow (the RPC's rater_id is not kept). */
export function toTypeScoreRow(row: {
  participant_id: string;
  rater_type: string;
  rater_key: string;
  period_question_id: string;
  score: number | string;
}): TypeScoreRow {
  return {
    participantId: row.participant_id,
    raterType: row.rater_type,
    raterKey: row.rater_key,
    questionId: row.period_question_id,
    score: Number(row.score),
  };
}

// Mentor ve program yürütücüsünün kendi aldığı anonim geri bildirimleri yükler (US 6.2.1).
// Yalnızca saf kurallar; Supabase bağlantısı data.ts'dedir.
import type { CommentKind } from "@/lib/comment-kinds";
import type { ActionResult } from "@/lib/action-result";

import {
  competencyRowsSchema,
  feedbackCommentRowsSchema,
  feedbackPeriodRowsSchema,
  feedbackScoreRowsSchema,
  feedbackSummaryRowsSchema,
  periodMetaRowsSchema,
  periodUuidSchema,
  sprintRowsSchema,
  teamRowsSchema,
} from "./schemas";
import { parseRoundSiblings, withRound } from "@/features/period/period-round-siblings";
import { joinLabelParts } from "@/features/period/label-parts";

export const MY_FEEDBACK_MESSAGES = {
  forbidden: "Erişim yetkin yok",
  noFeedback: "Bu dönemde henüz geri bildirimin yok",
  anonymityNote: "Geri bildirimler anonimdir.",
  loadFailed: "Geri bildirimler yüklenemedi. Lütfen sayfayı yenile.",
} as const;

export type FeedbackPeriodOption = {
  id: string;
  label: string;
};

export type FeedbackCompetencyScore = {
  competencyId: string;
  name: string;
  score: number | null;
};

export type MyFeedbackPageData = {
  /** Yayımlanmış ve kişinin ratee olduğu dönemler, yeniden eskiye. */
  periods: FeedbackPeriodOption[];
  /** Seçili dönem; yayımlanmış dönem yoksa null. */
  selectedPeriod: FeedbackPeriodOption | null;
  /** Seçili dönemde en az bir geçerli geri bildirim varsa true. */
  hasFeedback: boolean;
  /** Soru ağırlıklı genel puan; puanlı cevap yoksa null. */
  overallScore: number | null;
  /** Yetkinlik bazlı puanlar; puansız yetkinlikte score null kalır. */
  competencies: FeedbackCompetencyScore[];
  /** RPC'den gelen deterministik karışık sırayı koruyan yorum listesi; tür sekmeler için (türsüz = unspecified). */
  comments: FeedbackComment[];
};

export type FeedbackComment = { text: string; kind: CommentKind; competencyName?: string | null };

export type AuthorizeResult = { ok: true } | { ok: false; message: string };

export interface LoadMyFeedbackDeps {
  /** Oturum ve rol kontrolü (requireRole); reddi kendisi kaydeder. */
  authorize(): Promise<AuthorizeResult>;
  /** Yetkisiz/yayımsız/başkasının dönemi istendiğinde merkezi ret kaydı yazar. */
  recordScopeDenied(periodId: string): Promise<void>;
  listFeedbackPeriods(): Promise<unknown>;
  listPeriodMeta(periodIds: string[]): Promise<unknown>;
  listSprints(ids: number[]): Promise<unknown>;
  listTeams(ids: number[]): Promise<unknown>;
  /**
   * Visible periods of these sprints with their round (several evaluations per sprint,
   * Efe 21 Ara). Optional: without it the labels have no round.
   */
  listRoundSiblings?(sprintIds: number[]): Promise<unknown>;
  getFeedbackSummary(periodId: string): Promise<unknown>;
  getFeedbackScores(periodId: string): Promise<unknown>;
  getFeedbackComments(periodId: string): Promise<unknown>;
  listCompetencies(ids: string[]): Promise<unknown>;
  logError?(error: unknown): void;
}

/** URL'deki donem parametresini okur; boşsa null döner. */
export function parsePeriodParam(value: string | string[] | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function buildPeriodLabel(sprintName: string | undefined, teamName: string | undefined): string {
  return joinLabelParts([sprintName, teamName]) || "Değerlendirme dönemi";
}

function parseTimestamp(value: string | null | undefined): number {
  if (!value) return Number.NEGATIVE_INFINITY;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? Number.NEGATIVE_INFINITY : ms;
}

export async function loadMyFeedback(
  periodParam: string | null,
  deps: LoadMyFeedbackDeps,
): Promise<ActionResult<MyFeedbackPageData>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return auth;

    // Geçersiz uuid dönem parametresi doğrudan kapsam reddi sayılır.
    if (periodParam !== null && !periodUuidSchema.safeParse(periodParam).success) {
      await deps.recordScopeDenied(periodParam);
      return { ok: false, message: MY_FEEDBACK_MESSAGES.forbidden };
    }

    const rawPeriods = feedbackPeriodRowsSchema.parse(await deps.listFeedbackPeriods());
    const uniquePeriodIds = [...new Set(rawPeriods.map((row) => row.period_id))];

    if (periodParam !== null && !uniquePeriodIds.includes(periodParam)) {
      await deps.recordScopeDenied(periodParam);
      return { ok: false, message: MY_FEEDBACK_MESSAGES.forbidden };
    }

    if (uniquePeriodIds.length === 0) {
      return {
        ok: true,
        data: {
          periods: [],
          selectedPeriod: null,
          hasFeedback: false,
          overallScore: null,
          competencies: [],
          comments: [],
        },
      };
    }

    const periodMeta = periodMetaRowsSchema.parse(await deps.listPeriodMeta(uniquePeriodIds));
    const metaById = new Map(periodMeta.map((row) => [row.id, row]));

    const sprintIds = [...new Set(periodMeta.map((m) => m.sprint_id).filter((id): id is number => id !== null))];
    const teamIds = [...new Set(periodMeta.map((m) => m.team_id).filter((id): id is number => id !== null))];

    const [rawSprints, rawTeams, rawSiblings] = await Promise.all([
      sprintIds.length > 0 ? deps.listSprints(sprintIds) : Promise.resolve([]),
      teamIds.length > 0 ? deps.listTeams(teamIds) : Promise.resolve([]),
      sprintIds.length > 0 && deps.listRoundSiblings ? deps.listRoundSiblings(sprintIds) : Promise.resolve([]),
    ]);
    const siblings = parseRoundSiblings(rawSiblings);

    const sprintsById = new Map(sprintRowsSchema.parse(rawSprints).map((s) => [s.id, s]));
    const teamsById = new Map(teamRowsSchema.parse(rawTeams).map((t) => [t.id, t]));

    const sortedPeriods = uniquePeriodIds
      .map((id) => {
        const meta = metaById.get(id);
        const sprint = meta?.sprint_id != null ? sprintsById.get(meta.sprint_id) : undefined;
        const team = meta?.team_id != null ? teamsById.get(meta.team_id) : undefined;
        return {
          id,
          label: withRound(buildPeriodLabel(sprint?.name, team?.name), id, siblings),
          publishedMs: parseTimestamp(meta?.published_at),
          sprintStartMs: parseTimestamp(sprint?.starts_on),
        };
      })
      .sort((a, b) => {
        if (a.publishedMs !== b.publishedMs) return b.publishedMs - a.publishedMs;
        if (a.sprintStartMs !== b.sprintStartMs) return b.sprintStartMs - a.sprintStartMs;
        return b.id.localeCompare(a.id);
      });

    const periods: FeedbackPeriodOption[] = sortedPeriods.map(({ id, label }) => ({ id, label }));
    const selectedPeriod =
      periodParam !== null
        ? (periods.find((p) => p.id === periodParam) ?? null)
        : (periods[0] ?? null);

    if (!selectedPeriod) {
      if (periodParam !== null) await deps.recordScopeDenied(periodParam);
      return { ok: false, message: MY_FEEDBACK_MESSAGES.forbidden };
    }

    const summaryRows = feedbackSummaryRowsSchema.parse(await deps.getFeedbackSummary(selectedPeriod.id));
    if (summaryRows.length === 0) {
      await deps.recordScopeDenied(selectedPeriod.id);
      return { ok: false, message: MY_FEEDBACK_MESSAGES.forbidden };
    }

    const hasFeedback = summaryRows.some((row) => row.has_feedback);
    if (!hasFeedback) {
      return {
        ok: true,
        data: {
          periods,
          selectedPeriod,
          hasFeedback: false,
          overallScore: null,
          competencies: [],
          comments: [],
        },
      };
    }

    const [rawScores, rawComments] = await Promise.all([
      deps.getFeedbackScores(selectedPeriod.id),
      deps.getFeedbackComments(selectedPeriod.id),
    ]);

    const scoreRows = feedbackScoreRowsSchema.parse(rawScores);
    const commentRows = feedbackCommentRowsSchema.parse(rawComments);

    let overallScore: number | null = null;
    const competencyScores: { competencyId: string; score: number | null }[] = [];

    for (const row of scoreRows) {
      if (row.competency_id === null) {
        overallScore = row.avg_score;
      } else {
        competencyScores.push({ competencyId: row.competency_id, score: row.avg_score });
      }
    }

    const competencyIds = [...new Set(competencyScores.map((c) => c.competencyId))];
    const competencyNamesById = new Map(
      competencyIds.length > 0
        ? competencyRowsSchema.parse(await deps.listCompetencies(competencyIds)).map((c) => [c.id, c.name])
        : [],
    );

    const competencies: FeedbackCompetencyScore[] = competencyScores
      .map((item) => ({
        competencyId: item.competencyId,
        name: competencyNamesById.get(item.competencyId) ?? "Yetkinlik",
        score: item.score,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "tr") || a.competencyId.localeCompare(b.competencyId));

    // Yorum sırası SQL'den gelen deterministik karışık sırayla korunur; yeniden sıralanmaz.
    const comments = commentRows
      .map((row) => {
        const competencyName = row.competency_name?.trim() || null;
        return {
          text: row.text_answer.trim(),
          kind: row.comment_kind,
          ...(competencyName ? { competencyName } : {}),
        };
      })
      .filter((comment) => comment.text.length > 0);

    return {
      ok: true,
      data: {
        periods,
        selectedPeriod,
        hasFeedback: true,
        overallScore,
        competencies,
        comments,
      },
    };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: MY_FEEDBACK_MESSAGES.loadFailed };
  }
}

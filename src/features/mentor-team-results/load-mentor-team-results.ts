// Mentorun sorumlu olduğu ekibin toplu sonuçlarını yükler (US 6.1.1).
// Yalnızca saf kurallar; Supabase bağlantısı data.ts'dedir.
import { toBreakdownWeights } from "@/features/results/weight-rpc-types";
import type { ActionResult } from "@/lib/action-result";

import { buildMemberRow, type MentorMemberRow } from "./member-rows";
import {
  buildMentorTeamView,
  type MentorTeamRaterType,
  type MentorTeamScoreRow,
  type MentorTeamView,
} from "./mentor-team-scores";
import {
  competencyRowsSchema,
  memberResultRowsSchema,
  memberScoreRowsSchema,
  mentorMemberRowsSchema,
  mentorTeamPeriodRowsSchema,
  mentorTeamScoreRowsSchema,
  periodUuidSchema,
  sprintRowsSchema,
  teamRowsSchema,
  userNameRowsSchema,
} from "./schemas";
import {
  parseRoundSiblings,
  withRound,
} from "@/features/period/period-round-siblings";
import { joinLabelParts } from "@/features/period/label-parts";

export const MENTOR_TEAM_RESULTS_MESSAGES = {
  forbidden: "Erişim yetkin yok",
  noPublishedPeriods: "Henüz sonucu yayımlanmış bir ekip dönemin yok.",
  loadFailed: "Ekip sonuçları yüklenemedi. Lütfen sayfayı yenile.",
} as const;

export type MentorTeamPeriodOption = {
  id: string;
  label: string;
  /** The period's team (already read for the label); lets a page keep one team's periods together. */
  teamId?: number | null;
  teamName?: string | null;
};

export type MentorTeamResultsPageData = {
  /** Mentorun dönem açılışında kayıtlı olduğu yayımlanmış ekip dönemleri, yeniden eskiye. */
  periods: MentorTeamPeriodOption[];
  /** Seçili dönem; yayımlanmış dönem yoksa null. */
  selectedPeriod: MentorTeamPeriodOption | null;
  /** Seçili dönemin toplu ekip sonuçları; dönem yoksa null. */
  view: MentorTeamView | null;
  /**
   * Seçili dönemin üye satırları (US 7.3.1 okumaları), ada göre. Okunamadıysa ya da okuma
   * bağlanmadıysa null: sayfa ekip özetiyle açılır, üye tablosu yerine not gösterilir.
   */
  members?: MentorMemberRow[] | null;
};

export type AuthorizeResult = { ok: true } | { ok: false; message: string };

export interface LoadMentorTeamResultsDeps {
  /** Oturum ve rol kontrolü (requireRole(["mentor"])); reddi kendisi kaydeder. */
  authorize(): Promise<AuthorizeResult>;
  /** Yetkisiz/yayımsız/başka ekibin dönemi istendiğinde merkezi ret kaydı yazar. */
  recordScopeDenied(periodId: string): Promise<void>;
  listMentorTeamPeriods(): Promise<unknown>;
  listSprints(ids: number[]): Promise<unknown>;
  listTeams(ids: number[]): Promise<unknown>;
  /**
   * Visible periods of these sprints with their round (several evaluations per sprint,
   * Efe 21 Ara). Optional: without it the labels have no round.
   */
  listRoundSiblings?(sprintIds: number[]): Promise<unknown>;
  getMentorTeamScores(periodId: string): Promise<unknown>;
  listCompetencies(ids: string[]): Promise<unknown>;
  /** deg360.get_mentor_members(): mentorun dönemlerindeki üyeler (kendisi hariç). */
  listMentorMembers?(): Promise<unknown>;
  /** deg360.get_mentor_member_scores(üye, dönem): genel ve tür puanları, akran gizliliği. */
  getMemberScores?(participantId: string, periodId: string): Promise<unknown>;
  /** deg360.get_mentor_member_results(üye, dönem): yetkinlik × ilişki hücreleri. */
  getMemberResults?(participantId: string, periodId: string): Promise<unknown>;
  /** ortak.users: üye adları. */
  listUsers?(ids: string[]): Promise<unknown>;
  /** deg360.get_mentor_period_weights(dönem): ağırlığı olan türler (REV23). Hata yalnız dökümü gizler. */
  getPeriodWeights?(periodId: string): Promise<unknown>;
  logError?(error: unknown): void;
}

/** Dönem ağırlıkları; okuma yoksa, hata olursa ya da satırlar bozuksa null (hata günlüğe yazılır). */
async function loadPeriodWeights(
  periodId: string,
  deps: LoadMentorTeamResultsDeps,
): Promise<{ typeId: string; weight: number }[] | null> {
  if (!deps.getPeriodWeights) return null;
  try {
    return toBreakdownWeights(await deps.getPeriodWeights(periodId));
  } catch (error) {
    deps.logError?.(error);
    return null;
  }
}

/** Seçili dönemin üye satırları; okuma yoksa ya da hata olursa null (hata günlüğe yazılır). */
async function loadMembers(
  periodId: string,
  deps: LoadMentorTeamResultsDeps,
  competencyNames: Map<string, string>,
): Promise<MentorMemberRow[] | null> {
  const { listMentorMembers, getMemberScores, getMemberResults, listUsers } =
    deps;
  if (!listMentorMembers || !getMemberScores || !getMemberResults || !listUsers)
    return null;
  try {
    const memberIds = [
      ...new Set(
        mentorMemberRowsSchema
          .parse(await listMentorMembers())
          .filter((row) => row.period_id === periodId)
          .map((row) => row.participant_id),
      ),
    ];
    if (memberIds.length === 0) return [];

    const [users, details, periodWeights] = await Promise.all([
      listUsers(memberIds).then((rows) => userNameRowsSchema.parse(rows)),
      Promise.all(
        memberIds.map(async (id) => ({
          id,
          scores: memberScoreRowsSchema.parse(
            await getMemberScores(id, periodId),
          ),
          results: memberResultRowsSchema.parse(
            await getMemberResults(id, periodId),
          ),
        })),
      ),
      loadPeriodWeights(periodId, deps),
    ]);

    const missingNames = [
      ...new Set(
        details
          .flatMap((d) => d.results.map((r) => r.competency_id))
          .filter(
            (id): id is string => id !== null && !competencyNames.has(id),
          ),
      ),
    ];
    if (missingNames.length > 0) {
      for (const c of competencyRowsSchema.parse(
        await deps.listCompetencies(missingNames),
      )) {
        competencyNames.set(c.id, c.name);
      }
    }

    const names = new Map(
      users.map((u) => [
        u.id,
        [u.name, u.surname].filter(Boolean).join(" ").trim() || "Üye",
      ]),
    );
    return details
      .map((d) =>
        buildMemberRow(
          { id: d.id, name: names.get(d.id) ?? "Üye" },
          d.scores,
          d.results,
          competencyNames,
          periodWeights,
        ),
      )
      .sort((a, b) => a.name.localeCompare(b.name, "tr"));
  } catch (error) {
    deps.logError?.(error);
    return null;
  }
}

/** URL'deki donem parametresini okur; boşsa null döner. */
export function parsePeriodParam(
  value: string | string[] | undefined,
): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function buildPeriodLabel(
  sprintName: string | undefined,
  teamName: string | undefined,
): string {
  return joinLabelParts([sprintName, teamName]) || "Değerlendirme dönemi";
}

function parseTimestamp(value: string | null | undefined): number {
  if (!value) return Number.NEGATIVE_INFINITY;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? Number.NEGATIVE_INFINITY : ms;
}

function toMentorTeamRaterType(
  value: string | null,
): MentorTeamRaterType | null | undefined {
  if (value === null) return null;
  if (value === "self" || value === "teammate" || value === "mentor")
    return value;
  return undefined;
}

export async function loadMentorTeamResults(
  periodParam: string | null,
  deps: LoadMentorTeamResultsDeps,
): Promise<ActionResult<MentorTeamResultsPageData>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return auth;

    if (
      periodParam !== null &&
      !periodUuidSchema.safeParse(periodParam).success
    ) {
      await deps.recordScopeDenied(periodParam);
      return { ok: false, message: MENTOR_TEAM_RESULTS_MESSAGES.forbidden };
    }

    const rawPeriods = mentorTeamPeriodRowsSchema.parse(
      await deps.listMentorTeamPeriods(),
    );
    const periodById = new Map<string, (typeof rawPeriods)[number]>();
    for (const row of rawPeriods) {
      if (!periodById.has(row.period_id)) periodById.set(row.period_id, row);
    }

    if (periodParam !== null && !periodById.has(periodParam)) {
      await deps.recordScopeDenied(periodParam);
      return { ok: false, message: MENTOR_TEAM_RESULTS_MESSAGES.forbidden };
    }

    const uniquePeriods = [...periodById.values()];
    if (uniquePeriods.length === 0) {
      return {
        ok: true,
        data: {
          periods: [],
          selectedPeriod: null,
          view: null,
        },
      };
    }

    const sprintIds = [
      ...new Set(
        uniquePeriods
          .map((p) => p.sprint_id)
          .filter((id): id is number => id !== null),
      ),
    ];
    const teamIds = [
      ...new Set(
        uniquePeriods
          .map((p) => p.team_id)
          .filter((id): id is number => id !== null),
      ),
    ];

    const [rawSprints, rawTeams, rawSiblings] = await Promise.all([
      sprintIds.length > 0 ? deps.listSprints(sprintIds) : Promise.resolve([]),
      teamIds.length > 0 ? deps.listTeams(teamIds) : Promise.resolve([]),
      sprintIds.length > 0 && deps.listRoundSiblings
        ? deps.listRoundSiblings(sprintIds)
        : Promise.resolve([]),
    ]);
    const siblings = parseRoundSiblings(rawSiblings);

    const sprintsById = new Map(
      sprintRowsSchema.parse(rawSprints).map((s) => [s.id, s]),
    );
    const teamsById = new Map(
      teamRowsSchema.parse(rawTeams).map((t) => [t.id, t]),
    );

    const sortedPeriods = uniquePeriods
      .map((row) => {
        const sprint =
          row.sprint_id !== null ? sprintsById.get(row.sprint_id) : undefined;
        const team =
          row.team_id !== null ? teamsById.get(row.team_id) : undefined;
        return {
          id: row.period_id,
          label: withRound(
            buildPeriodLabel(sprint?.name, team?.name),
            row.period_id,
            siblings,
          ),
          teamId: row.team_id,
          teamName: team?.name ?? null,
          publishedMs: parseTimestamp(row.published_at),
          sprintStartMs: parseTimestamp(sprint?.starts_on),
        };
      })
      .sort((a, b) => {
        if (a.publishedMs !== b.publishedMs)
          return b.publishedMs - a.publishedMs;
        if (a.sprintStartMs !== b.sprintStartMs)
          return b.sprintStartMs - a.sprintStartMs;
        return b.id.localeCompare(a.id);
      });

    const periods: MentorTeamPeriodOption[] = sortedPeriods.map(
      ({ id, label, teamId, teamName }) => ({
        id,
        label,
        teamId,
        teamName,
      }),
    );
    const selectedPeriod =
      periodParam !== null
        ? (periods.find((p) => p.id === periodParam) ?? null)
        : (periods[0] ?? null);

    if (!selectedPeriod) {
      if (periodParam !== null) await deps.recordScopeDenied(periodParam);
      return { ok: false, message: MENTOR_TEAM_RESULTS_MESSAGES.forbidden };
    }

    const parsedScores = mentorTeamScoreRowsSchema.parse(
      await deps.getMentorTeamScores(selectedPeriod.id),
    );
    const scoreRows: MentorTeamScoreRow[] = [];
    for (const row of parsedScores) {
      const raterType = toMentorTeamRaterType(row.rater_type);
      if (raterType === undefined) continue;
      scoreRows.push({
        competency_id: row.competency_id,
        rater_type: raterType,
        score: row.score,
        participant_count: row.participant_count,
      });
    }

    const competencyIds = [
      ...new Set(
        scoreRows
          .map((row) => row.competency_id)
          .filter((id): id is string => id !== null),
      ),
    ];

    const competencyNames = new Map<string, string>(
      competencyIds.length > 0
        ? competencyRowsSchema
            .parse(await deps.listCompetencies(competencyIds))
            .map((c) => [c.id, c.name])
        : [],
    );

    const view = buildMentorTeamView(scoreRows, competencyNames);
    const members = await loadMembers(selectedPeriod.id, deps, competencyNames);

    return {
      ok: true,
      data: {
        periods,
        selectedPeriod,
        view,
        members,
      },
    };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: MENTOR_TEAM_RESULTS_MESSAGES.loadFailed };
  }
}

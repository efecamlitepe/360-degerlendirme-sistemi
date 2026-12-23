// Program ekibinin ekip sonuçları ekranının verisi (US 6.3.1, T6.3.1-01).
// Yalnızca kurallar; Supabase bağlantısı data.ts'dedir.
//
// Değerlendirme dönemi sprinttir: bir sprintte her ekibin ayrı bir 360 dönemi vardır. Ekranda sprint
// seçilir, o sprintin sonucu yayımlanmış ekip dönemleri gösterilir (AC1, AC2). Bir ekibin aynı sprintte
// birden çok değerlendirmesi varsa hepsi ayrı satırdır: "Çınar · 2. değerlendirme" (Efe, 21 Ara; önceki
// "yalnız en son yayımlanan" kuralının yerine). Program Geneli'nin ekip sayısı ekip başına son dönemi sayar.
//
// Kapsam (Efe, 22 Ara): DÖNEM (iterasyon) → SPRINT (ortak.sprints.id) → EKİP (squad, isteğe bağlı; yoksa
// "Tüm ekipler"). Ekip seçiliyse ekip satırları, Program geneli, yetkinlikler, ısı haritası, Sprint
// karşılaştırması ve önceki sprint farkı yalnız o ekibin dönemlerinden hesaplanır.
import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { countRounds, periodRound, periodRoundLabel, roundGroupKey } from "@/features/period/period-round-label";

import { buildOverviewData, MAX_SPARK_PERIODS, type ResultsOverviewData } from "./overview-rows";
import { buildProgramOverview, type ProgramOverview } from "./program-overview";
import {
  summarizeTeamParticipation,
  summarizeTeamParticipationRpc,
  type TeamParticipation,
} from "./team-participation";
import { buildTeamOverviewRows } from "./team-overview-rows";
import { buildTeamScores, type TeamScore } from "./team-scores";
import { buildSprintTrend, buildTeamCompetencyAverages, previousSprintDelta, type TeamCompetencyAverage, buildSprintComparison, type SprintComparisonRow } from "./team-results-extras";

export const TEAM_RESULTS_MESSAGES = {
  loadFailed: "Ekip sonuçları yüklenemedi. Lütfen sayfayı yenile.",
  noPublished: "Henüz sonucu yayımlanmış bir ekip dönemi yok.",
} as const;

/** Sprintin içindeki ekip seçimi ("Tüm ekipler" = null). */
export type TeamOption = { id: number; name: string };

/** Sayfa kapsamının sprint dışındaki kısmı: ?iterasyon= ve ?ekip=. */
export type TeamResultsFilters = { iterationId?: number | null; teamId?: number | null };

export type SprintOption = { id: number; name: string; /** Başlangıç tarihi, ör. "14 Ara" (prototip sprint anahtarı alt satırı). */ dateLabel?: string };

const SPRINT_DATE_FORMAT = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" });

function sprintDateLabel(startsOn: string): string | undefined {
  const date = new Date(`${startsOn}T00:00:00Z`);
  return startsOn && !Number.isNaN(date.getTime()) ? SPRINT_DATE_FORMAT.format(date) : undefined;
}

export type TeamResultsPageData = {
  /** Sonucu yayımlanmış ekip dönemi olan sprintler, yeniden eskiye. */
  sprints: SprintOption[];
  /** Seçili sprint; yayımlanmış sonuç yoksa null. */
  selectedSprint: SprintOption | null;
  teams: TeamScore[];
  /** Program Geneli bölümü (T6.3.1-02); seçili sprint yoksa null. */
  programOverview: ProgramOverview | null;
  /** Program geneli kartındaki "önceki sprinte göre" farkı (sprintScore ile); isteğe bağlı. */
  previousSprintDelta?: number | null;
  /** "Sprint karşılaştırması": seçili sprintin iterasyonundaki sprintler, eskiden yeniye. */
  sprintComparison?: { rows: SprintComparisonRow[]; programAverage: number | null };
  /** Seçili sprintin iterasyonu (program seviye listesi için); bilinmiyorsa null. */
  iterationId?: number | null;
  /** Seçili sprintte sonucu yayımlanmış ekipler (ekip seçicisi); ekip filtresinden bağımsız. */
  teamOptions?: TeamOption[];
  /** Seçili ekip; yoksa ya da sprintte değilse null ("Tüm ekipler"). */
  selectedTeamId?: number | null;
  teamCompetencyAverages?: TeamCompetencyAverage[];
  /** Ekip dönemi kimliğine göre "N değerlendiren · %X katılım"; görevi olmayan dönem yer almaz. */
  participationByPeriod?: Record<string, TeamParticipation>;
  /** Sonuçlar özeti (085): dönemin sprintleri, önceki dönemler ve katılım; dönemde puanlı sprint yoksa null. */
  overview?: ResultsOverviewData | null;
};

export type AuthorizeResult = { ok: true } | { ok: false; message: string };

export interface LoadTeamResultsDeps {
  /** Oturum ve izin kontrolü; reddi kendisi kaydeder (lib/auth requirePermission). */
  authorize(): Promise<AuthorizeResult>;
  /** Sonucu yayımlanmış, sprinti ve ekibi olan dönemler. */
  listPublishedPeriods(): Promise<unknown>;
  listSprints(ids: number[]): Promise<unknown>;
  /** Bir iterasyonun bütün sprintleri (id, name, starts_on, ends_on); Sprint karşılaştırması satırları. */
  listIterationSprints?(iterationId: number): Promise<unknown>;
  listTeams(ids: number[]): Promise<unknown>;
  listPeriodResults(periodIds: string[]): Promise<unknown>;
  listParticipantResults(periodIds: string[]): Promise<unknown>;
  listCompetencies(ids: string[]): Promise<unknown>;
  /** Program Geneli: sprintin bütün ekip dönemleri, yayımlanmamışlar dahil (ekip sayısı için). */
  // Ekip seçiliyse load katmanı team_id ile süzer.
  listSprintPeriods(sprintId: number): Promise<unknown>;
  /** Program Geneli: dönemlerin geçerli puan toplamı ve sayısı (period_results). */
  listPeriodTotals(periodIds: string[]): Promise<unknown>;
  /** Program Geneli: birleşik yetkinlik satırları (rater_type ve rater_id boş). */
  listProgramParticipantResults(periodIds: string[]): Promise<unknown>;
  /** Ekip detayı katılım satırı: seçili sprint dönemlerinin görevleri (period_id, rater_id, status, removed_at). */
  listPeriodAssignments?(periodIds: string[]): Promise<unknown>;
  /** Direktör ve program ekibi için toplu ekip katılım oranları: deg360.get_team_participation(). */
  listTeamParticipation?(): Promise<unknown>;
  /** Sonuçlar özeti: dönem (iterasyon) adları, ortak.iterations (id, name). */
  listIterations?(ids: number[]): Promise<unknown>;
  /** Sonuçlar özeti: dönemlerin (period_id, participant_id) satırları; farklı kişi sayısı için. */
  listPeriodParticipants?(periodIds: string[]): Promise<unknown>;
  /** Ekip kartlarının değerlendirilen kişileri: deg360.period_participants (period_id, participant_id), removed_at boş. */
  listPeriodMembers?(periodIds: string[]): Promise<unknown>;
  /** Önceki dönemlerde kişi genel puanları: deg360.participant_type_scores (period_id, participant_id, score), tür boş. */
  listParticipantOverallScores?(periodIds: string[]): Promise<unknown>;
  logError?(error: unknown): void;
}

const assignmentRowsSchema = z.array(
  z.object({ period_id: z.string(), rater_id: z.string(), status: z.string(), removed_at: z.string().nullable() }),
);

const teamParticipationRowsSchema = z.array(
  z.object({
    period_id: z.string(),
    team_id: z.coerce.number().nullable().optional(),
    assigned_count: z.coerce.number(),
    completed_count: z.coerce.number(),
    participation_rate: z.coerce.number().nullable().optional(),
  }),
);

const periodRowsSchema = z.array(
  z.object({
    id: z.string(),
    source: z.string(),
    sprint_id: z.number().nullable(),
    team_id: z.number().nullable(),
    result_status: z.string(),
    published_at: z.string().nullable(),
    // deg360.periods.round (divizyon-veri 20261221170000); tiplerde henüz yok, yoksa 1.
    round: z.number().nullable().optional(),
  }),
);

/** Envanter dönemleri sprint değerlendirmesi değildir; ekip sonuçlarına girmez. */
const NON_SPRINT_SOURCES: ReadonlySet<string> = new Set(["baseline_inventory", "end_inventory"]);

/**
 * Ekip detayında seçili satır: ?ekip=<teamId>&sira=<n>. Sıra yoksa ya da eşleşmezse ekibin ilk satırı,
 * ekip de yoksa listenin ilki. Ekibin tek değerlendirmesi varsa sıra gerekmez.
 */
export function findSelectedTeam<T extends { teamId: number; round?: number }>(
  teams: readonly T[],
  teamParam: number | null,
  roundParam: number | null,
): T | undefined {
  const ofTeam = teams.filter((team) => team.teamId === teamParam);
  return ofTeam.find((team) => (team.round ?? 1) === roundParam) ?? ofTeam[0] ?? teams[0];
}

const sprintRowsSchema = z.array(
  z.object({
    id: z.number(),
    name: z.string(),
    starts_on: z.string().nullable().optional(),
    ends_on: z.string().nullable().optional(),
    iteration_id: z.number().nullable().optional(),
  }),
);

const teamRowsSchema = z.array(z.object({ id: z.number(), name: z.string() }));

const periodResultRowsSchema = z.array(
  z.object({ period_id: z.string(), average_score: z.coerce.number().nullable() }),
);

const participantResultRowsSchema = z.array(
  z.object({
    period_id: z.string(),
    participant_id: z.string(),
    competency_id: z.string().nullable(),
    rater_type: z.string().nullable(),
    rater_id: z.string().nullable(),
    avg_score: z.coerce.number().nullable(),
    rater_count: z.number(),
  }),
);

const iterationRowsSchema = z.array(z.object({ id: z.number(), name: z.string() }));

const periodParticipantRowsSchema = z.array(z.object({ period_id: z.string(), participant_id: z.string() }));

const overallScoreRowsSchema = z.array(
  z.object({ period_id: z.string(), participant_id: z.string(), score: z.coerce.number().nullable() }),
);

const competencyRowsSchema = z.array(z.object({ id: z.string(), name: z.string() }));

const sprintPeriodRowsSchema = z.array(
  z.object({
    id: z.string(),
    source: z.string(),
    team_id: z.number().nullable(),
    result_status: z.string(),
    published_at: z.string().nullable(),
  }),
);

const periodTotalRowsSchema = z.array(
  z.object({ period_id: z.string(), total_score: z.coerce.number().nullable(), scored_count: z.number() }),
);

/** URL'deki sprint değeri: pozitif tam sayı değilse yok sayılır. */
export function parseSprintParam(value: string | string[] | undefined): number | null {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function loadTeamResults(
  sprintParam: number | null,
  deps: LoadTeamResultsDeps,
  filters: TeamResultsFilters = {},
): Promise<ActionResult<TeamResultsPageData>> {
  const iterationParam = filters.iterationId ?? null;
  const teamParam = filters.teamId ?? null;
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return auth;

    // Sorgu da süzüyor; yine de yalnızca yayımlanmış, sprinti ve ekibi olan sprint dönemleri alınır (AC1).
    // Aynı ekibin aynı sprintteki her değerlendirmesi ayrı kalır (Efe, 21 Ara).
    const periods = periodRowsSchema
      .parse(await deps.listPublishedPeriods())
      .filter((p) => p.result_status === "published" && !NON_SPRINT_SOURCES.has(p.source))
      .flatMap((p) => (p.sprint_id !== null && p.team_id !== null ? [{ ...p, sprintId: p.sprint_id, teamId: p.team_id }] : []));

    if (periods.length === 0) {
      return { ok: true, data: { sprints: [], selectedSprint: null, teams: [], programOverview: null } };
    }

    const allSprintIds = [...new Set(periods.map((p) => p.sprintId))];
    const sprintRows = sprintRowsSchema.parse(await deps.listSprints(allSprintIds));
    const sprintById = new Map(sprintRows.map((s) => [s.id, s]));
    // Dönem seçiliyse yalnız o iterasyonun sprintleri listelenir.
    const sprintIds =
      iterationParam === null
        ? allSprintIds
        : allSprintIds.filter((id) => sprintById.get(id)?.iteration_id === iterationParam);
    if (sprintIds.length === 0) {
      return {
        ok: true,
        data: { sprints: [], selectedSprint: null, teams: [], programOverview: null, iterationId: iterationParam },
      };
    }

    // Sprintler yeniden eskiye; başlangıç tarihi yoksa kimliğe göre.
    const sprints: SprintOption[] = sprintIds
      .map((id) => ({ id, name: sprintById.get(id)?.name ?? `Sprint ${id}`, startsOn: sprintById.get(id)?.starts_on ?? "" }))
      .toSorted((a, b) => b.startsOn.localeCompare(a.startsOn) || b.id - a.id)
      .map(({ id, name, startsOn }) => {
        const dateLabel = sprintDateLabel(startsOn);
        return dateLabel ? { id, name, dateLabel } : { id, name };
      });

    const selectedSprint = sprints.find((s) => s.id === sprintParam) ?? sprints[0];
    // Ekip yalnız adresteki sprint gerçekten seçildiyse geçerlidir: sprint dönemde yoksa (eski bağlantı) sayfa dönemin
    // en son sprintine düşer ve ekip seçici görünmez; ekip filtresi de gizlice uygulanmamalı.
    const teamFilter = sprintParam !== null && selectedSprint.id === sprintParam ? teamParam : null;
    const sprintPeriodsAllTeams = periods.filter((p) => p.sprintId === selectedSprint.id);
    const iterationId = sprintById.get(selectedSprint.id)?.iteration_id ?? null;
    // Ekip adları: seçili sprintin ekipleri ve özetin ekip kartları (gösterilen dönemin bütün sprintleri) tek okumada.
    const iterationTeamIds =
      iterationId === null ? [] : periods.filter((p) => sprintById.get(p.sprintId)?.iteration_id === iterationId).map((p) => p.teamId);
    const rawTeams = await deps.listTeams([...new Set([...sprintPeriodsAllTeams.map((p) => p.teamId), ...iterationTeamIds])]);
    const teamNameById = new Map(teamRowsSchema.parse(rawTeams).map((t) => [t.id, t.name]));
    const teamOptions: TeamOption[] = [...new Set(sprintPeriodsAllTeams.map((p) => p.teamId))]
      .map((id) => ({ id, name: teamNameById.get(id) ?? `Ekip ${id}` }))
      .toSorted((a, b) => a.name.localeCompare(b.name, "tr"));
    const selectedTeamId = teamOptions.some((t) => t.id === teamFilter) ? teamFilter : null;
    const inTeam = <T extends { teamId: number }>(p: T) => selectedTeamId === null || p.teamId === selectedTeamId;
    const selectedPeriods = sprintPeriodsAllTeams.filter(inTeam);
    const periodIds = selectedPeriods.map((p) => p.id);

    const [rawPeriodResults, rawParticipantResults] = await Promise.all([
      deps.listPeriodResults(periodIds),
      deps.listParticipantResults(periodIds),
    ]);

    const periodResults = periodResultRowsSchema.parse(rawPeriodResults);
    const participantResults = participantResultRowsSchema.parse(rawParticipantResults);

    const competencyIds = [
      ...new Set(participantResults.flatMap((r) => (r.competency_id === null ? [] : [r.competency_id]))),
    ];
    const competencies =
      competencyIds.length === 0 ? [] : competencyRowsSchema.parse(await deps.listCompetencies(competencyIds));

    const roundCounts = countRounds(selectedPeriods);
    const roundByPeriod = new Map(selectedPeriods.map((p) => [p.id, periodRound(p)]));
    const scores = buildTeamScores({
      teams: selectedPeriods.map((p) => ({
        periodId: p.id,
        teamId: p.teamId,
        teamName: periodRoundLabel(
          teamNameById.get(p.teamId) ?? `Ekip ${p.teamId}`,
          periodRound(p),
          roundCounts.get(roundGroupKey(p)) ?? 1,
        ),
      })),
      periodAverages: periodResults.map((r) => ({ periodId: r.period_id, averageScore: r.average_score })),
      participantResults: participantResults.map((r) => ({
        periodId: r.period_id,
        participantId: r.participant_id,
        competencyId: r.competency_id,
        relation: r.rater_type,
        raterId: r.rater_id,
        score: r.avg_score,
        raterCount: r.rater_count,
      })),
      competencies,
    });
    const teams = scores.map((team) => ({ ...team, round: roundByPeriod.get(team.periodId) ?? 1 }));

    const { overview: programOverview, competencyAverages } = await loadProgramOverview(
      selectedSprint.id,
      selectedTeamId,
      deps,
    );

    // Prototip ekleri (2. tur): sprint trendi ve önceki sprint farkı, sprint karşılaştırması, ekip × yetkinlik.
    // Ekip seçiliyse sprintler arası karşılaştırma ve önceki sprint farkı da yalnız o ekibin dönemlerinden.
    const scopedPeriods = periods.filter(inTeam);
    const [rawAllTotals, rawIterationSprints, rawAssignments, rawParticipationRpc] = await Promise.all([
      deps.listPeriodTotals(scopedPeriods.map((p) => p.id)),
      iterationId !== null && deps.listIterationSprints ? deps.listIterationSprints(iterationId) : undefined,
      deps.listPeriodAssignments ? deps.listPeriodAssignments(periodIds) : undefined,
      deps.listTeamParticipation ? deps.listTeamParticipation() : undefined,
    ]);
    let participationByPeriod: Record<string, TeamParticipation> | undefined;
    if (rawAssignments !== undefined || rawParticipationRpc !== undefined) {
      const selectedPeriodIds = new Set(periodIds);
      const merged = new Map<string, TeamParticipation>();
      if (rawParticipationRpc !== undefined) {
        const rpcRows = teamParticipationRowsSchema
          .parse(rawParticipationRpc ?? [])
          .filter((row) => selectedPeriodIds.has(row.period_id))
          .map((row) => ({
            periodId: row.period_id,
            assignedCount: row.assigned_count,
            completedCount: row.completed_count,
            participationRate: row.participation_rate ?? null,
          }));
        for (const [periodId, value] of summarizeTeamParticipationRpc(rpcRows)) {
          merged.set(periodId, value);
        }
      }
      if (rawAssignments !== undefined) {
        const fromAssignments = summarizeTeamParticipation(
          assignmentRowsSchema
            .parse(rawAssignments ?? [])
            .map((r) => ({ periodId: r.period_id, raterId: r.rater_id, status: r.status, removedAt: r.removed_at })),
        );
        for (const [periodId, value] of fromAssignments) {
          merged.set(periodId, value);
        }
      }
      participationByPeriod = Object.fromEntries(merged);
    }
    const totals = periodTotalRowsSchema
      .parse(rawAllTotals ?? [])
      .map((r) => ({ periodId: r.period_id, totalScore: r.total_score, scoredCount: r.scored_count }));
    const sprintPeriods = scopedPeriods.map((p) => ({ id: p.id, sprintId: p.sprintId }));
    // Yalnız "önceki sprinte göre" farkı için (Sprint trendi kartı kalktı, Efe 21 Ara).
    const sprintTrend = buildSprintTrend({ sprintsOldestFirst: sprints.toReversed(), periods: sprintPeriods, totals });
    // Satırlar: iterasyonun bütün sprintleri (puanı olmayan "—"); iterasyon okunamazsa yayımlanmış sprintler.
    const iterationSprints =
      rawIterationSprints === undefined
        ? sprints.toReversed()
        : sprintRowsSchema
            .parse(rawIterationSprints ?? [])
            .toSorted((a, b) => (a.starts_on ?? "").localeCompare(b.starts_on ?? "") || a.id - b.id)
            .map((s) => ({ id: s.id, name: s.name, endsLabel: sprintDateLabel(s.ends_on ?? "") }));
    const sprintComparison = buildSprintComparison({
      sprintsOldestFirst: iterationSprints,
      periods: sprintPeriods,
      totals,
      participation:
        rawParticipationRpc === undefined
          ? undefined
          : teamParticipationRowsSchema.parse(rawParticipationRpc ?? []).map((row) => ({
              periodId: row.period_id,
              assignedCount: row.assigned_count,
              completedCount: row.completed_count,
            })),
    });

    // Sonuçlar özeti (085): dönemin sprint kartları, genel ortalama, önceki dönemler ve katılım. ?sprint= açıkça
    // verilmediyse "Tüm sprintler"; aşağıdaki bölümler yine dönemin en son sprintini gösterir.
    let overview: ResultsOverviewData | null = null;
    if (iterationId !== null) {
      const overviewSprints = sprintRows.map((s) => ({
        id: s.id,
        name: s.name,
        iterationId: s.iteration_id ?? null,
        startsOn: s.starts_on ?? "",
      }));
      const iterationIds = [...new Set(overviewSprints.flatMap((s) => (s.iterationId === null ? [] : [s.iterationId])))];
      const currentPeriodIds = scopedPeriods
        .filter((p) => sprintById.get(p.sprintId)?.iteration_id === iterationId)
        .map((p) => p.id);
      const [rawIterations, rawParticipants] = await Promise.all([
        deps.listIterations ? deps.listIterations(iterationIds) : undefined,
        deps.listPeriodParticipants && currentPeriodIds.length > 0
          ? deps.listPeriodParticipants(currentPeriodIds)
          : undefined,
      ]);
      const overviewInput: Parameters<typeof buildOverviewData>[0] = {
        iterationId,
        iterationNames: new Map(iterationRowsSchema.parse(rawIterations ?? []).map((row) => [row.id, row.name])),
        sprints: overviewSprints,
        periods: sprintPeriods,
        totals,
        forms:
          rawParticipationRpc === undefined
            ? undefined
            : teamParticipationRowsSchema.parse(rawParticipationRpc ?? []).map((row) => ({
                periodId: row.period_id,
                assignedCount: row.assigned_count,
                completedCount: row.completed_count,
              })),
        participants:
          rawParticipants === undefined
            ? undefined
            : periodParticipantRowsSchema
                .parse(rawParticipants ?? [])
                .map((row) => ({ periodId: row.period_id, participantId: row.participant_id })),
      };
      overview = buildOverviewData(overviewInput);
      if (overview !== null) {
        // Ekip kartları (sprint + ekip): önceki dönem tabanı için kişiler ve kişi puanları, yetkinlik değişimi için
        // gösterilen ve önceki dönemin birleşik yetkinlik puanları.
        const extras = await loadTeamOverviewExtras(overview, { periods, currentPeriodIds, sprintById }, deps);
        const competencyInput = extras.competencies;
        if (competencyInput !== null) overview = buildOverviewData({ ...overviewInput, ...competencyInput }) ?? overview;
        overview = {
          ...overview,
          teamRows: buildTeamOverviewRows({
            iterationId,
            periods: overview.periods,
            sprints: overviewSprints,
            teamNames: teamNameById,
            allPeriods: periods.map((p) => ({ id: p.id, sprintId: p.sprintId, teamId: p.teamId })),
            teamId: selectedTeamId,
            totals,
            forms: overviewInput.forms,
            participants: overviewInput.participants,
            members: extras.members,
            memberScores: extras.memberScores,
            ...(competencyInput ?? {}),
          }),
        };
      }
    }

    return {
      ok: true,
      data: {
        sprints,
        selectedSprint,
        teams,
        programOverview,
        previousSprintDelta: previousSprintDelta(sprintTrend, selectedSprint.id),
        sprintComparison,
        iterationId,
        teamOptions,
        selectedTeamId,
        teamCompetencyAverages: competencyAverages,
        ...(participationByPeriod ? { participationByPeriod } : {}),
        overview,
      },
    };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: TEAM_RESULTS_MESSAGES.loadFailed };
  }
}

type OverviewPeriodRef = { id: string; sprintId: number; teamId: number };

/**
 * Sonuçlar özetinin ekip kartları için ek okumalar (team-overview-rows.ts):
 * - members: kartların değerlendirilen kişileri (deg360.period_participants, removed_at boş), gösterilen dönemin
 *   kapsamdaki dönemlerinden;
 * - memberScores: mini grafikteki önceki dönemlerin (en fazla MAX_SPARK_PERIODS − 1) bütün yayımlanmış sprint
 *   dönemlerinde kişi genel puanları (participant_type_scores, evaluation_type boş);
 * - competencies: gösterilen dönemin kapsamdaki ve bir önceki dönemin BÜTÜN yayımlanmış sprint dönemlerinin birleşik
 *   yetkinlik satırları (participant_results; rater_type ve rater_id boş) ve yetkinlik adları.
 * Önceki dönem yoksa hiçbiri okunmaz (taban gerekmez). Kişi ve kişi puanı okuması hata verirse sayfa hata gösterir
 * (yanlışlıkla "Yeni ekip" yazılmasın); yetkinlik okuması hata verirse kaydedilir, tablo gösterilmez.
 */
async function loadTeamOverviewExtras(
  overview: ResultsOverviewData,
  scope: {
    /** Bütün yayımlanmış sprint dönemleri (ekip filtresinden bağımsız). */
    periods: readonly OverviewPeriodRef[];
    /** Gösterilen dönemin kapsamdaki dönemleri. */
    currentPeriodIds: readonly string[];
    sprintById: ReadonlyMap<number, { iteration_id?: number | null }>;
  },
  deps: LoadTeamResultsDeps,
): Promise<{
  members?: { periodId: string; participantId: string }[];
  memberScores?: { periodId: string; participantId: string; score: number | null }[];
  competencies: {
    competencyScores: { periodId: string; participantId: string; competencyId: string; score: number | null }[];
    competencies: { id: string; name: string }[];
  } | null;
}> {
  const previousIterations = overview.periods.slice(0, -1).slice(-(MAX_SPARK_PERIODS - 1)).map((p) => p.iterationId);
  const previous = previousIterations.at(-1);
  if (previous === undefined || scope.currentPeriodIds.length === 0) return { competencies: null };
  const iterationOf = (p: OverviewPeriodRef) => scope.sprintById.get(p.sprintId)?.iteration_id ?? Number.NaN;
  const previousSet = new Set(previousIterations);
  const previousPeriodIds = scope.periods.filter((p) => previousSet.has(iterationOf(p))).map((p) => p.id);

  const [rawMembers, rawScores] = await Promise.all([
    deps.listPeriodMembers ? deps.listPeriodMembers([...scope.currentPeriodIds]) : undefined,
    deps.listParticipantOverallScores && previousPeriodIds.length > 0
      ? deps.listParticipantOverallScores(previousPeriodIds)
      : undefined,
  ]);
  const members =
    rawMembers === undefined
      ? undefined
      : periodParticipantRowsSchema
          .parse(rawMembers ?? [])
          .map((row) => ({ periodId: row.period_id, participantId: row.participant_id }));
  const memberScores =
    rawScores === undefined
      ? undefined
      : overallScoreRowsSchema
          .parse(rawScores ?? [])
          .map((row) => ({ periodId: row.period_id, participantId: row.participant_id, score: row.score }));

  // Yetkinlik: gösterilen dönemin kapsamdaki dönemleri ve bir önceki dönemin bütün dönemleri (b kuralı başka ekipte
  // olan üyelere de bakar). Sıra dönem listesinin sırasıdır.
  const current = new Set(scope.currentPeriodIds);
  const competencyPeriodIds = scope.periods
    .filter((p) => current.has(p.id) || iterationOf(p) === previous)
    .map((p) => p.id);
  let competencies = null;
  try {
    const results = participantResultRowsSchema
      .parse(await deps.listProgramParticipantResults(competencyPeriodIds))
      .flatMap((r) =>
        r.rater_type === null && r.rater_id === null && r.competency_id !== null
          ? [{ periodId: r.period_id, participantId: r.participant_id, competencyId: r.competency_id, score: r.avg_score }]
          : [],
      );
    const ids = [...new Set(results.map((r) => r.competencyId))];
    const names = ids.length === 0 ? [] : competencyRowsSchema.parse(await deps.listCompetencies(ids));
    competencies = { competencyScores: results, competencies: names };
  } catch (error) {
    deps.logError?.(error);
  }
  return { members, memberScores, competencies };
}

/** Program Geneli (T6.3.1-02): sprintin bütün ekip dönemleri okunur, hesap program-overview.ts'de. */
async function loadProgramOverview(
  sprintId: number,
  teamId: number | null,
  deps: LoadTeamResultsDeps,
): Promise<{ overview: ProgramOverview; competencyAverages: TeamCompetencyAverage[] }> {
  const periods = sprintPeriodRowsSchema
    .parse(await deps.listSprintPeriods(sprintId))
    .filter((p) => !NON_SPRINT_SOURCES.has(p.source) && (teamId === null || p.team_id === teamId))
    .flatMap((p) =>
      p.team_id === null
        ? []
        : [
            {
              periodId: p.id,
              teamId: p.team_id,
              published: p.result_status === "published",
              publishedAt: p.published_at,
            },
          ],
    );
  const publishedIds = periods.flatMap((p) => (p.published ? [p.periodId] : []));

  const [rawTotals, rawResults] =
    publishedIds.length === 0
      ? [[], []]
      : await Promise.all([deps.listPeriodTotals(publishedIds), deps.listProgramParticipantResults(publishedIds)]);
  const periodTotals = periodTotalRowsSchema.parse(rawTotals);
  const results = participantResultRowsSchema.parse(rawResults);

  const competencyIds = [
    ...new Set(results.flatMap((r) => (r.rater_type === null && r.competency_id !== null ? [r.competency_id] : []))),
  ];
  const competencies =
    competencyIds.length === 0 ? [] : competencyRowsSchema.parse(await deps.listCompetencies(competencyIds));

  const competencyAverages = buildTeamCompetencyAverages(
    results
      .filter((r) => r.rater_type === null && r.rater_id === null)
      .map((r) => ({ periodId: r.period_id, competencyId: r.competency_id, score: r.avg_score })),
  );

  const overview = buildProgramOverview({
    periods,
    periodTotals: periodTotals.map((r) => ({
      periodId: r.period_id,
      totalScore: r.total_score,
      scoredCount: r.scored_count,
    })),
    participantResults: results
      .filter((r) => r.rater_type === null && r.rater_id === null)
      .map((r) => ({
        periodId: r.period_id,
        participantId: r.participant_id,
        competencyId: r.competency_id,
        relation: r.rater_type,
        score: r.avg_score,
      })),
    competencies,
  });
  return { overview, competencyAverages };
}

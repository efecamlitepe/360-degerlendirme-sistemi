// "Sprintin kişileri" verisi (Sonuçlar → program ekibi). Normal sunucu client'ı, RLS geçerli; admin client yok.
// GİZLİLİK: kişi listesi ve bireysel yanıtlar yalnız program ekibi rolüne açılır (requireRole, ret audit_log'a
// yazılır). Kişi hakkında verilen yanıtlar yalnız deg360.get_ratee_responses ile okunur: fonksiyon program ekibini
// ayrıca kontrol eder, değerlendiren kimliğini döndürmez, akran eşiğini uygular ve her okumayı audit_log'a yazar.
import "server-only";

import { connection } from "next/server";

import { check, lazyClient, logTo } from "@/features/results/supabase-deps";
import type { ActionResult } from "@/lib/action-result";
import { requireRole } from "@/lib/auth/guard";
import { namedRowsSchema, sectionProgressRowsSchema } from "@/features/mentor-inventory-progress/schemas";
import { listIterationLevelsForCard, untyped } from "@/features/program-levels/iteration-levels-data";
import type { IterationLevel } from "@/features/program-levels/iteration-levels-rules";

import {
  buildSprintPeople,
  fullName,
  type SprintPeriodRef,
  type SprintPerson,
  type UserRow,
} from "./build-sprint-people";
import { groupReceivedAnswers, rateeResponseRowsSchema, type ReceivedPeriod } from "./person-answers";
import { inventoryPeriodIds } from "@/features/inventory-results/inventory-pairs";
import { inventoryPeriodMap } from "@/features/inventory-results/load-inventory-results";

import { buildPersonInventory, type PersonInventory } from "./person-inventory";
import { pickEvaluation, type PersonTab } from "./person-view-state";
import { buildPeriodScores, type CompetencyResultRow, type PersonPeriodScores } from "./person-scores";

const LOAD_ERROR = "Kişi bilgileri yüklenemedi. Lütfen tekrar dene.";
const log = logTo("sprint-people");

async function authorizeProgramTeam(supabase: ReturnType<typeof lazyClient>) {
  return requireRole(["program_ekibi"], {
    supabase: await supabase(),
    audit: { resource: "sprint_people" },
  });
}

/** Seçili sprintin (yayımlanmış dönemlerinin) katılımcıları. */
export async function getSprintPeople(periods: readonly SprintPeriodRef[]): Promise<ActionResult<SprintPerson[]>> {
  await connection();
  const supabase = lazyClient();
  const auth = await authorizeProgramTeam(supabase);
  if (!auth.ok) return { ok: false, message: auth.message };
  if (periods.length === 0) return { ok: true, data: [] };

  try {
    const db = (await supabase()).schema("deg360");
    const periodIds = periods.map((p) => p.periodId);
    const [participants, typeScores, periodIterations] = await Promise.all([
      db.from("period_participants").select("period_id, participant_id, removed_at").in("period_id", periodIds),
      db
        .from("participant_type_scores")
        .select("period_id, participant_id, evaluation_type, score")
        .in("period_id", periodIds)
        .is("evaluation_type", null),
      db.from("periods").select("iteration_id").in("id", periodIds),
    ]);
    const participantRows = check(participants) ?? [];
    const userIds = [...new Set(participantRows.map((r) => r.participant_id))];
    const iterationId = (check(periodIterations) ?? []).find((p) => p.iteration_id !== null)?.iteration_id ?? null;
    const [users, levels] = await Promise.all([
      userIds.length
        ? (await supabase()).schema("ortak").from("users").select("id, name, surname").in("id", userIds)
        : Promise.resolve({ data: [] as UserRow[], error: null }),
      iterationId !== null ? listIterationLevelsForCard(iterationId, "person") : Promise.resolve(null),
    ]);

    return {
      ok: true,
      data: buildSprintPeople({
        periods,
        participants: participantRows,
        users: check(users) ?? [],
        typeScores: check(typeScores) ?? [],
        levels: levels === null ? null : levels.map(({ label, minScore, maxScore }) => ({ label, minScore, maxScore })),
      }),
    };
  } catch (error) {
    log(error);
    return { ok: false, message: LOAD_ERROR };
  }
}

export type PersonPeriod = {
  periodId: string;
  title: string;
  teamName: string;
  round: number;
  /** Kayıtlı puanlar (person-scores.ts): genel, tür ve yetkinlik. */
  scores: PersonPeriodScores;
};

export type PersonDetail = {
  participantId: string;
  name: string;
  sprintName: string;
  periods: PersonPeriod[];
  /** Programın seviye listesi (iteration_levels); okunamazsa ya da iterasyon yoksa null. */
  levels: IterationLevel[] | null;
  /** Açık sekme ve seçili değerlendirme (URL'den; varsayılan en son yayımlanan). */
  tab: PersonTab;
  selectedPeriodId: string | null;
  /** Envanter: yalnız Envanter sekmesinde okunur (undefined: okunmadı); okunamazsa null. */
  inventory?: PersonInventory | null;
  /**
   * Seçili değerlendirmede kişi hakkında verilen yanıtlar: yalnız "Sorular ve cevaplar" sekmesinde okunur
   * (gereksiz okuma ve audit kaydı yok; undefined: okunmadı); okunamazsa null.
   */
  answers?: ReceivedPeriod | null;
  /** Yetkinlik adları (id → ad): Puanlar tablosu ve yanıt filtresi için. */
  competencyNames: Record<string, string>;
};

/** Bir kişinin sprintteki puanları, envanteri ve hakkında verilen yanıtlar. Kişi sprintte yoksa notFound. */
export async function getPersonDetail(
  participantId: string,
  sprintId: number,
  view: { tab: PersonTab; evaluation?: string | string[] } = { tab: "puanlar" },
): Promise<ActionResult<PersonDetail> | { ok: false; notFound: true }> {
  await connection();
  const supabase = lazyClient();
  const auth = await authorizeProgramTeam(supabase);
  if (!auth.ok) return { ok: false, message: auth.message };

  try {
    const client = await supabase();
    const db = client.schema("deg360");
    const ortak = client.schema("ortak");

    const periodRows =
      check(
        await db
          .from("periods")
          .select("id, title, team_id, round")
          .eq("sprint_id", sprintId)
          .eq("result_status", "published")
          .not("source", "in", "(baseline_inventory,end_inventory)"),
      ) ?? [];
    const periodIds = periodRows.map((p) => p.id);
    if (periodIds.length === 0) return { ok: false, notFound: true };

    const membership =
      check(
        await db
          .from("period_participants")
          .select("period_id")
          .eq("participant_id", participantId)
          .is("removed_at", null)
          .in("period_id", periodIds),
      ) ?? [];
    const memberPeriodIds = new Set(membership.map((m) => m.period_id));
    if (memberPeriodIds.size === 0) return { ok: false, notFound: true };
    const myPeriods = periodRows.filter((p) => memberPeriodIds.has(p.id));

    const teamIds = [...new Set(myPeriods.map((p) => p.team_id).filter((id): id is number => id !== null))];
    const [sprint, teams, typeScores, competencyResults, person] = await Promise.all([
      ortak.from("sprints").select("name, iteration_id").eq("id", sprintId).maybeSingle(),
      teamIds.length ? ortak.from("squads").select("id, name").in("id", teamIds) : Promise.resolve({ data: [], error: null }),
      db
        .from("participant_type_scores")
        .select("period_id, evaluation_type, score")
        .eq("participant_id", participantId)
        .in("period_id", [...memberPeriodIds]),
      // Yalnız özet satırları (rater_id boş): değerlendiren bazındaki satırlar okunmaz.
      db
        .from("participant_results")
        .select("period_id, competency_id, rater_type, rater_id, avg_score, hidden_by_threshold")
        .eq("participant_id", participantId)
        .is("rater_id", null)
        .in("period_id", [...memberPeriodIds]),
      ortak.from("users").select("id, name, surname").eq("id", participantId).maybeSingle(),
    ]);
    const teamNames = new Map((check(teams) ?? []).map((t: { id: number; name: string }) => [t.id, t.name]));
    const scoreRows = check(typeScores) ?? [];
    const resultRows = (check(competencyResults) ?? []) as CompetencyResultRow[];
    const sprintRow = check(sprint);
    const competencyIds = [...new Set(resultRows.map((r) => r.competency_id).filter((id): id is string => id !== null))];
    const [competencies, levels] = await Promise.all([
      competencyIds.length
        ? db.from("competencies").select("id, name").in("id", competencyIds)
        : Promise.resolve({ data: [] as { id: string; name: string }[], error: null }),
      sprintRow?.iteration_id != null ? listIterationLevelsForCard(sprintRow.iteration_id, "person") : Promise.resolve(null),
    ]);
    const competencyNames = new Map((check(competencies) ?? []).map((c) => [c.id, c.name]));
    const sortedPeriods = [...myPeriods].sort((a, b) => (a.round ?? 1) - (b.round ?? 1));
    const selected = pickEvaluation(
      sortedPeriods.map((p) => ({ periodId: p.id, round: p.round ?? 1, row: p })),
      view.evaluation,
    );
    const inventory =
      view.tab === "envanter"
        ? await readInventory(client, {
            participantId,
            sprintId,
            iterationId: sprintRow?.iteration_id ?? null,
            typeRows: scoreRows,
            periodOrder: sortedPeriods.map((p) => p.id),
          })
        : undefined;
    const answers =
      view.tab === "yanitlar" && selected
        ? ((await readReceivedAnswers(client, participantId, [selected.row]))?.[0] ?? null)
        : undefined;
    const missingCompetencies = [
      ...new Set(
        (answers?.relations ?? []).flatMap((r) => r.forms.flatMap((f) => f.answers.map((a) => a.competencyId))),
      ),
    ].filter((id): id is string => id !== null && !competencyNames.has(id));
    if (missingCompetencies.length > 0) {
      for (const c of check(await db.from("competencies").select("id, name").in("id", missingCompetencies)) ?? []) {
        competencyNames.set(c.id, c.name);
      }
    }

    return {
      ok: true,
      data: {
        participantId,
        name: fullName(check(person) ?? undefined),
        sprintName: sprintRow?.name ?? "Sprint",
        periods: myPeriods
          .map((p) => ({
            periodId: p.id,
            title: p.title ?? "Değerlendirme",
            teamName: (p.team_id !== null ? teamNames.get(p.team_id) : undefined) ?? "Ekip",
            round: p.round ?? 1,
            scores: buildPeriodScores(p.id, scoreRows, resultRows, competencyNames),
          }))
          .sort((a, b) => a.round - b.round),
        levels: levels === null ? null : levels.map(({ label, minScore, maxScore }) => ({ label, minScore, maxScore })),
        competencyNames: Object.fromEntries(competencyNames),
        tab: view.tab,
        selectedPeriodId: selected?.periodId ?? null,
        inventory,
        answers,
      },
    };
  } catch (error) {
    log(error);
    return { ok: false, message: LOAD_ERROR };
  }
}

type Client = Awaited<ReturnType<ReturnType<typeof lazyClient>>>;

/**
 * Kişinin envanter bölüm puanları (get_inventory_section_progress, p_participant_id; program ekibi
 * participant_results okuma iznine sahip) ve grup adları. Hata sayfayı bozmaz: günlüğe yazılır, null döner.
 */
async function readInventory(
  client: Client,
  input: {
    participantId: string;
    /** Kişi sayfasının sprinti: envanterde bu sprintin çifti, yoksa en son çift (veri #347). */
    sprintId: number;
    iterationId: number | null;
    typeRows: Parameters<typeof buildPersonInventory>[0]["typeRows"];
    periodOrder: string[];
  },
): Promise<PersonInventory | null> {
  try {
    const raw = check(await client.schema("deg360").rpc("get_inventory_section_progress", { p_participant_id: input.participantId }));
    const sectionRows = sectionProgressRowsSchema.parse(raw ?? []);
    const own = sectionRows.filter((row) => row.participant_id === input.participantId && row.iteration_id === input.iterationId);
    const teamIds = [...new Set(own.flatMap((row) => (row.team_id === null ? [] : [row.team_id])))];
    const ortak = client.schema("ortak");
    const periodIds = inventoryPeriodIds(own);
    const [iterations, teams, inventoryPeriods] = await Promise.all([
      input.iterationId === null ? Promise.resolve([]) : ortak.from("iterations").select("id, name").eq("id", input.iterationId).then(check),
      teamIds.length ? ortak.from("squads").select("id, name").in("id", teamIds).then(check) : Promise.resolve([]),
      periodIds.length
        ? client.schema("deg360").from("periods").select("id, sprint_id, starts_at").in("id", periodIds).then(check)
        : Promise.resolve([]),
    ]);
    return buildPersonInventory({
      ...input,
      sectionRows,
      pairs: { sprintId: input.sprintId, periods: inventoryPeriodMap(inventoryPeriods) },
      names: {
        iterations: new Map(namedRowsSchema.parse(iterations ?? []).map((row) => [row.id, row.name])),
        teams: new Map(namedRowsSchema.parse(teams ?? []).map((row) => [row.id, row.name])),
      },
    });
  } catch (error) {
    log(error);
    return null;
  }
}

/**
 * Kişi hakkında verilen yanıtlar (get_ratee_responses, dönem başına bir çağrı) ve soru/seçenek metinleri.
 * Fonksiyon yoksa ya da hata verirse sayfa bozulmaz: günlüğe yazılır, null döner.
 */
async function readReceivedAnswers(
  client: Client,
  participantId: string,
  periods: readonly { id: string; title: string | null; round: number | null }[],
): Promise<ReceivedPeriod[] | null> {
  try {
    const perPeriod = await Promise.all(
      periods.map(async (period) => {
        const res = await untyped(client).rpc("get_ratee_responses", { p_period_id: period.id, p_ratee_id: participantId });
        return { period, rows: rateeResponseRowsSchema.parse(check(res) ?? []) };
      }),
    );
    const questionIds = [
      ...new Set(perPeriod.flatMap((p) => p.rows.map((r) => r.period_question_id)).filter((id): id is string => !!id)),
    ];
    const db = client.schema("deg360");
    const [questions, options] = questionIds.length
      ? await Promise.all([
          db.from("period_questions").select("id, body, position, question_type, competency_id").in("id", questionIds).then(check),
          db.from("question_options").select("id, label, score").in("period_question_id", questionIds).then(check),
        ])
      : [[], []];
    return perPeriod.map(({ period, rows }) =>
      groupReceivedAnswers({
        periodId: period.id,
        title: period.title ?? "Değerlendirme",
        round: period.round ?? 1,
        rows,
        questions: questions ?? [],
        options: (options ?? []).map((o) => ({ ...o, score: o.score === null ? null : Number(o.score) })),
      }),
    );
  } catch (error) {
    log(error);
    return null;
  }
}

// Sonuçlar → "Envanter sonuçları" verisini yükler (saf; Supabase bağlantısı data.ts'de).
// Kapsam üst bardaki Dönem → Sprint → Ekip seçicilerinden gelir (Efe, 22 Aralık 2026). Envanter iterasyon başınadır:
// dönem = seçili sprintin iterasyonu (sprint yoksa ?iterasyon=). Ekip seçiliyse yalnız o ekip; "Tüm ekipler" = dönemin
// program geneli. Sprint yalnız ekip seçeneklerini (sprintte sonucu yayımlanmış ekipler) ve kişi bağlantısını belirler.
// GİZLİLİK: kişi listesi (ad, kişi bazında değer) yalnız program ekibine kurulur; direktör yalnız program ve ekip
// ortalamalarını görür (Kişiler sekmesiyle aynı kural). Direktör için kullanıcı adları ve katılımcılar hiç okunmaz.
import { namedRowsSchema, sectionProgressRowsSchema, userRowsSchema } from "@/features/mentor-inventory-progress/schemas";
import type { ActionResult } from "@/lib/action-result";
import { z } from "zod";

import { inventoryPeriodIds, selectInventoryPairs, type InventoryPeriodInfo } from "./inventory-pairs";
import { resolveSprint, resolveTeam } from "./results-mode";
import {
  buildProgramInventory,
  latestSprintByPerson,
  listInventoryIterations,
  type ProgramInventory,
} from "./program-inventory";

export const INVENTORY_RESULTS_MESSAGES = {
  empty: "Envanter sonucu yok",
  emptyDescription: "Kapanmış bir başlangıç ya da bitiş envanteri olduğunda sonuçlar burada görünür.",
  emptyTeamDescription: "Bu ekipte bu dönem için kapanmış bir envanter yok.",
  loadFailed: "Envanter sonuçları yüklenemedi. Lütfen sayfayı yenile.",
} as const;

export type InventoryAudience = "program" | "director";

/** Sonucu yayımlanmış (envanter dışı) dönemi olan sprint; yeniden eskiye sıralanır. */
export type ResultSprint = {
  id: number;
  name: string;
  /** Başlangıç tarihi, ör. "3 Ara" (sprint görünümündeki seçiciyle aynı). */
  dateLabel?: string;
  iterationId: number | null;
  teamIds: number[];
};

export type ResultIteration = { id: number; name: string };
export type ResultTeam = { id: number; name: string };

export type InventoryResultsData = {
  audience: InventoryAudience;
  /** Dönem seçicinin seçenekleri, yeniden eskiye. */
  iterations: ResultIteration[];
  /** Bütün dönemlerin sprintleri (seçici seçili döneme göre süzer). */
  sprints: ResultSprint[];
  /** Sprintlerdeki ekiplerin adları (ekip seçici). */
  teams: ResultTeam[];
  /** Gösterilen sprint; dönemde yayımlanmış sprint yoksa null. */
  selectedSprint: ResultSprint | null;
  /** null: "Tüm ekipler" (program geneli). */
  selectedTeamId: number | null;
  /** Gösterilen iterasyon; envanter satırı yoksa null. */
  iterationId: number | null;
  iterationName: string;
  /** Kartlardaki kapsam metni: "Divizyon Günlüğü · Sprint 1" ya da "Program geneli · 2026 Güz Dönemi". */
  scopeLabel: string;
  inventory: ProgramInventory | null;
};

const resultPeriodRowsSchema = z.array(
  z.object({ id: z.string(), sprint_id: z.number().nullable(), team_id: z.number().nullable(), starts_at: z.string() }),
);
const sprintRowsSchema = z.array(
  z.object({ id: z.number(), name: z.string(), starts_on: z.string().nullable(), iteration_id: z.number().nullable() }),
);
const participantRowsSchema = z.array(z.object({ period_id: z.string(), participant_id: z.string() }));
const inventoryPeriodRowsSchema = z.array(
  z.object({ id: z.string(), sprint_id: z.number().nullable(), starts_at: z.string() }),
);

/** Envanter dönemlerinin sprint ve başlangıç bilgisi (çift seçimi için). */
export function inventoryPeriodMap(raw: unknown): Map<string, InventoryPeriodInfo> {
  return new Map(
    inventoryPeriodRowsSchema.parse(raw ?? []).map((row) => [row.id, { sprintId: row.sprint_id, startsAt: row.starts_at }]),
  );
}

export type ResultPeriodRow = z.infer<typeof resultPeriodRowsSchema>[number];
export type SprintRow = z.infer<typeof sprintRowsSchema>[number];

const SPRINT_DATE_FORMAT = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" });

function dateLabelOf(startsOn: string | null): string | undefined {
  if (!startsOn) return undefined;
  const date = new Date(`${startsOn}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? undefined : SPRINT_DATE_FORMAT.format(date);
}

/** Yayımlanmış dönemlerden sprint listesi (yeniden eskiye; tarih yoksa kimliğe göre) ve sprint başına ekipler. */
export function buildResultSprints(periods: readonly ResultPeriodRow[], sprintRows: readonly SprintRow[]): ResultSprint[] {
  const byId = new Map(sprintRows.map((row) => [row.id, row]));
  const teams = new Map<number, Set<number>>();
  for (const period of periods) {
    if (period.sprint_id === null) continue;
    const set = teams.get(period.sprint_id) ?? new Set<number>();
    if (period.team_id !== null) set.add(period.team_id);
    teams.set(period.sprint_id, set);
  }
  return [...teams.entries()]
    .map(([id, teamIds]) => ({ id, row: byId.get(id), teamIds: [...teamIds].sort((a, b) => a - b) }))
    .sort((a, b) => (b.row?.starts_on ?? "").localeCompare(a.row?.starts_on ?? "") || b.id - a.id)
    .map(({ id, row, teamIds }): ResultSprint => {
      const dateLabel = dateLabelOf(row?.starts_on ?? null);
      const base = { id, name: row?.name ?? `Sprint ${id}`, iterationId: row?.iteration_id ?? null, teamIds };
      return dateLabel ? { ...base, dateLabel } : base;
    });
}

export function sprintLabel(sprint: Pick<ResultSprint, "name" | "dateLabel">): string {
  return sprint.dateLabel ? `${sprint.name} · ${sprint.dateLabel}` : sprint.name;
}

export interface LoadInventoryResultsDeps {
  /** requireRole(["program_ekibi", "direktor"]); reddi kendisi kaydeder. Rol, kişi listesini belirler. */
  authorize(): Promise<{ ok: true; role: string } | { ok: false; message: string }>;
  /** get_inventory_section_progress(): rolün görebildiği bütün kapalı envanter satırları. */
  listSectionProgress(): Promise<unknown>;
  /** Sonucu yayımlanmış, sprinti ve ekibi olan (envanter dışı) dönemler: id, sprint_id, team_id, starts_at. */
  listResultPeriods(): Promise<unknown>;
  listSprints(ids: number[]): Promise<unknown>;
  listIterations(ids: number[]): Promise<unknown>;
  listTeams(ids: number[]): Promise<unknown>;
  listUsers(ids: string[]): Promise<unknown>;
  listPeriodParticipants(periodIds: string[], participantIds: string[]): Promise<unknown>;
  /** Envanter dönemleri: id, sprint_id, starts_at (çift seçimi). */
  listInventoryPeriods(ids: string[]): Promise<unknown>;
  logError?(error: unknown): void;
}

/**
 * Dönem listesi: sprintlerin iterasyonları (yeniden eskiye, en son sprintine göre), ardından yalnız envanteri olan
 * iterasyonlar (büyük kimlik önce). Adı bulunamayan "İterasyon <id>".
 */
export function buildResultIterations(
  sprints: readonly ResultSprint[],
  extraIterationIds: readonly number[],
  names: ReadonlyMap<number, string>,
): ResultIteration[] {
  const ids: number[] = [];
  for (const sprint of sprints) {
    if (sprint.iterationId !== null && !ids.includes(sprint.iterationId)) ids.push(sprint.iterationId);
  }
  for (const id of [...extraIterationIds].sort((a, b) => b - a)) if (!ids.includes(id)) ids.push(id);
  return ids.map((id) => ({ id, name: names.get(id) ?? `İterasyon ${id}` }));
}

export type ResultScope = {
  periods: ResultPeriodRow[];
  sprints: ResultSprint[];
  iterations: ResultIteration[];
  teams: ResultTeam[];
};

/** Üst barın dönem, sprint ve ekip listesi (sprint görünümü ve kişi ayrıntısı da kullanır). */
export async function loadResultScope(
  deps: Pick<LoadInventoryResultsDeps, "listResultPeriods" | "listSprints" | "listIterations" | "listTeams">,
  extra: { iterationIds?: readonly number[]; teamIds?: readonly number[] } = {},
): Promise<ResultScope> {
  const { periods, sprints } = await loadResultSprints(deps);
  const extraIterationIds = extra.iterationIds ?? [];
  const iterationIds = [
    ...new Set([...sprints.flatMap((sprint) => (sprint.iterationId === null ? [] : [sprint.iterationId])), ...extraIterationIds]),
  ];
  const teamIds = [...new Set([...sprints.flatMap((sprint) => sprint.teamIds), ...(extra.teamIds ?? [])])].sort((a, b) => a - b);
  const [iterationRows, teamRows] = await Promise.all([
    iterationIds.length > 0 ? deps.listIterations(iterationIds) : [],
    teamIds.length > 0 ? deps.listTeams(teamIds) : [],
  ]);
  const iterationNames = new Map(namedRowsSchema.parse(iterationRows ?? []).map((row) => [row.id, row.name]));
  const teamNames = new Map(namedRowsSchema.parse(teamRows ?? []).map((row) => [row.id, row.name]));
  return {
    periods,
    sprints,
    iterations: buildResultIterations(sprints, extraIterationIds, iterationNames),
    teams: teamIds.map((id) => ({ id, name: teamNames.get(id) ?? `Ekip ${id}` })),
  };
}

/** Yayımlanmış sprint dönemleri ve sprint listesi. */
export async function loadResultSprints(
  deps: Pick<LoadInventoryResultsDeps, "listResultPeriods" | "listSprints">,
): Promise<{ periods: ResultPeriodRow[]; sprints: ResultSprint[] }> {
  const periods = resultPeriodRowsSchema
    .parse((await deps.listResultPeriods()) ?? [])
    .filter((period) => period.sprint_id !== null && period.team_id !== null);
  const sprintIds = [...new Set(periods.map((period) => period.sprint_id as number))];
  const sprintRows = sprintRowsSchema.parse(sprintIds.length > 0 ? ((await deps.listSprints(sprintIds)) ?? []) : []);
  return { periods, sprints: buildResultSprints(periods, sprintRows) };
}

export async function loadInventoryResults(
  input: { sprintId: number | null; iterationId: number | null; teamId: number | null },
  deps: LoadInventoryResultsDeps,
): Promise<ActionResult<InventoryResultsData>> {
  const auth = await deps.authorize();
  if (!auth.ok) return auth;
  const audience: InventoryAudience = auth.role === "program_ekibi" ? "program" : "director";

  try {
    const rows = sectionProgressRowsSchema.parse((await deps.listSectionProgress()) ?? []);
    const rowIterations = listInventoryIterations(rows);
    const rowTeamIds = [...new Set(rows.flatMap((row) => (row.team_id === null ? [] : [row.team_id])))];
    const { periods, sprints, iterations, teams } = await loadResultScope(deps, { iterationIds: rowIterations, teamIds: rowTeamIds });
    const knownIteration = iterations.some((item) => item.id === input.iterationId) ? input.iterationId : null;
    // Dönem verilmemişse varsayılan, envanteri olan en yeni sprintin dönemi; o da yoksa en yeni envanter dönemi.
    const defaultIteration =
      knownIteration ??
      sprints.find((sprint) => sprint.iterationId !== null && rowIterations.includes(sprint.iterationId))?.iterationId ??
      rowIterations[0] ??
      null;
    const selectedSprint = resolveSprint(sprints, {
      sprintId: input.sprintId,
      iterationId: knownIteration ?? (sprints.some((sprint) => sprint.id === input.sprintId) ? null : defaultIteration),
    });
    const iterationId = selectedSprint?.iterationId ?? defaultIteration;
    const selectedTeamId = resolveTeam(selectedSprint?.teamIds ?? [], input.teamId);

    // Sprint bazında envanter: kişi başına seçili sprintin tek çifti (sprintsiz eski çift de sayılır); sprint yoksa en son
    // çift. İki sprintin puanları ortalamaya karışmaz.
    const iterationRows = rows.filter(
      (row) => row.iteration_id === iterationId && (selectedTeamId === null || row.team_id === selectedTeamId),
    );
    const periodIds = inventoryPeriodIds(iterationRows);
    const inventoryPeriods = inventoryPeriodMap(periodIds.length > 0 ? await deps.listInventoryPeriods(periodIds) : []);
    const scopedRows = selectInventoryPairs(iterationRows, inventoryPeriods, {
      sprintId: selectedSprint?.id ?? null,
      fallbackToLatest: false,
    });
    const participantIds = [...new Set(scopedRows.map((row) => row.participant_id))];
    const includePeople = audience === "program";

    // Kişi sayfası bağlantısı için: iterasyonun yayımlanmış sprint dönemleri ve katılımcıları (yalnız program ekibi).
    const iterationSprintIds = new Set(sprints.filter((sprint) => sprint.iterationId === iterationId).map((sprint) => sprint.id));
    const iterationPeriods = periods.filter((period) => period.sprint_id !== null && iterationSprintIds.has(period.sprint_id));

    const [userRows, participantRows] = await Promise.all([
      includePeople && participantIds.length > 0 ? deps.listUsers(participantIds) : [],
      includePeople && iterationPeriods.length > 0 && participantIds.length > 0
        ? deps.listPeriodParticipants(
            iterationPeriods.map((period) => period.id),
            participantIds,
          )
        : [],
    ]);
    const iterationName = iterations.find((item) => item.id === iterationId)?.name ?? "";
    const teamName = teams.find((team) => team.id === selectedTeamId)?.name ?? "";

    const inventory =
      iterationId === null
        ? null
        : buildProgramInventory({
            iterationId,
            rows: scopedRows,
            includePeople,
            names: {
              users: new Map(
                userRowsSchema.parse(userRows ?? []).map((user) => [user.id, `${user.name} ${user.surname}`.trim()]),
              ),
              teams: new Map(teams.map((team) => [team.id, team.name])),
            },
            personSprints: latestSprintByPerson(
              iterationPeriods,
              participantRowsSchema.parse(participantRows ?? []),
              selectedSprint?.id ?? null,
            ),
          });

    return {
      ok: true,
      data: {
        audience,
        iterations,
        sprints,
        teams,
        selectedSprint,
        selectedTeamId,
        iterationId,
        iterationName,
        scopeLabel:
          selectedTeamId !== null && selectedSprint
            ? `${teamName} · ${selectedSprint.name}`
            : `Program geneli${iterationName ? ` · ${iterationName}` : ""}`,
        inventory,
      },
    };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: INVENTORY_RESULTS_MESSAGES.loadFailed };
  }
}

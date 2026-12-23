// US 9.2.2: mentorun ekip envanter gelişimi ekranlarının verisini yükler.
// Yalnızca saf kurallar; Supabase bağlantısı data.ts'dedir.
import type { ActionResult } from "@/lib/action-result";

import {
  buildAnswerChanges,
  buildTeamProgress,
  groupLabels,
  isInGroup,
  listGroups,
  periodsToName,
  type AnswerChange,
  type MemberProgress,
  type ProgressGroup,
  type SectionSummary,
  type TeamProgress,
} from "./inventory-progress";
import {
  answerChangeRowsSchema,
  namedRowsSchema,
  participantIdSchema,
  periodSprintRowsSchema,
  sectionProgressRowsSchema,
  userRowsSchema,
  type SectionProgressRow,
} from "./schemas";

export const INVENTORY_PROGRESS_MESSAGES = {
  noResults: "Ekibinin sonucu yayımlanmış bir başlangıç veya bitiş envanteri henüz yok.",
  memberForbidden: "Bu üyenin envanter sonucunu görme yetkin yok.",
  loadFailed: "Envanter gelişimi yüklenemedi. Lütfen sayfayı yenile.",
} as const;

export type GroupOption = {
  key: string;
  label: string;
  iterationName: string;
  teamName: string | null;
};

export type InventoryProgressPageData = {
  groups: GroupOption[];
  /** Yayımlanmış envanter sonucu yoksa null. */
  selected: GroupOption | null;
  progress: TeamProgress | null;
};

export type MemberDetailData = {
  group: GroupOption;
  member: MemberProgress;
  /** Aynı gruptaki üyeler; üye değiştirme listesi için. */
  members: { participantId: string; name: string }[];
  teamSections: SectionSummary[];
  teamAverageGap: number | null;
  answers: AnswerChange[];
};

export type AuthorizeResult = { ok: true } | { ok: false; message: string };

export interface LoadInventoryProgressDeps {
  /** Oturum ve rol kontrolü (requireRole(["mentor"])); reddi kendisi kaydeder. */
  authorize(): Promise<AuthorizeResult>;
  /** Mentorun göremediği bir üye istendiğinde merkezi ret kaydı yazar. */
  recordScopeDenied(): Promise<void>;
  /** get_inventory_section_progress(): mentorun görebildiği bütün satırlar. */
  listSectionProgress(): Promise<unknown>;
  /** get_inventory_answer_changes(p_participant_id). */
  listAnswerChanges(participantId: string): Promise<unknown>;
  listUsers(ids: string[]): Promise<unknown>;
  listIterations(ids: number[]): Promise<unknown>;
  listTeams(ids: number[]): Promise<unknown>;
  /** Dönemlerin sprint adları; yalnız bir ekibin birden çok envanter çifti varsa çağrılır. */
  listPeriodSprints(periodIds: string[]): Promise<unknown>;
  logError?(error: unknown): void;
}

/** URL'deki tek değerli parametreyi okur; boşsa null. */
export function parseParam(value: string | string[] | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

type Context = {
  rows: SectionProgressRow[];
  groups: ProgressGroup[];
  options: GroupOption[];
};

async function loadContext(deps: LoadInventoryProgressDeps): Promise<Context> {
  const rows = sectionProgressRowsSchema.parse((await deps.listSectionProgress()) ?? []);
  let groups = listGroups(rows);
  if (groups.length === 0) return { rows, groups, options: [] };

  const iterationIds = [...new Set(groups.map((group) => group.iterationId))];
  const teamIds = [...new Set(groups.flatMap((group) => (group.teamId === null ? [] : [group.teamId])))];
  const unnamed = periodsToName(groups);
  const [iterationRows, teamRows, sprintRows] = await Promise.all([
    deps.listIterations(iterationIds),
    teamIds.length > 0 ? deps.listTeams(teamIds) : [],
    unnamed.length > 0 ? deps.listPeriodSprints(unnamed) : [],
  ]);
  const iterations = new Map(namedRowsSchema.parse(iterationRows ?? []).map((item) => [item.id, item.name]));
  const teams = new Map(namedRowsSchema.parse(teamRows ?? []).map((item) => [item.id, item.name]));
  groups = listGroups(rows, periodSprintRowsSchema.parse(sprintRows ?? []));

  const labels = groupLabels(groups, { iterations, teams });
  const options = groups.map((group, index): GroupOption => ({ key: group.key, ...labels[index] }));
  return { rows, groups, options };
}

function rowsOf(context: Context, key: string): SectionProgressRow[] {
  const group = context.groups.find((item) => item.key === key);
  if (!group) return [];
  return context.rows.filter((row) => isInGroup(row, group));
}

async function namesOf(deps: LoadInventoryProgressDeps, rows: readonly SectionProgressRow[]) {
  const ids = [...new Set(rows.map((row) => row.participant_id))];
  const users = userRowsSchema.parse(ids.length > 0 ? ((await deps.listUsers(ids)) ?? []) : []);
  return new Map(users.map((user) => [user.id, `${user.name} ${user.surname}`.trim()]));
}

/** Ekip ekranı (üye bazında ve bölüm karşılaştırması): seçili grubun bütün üyeleri. */
export async function loadInventoryProgress(
  groupParam: string | null,
  deps: LoadInventoryProgressDeps,
): Promise<ActionResult<InventoryProgressPageData>> {
  const auth = await deps.authorize();
  if (!auth.ok) return auth;

  try {
    const context = await loadContext(deps);
    if (context.options.length === 0) return { ok: true, data: { groups: [], selected: null, progress: null } };

    const selected = context.options.find((option) => option.key === groupParam) ?? context.options[0];
    const rows = rowsOf(context, selected.key);
    const progress = buildTeamProgress(rows, await namesOf(deps, rows));
    return { ok: true, data: { groups: context.options, selected, progress } };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: INVENTORY_PROGRESS_MESSAGES.loadFailed };
  }
}

/** Kişi detayı: bir üyenin bölüm puanları, ekip ortalaması ve cevap değişimleri. */
export async function loadMemberInventoryDetail(
  participantParam: unknown,
  groupParam: string | null,
  deps: LoadInventoryProgressDeps,
): Promise<ActionResult<MemberDetailData>> {
  const auth = await deps.authorize();
  if (!auth.ok) return auth;

  try {
    const participant = participantIdSchema.safeParse(participantParam);
    const context = participant.success ? await loadContext(deps) : null;
    const memberGroups =
      participant.success && context
        ? context.options.filter((option) =>
            rowsOf(context, option.key).some((row) => row.participant_id === participant.data),
          )
        : [];

    if (!participant.success || !context || memberGroups.length === 0) {
      // Rolü var ama kendi ekibinde olmayan (ya da sonucu yayımlanmamış) bir üyeyi istedi.
      await deps.recordScopeDenied();
      return { ok: false, message: INVENTORY_PROGRESS_MESSAGES.memberForbidden };
    }

    const group = memberGroups.find((option) => option.key === groupParam) ?? memberGroups[0];
    const rows = rowsOf(context, group.key);
    const [names, answerRows] = await Promise.all([
      namesOf(deps, rows),
      deps.listAnswerChanges(participant.data),
    ]);
    const progress = buildTeamProgress(rows, names);
    const member = progress.members.find((item) => item.participantId === participant.data);
    if (!member) return { ok: false, message: INVENTORY_PROGRESS_MESSAGES.memberForbidden };

    const progressGroup = context.groups.find((item) => item.key === group.key);
    const answers = buildAnswerChanges(
      answerChangeRowsSchema
        .parse(answerRows ?? [])
        .filter((row) => row.participant_id === participant.data && progressGroup && isInGroup(row, progressGroup)),
    );

    return {
      ok: true,
      data: {
        group,
        member,
        members: progress.members.map((item) => ({ participantId: item.participantId, name: item.name })),
        teamSections: progress.sections,
        teamAverageGap: progress.teamAverageGap,
        answers,
      },
    };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: INVENTORY_PROGRESS_MESSAGES.loadFailed };
  }
}

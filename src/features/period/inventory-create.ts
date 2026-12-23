// "Envanter testi oluştur" (047): /donemler/yeni?tur=envanter, three steps
// (Sorular · Katılımcılar · Özet). Pure rules only; the database comes in
// through `deps` (inventory-create-data.ts).
//
// Each sprint has its own inventories. The wizard always works on the active sprint
// (activeSprint) and the kind follows from it (inventoryPhase): no baseline yet →
// baseline, with its questions picked from the program period's question set; baseline
// closed → end inventory with the baseline's questions; otherwise nothing can be opened.
// "Ana Envanter" of the standalone screen leaves baseline drafts without people: the wizard
// goes on with those drafts instead of making a second period. Drafts left over after the other
// squads' baseline was sent are finished the same way, with the questions the others were asked.
//
// "Taslak kaydet" only keeps the half finished wizard ("Taslak değerlendirmeler");
// no period is made. "Formu gönder" (inventory-send.ts) makes them: one per squad
// that has a selected participant.

import type { ActionResult } from "@/lib/action-result";

import { pickSelectedIteration, type IterationRow } from "./load-period-list";
import type { PeriodAuthorization } from "./period-access";
import { periodListHref, type SearchParams } from "./period-list-filters";
import type { InventorySource, PeriodFormInput } from "./schemas";
import { sprintDisplayName, sprintOrdinals } from "./sprint-ordinal";
import { toIstanbulDateTimeLocal } from "./date-time";
import {
  formatScheduleRange,
  isScheduleValid,
  scheduleToPeriodDateTimes,
  validateSchedule,
  type SprintWizardScheduleErrors,
} from "./sprint-wizard-schedule";

export const INVENTORY_CREATE_TITLE = "Envanter Testi Oluştur";

/** True for `/donemler/yeni?tur=envanter`. */
export function isInventoryCreateRequest(params: SearchParams): boolean {
  const tur = Array.isArray(params.tur) ? params.tur[0] : params.tur;
  return tur === "envanter";
}

// ---------------------------------------------------------------------------
// Steps

export const INVENTORY_CREATE_STEPS = [
  { id: "questions", label: "Sorular", title: "Envanter soruları" },
  { id: "participants", label: "Katılımcılar", title: "Atanacak katılımcılar" },
  { id: "review", label: "Özet", title: "Özet" },
] as const;

export type InventoryCreateStepId = (typeof INVENTORY_CREATE_STEPS)[number]["id"];
export const LAST_INVENTORY_STEP = INVENTORY_CREATE_STEPS.length - 1;

export const INVENTORY_SOURCE_LABELS: Record<InventorySource, string> = {
  baseline_inventory: "Başlangıç envanteri",
  end_inventory: "Bitiş envanteri",
};

// ---------------------------------------------------------------------------
// Data

export type InventoryPerson = { id: string; name: string };
export type InventorySquad = { id: number; name: string; members: InventoryPerson[] };
export type InventorySprint = { id: number; label: string; startsOn: string | null; endsOn: string | null };

/** A question of the program period's inventory set, as the wizard shows it. */
export type InventoryQuestion = {
  id: string;
  section: string;
  /** Unique in the set. The selection is kept by text: saving the whole set gives its questions new ids. */
  body: string;
  kindLabel: string;
  options: string[];
  /** False for a question with several answers: the app's form cannot take those. */
  answerable: boolean;
};

export type SquadDraft = { squadId: number; periodId: string };

export type InventoryPhase =
  | {
      kind: "open";
      source: InventorySource;
      sprint: InventorySprint;
      /**
       * Fixed questions (not picked): an end inventory has the baseline's, a left over baseline
       * draft those of the sprint's other squads. Null when there are none from the set.
       */
      questionIds: string[] | null;
      /** End inventory: the people who had the baseline; they start selected. */
      participantIds: string[] | null;
      /** Baseline drafts nobody is assigned to yet, by squad: sending uses them. */
      drafts?: SquadDraft[];
      /** Only the left over drafts' squads: the others already have their baseline. */
      leftOver?: boolean;
    }
  | { kind: "blocked"; reason: string; sprint: InventorySprint | null };

export type InventoryCreateData = {
  iteration: { id: number; name: string } | null;
  /** By name; a person in two squads is listed under the first one only. */
  squads: InventorySquad[];
  phase: InventoryPhase;
  /** No sprint evaluation in the iteration yet: every squad with active members is listed. */
  listsAllSquads?: boolean;
};

export type InventoryCreateState = {
  stepIndex: number;
  selectedIds: string[];
  /** Picked questions of a baseline inventory, by text; not used for an end inventory. */
  questionBodies: string[];
  startsOn: string;
  endsOn: string;
};

/** The sprint running today; between or after sprints the last one that started; before the first one, the first. */
export function activeSprint<T extends { id: number; startsOn: string | null; endsOn: string | null }>(
  sprints: readonly T[],
  now: Date = new Date(),
): T | null {
  const today = toIstanbulDateTimeLocal(now).slice(0, 10);
  const dated = sprints
    .filter((sprint) => sprint.startsOn !== null)
    .sort((a, b) => (a.startsOn ?? "").localeCompare(b.startsOn ?? "") || a.id - b.id);
  const started = dated.filter((sprint) => (sprint.startsOn ?? "") <= today);
  return (
    started.findLast((sprint) => sprint.endsOn !== null && sprint.endsOn >= today) ??
    started.at(-1) ??
    dated[0] ??
    sprints[0] ??
    null
  );
}

export type SprintInventoryRow = {
  id: string;
  source: string;
  status: string;
  teamId: number | null;
  /** Anyone was assigned (by the wizard or the import), also when removed later. */
  hasAssignments: boolean;
};

/** A draft with a squad and without people, as "Ana Envanter" of the standalone screen leaves it. */
function isUnassignedDraft(row: SprintInventoryRow): boolean {
  return row.status === "draft" && row.teamId !== null && !row.hasAssignments;
}

export const PHASE_MESSAGES = {
  noSprint: "Dönemde sprint yok; envanter bir sprinte bağlanır.",
  baselineDraft: "Bu sprintte başlatılmamış bir başlangıç envanteri taslağı var. Önce onu başlat ya da sil.",
  baselineOpen:
    "Bu sprintin başlangıç envanteri devam ediyor. Bitiş envanteri, başlangıç envanteri kapandıktan sonra oluşturulabilir.",
  both: "Bu sprintte başlangıç ve bitiş envanteri zaten var.",
} as const;

/** Which inventory the sprint needs next, or why none can be opened. */
export function nextInventory(
  rows: readonly SprintInventoryRow[],
): { source: InventorySource; drafts?: SquadDraft[]; leftOver?: boolean } | { reason: string } {
  const baselines = rows.filter((row) => row.source === "baseline_inventory");
  if (baselines.length === 0) return { source: "baseline_inventory" };
  if (rows.some((row) => row.source === "end_inventory")) return { reason: PHASE_MESSAGES.both };
  // Every baseline has to close before the end inventory, so left over drafts come first.
  const drafts = baselines
    .filter(isUnassignedDraft)
    .flatMap((row) => (row.teamId === null ? [] : [{ squadId: row.teamId, periodId: row.id }]));
  if (drafts.length > 0) {
    return { source: "baseline_inventory", drafts, ...(drafts.length < baselines.length ? { leftOver: true } : {}) };
  }
  if (baselines.some((row) => row.status === "active")) return { reason: PHASE_MESSAGES.baselineOpen };
  if (baselines.some((row) => row.status !== "closed")) return { reason: PHASE_MESSAGES.baselineDraft };
  return { source: "end_inventory" };
}

/** Everyone selected (end inventory: the baseline's people), no question picked, open from today. */
export function initialInventoryState(data: InventoryCreateData, now: Date = new Date()): InventoryCreateState {
  const all = allParticipantIds(data);
  const baseline = data.phase.kind === "open" ? data.phase.participantIds : null;
  const selectedIds = baseline === null ? all : all.filter((id) => baseline.includes(id));
  return { stepIndex: 0, selectedIds, questionBodies: [], ...defaultInventorySchedule(now) };
}

export function allParticipantIds(data: InventoryCreateData): string[] {
  return data.squads.flatMap((squad) => squad.members.map((member) => member.id));
}

/** "Formu gönder" opens the inventory at once, so it starts today and closes 3 days later. */
export function defaultInventorySchedule(now: Date = new Date()): { startsOn: string; endsOn: string } {
  const day = (offset: number) =>
    toIstanbulDateTimeLocal(new Date(now.getTime() + offset * 24 * 60 * 60 * 1000)).slice(0, 10);
  return { startsOn: day(0), endsOn: day(3) };
}

/** True when the questions are given (InventoryPhase.questionIds) instead of picked. */
export function hasFixedQuestions(phase: Extract<InventoryPhase, { kind: "open" }>): boolean {
  return phase.source === "end_inventory" || phase.questionIds !== null;
}

/** The questions the inventory will ask: the picked ones, or the fixed ones of the phase. */
export function chosenQuestions(
  phase: Extract<InventoryPhase, { kind: "open" }>,
  questions: readonly InventoryQuestion[],
  questionBodies: readonly string[],
): InventoryQuestion[] {
  if (phase.source === "end_inventory") {
    const ids = phase.questionIds;
    return ids === null ? [...questions] : questions.filter((question) => ids.includes(question.id));
  }
  const fixed = phase.questionIds;
  return questions.filter(
    (question) => question.answerable && (fixed === null ? questionBodies.includes(question.body) : fixed.includes(question.id)),
  );
}

/** "Tümünü seç" / "Tümünü kaldır" of the question list. */
export function toggleAllQuestions(questions: readonly InventoryQuestion[], bodies: readonly string[]): string[] {
  const all = questions.filter((question) => question.answerable).map((question) => question.body);
  return all.every((body) => bodies.includes(body)) ? [] : all;
}

/** "Tümünü seç" when anyone is unselected, otherwise "Tümünü kaldır". */
export function toggleAllSelection(data: InventoryCreateData, selectedIds: readonly string[]): string[] {
  const all = allParticipantIds(data);
  return all.every((id) => selectedIds.includes(id)) ? [] : all;
}

export function toggleParticipant(selectedIds: readonly string[], id: string): string[] {
  return selectedIds.includes(id) ? selectedIds.filter((item) => item !== id) : [...selectedIds, id];
}

/** "46 / 46 katılımcı". */
export function selectionCountText(selected: number, total: number): string {
  return `${selected} / ${total} katılımcı`;
}

export type SquadShare = { squadId: number; name: string; count: number };

/** Selected participants per squad; squads with nobody selected are left out. */
export function squadDistribution(data: InventoryCreateData, selectedIds: readonly string[]): SquadShare[] {
  const selected = new Set(selectedIds);
  return data.squads
    .map((squad) => ({
      squadId: squad.id,
      name: squad.name,
      count: squad.members.filter((member) => selected.has(member.id)).length,
    }))
    .filter((share) => share.count > 0);
}

function selectedMembers(data: InventoryCreateData, squadId: number, selectedIds: readonly string[]): string[] {
  const members = data.squads.find((squad) => squad.id === squadId)?.members ?? [];
  return members.map((member) => member.id).filter((id) => selectedIds.includes(id));
}

export function selectedCount(data: InventoryCreateData, selectedIds: readonly string[]): number {
  const known = new Set(allParticipantIds(data));
  return new Set(selectedIds.filter((id) => known.has(id))).size;
}

// ---------------------------------------------------------------------------
// Step changes

/** Why "İleri" is off on the step, or null. */
export function advanceBlocker(
  stepId: InventoryCreateStepId,
  input: { questionCount: number; selected: number },
): string | null {
  if (stepId === "questions" && input.questionCount === 0) return "En az bir soru seç.";
  if (stepId === "participants" && input.selected === 0) return "En az bir katılımcı seç.";
  return null;
}

export function nextStepIndex(
  index: number,
  input: Parameters<typeof advanceBlocker>[1],
): number {
  const step = INVENTORY_CREATE_STEPS[clampInventoryStep(index)];
  if (advanceBlocker(step.id, input) !== null) return clampInventoryStep(index);
  return clampInventoryStep(index + 1);
}

export function previousStepIndex(index: number): number {
  return clampInventoryStep(index - 1);
}

export function clampInventoryStep(index: number): number {
  return Math.min(Math.max(index, 0), LAST_INVENTORY_STEP);
}

// ---------------------------------------------------------------------------
// Summary and saving

export type InventorySummaryRow = { label: string; value: string };

export function inventorySummary(
  data: InventoryCreateData,
  phase: Extract<InventoryPhase, { kind: "open" }>,
  state: Pick<InventoryCreateState, "selectedIds" | "startsOn" | "endsOn">,
  questionCount: number,
): InventorySummaryRow[] {
  const participants = selectedCount(data, state.selectedIds);
  const distribution = squadDistribution(data, state.selectedIds);
  return [
    { label: "Tür", value: INVENTORY_SOURCE_LABELS[phase.source] },
    { label: "Sprint", value: phase.sprint.label },
    { label: "Soru sayısı", value: `${questionCount} soru` },
    { label: "Katılımcı", value: `${participants} kişi` },
    { label: "Toplam atama", value: `${participants} atama (her katılımcı kendini)` },
    { label: "Toplam yanıt", value: `${participants * questionCount} yanıt (${participants} × ${questionCount})` },
    {
      label: "Ekip dağılımı",
      value: distribution.length === 0 ? "—" : distribution.map((share) => `${share.name}: ${share.count} kişi`).join(" · "),
    },
    { label: "Süre", value: formatScheduleRange(state) || "Seçilmedi" },
  ];
}

export const DRAFT_HINT =
  "Taslak kaydet, bu adımları “Taslak değerlendirmeler” listesinde saklar; kimseye form gitmez.";
export const SEND_HINT = "Formu gönder, envanteri hemen açar ve seçili katılımcılara bildirim gönderir.";

/** Shown when squads of the plan already have a draft; null otherwise. */
export function draftReuseNote(plan: readonly InventoryDraftPlan[]): string | null {
  const count = plan.filter((item) => item.draftPeriodId !== undefined).length;
  if (count === 0) return null;
  return `${count} ekip için bu sprintte taslak envanter var. Formu gönderince yeni dönem açılmaz, bu taslaklar seçtiğin soru, kişi ve süreyle başlatılır.`;
}

export type UnusedDraft = SquadDraft & { squadName: string };

/** Drafts of squads without a selected person: they stay drafts and hold back the end inventory. */
export function unusedDrafts(
  data: InventoryCreateData,
  phase: Extract<InventoryPhase, { kind: "open" }>,
  selectedIds: readonly string[],
): UnusedDraft[] {
  const used = new Set(squadDistribution(data, selectedIds).map((share) => share.squadId));
  return namedDrafts(data, phase).filter((draft) => !used.has(draft.squadId));
}

export function namedDrafts(data: InventoryCreateData, phase: Extract<InventoryPhase, { kind: "open" }>): UnusedDraft[] {
  return (phase.drafts ?? []).map((draft) => ({
    ...draft,
    squadName: data.squads.find((squad) => squad.id === draft.squadId)?.name ?? "Ekip",
  }));
}

export const LEFT_OVER_NOTE =
  "Bu sprintin başlangıç envanteri aşağıdaki ekiplerde taslak kaldı. Bitiş envanteri, bu taslaklar gönderilip kapanınca ya da silinince açılabilir.";
export const UNUSED_DRAFTS_NOTE =
  "Aşağıdaki ekiplerden kimse seçilmedi, taslakları kullanılmayacak. Bitiş envanterini açabilmek için bu taslakları da göndermen ya da silmen gerekir.";

export type InventorySaveability =
  | { ok: true; plan: InventoryDraftPlan[] }
  | { ok: false; reason: string };

/** One squad's period to make, the selected people of that squad and the picked questions. */
export type InventoryDraftPlan = {
  squadId: number;
  squadName: string;
  participantIds: string[];
  /** Null for an end inventory: the database copies the baseline's questions. */
  questionIds: string[] | null;
  /** The squad's unassigned baseline draft: updated and used, no period is made. */
  draftPeriodId?: string;
  input: PeriodFormInput;
};

export function inventorySaveability(
  data: InventoryCreateData,
  phase: Extract<InventoryPhase, { kind: "open" }>,
  state: Pick<InventoryCreateState, "selectedIds" | "startsOn" | "endsOn">,
  chosen: readonly InventoryQuestion[],
  now: Date = new Date(),
): InventorySaveability {
  if (chosen.length === 0) return { ok: false, reason: "En az bir soru seç." };
  const distribution = squadDistribution(data, state.selectedIds);
  if (distribution.length === 0) return { ok: false, reason: "En az bir katılımcı seç." };
  const errors = scheduleErrors(state, now);
  if (!isScheduleValid(errors)) return { ok: false, reason: errors.startsOn ?? errors.endsOn ?? "Süreyi kontrol et." };

  const dates = scheduleToPeriodDateTimes(state);
  return {
    ok: true,
    plan: distribution.map((share) => ({
      ...draftOf(phase, share.squadId),
      squadId: share.squadId,
      squadName: share.name,
      participantIds: selectedMembers(data, share.squadId, state.selectedIds),
      questionIds: phase.source === "baseline_inventory" ? chosen.map((question) => question.id) : null,
      input: {
        source: phase.source,
        sprintId: String(phase.sprint.id),
        teamId: String(share.squadId),
        startsAt: dates.startsAt,
        endsAt: dates.endsAt,
      },
    })),
  };
}

function draftOf(phase: Extract<InventoryPhase, { kind: "open" }>, squadId: number): { draftPeriodId?: string } {
  const draft = phase.drafts?.find((item) => item.squadId === squadId);
  return draft ? { draftPeriodId: draft.periodId } : {};
}

export function scheduleErrors(
  state: Pick<InventoryCreateState, "startsOn" | "endsOn">,
  now: Date = new Date(),
): SprintWizardScheduleErrors {
  return validateSchedule(state, now);
}

/** Back link: "← Güz 2026 Dönemi" → its period list. */
export function inventoryBackLink(iteration: { id: number; name: string } | null): { href: string; label: string } {
  if (iteration === null) return { href: periodListHref({}), label: "Değerlendirme dönemleri" };
  return {
    href: periodListHref({ iterationId: iteration.id }),
    label: iteration.name.trim() || "Değerlendirme dönemleri",
  };
}

// ---------------------------------------------------------------------------
// Loading

export type InventorySprintRow = { id: number; name: string; startsOn: string | null; endsOn: string | null };
export type InventoryMemberRow = { squadId: number; userId: string };
export type InventoryUserRow = { id: string; name: string; surname: string };

export interface LoadInventoryCreateDeps {
  /** Session and the program team role. */
  authorize(): Promise<PeriodAuthorization>;
  listIterations(): Promise<IterationRow[]>;
  listSprints(iterationId: number): Promise<InventorySprintRow[]>;
  /** Squad ids of the sprints' system periods. */
  listSprintSquadIds(sprintIds: readonly number[]): Promise<number[]>;
  /** Squads with an active `uye` member, whatever the iteration (squads are not tied to one in the database). */
  listActiveSquadIds(): Promise<number[]>;
  listSquads(squadIds: readonly number[]): Promise<{ id: number; name: string }[]>;
  /** Active `uye` members (left_on empty). */
  listSquadMembers(squadIds: readonly number[]): Promise<InventoryMemberRow[]>;
  /** Active users only. */
  listUsers(ids: readonly string[]): Promise<InventoryUserRow[]>;
  /** Inventory periods of the sprint, any status. */
  listSprintInventories(sprintId: number): Promise<SprintInventoryRow[]>;
  /** Set questions and self raters of the baseline periods. */
  readBaseline(periodIds: readonly string[]): Promise<{ questionIds: string[]; participantIds: string[] }>;
  logError?(error: unknown): void;
}

export const INVENTORY_CREATE_MESSAGES = {
  unexpected: "Envanter bilgileri yüklenemedi. Lütfen sayfayı yenile.",
} as const;

export async function loadInventoryCreate(
  deps: LoadInventoryCreateDeps,
  requestedIterationId: number | undefined,
  now: Date = new Date(),
): Promise<ActionResult<InventoryCreateData>> {
  try {
    // 1. Permission before any data.
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };

    const iteration = pickSelectedIteration(await deps.listIterations(), requestedIterationId, now);
    if (iteration === null) return { ok: true, data: { iteration: null, squads: [], phase: blocked(PHASE_MESSAGES.noSprint) } };

    const sprintRows = await deps.listSprints(iteration.id);
    const [squadIds, phase] = await Promise.all([
      deps.listSprintSquadIds(sprintRows.map((row) => row.id)),
      loadPhase(sprintRows, deps, now),
    ]);
    // The inventory is for everyone in the program period. Its squads are known from its evaluations; before
    // the first one (a baseline inventory at the start) all active squads are offered.
    const listsAllSquads = squadIds.length === 0;
    const draftSquadIds = phase.kind === "open" ? (phase.drafts ?? []).map((draft) => draft.squadId) : [];
    const leftOver = phase.kind === "open" && phase.leftOver === true;
    // Left over drafts: the other squads are still read, so that a person in two squads stays under the first one.
    const uniqueSquadIds = [...new Set([...(listsAllSquads ? await deps.listActiveSquadIds() : squadIds), ...draftSquadIds])];
    const [squadRows, memberRows] = await Promise.all([
      deps.listSquads(uniqueSquadIds),
      deps.listSquadMembers(uniqueSquadIds),
    ]);
    const userRows = await deps.listUsers([...new Set(memberRows.map((row) => row.userId))]);

    const data = buildInventoryCreateData({ iteration, squadRows, memberRows, userRows, phase });
    return {
      ok: true,
      data: {
        ...data,
        squads: leftOver ? data.squads.filter((squad) => draftSquadIds.includes(squad.id)) : data.squads,
        ...(listsAllSquads && !leftOver ? { listsAllSquads } : {}),
      },
    };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: INVENTORY_CREATE_MESSAGES.unexpected };
  }
}

function blocked(reason: string, sprint: InventorySprint | null = null): InventoryPhase {
  return { kind: "blocked", reason, sprint };
}

async function loadPhase(
  sprintRows: readonly InventorySprintRow[],
  deps: Pick<LoadInventoryCreateDeps, "listSprintInventories" | "readBaseline">,
  now: Date,
): Promise<InventoryPhase> {
  const row = activeSprint(sprintRows, now);
  if (row === null) return blocked(PHASE_MESSAGES.noSprint);
  const sprint: InventorySprint = {
    id: row.id,
    label: sprintDisplayName(sprintOrdinals(sprintRows).get(row.id) ?? null, row.name),
    startsOn: row.startsOn,
    endsOn: row.endsOn,
  };

  const inventories = await deps.listSprintInventories(row.id);
  const next = nextInventory(inventories);
  if ("reason" in next) return blocked(next.reason, sprint);
  if (next.source === "baseline_inventory") {
    const { drafts, leftOver } = next;
    if (!drafts || !leftOver) {
      return { kind: "open", source: next.source, sprint, questionIds: null, participantIds: null, ...(drafts ? { drafts } : {}) };
    }
    // The sprint's squads are asked the same questions, so the others' are taken over.
    const draftIds = drafts.map((draft) => draft.periodId);
    const { questionIds } = await deps.readBaseline(
      inventories.filter((item) => item.source === "baseline_inventory" && !draftIds.includes(item.id)).map((item) => item.id),
    );
    return {
      kind: "open",
      source: next.source,
      sprint,
      questionIds: questionIds.length > 0 ? questionIds : null,
      participantIds: null,
      drafts,
      leftOver,
    };
  }
  const baseline = await deps.readBaseline(
    inventories.filter((item) => item.source === "baseline_inventory").map((item) => item.id),
  );
  return {
    kind: "open",
    source: next.source,
    sprint,
    questionIds: baseline.questionIds.length > 0 ? baseline.questionIds : null,
    participantIds: baseline.participantIds,
  };
}

export function buildInventoryCreateData(input: {
  iteration: Pick<IterationRow, "id" | "name">;
  squadRows: readonly { id: number; name: string }[];
  memberRows: readonly InventoryMemberRow[];
  userRows: readonly InventoryUserRow[];
  phase: InventoryPhase;
}): InventoryCreateData {
  const names = new Map(input.userRows.map((row) => [row.id, `${row.name} ${row.surname}`.trim() || "—"]));
  const listed = new Set<string>();
  const squads = [...input.squadRows]
    .sort((a, b) => a.name.localeCompare(b.name, "tr"))
    .map((squad) => {
      const members: InventoryPerson[] = [];
      for (const row of input.memberRows) {
        // Inactive people (no user row) are left out; a person is listed once.
        if (row.squadId !== squad.id || listed.has(row.userId)) continue;
        const name = names.get(row.userId);
        if (name === undefined) continue;
        listed.add(row.userId);
        members.push({ id: row.userId, name });
      }
      members.sort((a, b) => a.name.localeCompare(b.name, "tr"));
      return { id: squad.id, name: squad.name, members };
    });

  return {
    iteration: { id: input.iteration.id, name: input.iteration.name },
    squads,
    phase: input.phase,
  };
}

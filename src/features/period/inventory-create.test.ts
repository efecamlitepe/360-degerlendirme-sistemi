import { describe, expect, it, vi } from "vitest";

import {
  activeSprint,
  advanceBlocker,
  buildInventoryCreateData,
  chosenQuestions,
  draftReuseNote,
  hasFixedQuestions,
  unusedDrafts,
  initialInventoryState,
  inventoryBackLink,
  inventorySaveability,
  inventorySummary,
  isInventoryCreateRequest,
  loadInventoryCreate,
  nextInventory,
  nextStepIndex,
  PHASE_MESSAGES,
  previousStepIndex,
  selectionCountText,
  squadDistribution,
  toggleAllQuestions,
  toggleAllSelection,
  toggleParticipant,
  type InventoryCreateData,
  type InventoryPhase,
  type InventoryQuestion,
  type LoadInventoryCreateDeps,
} from "./inventory-create";

const NOW = new Date("2026-12-22T10:00:00+03:00");
type OpenPhase = Extract<InventoryPhase, { kind: "open" }>;

const BASELINE: OpenPhase = {
  kind: "open",
  source: "baseline_inventory",
  sprint: { id: 11, label: "Sprint 1 · Marketplace", startsOn: "2026-12-21", endsOn: "2027-01-01" },
  questionIds: null,
  participantIds: null,
};
const END: OpenPhase = { ...BASELINE, source: "end_inventory", questionIds: ["q1", "q3"], participantIds: ["a", "c", "left"] };

const question = (id: string, answerable = true): InventoryQuestion => ({
  id,
  section: "Teknik",
  body: `Soru ${id}`,
  kindLabel: "Tek seçim",
  options: [],
  answerable,
});
const QUESTIONS = [question("q1"), question("q2"), question("q3"), question("q4", false)];

function data(phase: InventoryPhase = BASELINE): InventoryCreateData {
  return buildInventoryCreateData({
    iteration: { id: 8, name: "Güz 2026 Dönemi" },
    squadRows: [
      { id: 3, name: "Marketplace" },
      { id: 1, name: "Divizyon Günlüğü" },
    ],
    memberRows: [
      { squadId: 1, userId: "b" },
      { squadId: 1, userId: "a" },
      { squadId: 3, userId: "c" },
      { squadId: 3, userId: "b" },
      { squadId: 3, userId: "inactive" },
    ],
    userRows: [
      { id: "a", name: "Ayşe", surname: "Kaya" },
      { id: "b", name: "Bora", surname: "Işık" },
      { id: "c", name: "Cem", surname: "Uçar" },
    ],
    phase,
  });
}

describe("buildInventoryCreateData", () => {
  it("lists squads by name and active members once", () => {
    const d = data();
    expect(d.squads.map((squad) => [squad.name, squad.members.map((member) => member.name)])).toEqual([
      ["Divizyon Günlüğü", ["Ayşe Kaya", "Bora Işık"]],
      ["Marketplace", ["Cem Uçar"]],
    ]);
  });
});

describe("selection", () => {
  it("starts a baseline with everyone, no question picked, open from today", () => {
    expect(initialInventoryState(data(), NOW)).toEqual({
      stepIndex: 0,
      selectedIds: ["a", "b", "c"],
      questionBodies: [],
      startsOn: "2026-12-22",
      endsOn: "2026-12-25",
    });
  });

  it("starts an end inventory with the baseline's people who are still in a squad", () => {
    expect(initialInventoryState(data(END), NOW).selectedIds).toEqual(["a", "c"]);
  });

  it("toggles all and one, and counts per squad", () => {
    const d = data();
    expect(toggleAllSelection(d, ["a", "b", "c"])).toEqual([]);
    expect(toggleAllSelection(d, ["a"])).toEqual(["a", "b", "c"]);
    expect(toggleParticipant(["a", "b"], "a")).toEqual(["b"]);
    expect(toggleParticipant(["b"], "c")).toEqual(["b", "c"]);
    expect(selectionCountText(2, 3)).toBe("2 / 3 katılımcı");
    expect(squadDistribution(d, ["a", "c"])).toEqual([
      { squadId: 1, name: "Divizyon Günlüğü", count: 1 },
      { squadId: 3, name: "Marketplace", count: 1 },
    ]);
    expect(squadDistribution(d, ["a"])).toEqual([{ squadId: 1, name: "Divizyon Günlüğü", count: 1 }]);
  });

  it("picks questions by text; one with several answers can never be picked", () => {
    expect(chosenQuestions(BASELINE, QUESTIONS, ["Soru q2", "Soru q4", "silinmiş"]).map((item) => item.id)).toEqual(["q2"]);
    const all = toggleAllQuestions(QUESTIONS, ["Soru q1"]);
    expect(all).toEqual(["Soru q1", "Soru q2", "Soru q3"]);
    expect(toggleAllQuestions(QUESTIONS, all)).toEqual([]);
  });

  it("gives an end inventory the baseline's questions, whatever was picked", () => {
    expect(chosenQuestions(END, QUESTIONS, ["Soru q2"]).map((item) => item.id)).toEqual(["q1", "q3"]);
  });
});

describe("activeSprint", () => {
  const sprint = (id: number, startsOn: string | null, endsOn: string | null) => ({ id, startsOn, endsOn });
  const first = sprint(1, "2026-11-25", "2026-12-03");
  const second = sprint(2, "2026-12-04", "2026-12-18");
  const third = sprint(3, "2026-12-28", "2027-01-08");
  const at = (day: string) => activeSprint([third, first, second], new Date(`${day}T10:00:00+03:00`))?.id;

  it("is the sprint of today, its last day included", () => {
    expect(at("2026-12-01")).toBe(1);
    expect(at("2026-12-18")).toBe(2);
  });

  it("is the last started one between and after sprints, the first one before all", () => {
    expect(at("2026-12-22")).toBe(2);
    expect(at("2027-03-01")).toBe(3);
    expect(at("2026-11-01")).toBe(1);
    expect(activeSprint([], NOW)).toBeNull();
  });
});

describe("nextInventory", () => {
  const row = (source: string, status: string, hasAssignments = true, teamId: number | null = 1) => ({
    id: `${source}-${status}-${teamId}`,
    source,
    status,
    teamId,
    hasAssignments,
  });

  it("goes on with drafts nobody is assigned to (Ana envanter of the standalone screen)", () => {
    const drafts = [row("baseline_inventory", "draft", false, 1), row("baseline_inventory", "draft", false, 3)];
    expect(nextInventory(drafts)).toEqual({
      source: "baseline_inventory",
      drafts: [
        { squadId: 1, periodId: "baseline_inventory-draft-1" },
        { squadId: 3, periodId: "baseline_inventory-draft-3" },
      ],
    });
    // Another squad's baseline was sent (or imported): only the left over draft is offered.
    const left = { source: "baseline_inventory", drafts: [{ squadId: 1, periodId: "baseline_inventory-draft-1" }], leftOver: true };
    expect(nextInventory([drafts[0], row("baseline_inventory", "draft", true, 3)])).toEqual(left);
    expect(nextInventory([drafts[0], row("baseline_inventory", "active", true, 3)])).toEqual(left);
    expect(nextInventory([drafts[0], row("baseline_inventory", "closed", true, 3)])).toEqual(left);
    // A draft with people or without a squad cannot be used.
    expect(nextInventory([row("baseline_inventory", "draft", true, 3)])).toEqual({ reason: PHASE_MESSAGES.baselineDraft });
    expect(nextInventory([drafts[0], row("end_inventory", "active")])).toEqual({ reason: PHASE_MESSAGES.both });
    expect(nextInventory([row("baseline_inventory", "draft", false, null)])).toEqual({ reason: PHASE_MESSAGES.baselineDraft });
  });

  it("puts the squad's draft in the plan and says so", () => {
    const d = data({ ...BASELINE, drafts: [{ squadId: 3, periodId: "p3" }] });
    const saveability = inventorySaveability(d, d.phase as OpenPhase, initialInventoryState(d, NOW), QUESTIONS.slice(0, 1), NOW);
    if (!saveability.ok) throw new Error(saveability.reason);
    expect(saveability.plan.map((item) => [item.squadId, item.draftPeriodId])).toEqual([[1, undefined], [3, "p3"]]);
    expect(draftReuseNote(saveability.plan)).toContain("1 ekip için bu sprintte taslak envanter var.");
    expect(draftReuseNote(saveability.plan.slice(0, 1))).toBeNull();
  });

  it("names the drafts of squads without a selected person", () => {
    const phase: OpenPhase = { ...BASELINE, drafts: [{ squadId: 1, periodId: "p1" }, { squadId: 3, periodId: "p3" }] };
    expect(unusedDrafts(data(phase), phase, ["a", "b", "c"])).toEqual([]);
    expect(unusedDrafts(data(phase), phase, ["a"])).toEqual([{ squadId: 3, periodId: "p3", squadName: "Marketplace" }]);
  });

  it("asks a left over draft the fixed questions, whatever was picked", () => {
    const phase: OpenPhase = { ...BASELINE, questionIds: ["q1", "q4"], drafts: [{ squadId: 3, periodId: "p3" }], leftOver: true };
    expect([hasFixedQuestions(BASELINE), hasFixedQuestions(phase), hasFixedQuestions(END)]).toEqual([false, true, true]);
    const chosen = chosenQuestions(phase, QUESTIONS, ["Soru q2"]);
    expect(chosen.map((item) => item.id)).toEqual(["q1"]);
    const saveability = inventorySaveability(data(phase), phase, { ...initialInventoryState(data(phase), NOW), selectedIds: ["c"] }, chosen, NOW);
    expect(saveability.ok && saveability.plan).toMatchObject([{ squadId: 3, draftPeriodId: "p3", questionIds: ["q1"] }]);
  });

  it("opens the baseline first and the end only after every baseline is closed", () => {
    expect(nextInventory([])).toEqual({ source: "baseline_inventory" });
    expect(nextInventory([row("baseline_inventory", "closed")])).toEqual({ source: "end_inventory" });
    expect(nextInventory([row("baseline_inventory", "closed"), row("baseline_inventory", "active")])).toEqual({
      reason: PHASE_MESSAGES.baselineOpen,
    });
    expect(nextInventory([row("baseline_inventory", "draft")])).toEqual({ reason: PHASE_MESSAGES.baselineDraft });
    expect(nextInventory([row("baseline_inventory", "closed"), row("end_inventory", "active")])).toEqual({
      reason: PHASE_MESSAGES.both,
    });
  });
});

describe("steps", () => {
  const input = { questionCount: 53, selected: 3 };

  it("blocks İleri without questions or participants", () => {
    expect(advanceBlocker("questions", { ...input, questionCount: 0 })).toBe("En az bir soru seç.");
    expect(advanceBlocker("questions", input)).toBeNull();
    expect(advanceBlocker("participants", { ...input, selected: 0 })).toBe("En az bir katılımcı seç.");
    expect(advanceBlocker("participants", input)).toBeNull();
  });

  it("moves forward only when allowed and stays inside the wizard", () => {
    expect(nextStepIndex(0, input)).toBe(1);
    expect(nextStepIndex(0, { ...input, questionCount: 0 })).toBe(0);
    expect(nextStepIndex(1, input)).toBe(2);
    expect(nextStepIndex(2, input)).toBe(2);
    expect(previousStepIndex(2)).toBe(1);
    expect(previousStepIndex(0)).toBe(0);
  });
});

describe("summary and saving", () => {
  const state = { selectedIds: ["a", "b", "c"], startsOn: "2027-01-01", endsOn: "2027-01-04" };
  const picked = QUESTIONS.slice(0, 2);

  it("counts assignments (one each) and answers (participants × questions)", () => {
    expect(inventorySummary(data(), BASELINE, state, 53)).toEqual([
      { label: "Tür", value: "Başlangıç envanteri" },
      { label: "Sprint", value: "Sprint 1 · Marketplace" },
      { label: "Soru sayısı", value: "53 soru" },
      { label: "Katılımcı", value: "3 kişi" },
      { label: "Toplam atama", value: "3 atama (her katılımcı kendini)" },
      { label: "Toplam yanıt", value: "159 yanıt (3 × 53)" },
      { label: "Ekip dağılımı", value: "Divizyon Günlüğü: 2 kişi · Marketplace: 1 kişi" },
      { label: "Süre", value: "1 Oca – 4 Oca" },
    ]);
  });

  it("plans one draft per squad with a selected participant, with the picked questions, on the active sprint", () => {
    const result = inventorySaveability(data(), BASELINE, { ...state, selectedIds: ["a", "b"] }, picked, NOW);
    expect(result).toEqual({
      ok: true,
      plan: [
        {
          squadId: 1,
          squadName: "Divizyon Günlüğü",
          participantIds: ["a", "b"],
          questionIds: ["q1", "q2"],
          input: {
            source: "baseline_inventory",
            sprintId: "11",
            teamId: "1",
            startsAt: "2027-01-01T09:00",
            endsAt: "2027-01-04T18:00",
          },
        },
      ],
    });
  });

  it("leaves the questions of an end inventory to the database", () => {
    const result = inventorySaveability(data(END), END, state, picked, NOW);
    expect(result.ok && result.plan.map((item) => [item.input.source, item.questionIds])).toEqual([
      ["end_inventory", null],
      ["end_inventory", null],
    ]);
  });

  it("refuses without questions, people or valid dates", () => {
    const check = (change: object, questions = picked) => inventorySaveability(data(), BASELINE, { ...state, ...change }, questions, NOW);
    expect(check({}, [])).toEqual({ ok: false, reason: "En az bir soru seç." });
    expect(check({ selectedIds: [] })).toEqual({ ok: false, reason: "En az bir katılımcı seç." });
    expect(check({ endsOn: "2026-12-01" })).toEqual({ ok: false, reason: "Bitiş, açılıştan sonra olmalıdır." });
  });
});

describe("routing and loading", () => {
  it("opens for ?tur=envanter and links back to the iteration", () => {
    expect(isInventoryCreateRequest({ tur: "envanter" })).toBe(true);
    expect(isInventoryCreateRequest({ tur: "sprint" })).toBe(false);
    expect(inventoryBackLink({ id: 8, name: "Güz 2026 Dönemi" })).toEqual({ href: "/donemler?donem=8", label: "Güz 2026 Dönemi" });
  });

  function deps(overrides: Partial<LoadInventoryCreateDeps> = {}): LoadInventoryCreateDeps {
    return {
      authorize: vi.fn(async () => ({ ok: true as const, userId: "u" })),
      listIterations: vi.fn(async () => [{ id: 8, name: "Güz 2026 Dönemi", startsOn: "2026-11-16", endsOn: "2027-01-08" }]),
      listSprints: vi.fn(async () => [{ id: 11, name: "Marketplace", startsOn: "2026-12-21", endsOn: "2027-01-01" }]),
      listSprintSquadIds: vi.fn(async () => [1, 1]),
      listActiveSquadIds: vi.fn(async () => [1, 1, 4]),
      listSquads: vi.fn(async () => [{ id: 1, name: "Divizyon Günlüğü" }]),
      listSquadMembers: vi.fn(async () => [{ squadId: 1, userId: "a" }]),
      listUsers: vi.fn(async () => [{ id: "a", name: "Ayşe", surname: "Kaya" }]),
      listSprintInventories: vi.fn(async () => []),
      readBaseline: vi.fn(async () => ({ questionIds: ["q1"], participantIds: ["a"] })),
      ...overrides,
    };
  }

  it("checks the role before reading anything", async () => {
    const d = deps({ authorize: vi.fn(async () => ({ ok: false as const, message: "Yetkin yok." })) });
    expect(await loadInventoryCreate(d, undefined)).toEqual({ ok: false, message: "Yetkin yok." });
    expect(d.listIterations).not.toHaveBeenCalled();
  });

  it("loads the iteration's squads, people and the active sprint's next inventory", async () => {
    const d = deps();
    const result = await loadInventoryCreate(d, 8, NOW);
    if (!result.ok) throw new Error(result.message);
    expect(result.data.squads).toEqual([{ id: 1, name: "Divizyon Günlüğü", members: [{ id: "a", name: "Ayşe Kaya" }] }]);
    expect(result.data.phase).toMatchObject({ kind: "open", source: "baseline_inventory", sprint: { id: 11 } });
    expect(d.listSprintInventories).toHaveBeenCalledWith(11);
    expect(d.readBaseline).not.toHaveBeenCalled();
    expect(d.listSquads).toHaveBeenCalledWith([1]);
    expect(d.listActiveSquadIds).not.toHaveBeenCalled();
    expect(result.data.listsAllSquads).toBeUndefined();
  });

  it("reads the closed baselines for an end inventory", async () => {
    const d = deps({
      listSprintInventories: vi.fn(async () => [{ id: "p1", source: "baseline_inventory", status: "closed", teamId: 1, hasAssignments: true }]),
    });
    const result = await loadInventoryCreate(d, 8, NOW);
    expect(result.ok && result.data.phase).toMatchObject({ source: "end_inventory", questionIds: ["q1"], participantIds: ["a"] });
    expect(d.readBaseline).toHaveBeenCalledWith(["p1"]);
  });

  it("offers only the left over draft's squad, with the other squads' questions", async () => {
    const d = deps({
      listSprintInventories: vi.fn(async () => [
        { id: "p1", source: "baseline_inventory", status: "active", teamId: 1, hasAssignments: true },
        { id: "p4", source: "baseline_inventory", status: "draft", teamId: 4, hasAssignments: false },
      ]),
      listSquads: vi.fn(async () => [{ id: 1, name: "Divizyon Günlüğü" }, { id: 4, name: "Marketplace" }]),
      // "a" is in both squads: already asked in the first one.
      listSquadMembers: vi.fn(async () => [{ squadId: 1, userId: "a" }, { squadId: 4, userId: "a" }, { squadId: 4, userId: "b" }]),
      listUsers: vi.fn(async () => [{ id: "a", name: "Ayşe", surname: "Kaya" }, { id: "b", name: "Bora", surname: "Işık" }]),
    });
    const result = await loadInventoryCreate(d, 8, NOW);
    if (!result.ok) throw new Error(result.message);
    // The draft's squad has no evaluation in the iteration yet, and is still listed.
    expect(d.listSquads).toHaveBeenCalledWith([1, 4]);
    expect(d.readBaseline).toHaveBeenCalledWith(["p1"]);
    expect(result.data.squads).toEqual([{ id: 4, name: "Marketplace", members: [{ id: "b", name: "Bora Işık" }] }]);
    expect(result.data.phase).toMatchObject({ kind: "open", questionIds: ["q1"], participantIds: null, leftOver: true });
  });

  it("opens nothing while the baseline goes on, or without a sprint", async () => {
    const going = await loadInventoryCreate(
      deps({ listSprintInventories: vi.fn(async () => [{ id: "p1", source: "baseline_inventory", status: "active", teamId: 1, hasAssignments: true }]) }),
      8,
      NOW,
    );
    expect(going.ok && going.data.phase).toMatchObject({ kind: "blocked", reason: PHASE_MESSAGES.baselineOpen, sprint: { id: 11 } });
    const none = await loadInventoryCreate(deps({ listSprints: vi.fn(async () => []) }), 8, NOW);
    expect(none.ok && none.data.phase).toEqual({ kind: "blocked", reason: PHASE_MESSAGES.noSprint, sprint: null });
  });

  it("offers every active squad when the iteration has no evaluation yet", async () => {
    const d = deps({ listSprintSquadIds: vi.fn(async () => []) });
    const result = await loadInventoryCreate(d, 8, NOW);
    if (!result.ok) throw new Error(result.message);
    expect(d.listSquads).toHaveBeenCalledWith([1, 4]);
    expect(result.data.listsAllSquads).toBe(true);
    expect(initialInventoryState(result.data).selectedIds).toEqual(["a"]);
  });

  it("gives a generic message on errors", async () => {
    const logError = vi.fn();
    const result = await loadInventoryCreate(deps({ listSprints: vi.fn(async () => Promise.reject(new Error("db"))), logError }), 8, NOW);
    expect(result).toEqual({ ok: false, message: "Envanter bilgileri yüklenemedi. Lütfen sayfayı yenile." });
    expect(logError).toHaveBeenCalled();
  });
});

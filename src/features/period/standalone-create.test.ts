import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ActionResult } from "@/lib/action-result";
import { RATER_TYPES } from "@/lib/rater-types";

import type { CreatePeriodResult } from "./create-period";
import type { PeriodFormInput, PeriodFormValues } from "./schemas";
import type { SprintWizardSaveDeps } from "./sprint-wizard-save";
import {
  addCustomForm,
  allShownSelected,
  filterFormsByQuestionType,
  formQuestionTypes,
  QUESTION_TYPE_FILTER_MESSAGES,
  QUESTION_TYPE_FILTERS,
  readyFormQuestionTypes,
  clampStandaloneStep,
  firstIncompleteStep,
  restoredStandaloneStep,
  STANDALONE_STEPS,
  standaloneStepMissing,
  AUDIENCE_MODES,
  CUSTOM_AUDIENCE_NOTE,
  CUSTOM_FORM_ID,
  CUSTOM_FORM_MESSAGES,
  customFormId,
  isCustomFormId,
  nextCustomFormId,
  takenFormNames,
  CUSTOM_SUBJECT_NOTE,
  customFormPickerRelation,
  formEditStart,
  formPickerRelation,
  bankPickerRelations,
  readyFormSources,
  removeCustomForm,
  removeStandaloneForm,
  saveFormEdit,
  saveStandaloneCustomForm,
  locksAfterSave,
  standaloneFormPreview,
  selectAllPeopleLabel,
  selectStandaloneForm,
  standaloneForms,
  toggleShownPeople,
  validateCustomForm,
  addDays,
  appendNameSuggestion,
  applyQuickDuration,
  applySprintSuggestion,
  canAppendNameSuggestion,
  DEFAULT_ENDS_TIME,
  DEFAULT_STARTS_TIME,
  endsBeforeStart,
  evaluationNameError,
  evaluationNameSchema,
  istanbulToday,
  nameCounterLabel,
  nameSprint,
  QUICK_DURATIONS,
  sprintShortName,
  sprintSuggestion,
  STANDALONE_NAME_MESSAGES,
  suggestionSprint,
  audienceCount,
  buildStandaloneCreateData,
  durationLabel,
  filterPeople,
  INITIAL_STANDALONE_STATE,
  INVENTORY_FORM_ID,
  isStandaloneCreateRequest,
  iterationShortName,
  loadStandaloneCreate,
  missingFields,
  chooseSprints,
  chosenSquadIds,
  INVENTORY_SCOPE_NOTE,
  inventorySavedMessage,
  SEND_UNAVAILABLE_NOTE,
  inventorySaveNote,
  saveStandaloneInventory,
  SPRINT_FIRST_MESSAGE,
  squadsOfSprints,
  customQuestionFit,
  END_IN_PAST_MESSAGE,
  endsInPast,
  NO_FITTING_QUESTION_MESSAGE,
  sprintScopeSquadIds,
  unfitQuestionsWarning,
  audienceIds,
  squadRounds,
  INVENTORY_SUBJECT_NOTE,
  MULTI_FORM_NOTE,
  NO_FORM_QUESTIONS_MESSAGE,
  combinedFormQuestionIds,
  formQuestions,
  toggleStandaloneForm,
  selectedForms,
  combinedQuestionCount,
  withoutInventoryAmongOthers,
  INVENTORY_ALONE_NOTE,
  SUBJECTS,
  SUBJECT_OPTIONS,
  unfitFormWarning,
  unfitFormWarnings,
  questionCountLabel,
  standaloneBackLink,
  standaloneSaveability,
  standaloneSummary,
  suggestedEvaluationName,
  toCreatePeriodInput,
  type LoadStandaloneCreateDeps,
  type StandaloneCreateData,
  type StandaloneState,
  customSubjectTypes,
  firstSubject,
  orderedSubjects,
  toggleSubject,
} from "./standalone-create";
import { RELATION_OPTIONS } from "./standalone-relation-preview";

// "Bitiş geçmişte olamaz" (068) reads the clock: the dates below are in the future of this one.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-01T09:00:00+03:00"));
});
afterEach(() => {
  vi.useRealTimers();
});

const DATA: StandaloneCreateData = buildStandaloneCreateData({
  iteration: { id: 8, name: "Güz 2026 Dönemi" },
  sprintRows: [
    { id: 10, name: "360° Değerlendirme", startsOn: "2026-12-07", endsOn: "2026-12-18" },
    { id: 9, name: "Divizyon Günlüğü", startsOn: "2026-11-23", endsOn: "2026-12-04" },
  ],
  sprintSquadIds: { 9: [1, 2], 10: [2] },
  squadRows: [
    { id: 2, name: "Marketplace" },
    { id: 1, name: "Divizyon Günlüğü" },
  ],
  memberRows: [
    { squadId: 1, userId: "a" },
    { squadId: 1, userId: "b" },
    { squadId: 2, userId: "c" },
    { squadId: 2, userId: "b" },
  ],
  mentorIds: ["m1", "m2", "m1"],
  userRows: [
    { id: "a", name: "Ayşe", surname: "Kaya" },
    { id: "b", name: "Bora", surname: "Işık" },
    { id: "c", name: "Cem", surname: "Uçar" },
    { id: "m1", name: "Mehmet", surname: "Mentor" },
    { id: "m2", name: "Melis", surname: "Mentor" },
  ],
  inventoryCount: 53,
  typeCounts: { progress_survey: 6, self: 4 },
});

/** The first custom form's id (067). */
const C1 = customFormId(1);

function state(patch: Partial<StandaloneState> = {}): StandaloneState {
  return { ...INITIAL_STANDALONE_STATE, ...patch };
}

const COMPLETE = state({
  formIds: [INVENTORY_FORM_ID],
  audienceMode: "squad",
  sprintIds: [9],
  squadIds: [1],
  subjects: ["self"],
  name: "Ana envanter · Güz 2026",
  startsOn: "2026-11-24",
  endsOn: "2026-11-26",
});

describe("buildStandaloneCreateData", () => {
  it("lists Ana envanter first, then the type forms with the questions they are saved with", () => {
    // 079: a type form counts its bank questions (none loaded here), not the sprint periods' count.
    expect(DATA.forms.map((form) => [form.id, form.questionCount])).toEqual([
      ["inventory", 53],
      ["progress_survey", 0],
      ["self", 0],
      ["teammate", 0],
      ["lead", 0],
      ["technical_lead", 0],
      ["mentor", 0],
    ]);
  });

  it("numbers sprints by start date and sorts squads, people and mentors by name", () => {
    expect(DATA.sprints.map((sprint) => sprint.label)).toEqual([
      "Sprint 1 · Divizyon Günlüğü",
      "Sprint 2 · 360° Değerlendirme",
    ]);
    expect(DATA.squads.map((squad) => [squad.name, squad.memberIds])).toEqual([
      ["Divizyon Günlüğü", ["a", "b"]],
      ["Marketplace", ["c", "b"]],
    ]);
    expect(DATA.people.map((person) => person.name)).toEqual(["Ayşe Kaya", "Bora Işık", "Cem Uçar"]);
    expect(DATA.mentors.map((mentor) => mentor.name)).toEqual(["Mehmet Mentor", "Melis Mentor"]);
  });

  it("leaves out people without an active user row", () => {
    const data = buildStandaloneCreateData({
      iteration: { id: 8, name: "Güz 2026 Dönemi" },
      sprintRows: [],
      sprintSquadIds: {},
      squadRows: [{ id: 1, name: "Divizyon Günlüğü" }],
      memberRows: [
        { squadId: 1, userId: "a" },
        { squadId: 1, userId: "inactive" },
      ],
      mentorIds: ["m1", "inactive-mentor"],
      userRows: [
        { id: "a", name: "Ayşe", surname: "Kaya" },
        { id: "m1", name: "Mehmet", surname: "Mentor" },
      ],
      inventoryCount: 0,
      typeCounts: {},
    });
    expect(data.squads[0]?.memberIds).toEqual(["a"]);
    expect(data.people.map((person) => person.id)).toEqual(["a"]);
    expect(data.mentors.map((mentor) => mentor.id)).toEqual(["m1"]);
  });
});

describe("names and labels", () => {
  it("shortens the iteration name and suggests '<form> · <iteration>'", () => {
    expect(iterationShortName("Güz 2026 Dönemi")).toBe("Güz 2026");
    expect(iterationShortName("Demo arşivi")).toBe("Demo arşivi");
    expect(suggestedEvaluationName({ name: "Ana envanter" }, "Güz 2026 Dönemi")).toBe("Ana envanter · Güz 2026");
    expect(suggestedEvaluationName({ name: "Ana envanter" }, null)).toBe("Ana envanter");
    expect(suggestedEvaluationName(null, "Güz 2026 Dönemi")).toBe("");
  });

  it("formats question counts and durations", () => {
    expect(questionCountLabel(53)).toBe("53 soru");
    expect(questionCountLabel(0)).toBe("soru yok");
    expect(durationLabel("2026-12-23", "2026-12-25")).toBe("23 Ara – 25 Ara");
    expect(durationLabel("2027-01-04", "")).toBe("4 Oca – ?");
    expect(durationLabel("", "")).toBe("Seçilmedi");
  });

  it("opens only for ?tur=bagimsiz", () => {
    expect(isStandaloneCreateRequest({ tur: "bagimsiz" })).toBe(true);
    expect(isStandaloneCreateRequest({ tur: ["bagimsiz"] })).toBe(true);
    expect(isStandaloneCreateRequest({ kaynak: "bagimsiz" })).toBe(false);
    expect(isStandaloneCreateRequest({ tur: "sprint" })).toBe(false);
  });

  it("links back to the iteration's period list", () => {
    expect(standaloneBackLink({ id: 8, name: "Güz 2026 Dönemi" })).toEqual({
      href: "/donemler?donem=8",
      label: "Güz 2026 Dönemi",
    });
    expect(standaloneBackLink(null).label).toBe("Değerlendirme dönemleri");
  });
});

describe("audienceCount", () => {
  it("counts each person once for every mode", () => {
    expect(audienceCount(state(), DATA)).toBe(0);
    expect(audienceCount(state({ audienceMode: "sprint", sprintIds: [10] }), DATA)).toBe(2);
    expect(audienceCount(state({ audienceMode: "sprint", sprintIds: [9, 10] }), DATA)).toBe(3);
    expect(audienceCount(state({ audienceMode: "squad", sprintIds: [9], squadIds: [1, 2] }), DATA)).toBe(3);
    expect(audienceCount(state({ audienceMode: "squad", sprintIds: [9], squadIds: [] }), DATA)).toBe(0);
    expect(audienceCount(state({ audienceMode: "person", personIds: ["a", "a", "zz"] }), DATA)).toBe(1);
    expect(audienceCount(state({ audienceMode: "mentors" }), DATA)).toBe(2);
  });

  it("filters people by name or squad, ignoring Turkish case", () => {
    expect(filterPeople(DATA.people, "ışık").map((person) => person.id)).toEqual(["b"]);
    expect(filterPeople(DATA.people, "market").map((person) => person.id)).toEqual(["c"]);
    expect(filterPeople(DATA.people, "  ")).toHaveLength(3);
  });
});

describe("standaloneSummary", () => {
  it("shows 'Seçilmedi' until filled in", () => {
    expect(standaloneSummary(state(), DATA)).toEqual({
      form: "Seçilmedi",
      audience: "0 kişi",
      subject: "Seçilmedi",
      duration: "Seçilmedi",
      viewers: "Yalnız program ekibi",
    });
  });

  it("names the form, subject person and dates", () => {
    const summary = standaloneSummary(
      state({ formIds: ["self"], subjects: ["person"], subjectPersonId: "m1", startsOn: "2026-12-23", endsOn: "2026-12-25" }),
      DATA,
    );
    // 079: the count is always shown; this form has no bank question here.
    expect(summary.form).toBe("Öz değerlendirme · soru yok");
    expect(summary.subject).toBe("Belirli bir kişi: Mehmet Mentor");
    expect(summary.duration).toBe("23 Ara – 25 Ara");
  });
});

describe("missingFields and standaloneSaveability", () => {
  it("lists every missing field of an empty form", () => {
    expect(missingFields(state(), DATA)).toEqual([
      "Form seç.",
      "En az bir sprint seç.",
      "Değerlendirme ilişkisini seç.",
      "Değerlendirme adını yaz.",
      "Açılış tarihini seç.",
      "Bitiş tarihini seç.",
    ]);
  });

  it("asks for a selection in the picker modes, a subject person and a later end date", () => {
    const missing = missingFields(
      state({ ...COMPLETE, audienceMode: "sprint", sprintIds: [], subjects: ["person"], endsOn: "2026-11-24", endsTime: "09:00" }),
      DATA,
    );
    expect(missing).toEqual([
      "En az bir sprint seç.",
      "Değerlendirilecek kişiyi seç.",
      "Bitiş, açılıştan sonra olmalı.",
    ]);
  });

  it("saves only Ana envanter + Kendisi for one squad inside a sprint", () => {
    expect(standaloneSaveability(COMPLETE, DATA)).toEqual({
      kind: "inventory",
      pairs: [{ sprintId: 9, squadId: 1, sprintLabel: "Sprint 1 · Divizyon Günlüğü", squadName: "Divizyon Günlüğü" }],
    });
  });

  it("is a preview for other subjects and for people or mentors; the opening date picks no sprint (076, 083)", () => {
    // 075 EK: a ready type form is saved like a custom form; without bank questions it cannot be.
    expect(standaloneSaveability({ ...COMPLETE, formIds: ["self"] }, DATA)).toEqual({
      kind: "incomplete",
      missing: [NO_FORM_QUESTIONS_MESSAGE],
    });
    expect(standaloneSaveability({ ...COMPLETE, subjects: ["program"] }, DATA)).toEqual({
      kind: "preview",
      reason: INVENTORY_SUBJECT_NOTE,
    });
    expect(standaloneSaveability({ ...COMPLETE, audienceMode: "mentors" }, DATA)).toEqual({
      kind: "preview",
      reason: INVENTORY_SCOPE_NOTE,
    });
    expect(standaloneSaveability({ ...COMPLETE, audienceMode: "person", personIds: ["a"] }, DATA)).toEqual({
      kind: "preview",
      reason: INVENTORY_SCOPE_NOTE,
    });
    // 076: the chosen sprint is the period's sprint, whatever the opening date.
    expect(standaloneSaveability({ ...COMPLETE, startsOn: "2026-12-05", endsOn: "2026-12-06" }, DATA)).toMatchObject({
      kind: "inventory",
      pairs: [{ sprintId: 9, squadId: 1 }],
    });
  });

  it("is incomplete while anything is missing", () => {
    const result = standaloneSaveability({ ...COMPLETE, name: "  " }, DATA);
    expect(result).toEqual({ kind: "incomplete", missing: ["Değerlendirme adını yaz."] });
  });

  it("builds the createPeriodAction input in Turkey time", () => {
    const target = standaloneSaveability(COMPLETE, DATA);
    if (target.kind !== "inventory") throw new Error("expected inventory");
    expect(toCreatePeriodInput(COMPLETE, target.pairs[0]!)).toEqual({
      source: "baseline_inventory",
      sprintId: "9",
      teamId: "1",
      startsAt: "2026-11-24T09:00",
      endsAt: "2026-11-26T18:00",
    });
  });

  it("writes the chosen times (055)", () => {
    const chosen = { ...COMPLETE, startsTime: "10:30", endsTime: "17:45" };
    const target = standaloneSaveability(chosen, DATA);
    if (target.kind !== "inventory") throw new Error("expected inventory");
    expect(toCreatePeriodInput(chosen, target.pairs[0]!)).toMatchObject({
      startsAt: "2026-11-24T10:30",
      endsAt: "2026-11-26T17:45",
    });
  });
});

describe("name and dates card (055)", () => {
  it("starts with 09:00 and 18:00", () => {
    expect(INITIAL_STANDALONE_STATE).toMatchObject({ startsTime: DEFAULT_STARTS_TIME, endsTime: DEFAULT_ENDS_TIME });
    expect([DEFAULT_STARTS_TIME, DEFAULT_ENDS_TIME]).toEqual(["09:00", "18:00"]);
  });

  it("counts the name like the database and allows at most 60 characters", () => {
    expect(nameCounterLabel("Ana envanter · Güz 2026")).toBe("23 / 60");
    expect(nameCounterLabel("")).toBe("0 / 60");
    // An emoji is one character (code points), as char_length counts.
    expect(nameCounterLabel("😀😀")).toBe("2 / 60");
    expect(evaluationNameSchema.safeParse("a".repeat(60)).success).toBe(true);
    expect(evaluationNameError("a".repeat(61))).toBe(STANDALONE_NAME_MESSAGES.tooLong);
    expect(STANDALONE_NAME_MESSAGES.tooLong).toBe("Değerlendirme adı en fazla 60 karakter olabilir.");
    expect(evaluationNameError("   ")).toBe("Değerlendirme adını yaz.");
    expect(evaluationNameError("😀".repeat(60))).toBeNull();
    expect(missingFields({ ...COMPLETE, name: "a".repeat(61) }, DATA)).toEqual([STANDALONE_NAME_MESSAGES.tooLong]);
  });

  it("keeps the suggested name within 60 characters", () => {
    const name = suggestedEvaluationName({ name: "F".repeat(70) }, "Güz 2026 Dönemi");
    expect([...name]).toHaveLength(60);
  });

  it("'+ Başlangıç' and '+ Bitiş' add the word once and never pass 60", () => {
    const name = "Ana envanter · Güz 2026";
    expect(appendNameSuggestion(name, "Başlangıç")).toBe("Ana envanter · Güz 2026 · Başlangıç");
    expect(appendNameSuggestion(`${name} · Başlangıç`, "Başlangıç")).toBe(`${name} · Başlangıç`);
    expect(canAppendNameSuggestion(`${name} · Başlangıç`, "Başlangıç")).toBe(false);
    expect(appendNameSuggestion(`${name} · Başlangıç`, "Bitiş")).toBe(`${name} · Başlangıç · Bitiş`);
    expect(appendNameSuggestion("  ", "Bitiş")).toBe("Bitiş");
    // A word that only contains it is not the word itself.
    expect(appendNameSuggestion("Bitişik", "Bitiş")).toBe("Bitişik · Bitiş");
    const long = "a".repeat(55);
    expect(appendNameSuggestion(long, "Başlangıç")).toBe(long);
    expect(canAppendNameSuggestion(long, "Başlangıç")).toBe(false);
  });

  it("shortens sprint names for the suggestion", () => {
    expect(sprintShortName("Divizyon Günlüğü")).toBe("Günlük");
    expect(sprintShortName("360° Değerlendirme")).toBe("360°");
    expect(sprintShortName("Marketplace")).toBe("Marketplace");
    expect(sprintShortName("Program İzleme")).toBe("Program İzleme");
    expect(sprintSuggestion(2, "360° Değerlendirme")).toBe("Sprint 2 · 360°");
    expect(sprintSuggestion(3, "Sprint 3")).toBe("Sprint 3");
    expect(sprintSuggestion(null, "Marketplace")).toBe("Marketplace");
    expect(DATA.sprints.map((sprint) => sprint.suggestion)).toEqual(["Sprint 1 · Günlük", "Sprint 2 · 360°"]);
  });

  it("adds a sprint to the name and replaces an earlier one", () => {
    const [first, second] = DATA.sprints;
    if (!first || !second) throw new Error("expected two sprints");
    const name = "Ana envanter · Güz 2026";
    const withSecond = applySprintSuggestion(name, second, DATA.sprints);
    expect(withSecond).toBe("Ana envanter · Güz 2026 · Sprint 2 · 360°");
    expect(nameSprint(withSecond, DATA.sprints)?.id).toBe(second.id);
    // The same sprint again changes nothing; another one takes its place.
    expect(applySprintSuggestion(withSecond, second, DATA.sprints)).toBe(withSecond);
    expect(applySprintSuggestion(`${withSecond} · Başlangıç`, first, DATA.sprints)).toBe(
      "Ana envanter · Güz 2026 · Başlangıç · Sprint 1 · Günlük",
    );
    expect(nameSprint(name, DATA.sprints)).toBeNull();
    // Never past 60.
    const long = "a".repeat(50);
    expect(applySprintSuggestion(long, second, DATA.sprints)).toBe(long);
  });

  it("shows the sprint in the name, else the one holding the opening date, else the first", () => {
    expect(suggestionSprint({ name: "X · Sprint 1 · Günlük", startsOn: "2026-12-08" }, DATA.sprints)?.id).toBe(9);
    expect(suggestionSprint({ name: "X", startsOn: "2026-12-08" }, DATA.sprints)?.id).toBe(10);
    expect(suggestionSprint({ name: "X", startsOn: "" }, DATA.sprints)?.id).toBe(9);
    expect(suggestionSprint({ name: "X", startsOn: "" }, [])).toBeNull();
  });

  it("quick durations count from the opening date, else from today", () => {
    expect(QUICK_DURATIONS.map((item) => [item.label, item.days])).toEqual([
      ["3 gün", 3],
      ["5 gün", 5],
      ["1 hafta", 7],
      ["2 hafta", 14],
    ]);
    expect(applyQuickDuration({ startsOn: "2026-12-30" }, 3, "2026-12-21")).toEqual({
      startsOn: "2026-12-30",
      endsOn: "2027-01-02",
    });
    expect(applyQuickDuration({ startsOn: "" }, 14, "2026-12-21")).toEqual({
      startsOn: "2026-12-21",
      endsOn: "2027-01-04",
    });
    expect(addDays("2026-02-30", 1)).toBeNull();
    // Turkey time: 22:30 UTC on the 21st is already the 22nd in Istanbul.
    expect(istanbulToday(new Date("2026-12-21T22:30:00Z"))).toBe("2026-12-22");
  });

  it("checks the end against the opening with date and time", () => {
    const day = { ...COMPLETE, startsOn: "2026-11-24", endsOn: "2026-11-24" };
    expect(endsBeforeStart({ ...day, startsTime: "09:00", endsTime: "18:00" })).toBe(false);
    expect(endsBeforeStart({ ...day, startsTime: "09:00", endsTime: "09:00" })).toBe(true);
    expect(endsBeforeStart({ ...day, startsTime: "18:00", endsTime: "09:00" })).toBe(true);
    expect(missingFields({ ...day, startsTime: "18:00", endsTime: "09:00" }, DATA)).toEqual([
      "Bitiş, açılıştan sonra olmalı.",
    ]);
    expect(missingFields({ ...COMPLETE, startsTime: "", endsTime: "25:00" }, DATA)).toEqual([
      "Açılış saatini seç.",
      "Bitiş saatini seç.",
    ]);
  });
});

describe("loadStandaloneCreate", () => {
  function deps(overrides: Partial<LoadStandaloneCreateDeps> = {}): LoadStandaloneCreateDeps {
    return {
      authorize: vi.fn(async () => ({ ok: true as const, userId: "u" })),
      listIterations: vi.fn(async () => [{ id: 8, name: "Güz 2026 Dönemi", startsOn: "2026-11-16", endsOn: "2027-01-08" }]),
      listSprints: vi.fn(async () => [{ id: 9, name: "Divizyon Günlüğü", startsOn: "2026-11-23", endsOn: "2026-12-04" }]),
      listSprintPeriods: vi.fn(async () => [
        { sprintId: 9, teamId: 1, status: "closed", round: 1 },
        { sprintId: 9, teamId: 1, status: "active", round: 2 },
      ]),
      listSquads: vi.fn(async () => [{ id: 1, name: "Divizyon Günlüğü" }]),
      listSquadMembers: vi.fn(async () => [{ squadId: 1, userId: "a" }]),
      listMentorIds: vi.fn(async () => ["m1"]),
      listUsers: vi.fn(async () => [
        { id: "a", name: "Ayşe", surname: "Kaya" },
        { id: "m1", name: "Mehmet", surname: "Mentor" },
      ]),
      countInventoryQuestions: vi.fn(async () => 53),
      listInventoryQuestionTypes: vi.fn(async () => []),
      countSprintQuestionsByType: vi.fn(async () => ({ self: 4 })),
      readFormSources: vi.fn(async () => ({ periodQuestions: [], bankQuestions: [] })),
      ...overrides,
    };
  }

  it("checks permission before reading anything", async () => {
    const d = deps({ authorize: vi.fn(async () => ({ ok: false as const, message: "Yetkin yok." })) });
    expect(await loadStandaloneCreate(d, undefined)).toEqual({ ok: false, message: "Yetkin yok." });
    expect(d.listIterations).not.toHaveBeenCalled();
  });

  it("reads the requested iteration and its people", async () => {
    const d = deps();
    const result = await loadStandaloneCreate(d, 8, new Date("2026-12-20T10:00:00Z"));
    if (!result.ok) throw new Error(result.message);
    expect(result.data.iteration).toEqual({ id: 8, name: "Güz 2026 Dönemi" });
    expect(result.data.sprintSquadIds).toEqual({ 9: [1] });
    // 058: counted like the sprint wizard (roundsOf): 2 evaluations, 1 open, next is the 3rd.
    expect(result.data.sprintSquadRounds).toEqual({ 9: { 1: { existingCount: 2, openCount: 1, nextRound: 3 } } });
    expect(result.data.people.map((person) => person.name)).toEqual(["Ayşe Kaya"]);
    expect(result.data.mentors.map((mentor) => mentor.name)).toEqual(["Mehmet Mentor"]);
    expect(d.listUsers).toHaveBeenCalledWith(["a", "m1"]);
  });

  it("reads the inventory's and the sprint questions' types for the form filter (071)", async () => {
    const d = deps({
      listInventoryQuestionTypes: vi.fn(async () => ["scale" as const, "open_ended" as const]),
      readFormSources: vi.fn(async () => ({
        periodQuestions: [{ periodId: "p", raterTypes: ["self"], bankQuestionId: null, questionType: "multiple_choice" as const }],
        bankQuestions: [],
      })),
    });
    const result = await loadStandaloneCreate(d, 8);
    if (!result.ok) throw new Error(result.message);
    expect(d.listInventoryQuestionTypes).toHaveBeenCalledWith(8);
    const types = Object.fromEntries(result.data.forms.map((form) => [form.id, form.questionTypes]));
    expect(types).toMatchObject({ [INVENTORY_FORM_ID]: ["scale", "open_ended"], self: ["multiple_choice"], mentor: [] });
  });

  it("returns empty lists without an iteration and a generic message on errors", async () => {
    const empty = await loadStandaloneCreate(deps({ listIterations: vi.fn(async () => []) }), undefined);
    expect(empty).toEqual({
      ok: true,
      data: {
        iteration: null,
        forms: [],
        sprints: [],
        squads: [],
        sprintSquadIds: {},
        sprintSquadRounds: {},
        people: [],
        mentors: [],
        bankQuestions: {},
      },
    });

    const logError = vi.fn();
    const failed = await loadStandaloneCreate(
      deps({ listSprints: vi.fn(async () => Promise.reject(new Error("db"))), logError }),
      undefined,
    );
    expect(failed).toEqual({ ok: false, message: "Değerlendirme bilgileri yüklenemedi. Lütfen sayfayı yenile." });
    expect(logError).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// 053: custom form panel, "Hepsini seç", saving the custom form's questions

const Q1 = "0b6f3c2e-6d1a-4c1e-9a52-3f1d2b7c8e90";
const Q2 = "1c7f4d3f-7e2b-4d2f-8b63-4a2e3c8d9f01";
const Q3 = "2d8a5e4f-8f3c-4e3a-9c74-5b3f4d9e0a12";

describe("audience modes (053)", () => {
  it("has no 'Bütün katılımcılar' and starts on Sprint seç", () => {
    expect(AUDIENCE_MODES).toEqual(["sprint", "squad", "person", "mentors"]);
    expect(INITIAL_STANDALONE_STATE.audienceMode).toBe("sprint");
  });
});

describe("Hepsini seç", () => {
  it("selects the shown people, keeping earlier picks, then clears only them", () => {
    const shown = filterPeople(DATA.people, "kaya");
    expect(shown.map((person) => person.id)).toEqual(["a"]);
    expect(allShownSelected(["c"], shown)).toBe(false);
    expect(toggleShownPeople(["c"], shown)).toEqual(["c", "a"]);
    expect(allShownSelected(["c", "a"], shown)).toBe(true);
    expect(toggleShownPeople(["c", "a"], shown)).toEqual(["c"]);
  });

  it("selects everyone without a search and names the button by the state", () => {
    const everyone = filterPeople(DATA.people, "");
    const all = toggleShownPeople([], everyone);
    expect(all).toEqual(["a", "b", "c"]);
    expect(audienceCount(state({ audienceMode: "person", personIds: all }), DATA)).toBe(3);
    expect(selectAllPeopleLabel(allShownSelected(all, everyone))).toBe("Seçimi kaldır");
    expect(selectAllPeopleLabel(allShownSelected([], everyone))).toBe("Hepsini seç");
    expect(allShownSelected([], [])).toBe(false);
  });
});

describe("custom form", () => {
  it("validates the name and the questions with Turkish messages", () => {
    expect(validateCustomForm({ name: "  ", questionIds: [] })).toEqual({
      ok: false,
      fieldErrors: { name: CUSTOM_FORM_MESSAGES.nameRequired, questionIds: CUSTOM_FORM_MESSAGES.questionsRequired },
    });
    expect(validateCustomForm({ name: "x".repeat(121), questionIds: [Q1] })).toMatchObject({
      ok: false,
      fieldErrors: { name: CUSTOM_FORM_MESSAGES.nameTooLong },
    });
    expect(validateCustomForm({ name: " Sunum formu ", questionIds: [Q1, Q1, Q2] })).toEqual({
      ok: true,
      data: { name: "Sunum formu", questionIds: [Q1, Q2] },
    });
  });

  it("joins the list selected, names the evaluation, then can be removed", () => {
    const added = addCustomForm(state(), DATA, { name: "Sunum formu", questionIds: [Q1, Q2] });
    expect(added.formIds).toEqual([C1]);
    expect(added.name).toBe("Sunum formu · Güz 2026");
    const forms = standaloneForms(added, DATA);
    expect(forms.at(-1)).toEqual({ id: C1, name: "Sunum formu", description: "Özel form", questionCount: 2 });
    expect(standaloneSummary(added, DATA).form).toBe("Sunum formu · 2 soru");
    expect(missingFields(added, DATA)).not.toContain("Form seç.");

    const removed = removeCustomForm(added, C1);
    expect(removed).toMatchObject({ customForms: [], formIds: [], name: "" });
    expect(standaloneForms(removed, DATA)).toHaveLength(DATA.forms.length);
  });

  it("keeps another selected form and a written name when removed", () => {
    const added = addCustomForm(state({ name: "Benim adım", nameEdited: true }), DATA, { name: "F", questionIds: [Q1] });
    const other = selectStandaloneForm(added, DATA, "self");
    expect(removeCustomForm(other, C1)).toMatchObject({ formIds: ["self"], name: "Benim adım" });
  });

  it("starts the picker on the subject's relation", () => {
    expect(customFormPickerRelation("self")).toBe("self");
    expect(customFormPickerRelation("each_other")).toBe("teammate");
    expect(customFormPickerRelation("program")).toBeNull();
    expect(customFormPickerRelation(null)).toBeNull();
  });
});

describe("saving a custom form", () => {
  const CUSTOM = addCustomForm(
    state({ subjects: ["each_other"], audienceMode: "squad", sprintIds: [9], squadIds: [1, 2], startsOn: "2026-11-24", endsOn: "2027-11-26" }),
    DATA,
    { name: "Sunum formu", questionIds: [Q1, Q2] },
  );

  it("is a system period per sprint × squad for Kendisi / Birbirleri", () => {
    const target = standaloneSaveability(CUSTOM, DATA);
    if (target.kind !== "custom") throw new Error(`expected custom, got ${target.kind}`);
    expect(target.types).toEqual(["teammate"]);
    expect(target.questionIds).toEqual([Q1, Q2]);
    expect(target.sprints.map((sprint) => [sprint.id, sprint.displayName, sprint.squads.map((squad) => squad.teamId)])).toEqual([
      [9, "Sunum formu · Güz 2026", [1]],
      [9, "Sunum formu · Güz 2026", [2]],
    ]);

    const bySprint = standaloneSaveability({ ...CUSTOM, audienceMode: "sprint", sprintIds: [9, 10] }, DATA);
    if (bySprint.kind !== "custom") throw new Error("expected custom");
    expect(bySprint.sprints.map((sprint) => [sprint.id, sprint.squads[0]?.teamId])).toEqual([
      [9, 1],
      [9, 2],
      [10, 2],
    ]);
  });

  it("is a preview for other subjects and person/mentor audiences; the opening date does not matter (076)", () => {
    expect(standaloneSaveability({ ...CUSTOM, subjects: ["program"] }, DATA)).toEqual({ kind: "preview", reason: CUSTOM_SUBJECT_NOTE });
    expect(standaloneSaveability({ ...CUSTOM, audienceMode: "person", personIds: ["a"] }, DATA)).toEqual({
      kind: "preview",
      reason: CUSTOM_AUDIENCE_NOTE,
    });
    // 076: "Squad seç" pairs come from the chosen sprints, not from the opening date.
    expect(standaloneSaveability({ ...CUSTOM, startsOn: "2026-12-05" }, DATA).kind).toBe("custom");
  });

  function saveDeps() {
    const created: PeriodFormValues[] = [];
    const deps = {
      createPeriod: vi.fn(async (input: PeriodFormValues): Promise<CreatePeriodResult> => {
        created.push(input);
        return { ok: true, data: { id: `period-${created.length}` } } as CreatePeriodResult;
      }),
      addQuestions: vi.fn(async (): Promise<ActionResult<unknown>> => ({ ok: true, data: { addedCount: 2 } })),
      generateAssignments: vi.fn(async (): Promise<ActionResult<unknown>> => ({ ok: true, data: null })),
      startPeriod: vi.fn(async (): Promise<ActionResult<unknown>> => ({ ok: true, data: null })),
    } satisfies SprintWizardSaveDeps;
    return { deps, created };
  }

  it("'Formu gönder' creates the periods, writes the form's questions into each, then starts them", async () => {
    const target = standaloneSaveability(CUSTOM, DATA);
    if (target.kind !== "custom") throw new Error("expected custom");
    const { deps, created } = saveDeps();
    const outcome = await saveStandaloneCustomForm(CUSTOM, target, "send", deps);

    expect(created).toEqual([
      expect.objectContaining({ source: "system", sprintId: "9", teamId: "1", title: "Sunum formu · Güz 2026", relationGroups: ["peer"] }),
      expect.objectContaining({ source: "system", sprintId: "9", teamId: "2", relationGroups: ["peer"] }),
    ]);
    expect(created[0]).toMatchObject({ startsAt: "2026-11-24T09:00", endsAt: "2027-11-26T18:00" });
    // The chosen times go into every period (055).
    const timed = saveDeps();
    await saveStandaloneCustomForm({ ...CUSTOM, startsTime: "08:15", endsTime: "20:30" }, target, "draft", timed.deps);
    expect(timed.created[0]).toMatchObject({ startsAt: "2026-11-24T08:15", endsAt: "2027-11-26T20:30" });
    expect(deps.addQuestions.mock.calls).toEqual([
      [{ periodId: "period-1", bankQuestionIds: [Q1, Q2] }],
      [{ periodId: "period-2", bankQuestionIds: [Q1, Q2] }],
    ]);
    expect(deps.generateAssignments).toHaveBeenCalledTimes(2);
    expect(deps.startPeriod).toHaveBeenCalledTimes(2);
    expect(outcome.started).toHaveLength(2);
  });

  it("'Taslak kaydet' writes the questions but neither assigns nor starts", async () => {
    const target = standaloneSaveability(CUSTOM, DATA);
    if (target.kind !== "custom") throw new Error("expected custom");
    const { deps } = saveDeps();
    const outcome = await saveStandaloneCustomForm(CUSTOM, target, "draft", deps);
    expect(deps.addQuestions).toHaveBeenCalledTimes(2);
    expect(deps.generateAssignments).not.toHaveBeenCalled();
    expect(deps.startPeriod).not.toHaveBeenCalled();
    expect(outcome.created).toHaveLength(2);
  });

  it("is the next evaluation of a sprint × squad that already has one (058)", async () => {
    // Squad 1 already has two evaluations in sprint 9 (one still open); squad 2 has none.
    const withRounds: StandaloneCreateData = {
      ...DATA,
      sprintSquadRounds: { 9: { 1: { existingCount: 2, openCount: 1, nextRound: 3 } } },
    };
    const target = standaloneSaveability(CUSTOM, withRounds);
    if (target.kind !== "custom") throw new Error("expected custom");
    expect(target.sprints.map((sprint) => sprint.squads[0])).toEqual([
      expect.objectContaining({ teamId: 1, existingCount: 2, openCount: 1, nextRound: 3 }),
      expect.objectContaining({ teamId: 2, existingCount: 0, openCount: 0, nextRound: 1 }),
    ]);

    // Not skipped as a conflict: a new period is made next to the earlier ones.
    const { deps, created } = saveDeps();
    const outcome = await saveStandaloneCustomForm(CUSTOM, target, "draft", deps);
    expect(created.map((input) => [input.sprintId, input.teamId])).toEqual([
      ["9", "1"],
      ["9", "2"],
    ]);
    expect(outcome.conflicts).toEqual([]);
    // #212 (Efe): the planned pair keeps only its round; the counts stay on the squad (above).
    expect(outcome.created.map((pair) => [pair.teamId, pair.round])).toEqual([
      [1, 3],
      [2, 1],
    ]);
    // The round is not sent: the database gives the final one (trigger periods_set_round).
    expect(created[0]).not.toHaveProperty("round");
  });

  it("locks the screen once a save made a period, also after a partial save (068)", async () => {
    expect(locksAfterSave(0)).toBe(false);
    expect(locksAfterSave(1)).toBe(true);
    // A partial save: squad 1 made, squad 2 failed. Retrying would make squad 1 again.
    const target = standaloneSaveability(CUSTOM, DATA);
    if (target.kind !== "custom") throw new Error("expected custom");
    const { deps } = saveDeps();
    deps.createPeriod.mockResolvedValueOnce({ ok: true, data: { id: "p-1" } } as CreatePeriodResult);
    deps.createPeriod.mockResolvedValueOnce({ ok: false, message: "Kaydedilemedi." } as CreatePeriodResult);
    const outcome = await saveStandaloneCustomForm(CUSTOM, target, "send", deps);
    expect(outcome.created).toHaveLength(1);
    expect(locksAfterSave(outcome.created.length)).toBe(true);
  });

  it("does not start a period whose questions could not be written", async () => {
    const target = standaloneSaveability(CUSTOM, DATA);
    if (target.kind !== "custom") throw new Error("expected custom");
    const { deps } = saveDeps();
    deps.addQuestions.mockResolvedValueOnce({ ok: false, message: "Sorular döneme eklenemedi." });
    const outcome = await saveStandaloneCustomForm(CUSTOM, target, "send", deps);
    // The shared save's text (dev, K-2); no delete action is given, so the draft stays.
    expect(outcome.problems).toEqual([
      "Sprint 1 · Divizyon Günlüğü · Divizyon Günlüğü: sorular kopyalanamadı (Sorular döneme eklenemedi.); taslak dönem silinemedi, Değerlendirme dönemleri sayfasından sil.",
    ]);
    expect(outcome.started).toHaveLength(1);
    // That draft still exists: the screen locks on both periods, so a retry makes no second one.
    expect(outcome.created).toHaveLength(1);
    expect(outcome.madeCount).toBe(2);
    expect(locksAfterSave(outcome.madeCount)).toBe(true);
  });
});

describe("form card actions (054)", () => {
  const P1 = "7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
  const P2 = "8b2c3d4e-5f6a-4b7c-9d8e-0f1a2b3c4d5e";
  const SOURCES = {
    periodQuestions: [
      { periodId: P1, raterTypes: ["self"], bankQuestionId: Q1 },
      { periodId: P2, raterTypes: ["self"], bankQuestionId: Q1 },
      { periodId: P2, raterTypes: ["self", "teammate"], bankQuestionId: Q2 },
      // An archived bank question and a question not from the bank are not offered.
      { periodId: P2, raterTypes: ["self"], bankQuestionId: "archived" },
      { periodId: P2, raterTypes: ["self"], bankQuestionId: null },
    ],
    bankQuestions: [
      { id: Q1, body: "Q1", raterTypes: ["self"] },
      { id: Q2, body: "Q2", raterTypes: ["self", "teammate"] },
      { id: Q3, body: "Q3", raterTypes: ["lead"] },
    ],
  };
  const WITH_SOURCES = buildStandaloneCreateData({
    iteration: { id: 8, name: "Güz 2026 Dönemi" },
    sprintRows: [{ id: 9, name: "Divizyon Günlüğü", startsOn: "2026-11-23", endsOn: "2026-12-04" }],
    sprintSquadIds: { 9: [1] },
    squadRows: [{ id: 1, name: "Divizyon Günlüğü" }],
    memberRows: [{ squadId: 1, userId: "a" }],
    mentorIds: [],
    userRows: [{ id: "a", name: "Ayşe", surname: "Kaya" }],
    inventoryCount: 53,
    typeCounts: { self: 3, lead: 1 },
    formSources: SOURCES,
  });
  const form = (id: string) => WITH_SOURCES.forms.find((item) => item.id === id);

  it("finds a ready form's bank questions (from its sprint questions, else the bank)", () => {
    expect(readyFormSources("self", SOURCES)).toEqual({ bankQuestionIds: [Q1, Q2] });
    expect(readyFormSources("lead", SOURCES)).toEqual({ bankQuestionIds: [Q3] });
    expect(readyFormSources("mentor", SOURCES)).toEqual({ bankQuestionIds: [] });
    expect(readyFormSources("self", undefined)).toEqual({ bankQuestionIds: [] });
    expect(form(INVENTORY_FORM_ID)?.bankQuestionIds).toBeUndefined();
    expect(form("lead")).toMatchObject({ bankQuestionIds: [Q3] });
  });

  it("'Düzenle' starts from the ready form's name and questions, or from its copy", () => {
    const start = state();
    expect(formEditStart(start, WITH_SOURCES, "self")).toEqual({ name: "Öz değerlendirme", questionIds: [Q1, Q2] });
    expect(formEditStart(start, WITH_SOURCES, INVENTORY_FORM_ID)).toEqual({ name: "Ana envanter", questionIds: [] });
    expect(formEditStart(start, WITH_SOURCES, C1)).toBeNull();
    expect(formEditStart(start, WITH_SOURCES, "unknown")).toBeNull();
    const custom = addCustomForm(start, WITH_SOURCES, { name: "Sunum", questionIds: [Q3] });
    expect(formEditStart(custom, WITH_SOURCES, C1)).toEqual({ name: "Sunum", questionIds: [Q3] });
    const edited = saveFormEdit(start, WITH_SOURCES, "lead", { name: "Lead · kısa", questionIds: [Q3, Q1] });
    expect(formEditStart(edited, WITH_SOURCES, "lead")).toEqual({ name: "Lead · kısa", questionIds: [Q3, Q1] });
  });

  it("'Formu güncelle' makes a copy for this evaluation only: selected, renamed, the ready form unchanged", () => {
    const before = structuredClone(WITH_SOURCES.forms);
    const custom = addCustomForm(state(), WITH_SOURCES, { name: "Sunum", questionIds: [Q2] });
    const edited = saveFormEdit(custom, WITH_SOURCES, "lead", { name: "Lead · kısa", questionIds: [Q3, Q1] });
    // 075: the edited form joins the selection; the custom form stays selected.
    expect(edited.formIds).toEqual(["custom:1", "lead"]);
    expect(edited.formEdits).toEqual({ lead: { name: "Lead · kısa", questionIds: [Q3, Q1] } });
    expect(edited.customForms).toEqual([{ id: C1, name: "Sunum", questionIds: [Q2] }]);
    // The suggested name follows the first selected form (075).
    expect(edited.name).toBe("Sunum · Güz 2026");
    const card = standaloneForms(edited, WITH_SOURCES).find((item) => item.id === "lead");
    expect(card).toMatchObject({ name: "Lead · kısa", description: "Özel form", questionCount: 2 });
    // Both selected: names, then the combined question count (Q2, Q3, Q1).
    expect(standaloneSummary(edited, WITH_SOURCES).form).toBe("Sunum, Lead · kısa · 3 soru");
    const alone = saveFormEdit(state(), WITH_SOURCES, "lead", { name: "Lead · kısa", questionIds: [Q3, Q1] });
    expect(alone.name).toBe("Lead · kısa · Güz 2026");
    expect(standaloneSummary(alone, WITH_SOURCES).form).toBe("Lead · kısa · 2 soru");
    expect(WITH_SOURCES.forms).toEqual(before);
    // The custom form keeps 053's editing; an unknown form changes nothing.
    expect(saveFormEdit(edited, WITH_SOURCES, C1, { name: "Sunum 2", questionIds: [Q2] }).customForms).toEqual([
      { id: C1, name: "Sunum 2", questionIds: [Q2] },
    ]);
    expect(saveFormEdit(edited, WITH_SOURCES, "unknown", { name: "x", questionIds: [Q1] })).toBe(edited);
  });

  it("saves an edited ready form like the custom form, with the copy's questions", () => {
    const filled = state({
      subjects: ["self"],
      audienceMode: "squad", sprintIds: [9],
      squadIds: [1],
      startsOn: "2026-11-24",
      endsOn: "2026-11-26",
    });
    // Q2 is asked in "Kendisi" (self, teammate); Q3 only to leads (068: left out, not copied).
    const lead = saveFormEdit(filled, WITH_SOURCES, "lead", { name: "Lead · kısa", questionIds: [Q2, Q3] });
    expect(standaloneSaveability(lead, WITH_SOURCES)).toMatchObject({ kind: "custom", types: ["self"], questionIds: [Q2] });
    const inventory = saveFormEdit(filled, WITH_SOURCES, INVENTORY_FORM_ID, { name: "Envanter kopyası", questionIds: [Q1] });
    expect(standaloneSaveability(inventory, WITH_SOURCES)).toMatchObject({ kind: "custom", questionIds: [Q1] });
    // 075 EK: without a copy a ready form is saved with its bank questions, the
    // relation check (068) the same: Lead's Q3 is not asked in "Kendisi".
    expect(standaloneSaveability(selectStandaloneForm(filled, WITH_SOURCES, "lead"), WITH_SOURCES)).toEqual({
      kind: "incomplete",
      missing: [NO_FITTING_QUESTION_MESSAGE],
    });
    expect(standaloneSaveability(selectStandaloneForm(filled, WITH_SOURCES, "self"), WITH_SOURCES)).toMatchObject({
      kind: "custom",
      types: ["self"],
      questionIds: [Q1, Q2],
    });
  });

  it("'Sil' hides a ready form (with its copy), clears the selection and asks for a form again", () => {
    const edited = saveFormEdit(state(), WITH_SOURCES, "lead", { name: "Lead · kısa", questionIds: [Q3] });
    const removed = removeStandaloneForm(edited, "lead");
    expect(removed).toMatchObject({ formIds: [], name: "", hiddenFormIds: ["lead"], formEdits: {} });
    expect(standaloneForms(removed, WITH_SOURCES).map((item) => item.id)).not.toContain("lead");
    expect(missingFields(removed, WITH_SOURCES)).toContain("Form seç.");
    expect(WITH_SOURCES.forms.map((item) => item.id)).toContain("lead");
    // A hidden form can no longer be selected (it is not in the list).
    expect(standaloneSummary(selectStandaloneForm(removed, WITH_SOURCES, "lead"), WITH_SOURCES).form).toBe("Seçilmedi");

    const other = removeStandaloneForm(selectStandaloneForm(state({ name: "Benim", nameEdited: true }), WITH_SOURCES, "self"), "mentor");
    expect(other).toMatchObject({ formIds: ["self"], name: "Benim", hiddenFormIds: ["mentor"] });

    const custom = addCustomForm(state(), WITH_SOURCES, { name: "Sunum", questionIds: [Q1] });
    expect(removeStandaloneForm(custom, C1)).toMatchObject({ customForms: [], formIds: [], hiddenFormIds: [] });
  });

  it("'Önizle' reads a copy's picked questions, else the ready form's bank questions (#212 loader)", () => {
    const start = state({ subjects: ["each_other"] });
    expect(standaloneFormPreview(start, WITH_SOURCES, "self")).toEqual({
      typeKey: "self",
      label: "Öz değerlendirme",
      questionIds: [Q1, Q2],
      picked: null,
    });
    expect(standaloneFormPreview(start, WITH_SOURCES, "lead")?.questionIds).toEqual([Q3]);
    expect(standaloneFormPreview(start, WITH_SOURCES, "technical_lead")).toMatchObject({
      typeKey: "technical",
      questionIds: null,
    });
    expect(standaloneFormPreview(start, WITH_SOURCES, INVENTORY_FORM_ID)?.questionIds).toBeNull();

    const edited = saveFormEdit(start, WITH_SOURCES, "lead", { name: "Lead · kısa", questionIds: [Q3] });
    // 060: a copy's picked questions are read with every relation, shown for the subject's.
    expect(standaloneFormPreview(edited, WITH_SOURCES, "lead")).toEqual({
      typeKey: "lead",
      label: "Lead · kısa",
      questionIds: [Q3],
      picked: { relation: "teammate" },
    });
    const custom = addCustomForm(start, WITH_SOURCES, { name: "Sunum", questionIds: [Q1] });
    expect(standaloneFormPreview(custom, WITH_SOURCES, C1)).toEqual({
      typeKey: "teammate",
      label: "Sunum",
      questionIds: [Q1],
      picked: { relation: "teammate" },
    });
    const noSubject = addCustomForm(state(), WITH_SOURCES, { name: "Sunum", questionIds: [Q1] });
    expect(standaloneFormPreview(noSubject, WITH_SOURCES, C1)?.picked).toEqual({ relation: null });
    expect(standaloneFormPreview({ ...noSubject, subjects: ["program"] }, WITH_SOURCES, C1)?.picked).toEqual({
      relation: null,
    });
    expect(standaloneFormPreview(removeStandaloneForm(start, "self"), WITH_SOURCES, "self")).toBeNull();
  });

  it("starts the panel's bank picker on the ready form's relation, else the subject's", () => {
    expect(formPickerRelation("mentor", "self")).toBe("mentor");
    expect(formPickerRelation("lead", "self")).toBeNull();
    expect(formPickerRelation(INVENTORY_FORM_ID, "each_other")).toBe("teammate");
    expect(formPickerRelation(null, "self")).toBe("self");
    expect(formPickerRelation("progress_survey", "self")).toBeNull();
    expect(formPickerRelation("technical_lead", null)).toBeNull();
  });

  it("offers the picker every relation, the starting one first (dev's QuestionBankPicker `relations`)", () => {
    expect(bankPickerRelations("mentor")[0]).toBe("mentor");
    expect([...bankPickerRelations("mentor")].sort()).toEqual([...RATER_TYPES].sort());
    expect(new Set(bankPickerRelations("teammate")).size).toBe(RATER_TYPES.length);
    expect(bankPickerRelations(null)).toEqual([...RATER_TYPES]);
  });

  it("the loader reads the form sources of the iteration's sprints", async () => {
    const readFormSources = vi.fn(async () => SOURCES);
    const result = await loadStandaloneCreate(
      {
        authorize: vi.fn(async () => ({ ok: true as const, userId: "u" })),
        listIterations: vi.fn(async () => [{ id: 8, name: "Güz 2026 Dönemi", startsOn: "2026-11-16", endsOn: "2027-01-08" }]),
        listSprints: vi.fn(async () => [{ id: 9, name: "Divizyon Günlüğü", startsOn: "2026-11-23", endsOn: "2026-12-04" }]),
        listSprintPeriods: vi.fn(async () => []),
        listSquads: vi.fn(async () => []),
        listSquadMembers: vi.fn(async () => []),
        listMentorIds: vi.fn(async () => []),
        listUsers: vi.fn(async () => []),
        countInventoryQuestions: vi.fn(async () => 0),
        listInventoryQuestionTypes: vi.fn(async () => []),
        countSprintQuestionsByType: vi.fn(async () => ({})),
        readFormSources,
      },
      8,
    );
    if (!result.ok) throw new Error(result.message);
    expect(readFormSources).toHaveBeenCalledWith([9]);
    expect(result.data.forms.find((item) => item.id === "self")).toMatchObject({ bankQuestionIds: [Q1, Q2] });
  });

  describe("several custom forms (067)", () => {
    const A = { name: "vffutn", questionIds: [Q1] };
    const B = { name: "örnek 1", questionIds: [Q2, Q3] };
    const C = { name: "örnek 2", questionIds: [Q3] };
    const filled = state({
      subjects: ["self"],
      audienceMode: "squad", sprintIds: [9],
      squadIds: [1],
      startsOn: "2026-11-24",
      endsOn: "2026-11-26",
    });
    const three = () =>
      addCustomForm(addCustomForm(addCustomForm(filled, WITH_SOURCES, A), WITH_SOURCES, B), WITH_SOURCES, C);

    it("keeps every form made, after the ready forms in the order made; each new one joins the selection", () => {
      const made = three();
      expect(made.customForms.map((form) => [form.id, form.name])).toEqual([
        ["custom:1", "vffutn"],
        ["custom:2", "örnek 1"],
        ["custom:3", "örnek 2"],
      ]);
      expect(made.formIds).toEqual(["custom:1", "custom:2", "custom:3"]);
      const ids = standaloneForms(made, WITH_SOURCES).map((form) => form.id);
      expect(ids.slice(0, WITH_SOURCES.forms.length)).toEqual(WITH_SOURCES.forms.map((form) => form.id));
      expect(ids.slice(WITH_SOURCES.forms.length)).toEqual(["custom:1", "custom:2", "custom:3"]);
      expect(standaloneForms(made, WITH_SOURCES).at(-2)).toEqual({
        id: "custom:2",
        name: "örnek 1",
        description: "Özel form",
        questionCount: 2,
      });
    });

    it("selecting, editing or previewing one leaves the others in the list", () => {
      const made = three();
      const selected = selectStandaloneForm(made, WITH_SOURCES, "custom:1");
      expect(selected.customForms).toHaveLength(3);
      expect(selectStandaloneForm(selected, WITH_SOURCES, "self").customForms).toHaveLength(3);

      // Düzenle opens and saves the form it belongs to, in its place.
      expect(formEditStart(made, WITH_SOURCES, "custom:2")).toEqual({ name: "örnek 1", questionIds: [Q2, Q3] });
      const edited = saveFormEdit(made, WITH_SOURCES, "custom:2", { name: "örnek 1b", questionIds: [Q1] });
      expect(edited.customForms).toEqual([
        { id: "custom:1", ...A },
        { id: "custom:2", name: "örnek 1b", questionIds: [Q1] },
        { id: "custom:3", ...C },
      ]);
      expect(edited.formIds).toEqual(["custom:1", "custom:2", "custom:3"]);
      expect(saveFormEdit(made, WITH_SOURCES, "custom:9", { name: "x", questionIds: [Q1] })).toBe(made);

      // Önizle shows the form it belongs to.
      expect(standaloneFormPreview(made, WITH_SOURCES, "custom:1")).toMatchObject({ label: "vffutn", questionIds: [Q1] });
      expect(standaloneFormPreview(made, WITH_SOURCES, "custom:2")).toMatchObject({
        label: "örnek 1",
        questionIds: [Q2, Q3],
      });
    });

    it("'Sil' removes only that form; the next new form never reuses a live id", () => {
      const made = three();
      const removed = removeStandaloneForm(made, "custom:2");
      expect(removed.customForms.map((form) => form.id)).toEqual(["custom:1", "custom:3"]);
      // 075: it leaves the selection; the others stay selected.
      expect(removed.formIds).toEqual(["custom:1", "custom:3"]);
      const unselected = removeStandaloneForm({ ...made, formIds: ["custom:1"] }, "custom:1");
      expect(unselected).toMatchObject({ formIds: [], name: "" });
      expect(unselected.customForms.map((form) => form.id)).toEqual(["custom:2", "custom:3"]);
      // The first selected form removed: the suggested name follows the next one.
      expect(removeStandaloneForm(made, "custom:1", WITH_SOURCES)).toMatchObject({
        formIds: ["custom:2", "custom:3"],
        name: "örnek 1 · Güz 2026",
      });

      expect(addCustomForm(removed, WITH_SOURCES, { name: "yeni", questionIds: [Q1] }).formIds).toEqual([
        "custom:1",
        "custom:3",
        "custom:4",
      ]);
      expect(nextCustomFormId([])).toBe("custom:1");
      expect(nextCustomFormId([{ id: "custom:7" }, { id: "custom:2" }])).toBe("custom:8");
    });

    it("saves with the selected custom forms' questions only", () => {
      const made = three();
      const only = (id: string) => ({ ...made, formIds: [id] });
      expect(standaloneSaveability(only("custom:1"), WITH_SOURCES)).toMatchObject({
        kind: "custom",
        types: ["self"],
        questionIds: [Q1],
      });
      // 068: "örnek 1" keeps its "Kendisi" question; "örnek 2" (only a Lead question) cannot be saved.
      expect(standaloneSaveability(only("custom:2"), WITH_SOURCES)).toMatchObject({ kind: "custom", questionIds: [Q2] });
      expect(standaloneSaveability(only("custom:3"), WITH_SOURCES)).toEqual({
        kind: "incomplete",
        missing: [NO_FITTING_QUESTION_MESSAGE],
      });
      // 075: all three together, each question once, Q3 (Lead only) left out with a warning.
      expect(standaloneSaveability(made, WITH_SOURCES)).toMatchObject({ kind: "custom", questionIds: [Q1, Q2] });
    });

    it("tells custom form ids from ready ones", () => {
      expect(isCustomFormId("custom:3")).toBe(true);
      expect(isCustomFormId(CUSTOM_FORM_ID)).toBe(true);
      expect(isCustomFormId("self")).toBe(false);
      expect(isCustomFormId(null)).toBe(false);
    });

    it("refuses a name another form of the list (or a ready form) already has", () => {
      const made = three();
      const taken = takenFormNames(made, WITH_SOURCES, null);
      expect(validateCustomForm({ name: "  ÖRNEK   1 ", questionIds: [Q1] }, taken)).toEqual({
        ok: false,
        fieldErrors: { name: CUSTOM_FORM_MESSAGES.nameTaken },
      });
      expect(CUSTOM_FORM_MESSAGES.nameTaken).toBe("Bu adda bir form zaten var.");
      expect(validateCustomForm({ name: "Öz değerlendirme", questionIds: [Q1] }, taken)).toMatchObject({ ok: false });
      expect(validateCustomForm({ name: "örnek 3", questionIds: [Q1] }, taken)).toMatchObject({ ok: true });
      // A form keeps its own name when edited; a ready form's copy may keep the ready form's name.
      expect(
        validateCustomForm({ name: "örnek 1", questionIds: [Q1] }, takenFormNames(made, WITH_SOURCES, "custom:2")),
      ).toMatchObject({ ok: true });
      expect(
        validateCustomForm({ name: "Lead değerlendirmesi", questionIds: [Q1] }, takenFormNames(made, WITH_SOURCES, "lead")),
      ).toMatchObject({ ok: true });
      // A ready form renamed with Düzenle still keeps its own name from others.
      const renamed = saveFormEdit(made, WITH_SOURCES, "lead", { name: "Lead · kısa", questionIds: [Q3] });
      const others = takenFormNames(renamed, WITH_SOURCES, null);
      expect(others).toContain("Lead değerlendirmesi");
      expect(others).toContain("Lead · kısa");
    });
  });
  describe("several forms selected (075)", () => {
    const filled = state({
      subjects: ["self"],
      audienceMode: "squad", sprintIds: [9],
      squadIds: [1],
      startsOn: "2026-11-24",
      endsOn: "2026-11-26",
    });
    const pick = (st: StandaloneState, ...ids: string[]) =>
      ids.reduce((current, id) => toggleStandaloneForm(current, WITH_SOURCES, id), st);

    it("a card click selects a form or takes it out; the others stay, in the order selected", () => {
      const two = pick(state(), "self", "teammate");
      expect(two.formIds).toEqual(["self", "teammate"]);
      // The suggested name follows the first selected form.
      expect(two.name).toBe("Öz değerlendirme · Güz 2026");
      const out = toggleStandaloneForm(two, WITH_SOURCES, "self");
      expect(out.formIds).toEqual(["teammate"]);
      expect(out.name).toBe("Akran değerlendirmesi · Güz 2026");
      expect(toggleStandaloneForm(out, WITH_SOURCES, "teammate")).toMatchObject({ formIds: [], name: "" });
      // A written name is never replaced.
      const named = pick(state({ name: "Benim adım", nameEdited: true }), "self", "teammate", "self");
      expect(named).toMatchObject({ formIds: ["teammate"], name: "Benim adım" });
      expect(selectedForms(two, WITH_SOURCES).map((form) => form.name)).toEqual([
        "Öz değerlendirme",
        "Akran değerlendirmesi",
      ]);
      // "Yeni form hazırla" adds to the selection.
      expect(addCustomForm(two, WITH_SOURCES, { name: "Sunum", questionIds: [Q1] }).formIds).toEqual([
        "self",
        "teammate",
        "custom:1",
      ]);
    });

    it("gives each form its questions: own, the copy's or the ready form's bank questions; Ana envanter none", () => {
      const custom = addCustomForm(filled, WITH_SOURCES, { name: "Sunum", questionIds: [Q3, Q1] });
      expect(formQuestions(custom, WITH_SOURCES, "custom:1")).toEqual([Q3, Q1]);
      expect(formQuestions(custom, WITH_SOURCES, "self")).toEqual([Q1, Q2]);
      expect(formQuestions(custom, WITH_SOURCES, "lead")).toEqual([Q3]);
      expect(formQuestions(custom, WITH_SOURCES, "mentor")).toEqual([]);
      expect(formQuestions(custom, WITH_SOURCES, INVENTORY_FORM_ID)).toBeNull();
      const copy = saveFormEdit(custom, WITH_SOURCES, INVENTORY_FORM_ID, { name: "Envanter kopyası", questionIds: [Q2] });
      expect(formQuestions(copy, WITH_SOURCES, INVENTORY_FORM_ID)).toEqual([Q2]);
    });

    it("saves the selected forms as one form: their questions in order, each once, the relation check on all", () => {
      const both = pick(filled, "self", "lead");
      const custom = addCustomForm(both, WITH_SOURCES, { name: "Sunum", questionIds: [Q2, Q3] });
      expect(combinedFormQuestionIds(custom, WITH_SOURCES)).toEqual([Q1, Q2, Q3]);
      expect(combinedQuestionCount(custom, WITH_SOURCES)).toBe(3);
      const saved = standaloneSaveability(custom, WITH_SOURCES);
      // Q3 is a Lead question: not asked in "Kendisi" (068), named in the warning.
      expect(saved).toMatchObject({ kind: "custom", types: ["self"], questionIds: [Q1, Q2] });
      if (saved.kind !== "custom") throw new Error("expected custom");
      // 079: the Lead form (only Q3) is named, then 068's per question warning.
      expect(saved.warnings).toHaveLength(2);
      expect(saved.warnings[0]).toBe(unfitFormWarning("Lead değerlendirmesi"));
      expect(saved.warnings[0]).toBe("Lead değerlendirmesi formunun soruları seçilen ilişkiye uymuyor; sorulmayacak.");
      // One period per sprint × squad, as with one form; the summary counts the 2 saved.
      expect(saved.sprints).toHaveLength(1);
      expect(standaloneSummary(custom, WITH_SOURCES).form).toBe(
        "Öz değerlendirme, Lead değerlendirmesi, Sunum · 2 soru",
      );
    });

    it("saves a ready type form without a copy, with its bank questions (075 EK)", () => {
      expect(standaloneSaveability(pick(filled, "self"), WITH_SOURCES)).toMatchObject({
        kind: "custom",
        questionIds: [Q1, Q2],
      });
      expect(standaloneSaveability(pick(filled, "teammate"), WITH_SOURCES)).toMatchObject({
        kind: "custom",
        questionIds: [Q2],
      });
      // Akran + "Kendisi" whose questions do not fit: the 068 message.
      expect(standaloneSaveability(pick(filled, "lead"), WITH_SOURCES)).toEqual({
        kind: "incomplete",
        missing: [NO_FITTING_QUESTION_MESSAGE],
      });
    });

    it("a form without questions blocks the save; with another form it is no longer empty", () => {
      expect(standaloneSaveability(pick(filled, "mentor"), WITH_SOURCES)).toEqual({
        kind: "incomplete",
        missing: [NO_FORM_QUESTIONS_MESSAGE],
      });
      expect(missingFields(pick(filled, "mentor"), WITH_SOURCES)).toEqual([NO_FORM_QUESTIONS_MESSAGE]);
      expect(standaloneSaveability(pick(filled, "mentor", "self"), WITH_SOURCES)).toMatchObject({ kind: "custom" });
      expect(missingFields(filled, WITH_SOURCES)).toContain("Form seç.");
    });

    it("keeps Ana envanter on its own path, selected alone (080)", () => {
      const inventoryOnly = pick(filled, INVENTORY_FORM_ID);
      expect(standaloneSaveability(inventoryOnly, WITH_SOURCES)).toMatchObject({ kind: "inventory", pairs: [{ squadId: 1 }] });
      expect(missingFields(inventoryOnly, WITH_SOURCES)).toEqual([]);
      // Choosing Ana Envanter clears the others; another form then takes it out.
      expect(pick(filled, "self", "teammate", INVENTORY_FORM_ID).formIds).toEqual([INVENTORY_FORM_ID]);
      expect(pick(filled, INVENTORY_FORM_ID, "self").formIds).toEqual(["self"]);
      expect(pick(filled, INVENTORY_FORM_ID, "self", "teammate").formIds).toEqual(["self", "teammate"]);
      expect(addCustomForm(inventoryOnly, WITH_SOURCES, { name: "Sunum", questionIds: [Q1] }).formIds).toEqual([
        "custom:1",
      ]);
      // Taken out again with a click: nothing selected.
      expect(pick(filled, INVENTORY_FORM_ID, INVENTORY_FORM_ID).formIds).toEqual([]);
      // Should both still reach saving, it refuses them (no longer a Form step line).
      const both = { ...filled, name: "Envanter · Güz 2026", formIds: [INVENTORY_FORM_ID, "self"] };
      expect(standaloneStepMissing("form", both, WITH_SOURCES)).toEqual([]);
      expect(standaloneSaveability(both, WITH_SOURCES)).toEqual({ kind: "preview", reason: MULTI_FORM_NOTE });
      expect(withoutInventoryAmongOthers([INVENTORY_FORM_ID, "self", "lead"])).toEqual(["self", "lead"]);
      expect(withoutInventoryAmongOthers([INVENTORY_FORM_ID])).toEqual([INVENTORY_FORM_ID]);
      expect(INVENTORY_ALONE_NOTE).toBe("tek başına seçilir");
    });

    it("079 · a form the relation does not ask: named on the İlişki step and in Kontrol", () => {
      // Öz + Lead in "Kendisi": Lead's only question (Q3) is not asked; Öz's are.
      const both = pick(filled, "self", "lead");
      expect(standaloneStepMissing("relation", both, WITH_SOURCES)).toEqual([]);
      expect(unfitFormWarnings(both, WITH_SOURCES)).toEqual([
        "Lead değerlendirmesi formunun soruları seçilen ilişkiye uymuyor; sorulmayacak.",
      ]);
      const saved = standaloneSaveability(both, WITH_SOURCES);
      expect(saved).toMatchObject({ kind: "custom", questionIds: [Q1, Q2] });
      if (saved.kind !== "custom") throw new Error("expected custom");
      expect(saved.warnings[0]).toBe(unfitFormWarning("Lead değerlendirmesi"));
      // Only Lead: nothing is asked, so it is the İlişki step's missing line ("Devam et" off).
      const lead = pick(filled, "lead");
      expect(standaloneStepMissing("relation", lead, WITH_SOURCES)).toEqual([NO_FITTING_QUESTION_MESSAGE]);
      expect(standaloneStepMissing("form", lead, WITH_SOURCES)).toEqual([]);
      expect(unfitFormWarnings(lead, WITH_SOURCES)).toEqual([]);
      expect(firstIncompleteStep(lead, WITH_SOURCES)).toBe(STANDALONE_STEPS.findIndex((step) => step.id === "relation"));
      // "Birbirleri" asks Q2 (teammate): the Öz form is not unfit, the Lead form is.
      expect(unfitFormWarnings({ ...both, subjects: ["each_other"] }, WITH_SOURCES)).toEqual([
        unfitFormWarning("Lead değerlendirmesi"),
      ]);
      // A relation the custom form does not save, or Ana Envanter: nothing to check here.
      expect(standaloneStepMissing("relation", { ...lead, subjects: ["program"] }, WITH_SOURCES)).toEqual([]);
      expect(unfitFormWarnings(pick(filled, INVENTORY_FORM_ID), WITH_SOURCES)).toEqual([]);
    });

    it("079 · the summary counts the questions saved, else the selected forms' questions together", () => {
      // Savable: Q3 is not asked in "Kendisi", so 2 of the 3 are saved.
      const both = pick(filled, "self", "lead");
      expect(combinedQuestionCount(both, WITH_SOURCES)).toBe(3);
      expect(standaloneSummary(both, WITH_SOURCES).form).toBe("Öz değerlendirme, Lead değerlendirmesi · 2 soru");
      // One form shows its count the same way.
      expect(standaloneSummary(pick(filled, "self"), WITH_SOURCES).form).toBe("Öz değerlendirme · 2 soru");
      // Not savable (no relation yet): the selected forms' questions together.
      expect(standaloneSummary({ ...both, subjects: [] }, WITH_SOURCES).form).toBe(
        "Öz değerlendirme, Lead değerlendirmesi · 3 soru",
      );
      // A type form without bank questions adds nothing (it used to add the sprint count).
      expect(standaloneSummary({ ...pick(filled, "mentor", "self"), subjects: [] }, WITH_SOURCES).form).toBe(
        "Mentor değerlendirmesi, Öz değerlendirme · 2 soru",
      );
    });

    it("079 · a type form's card counts the questions it is saved with", () => {
      const counts = Object.fromEntries(WITH_SOURCES.forms.map((form) => [form.id, form.questionCount]));
      expect(counts).toMatchObject({ self: 2, teammate: 1, lead: 1, mentor: 0 });
      for (const form of WITH_SOURCES.forms) {
        if (form.id === INVENTORY_FORM_ID) continue;
        expect(form.questionCount).toBe(formQuestions(INITIAL_STANDALONE_STATE, WITH_SOURCES, form.id)?.length);
      }
      expect(questionCountLabel(0)).toBe("soru yok");
    });

    it("'Sil' and the filter: a removed form leaves the selection, a hidden one stays selected", () => {
      const two = pick(state(), "self", "teammate");
      expect(removeStandaloneForm(two, "teammate", WITH_SOURCES).formIds).toEqual(["self"]);
      // The filter only chooses what is shown; the selection is the state's.
      expect(filterFormsByQuestionType(two, WITH_SOURCES, "open_ended").map((form) => form.id)).not.toContain("self");
      expect(two.formIds).toEqual(["self", "teammate"]);
    });
  });
});

describe("068 · questions of the chosen relation, past end, sprint squads", () => {
  const SELF_Q = "11111111-1111-4111-8111-111111111111";
  const PEER_Q = "22222222-2222-4222-8222-222222222222";
  const BOTH_Q = "33333333-3333-4333-8333-333333333333";
  const LEAD_Q = "44444444-4444-4444-8444-444444444444";
  const NEW_Q = "55555555-5555-4555-8555-555555555555";
  const BANK = {
    [SELF_Q]: { body: "Hedeflerimi zamanında tamamladım.", raterTypes: ["self"] },
    [PEER_Q]: { body: "Ekip arkadaşım yardıma açıktı.", raterTypes: ["teammate"] },
    [BOTH_Q]: { body: "İletişim", raterTypes: ["self", "teammate"] },
    [LEAD_Q]: { body: "Lider yönlendirmesi", raterTypes: ["lead"] },
  };
  const SOURCES = {
    periodQuestions: [],
    bankQuestions: Object.entries(BANK).map(([id, question]) => ({ id, ...question })),
  };
  const BANKED = buildStandaloneCreateData({
    iteration: { id: 8, name: "Güz 2026 Dönemi" },
    sprintRows: [{ id: 9, name: "Divizyon Günlüğü", startsOn: "2026-11-23", endsOn: "2026-12-04" }],
    sprintSquadIds: { 9: [1] },
    squadRows: [{ id: 1, name: "Divizyon Günlüğü" }],
    memberRows: [{ squadId: 1, userId: "a" }],
    mentorIds: [],
    userRows: [{ id: "a", name: "Ayşe", surname: "Kaya" }],
    inventoryCount: 0,
    typeCounts: {},
    formSources: SOURCES,
  });
  const made = (questionIds: string[], subject: "self" | "each_other") =>
    addCustomForm(
      state({ subjects: [subject], audienceMode: "squad", sprintIds: [9], squadIds: [1], name: "Özel", startsOn: "2026-11-24", endsOn: "2026-11-26" }),
      BANKED,
      { name: "Özel form", questionIds },
    );

  it("keeps the bank questions by id in the data", () => {
    expect(BANKED.bankQuestions[LEAD_Q]).toEqual({ body: "Lider yönlendirmesi", raterTypes: ["lead"] });
  });

  it("splits the questions by the relation, as the participant form asks them", () => {
    expect(customQuestionFit([SELF_Q, PEER_Q, BOTH_Q, LEAD_Q], ["self"], BANKED.bankQuestions)).toEqual({
      fitting: [SELF_Q, BOTH_Q],
      unfit: [
        { id: PEER_Q, body: "Ekip arkadaşım yardıma açıktı." },
        { id: LEAD_Q, body: "Lider yönlendirmesi" },
      ],
    });
    expect(customQuestionFit([SELF_Q, PEER_Q, BOTH_Q], ["teammate"], BANKED.bankQuestions).fitting).toEqual([PEER_Q, BOTH_Q]);
    // A question added to the bank after the page loaded cannot be checked here: kept.
    expect(customQuestionFit([NEW_Q, SELF_Q, SELF_Q], ["self"], BANKED.bankQuestions)).toEqual({ fitting: [NEW_Q, SELF_Q], unfit: [] });
  });

  it("warns in Turkish, naming at most three questions", () => {
    expect(unfitQuestionsWarning([{ body: "Lider yönlendirmesi" }])).toBe(
      "1 soru seçilen ilişkiye uymuyor ve sorulmayacak: “Lider yönlendirmesi”.",
    );
    const five = ["A", "B", "C", "D", "E"].map((body) => ({ body }));
    expect(unfitQuestionsWarning(five)).toBe(
      "5 soru seçilen ilişkiye uymuyor ve sorulmayacak: “A”, “B”, “C” ve 2 soru daha.",
    );
    const long = unfitQuestionsWarning([{ body: `${"x".repeat(80)}  ` }]);
    expect(long).toContain(`“${"x".repeat(59)}…”`);
  });

  it("saves only the fitting questions and lists the others with the missing fields", () => {
    const target = standaloneSaveability(made([SELF_Q, PEER_Q, LEAD_Q], "self"), BANKED);
    expect(target).toMatchObject({
      kind: "custom",
      types: ["self"],
      questionIds: [SELF_Q],
      warnings: [
        "2 soru seçilen ilişkiye uymuyor ve sorulmayacak: “Ekip arkadaşım yardıma açıktı.”, “Lider yönlendirmesi”.",
      ],
    });
    // Every question fits: no warning.
    expect(standaloneSaveability(made([SELF_Q, BOTH_Q], "self"), BANKED)).toMatchObject({ questionIds: [SELF_Q, BOTH_Q], warnings: [] });
  });

  it("refuses to save when no question fits, also after the relation changed", async () => {
    expect(standaloneSaveability(made([PEER_Q, LEAD_Q], "self"), BANKED)).toEqual({
      kind: "incomplete",
      missing: [NO_FITTING_QUESTION_MESSAGE],
    });
    expect(NO_FITTING_QUESTION_MESSAGE).toBe("Seçilen ilişkiye uyan soru yok.");
    // Made with "Birbirleri", then switched to "Kendisi".
    const switched = { ...made([PEER_Q], "each_other"), subjects: ["self" as const] };
    expect(standaloneSaveability(made([PEER_Q], "each_other"), BANKED).kind).toBe("custom");
    expect(standaloneSaveability(switched, BANKED).kind).toBe("incomplete");

    // Only the fitting questions are copied into the period.
    const target = standaloneSaveability(made([SELF_Q, PEER_Q], "self"), BANKED);
    if (target.kind !== "custom") throw new Error("expected custom");
    const addQuestions = vi.fn(async (): Promise<ActionResult<unknown>> => ({ ok: true, data: null }));
    await saveStandaloneCustomForm(made([SELF_Q, PEER_Q], "self"), target, "draft", {
      createPeriod: vi.fn(async () => ({ ok: true, data: { id: "p1" } }) as CreatePeriodResult),
      generateAssignments: vi.fn(async (): Promise<ActionResult<unknown>> => ({ ok: true, data: null })),
      startPeriod: vi.fn(async (): Promise<ActionResult<unknown>> => ({ ok: true, data: null })),
      addQuestions,
    });
    expect(addQuestions).toHaveBeenCalledWith({ periodId: "p1", bankQuestionIds: [SELF_Q] });
  });

  it("077: with Öz and Akran together a question is asked where it fits; one fitting neither is left out", async () => {
    const both = { ...made([SELF_Q, PEER_Q, BOTH_Q, LEAD_Q], "self"), subjects: ["self" as const, "each_other" as const] };
    const target = standaloneSaveability(both, BANKED);
    if (target.kind !== "custom") throw new Error(`expected custom, got ${target.kind}`);
    expect(target.types).toEqual(["self", "teammate"]);
    expect(target.questionIds).toEqual([SELF_Q, PEER_Q, BOTH_Q]);
    expect(target.warnings).toEqual(["1 soru seçilen ilişkiye uymuyor ve sorulmayacak: “Lider yönlendirmesi”."]);

    // One period asks both relations.
    const created: PeriodFormValues[] = [];
    const createPeriod = vi.fn(async (input: PeriodFormValues) => {
      created.push(input);
      return { ok: true, data: { id: "p1" } } as CreatePeriodResult;
    });
    await saveStandaloneCustomForm(both, target, "draft", {
      createPeriod,
      addQuestions: vi.fn(async (): Promise<ActionResult<unknown>> => ({ ok: true, data: null })),
      generateAssignments: vi.fn(async (): Promise<ActionResult<unknown>> => ({ ok: true, data: null })),
      startPeriod: vi.fn(async (): Promise<ActionResult<unknown>> => ({ ok: true, data: null })),
    });
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ relationGroups: ["self", "peer"] });

    // Neither relation fits any question: nothing to save.
    expect(standaloneSaveability({ ...both, ...made([LEAD_Q], "self"), subjects: ["self", "each_other"] }, BANKED)).toEqual({
      kind: "incomplete",
      missing: [NO_FITTING_QUESTION_MESSAGE],
    });
  });

  it("refuses an end that is already past (Turkey time)", () => {
    // 15:30 UTC is 18:30 in Istanbul.
    const now = new Date("2026-12-21T15:30:00Z");
    const day = { endsOn: "2026-12-21" };
    expect(endsInPast({ ...day, endsTime: "18:00" }, now)).toBe(true);
    expect(endsInPast({ ...day, endsTime: "18:30" }, now)).toBe(true);
    expect(endsInPast({ ...day, endsTime: "18:31" }, now)).toBe(false);
    expect(endsInPast({ endsOn: "2026-12-22", endsTime: "09:00" }, now)).toBe(false);
    expect(endsInPast({ endsOn: "", endsTime: "09:00" }, now)).toBe(false);

    const past = { ...COMPLETE, startsOn: "2026-12-20", endsOn: "2026-12-21", endsTime: "18:00" };
    expect(missingFields(past, DATA, now)).toEqual([END_IN_PAST_MESSAGE]);
    expect(END_IN_PAST_MESSAGE).toBe("Bitiş geçmişte olamaz.");
    expect(standaloneSaveability(past, DATA, now)).toEqual({ kind: "incomplete", missing: ["Bitiş geçmişte olamaz."] });
    expect(missingFields({ ...past, endsTime: "19:00" }, DATA, now)).toEqual([]);
  });

  it("covers the sprint's squads with the wizard's own squad rule", () => {
    const squads = [
      { id: 1, name: "Divizyon Günlüğü" },
      { id: 2, name: "Marketplace" },
      { id: 3, name: "  PROGRAM İZLEME " },
      { id: 4, name: "Başka squad" },
    ];
    const scope = sprintScopeSquadIds({
      sprints: [
        { id: 9, name: "Divizyon Günlüğü" },
        { id: 10, name: "360° Değerlendirme" },
        { id: 11, name: "Program İzleme" },
        { id: 12, name: "Yeni sprint" },
      ],
      periods: [
        // Sprint 9 has periods of two squads: only its own squad (by name) is covered.
        { sprintId: 9, teamId: 1 },
        { sprintId: 9, teamId: 2 },
        // Sprint 10 has no squad of its name: the squads with a period in it.
        { sprintId: 10, teamId: 2 },
        { sprintId: 10, teamId: 4 },
      ],
      squads,
    });
    expect(scope).toEqual({
      9: [1],
      10: [2, 4],
      // No period yet, but a squad of its name (case and spaces ignored, Turkish İ).
      11: [3],
      // Neither: the squads of the iteration's periods.
      12: [1, 2, 4],
    });
    expect(sprintScopeSquadIds({ sprints: [{ id: 12, name: "Yeni sprint" }], periods: [], squads })).toEqual({});
  });

  it("the loader finds the sprint's own squad without a period, with its members", async () => {
    const listSquadMembers = vi.fn(async () => [
      { squadId: 1, userId: "a" },
      { squadId: 3, userId: "c" },
    ]);
    const listSquads = vi.fn(async () => [
      { id: 1, name: "Divizyon Günlüğü" },
      { id: 3, name: "Program İzleme" },
      { id: 4, name: "Başka squad" },
    ]);
    const result = await loadStandaloneCreate(
      {
        authorize: vi.fn(async () => ({ ok: true as const, userId: "u" })),
        listIterations: vi.fn(async () => [{ id: 8, name: "Güz 2026 Dönemi", startsOn: "2026-11-16", endsOn: "2027-01-08" }]),
        listSprints: vi.fn(async () => [
          { id: 9, name: "Divizyon Günlüğü", startsOn: "2026-11-23", endsOn: "2026-12-04" },
          { id: 11, name: "Program İzleme", startsOn: "2026-12-21", endsOn: "2027-01-01" },
        ]),
        listSprintPeriods: vi.fn(async () => [{ sprintId: 9, teamId: 1, status: "active", round: 1 }]),
        listSquads,
        listSquadMembers,
        listMentorIds: vi.fn(async () => []),
        listUsers: vi.fn(async () => [
          { id: "a", name: "Ayşe", surname: "Kaya" },
          { id: "c", name: "Cem", surname: "Uçar" },
        ]),
        countInventoryQuestions: vi.fn(async () => 0),
        listInventoryQuestionTypes: vi.fn(async () => []),
        countSprintQuestionsByType: vi.fn(async () => ({})),
        readFormSources: vi.fn(async () => SOURCES),
      },
      8,
      new Date("2026-12-20T10:00:00Z"),
    );
    if (!result.ok) throw new Error(result.message);
    expect(listSquads).toHaveBeenCalledWith();
    expect(listSquadMembers).toHaveBeenCalledWith([1, 3]);
    expect(result.data.sprintSquadIds).toEqual({ 9: [1], 11: [3] });
    expect(result.data.squads.map((squad) => squad.name)).toEqual(["Divizyon Günlüğü", "Program İzleme"]);
    // The new sprint's squad has no evaluation yet: its pair is the 1st round.
    expect(result.data.sprintSquadRounds).toEqual({ 9: { 1: { existingCount: 1, openCount: 1, nextRound: 2 } } });
    expect(squadRounds(result.data, 11, 3)).toMatchObject({ existingCount: 0, nextRound: 1 });
    expect(Object.keys(result.data.bankQuestions)).toHaveLength(4);

    // "Sprint seç" with the new sprint now has someone to fill the form in.
    const picked = state({ ...COMPLETE, audienceMode: "sprint", sprintIds: [11] });
    expect(audienceIds(picked, result.data)).toEqual(["c"]);
  });
});

describe("question type filter of the Form card (071)", () => {
  const BQ_SCALE = "3e9b6f50-9a4d-4f4b-8d85-6c4e5f0a1b23";
  const BQ_CHOICE = "4fac7061-ab5e-4a5c-9e96-7d5f6a1b2c34";
  const BQ_OPEN = "5abd8172-bc6f-4b6d-8fa7-8e6a7b2c3d45";
  const SOURCES = {
    periodQuestions: [
      // Öz: 1–5 and multiple choice sprint questions.
      { periodId: "p1", raterTypes: ["self"], bankQuestionId: BQ_SCALE, questionType: "scale" as const },
      { periodId: "p1", raterTypes: ["self"], bankQuestionId: null, questionType: "multiple_choice" as const },
      // Akran: an open ended sprint question only.
      { periodId: "p1", raterTypes: ["teammate"], bankQuestionId: null, questionType: "open_ended" as const },
    ],
    bankQuestions: [
      { id: BQ_SCALE, body: "Ölçek", raterTypes: ["self", "mentor"], questionType: "scale" as const },
      { id: BQ_CHOICE, body: "Seçmeli", raterTypes: ["mentor"], questionType: "multiple_choice" as const },
      { id: BQ_OPEN, body: "Açık", raterTypes: ["self"], questionType: "open_ended" as const },
    ],
  };
  const TYPED = buildStandaloneCreateData({
    iteration: { id: 8, name: "Güz 2026 Dönemi" },
    sprintRows: [{ id: 9, name: "Divizyon Günlüğü", startsOn: "2026-11-23", endsOn: "2026-12-04" }],
    sprintSquadIds: { 9: [1] },
    squadRows: [{ id: 1, name: "Divizyon Günlüğü" }],
    memberRows: [{ squadId: 1, userId: "a" }],
    mentorIds: [],
    userRows: [{ id: "a", name: "Ayşe", surname: "Kaya" }],
    inventoryCount: 53,
    typeCounts: { self: 2, teammate: 1 },
    formSources: SOURCES,
    inventoryQuestionTypes: ["scale", "open_ended", "scale"],
  });
  const ids = (filter: (typeof QUESTION_TYPE_FILTERS)[number]["key"], st = state()) =>
    filterFormsByQuestionType(st, TYPED, filter).map((form) => form.id);

  it("reads each ready form's types from the real rows", () => {
    const types = Object.fromEntries(TYPED.forms.map((form) => [form.id, form.questionTypes]));
    expect(types[INVENTORY_FORM_ID]).toEqual(["scale", "open_ended"]);
    // Sprint questions first …
    expect(types.self).toEqual(["scale", "multiple_choice"]);
    expect(types.teammate).toEqual(["open_ended"]);
    // … else the bank questions "Önizle" shows.
    expect(types.mentor).toEqual(["scale", "multiple_choice"]);
    // No sprint and no bank question of the relation: not known.
    expect(types.lead).toEqual([]);
    expect(types.progress_survey).toEqual([]);
    expect(readyFormQuestionTypes("self", undefined, [])).toEqual([]);
    expect(TYPED.bankQuestions[BQ_CHOICE]).toEqual({ body: "Seçmeli", raterTypes: ["mentor"], questionType: "multiple_choice" });
  });

  it("offers Tüm sorular · 1–5 ölçeklendirme · Çoktan seçmeli · Açık uçlu (no true/false)", () => {
    expect(QUESTION_TYPE_FILTERS.map((filter) => filter.label)).toEqual([
      "Tüm sorular",
      "1–5 ölçeklendirme",
      "Çoktan seçmeli",
      "Açık uçlu",
    ]);
    expect(QUESTION_TYPE_FILTER_MESSAGES.empty).toBe("Bu tipte sorusu olan form yok.");
  });

  it("shows the forms with at least one question of the chosen type; Tüm sorular shows them all", () => {
    expect(ids("all")).toEqual(TYPED.forms.map((form) => form.id));
    expect(ids("scale")).toEqual([INVENTORY_FORM_ID, "self", "mentor"]);
    expect(ids("multiple_choice")).toEqual(["self", "mentor"]);
    expect(ids("open_ended")).toEqual([INVENTORY_FORM_ID, "teammate"]);
  });

  it("gives custom forms and edited copies the types of their picked bank questions", () => {
    const custom = addCustomForm(state(), TYPED, { name: "Açık sorular", questionIds: [BQ_OPEN] });
    expect(formQuestionTypes(custom, TYPED, "custom:1")).toEqual(["open_ended"]);
    expect(ids("open_ended", custom)).toContain("custom:1");
    expect(ids("scale", custom)).not.toContain("custom:1");
    // A copy of a ready form follows its own questions, not the ready form's.
    const edited = saveFormEdit(custom, TYPED, "teammate", { name: "Akran · seçmeli", questionIds: [BQ_CHOICE] });
    expect(formQuestionTypes(edited, TYPED, "teammate")).toEqual(["multiple_choice"]);
    expect(ids("multiple_choice", edited)).toContain("teammate");
    expect(ids("open_ended", edited)).not.toContain("teammate");
    // A picked question missing from the page's data adds no type.
    const unknown = addCustomForm(state(), TYPED, { name: "Yeni", questionIds: ["6bce9283-cd70-4c7e-90b8-9f7b8c3d4e56"] });
    expect(formQuestionTypes(unknown, TYPED, "custom:1")).toEqual([]);
    expect(ids("all", unknown)).toContain("custom:1");
  });

  it("is empty when no form has the type, and never changes the selection", () => {
    const onlyOpen = buildStandaloneCreateData({
      iteration: { id: 8, name: "Güz 2026 Dönemi" },
      sprintRows: [],
      sprintSquadIds: {},
      squadRows: [],
      memberRows: [],
      mentorIds: [],
      userRows: [],
      inventoryCount: 0,
      typeCounts: {},
    });
    expect(filterFormsByQuestionType(state(), onlyOpen, "multiple_choice")).toEqual([]);
    const selected = selectStandaloneForm(state(), TYPED, "teammate");
    expect(ids("scale", selected)).not.toContain("teammate");
    expect(selected.formIds).toEqual(["teammate"]);
  });
});

describe("072 steps", () => {
  it("has the five steps in order, Kontrol last with the summary", () => {
    expect(STANDALONE_STEPS.map((step) => step.title)).toEqual([
      "Ad ve süre",
      "Form",
      "Dolduracak kişiler",
      "Değerlendirme ilişkisi",
      "Özet",
    ]);
    expect(STANDALONE_STEPS.map((step) => step.label)).toEqual(["Ad ve süre", "Form", "Kişiler", "İlişki", "Kontrol"]);
  });

  it("clamps a step index to the steps", () => {
    expect(clampStandaloneStep(-3)).toBe(0);
    expect(clampStandaloneStep(2)).toBe(2);
    expect(clampStandaloneStep(99)).toBe(4);
    expect(clampStandaloneStep(Number.NaN)).toBe(0);
  });

  it("splits the missing fields by step; Kontrol lists them all, in the old order", () => {
    const empty = state();
    expect(standaloneStepMissing("details", empty, DATA)).toEqual([
      "Değerlendirme adını yaz.",
      "Açılış tarihini seç.",
      "Bitiş tarihini seç.",
    ]);
    expect(standaloneStepMissing("form", empty, DATA)).toEqual(["Form seç."]);
    expect(standaloneStepMissing("audience", empty, DATA)).toEqual(["En az bir sprint seç."]);
    expect(standaloneStepMissing("relation", empty, DATA)).toEqual(["Değerlendirme ilişkisini seç."]);
    expect(standaloneStepMissing("review", empty, DATA)).toEqual(missingFields(empty, DATA));
    for (const step of STANDALONE_STEPS) expect(standaloneStepMissing(step.id, COMPLETE, DATA)).toEqual([]);
  });

  it("opens a draft on its step, but not past the first incomplete one", () => {
    expect(firstIncompleteStep(COMPLETE, DATA)).toBe(4);
    expect(firstIncompleteStep(state(), DATA)).toBe(0);
    expect(restoredStandaloneStep(3, COMPLETE, DATA)).toBe(3);
    expect(restoredStandaloneStep(99, COMPLETE, DATA)).toBe(4);
    expect(restoredStandaloneStep(4, { ...COMPLETE, subjects: [] }, DATA)).toBe(3);
    expect(restoredStandaloneStep(2, { ...COMPLETE, subjects: [] }, DATA)).toBe(2);
  });
});

describe("077 · several relations", () => {
  it("keeps the relations in the options' order and toggles one on and off", () => {
    expect(orderedSubjects(["program", "self", "program"])).toEqual(["self", "program"]);
    expect(toggleSubject({ subjects: [], subjectPersonId: null }, "each_other")).toEqual({ subjects: ["each_other"], subjectPersonId: null });
    expect(toggleSubject({ subjects: ["program"], subjectPersonId: null }, "self").subjects).toEqual(["self", "program"]);
    expect(toggleSubject({ subjects: ["self", "program"], subjectPersonId: null }, "program").subjects).toEqual(["self"]);
  });

  it("clears the chosen person only when 'Belirli bir kişi' goes off", () => {
    expect(toggleSubject({ subjects: ["self", "person"], subjectPersonId: "m1" }, "self")).toEqual({
      subjects: ["person"],
      subjectPersonId: "m1",
    });
    expect(toggleSubject({ subjects: ["self", "person"], subjectPersonId: "m1" }, "person")).toEqual({
      subjects: ["self"],
      subjectPersonId: null,
    });
  });

  it("joins the types of Öz and Akran; anything else, or nothing, cannot be saved", () => {
    expect(customSubjectTypes(["self"])).toEqual(["self"]);
    expect(customSubjectTypes(["each_other"])).toEqual(["teammate"]);
    expect(customSubjectTypes(["each_other", "self"])).toEqual(["self", "teammate"]);
    expect(customSubjectTypes(["self", "person"])).toBeNull();
    expect(customSubjectTypes(["program"])).toBeNull();
    expect(customSubjectTypes([])).toBeNull();
  });

  it("starts the bank picker on the first chosen relation", () => {
    expect(firstSubject(state())).toBeNull();
    expect(firstSubject(state({ subjects: ["each_other", "program"] }))).toBe("each_other");
    expect(formPickerRelation(null, firstSubject(state({ subjects: ["each_other", "program"] })))).toBe("teammate");
    expect(formPickerRelation(null, firstSubject(state({ subjects: ["self", "each_other"] })))).toBe("self");
  });

  it("names every chosen relation in the summary, comma separated", () => {
    const summary = standaloneSummary(state({ subjects: ["self", "each_other", "person"], subjectPersonId: "m1" }), DATA);
    // 080: the relation card's titles.
    expect(summary.subject).toBe("Öz değerlendirme, Akran değerlendirmesi, Belirli bir kişi: Mehmet Mentor");
    expect(standaloneSummary(state({ subjects: ["each_other"] }), DATA).subject).toBe("Akran değerlendirmesi");
    expect(standaloneSummary(state({ subjects: ["program"] }), DATA).subject).toBe("Program ya da etkinlik");
    for (const subject of SUBJECTS) expect(SUBJECT_OPTIONS[subject].title).toBe(RELATION_OPTIONS[subject].title);
  });

  it("asks for a relation, and for the person while 'Belirli bir kişi' is among them", () => {
    expect(missingFields(state({ ...COMPLETE, subjects: [] }), DATA)).toEqual(["Değerlendirme ilişkisini seç."]);
    expect(missingFields(state({ ...COMPLETE, subjects: ["self", "person"] }), DATA)).toEqual(["Değerlendirilecek kişiyi seç."]);
    expect(missingFields(state({ ...COMPLETE, subjects: ["self", "person"], subjectPersonId: "m1" }), DATA)).toEqual([]);
  });

  it("is a preview when a relation that cannot be saved is among them", () => {
    const custom = addCustomForm(
      state({ subjects: ["self", "each_other"], audienceMode: "squad", sprintIds: [9], squadIds: [1], name: "Sunum", startsOn: "2026-11-24", endsOn: "2027-11-26" }),
      DATA,
      { name: "Sunum formu", questionIds: [Q1, Q2] },
    );
    const saved = standaloneSaveability(custom, DATA);
    expect(saved).toMatchObject({ kind: "custom", types: ["self", "teammate"] });
    expect(standaloneSaveability({ ...custom, subjects: ["self", "program"] }, DATA)).toEqual({
      kind: "preview",
      reason: CUSTOM_SUBJECT_NOTE,
    });
    expect(standaloneSaveability({ ...custom, subjects: ["each_other", "person"], subjectPersonId: "m1" }, DATA)).toEqual({
      kind: "preview",
      reason: CUSTOM_SUBJECT_NOTE,
    });
    expect(CUSTOM_SUBJECT_NOTE).toBe("Özel form yalnız Öz ve Akran ilişkileriyle kaydedilir.");
  });

  it("saves Ana envanter only with Öz alone", () => {
    expect(standaloneSaveability(COMPLETE, DATA).kind).toBe("inventory");
    expect(standaloneSaveability({ ...COMPLETE, subjects: ["self", "each_other"] }, DATA)).toEqual({
      kind: "preview",
      reason: INVENTORY_SUBJECT_NOTE,
    });
  });
});

describe("076 · a sprint before the squads in 'Squad seç'", () => {
  // DATA: sprint 9 has squads 1 and 2, sprint 10 only squad 2; squads in name order (1, 2).
  const squadMode = (patch: Partial<StandaloneState>) =>
    state({ ...COMPLETE, audienceMode: "squad", sprintIds: [], squadIds: [], ...patch });

  it("offers only the squads of the chosen sprints, in list order", () => {
    expect(squadsOfSprints([], DATA)).toEqual([]);
    expect(squadsOfSprints([10], DATA).map((squad) => squad.id)).toEqual([2]);
    expect(squadsOfSprints([10, 9], DATA).map((squad) => squad.id)).toEqual([1, 2]);
    // A squad chosen earlier (older draft) that no chosen sprint has counts for nothing.
    expect(chosenSquadIds({ sprintIds: [10], squadIds: [1, 2] }, DATA)).toEqual([2]);
    expect(audienceIds(squadMode({ sprintIds: [10], squadIds: [1, 2] }), DATA).sort()).toEqual(["b", "c"]);
    expect(audienceIds(squadMode({ sprintIds: [9], squadIds: [1] }), DATA).sort()).toEqual(["a", "b"]);
  });

  it("drops the squads no chosen sprint has when a sprint is removed (one choice for both tabs)", () => {
    expect(chooseSprints({ squadIds: [1, 2] }, DATA, [10])).toEqual({ sprintIds: [10], squadIds: [2] });
    expect(chooseSprints({ squadIds: [1, 2] }, DATA, [])).toEqual({ sprintIds: [], squadIds: [] });
    expect(chooseSprints({ squadIds: [2] }, DATA, [9, 10])).toEqual({ sprintIds: [9, 10], squadIds: [2] });
  });

  it("asks for a sprint first, then a squad (Eksikler and the audience step)", () => {
    expect(SPRINT_FIRST_MESSAGE).toBe("Önce bir sprint seç.");
    expect(missingFields(squadMode({}), DATA)).toEqual(["Önce bir sprint seç."]);
    // An older draft: squads chosen, no sprint. They stay; the sprint is asked for.
    const older = squadMode({ squadIds: [1] });
    expect(missingFields(older, DATA)).toEqual(["Önce bir sprint seç."]);
    expect(older.squadIds).toEqual([1]);
    expect(standaloneStepMissing("audience", older, DATA)).toEqual(["Önce bir sprint seç."]);
    expect(missingFields(squadMode({ sprintIds: [9] }), DATA)).toEqual(["En az bir squad seç."]);
    expect(missingFields(squadMode({ sprintIds: [10], squadIds: [1] }), DATA)).toEqual(["En az bir squad seç."]);
    expect(missingFields(squadMode({ sprintIds: [10], squadIds: [2] }), DATA)).toEqual([]);
  });

  it("pairs each chosen sprint with its chosen squads", () => {
    const custom = (patch: Partial<StandaloneState>) =>
      addCustomForm(squadMode({ subjects: ["self"], formIds: [], ...patch }), DATA, { name: "Sunum formu", questionIds: [Q1] });
    const pairsOf = (patch: Partial<StandaloneState>) => {
      const target = standaloneSaveability(custom(patch), DATA);
      if (target.kind !== "custom") throw new Error(`expected custom, got ${target.kind}`);
      return target.sprints.map((sprint) => [sprint.id, sprint.squads[0]?.teamId]);
    };
    expect(pairsOf({ sprintIds: [9, 10], squadIds: [2] })).toEqual([
      [9, 2],
      [10, 2],
    ]);
    expect(pairsOf({ sprintIds: [9, 10], squadIds: [1, 2] })).toEqual([
      [9, 1],
      [9, 2],
      [10, 2],
    ]);
    // The opening date (here in no sprint) adds no rule.
    expect(pairsOf({ sprintIds: [10], squadIds: [2], startsOn: "2027-06-01", endsOn: "2027-06-02" })).toEqual([[10, 2]]);
  });

  it("saves Ana envanter for the chosen sprint and squad", () => {
    expect(standaloneSaveability(squadMode({ sprintIds: [10], squadIds: [2] }), DATA)).toEqual({
      kind: "inventory",
      pairs: [{ sprintId: 10, squadId: 2, sprintLabel: "Sprint 2 · 360° Değerlendirme", squadName: "Marketplace" }],
    });
  });
});

describe("083 · Ana envanter for several squads", () => {
  const pairsOf = (patch: Partial<StandaloneState>) => {
    const target = standaloneSaveability(state({ ...COMPLETE, ...patch }), DATA);
    if (target.kind !== "inventory") throw new Error(`expected inventory, got ${target.kind}`);
    return target.pairs.map((pair) => [pair.sprintId, pair.squadId]);
  };

  it("makes a period per sprint × squad, the same pairs as a custom form", () => {
    // Sprint seç: every squad of the chosen sprints (9: 1 and 2, 10: 2).
    expect(pairsOf({ audienceMode: "sprint", sprintIds: [9, 10], squadIds: [] })).toEqual([
      [9, 1],
      [9, 2],
      [10, 2],
    ]);
    // Squad seç: each chosen sprint × its chosen squads.
    expect(pairsOf({ sprintIds: [9, 10], squadIds: [2] })).toEqual([
      [9, 2],
      [10, 2],
    ]);
    expect(pairsOf({ sprintIds: [9], squadIds: [1, 2] })).toEqual([
      [9, 1],
      [9, 2],
    ]);
  });

  it("stays a preview for Kişi seç and Mentorlar, and for any relation but Öz alone", () => {
    expect(INVENTORY_SCOPE_NOTE).toBe("Envanter dönemi sprint ya da ekip seçimiyle kaydedilir.");
    expect(standaloneSaveability({ ...COMPLETE, audienceMode: "person", personIds: ["a", "b"] }, DATA)).toEqual({
      kind: "preview",
      reason: INVENTORY_SCOPE_NOTE,
    });
    expect(standaloneSaveability({ ...COMPLETE, subjects: ["self", "each_other"], squadIds: [1, 2] }, DATA)).toEqual({
      kind: "preview",
      reason: INVENTORY_SUBJECT_NOTE,
    });
  });

  it("tells how many periods the save makes; 'Formu gönder' stays off (SEND_UNAVAILABLE_NOTE)", () => {
    expect(inventorySaveNote(3)).toBe(`3 ekip için envanter dönemi oluşturulur. ${SEND_UNAVAILABLE_NOTE}`);
    expect(inventorySavedMessage(2)).toBe("2 envanter dönemi taslak olarak kaydedildi.");
  });

  it("creates the pairs one after the other, keeps going after a refusal and keeps the first one", async () => {
    const target = standaloneSaveability(state({ ...COMPLETE, audienceMode: "sprint", sprintIds: [9, 10] }), DATA);
    if (target.kind !== "inventory") throw new Error("expected inventory");
    const calls: string[] = [];
    const createPeriod = vi.fn(async (input: PeriodFormInput): Promise<CreatePeriodResult> => {
      calls.push(`${input.sprintId}×${input.teamId}`);
      if (input.teamId === "2" && input.sprintId === "9") {
        return { ok: false, message: "Bu sprint ve ekip için zaten bir envanter dönemi var.", existingPeriodId: "old" };
      }
      if (input.sprintId === "10") return { ok: false, message: "Kaydedilemedi." };
      return { ok: true, data: { id: `p-${input.sprintId}-${input.teamId}` } };
    });
    const outcome = await saveStandaloneInventory(COMPLETE, target, createPeriod);
    expect(calls).toEqual(["9×1", "9×2", "10×2"]);
    expect(createPeriod.mock.calls[0]?.[0]).toMatchObject({
      source: "baseline_inventory",
      startsAt: "2026-11-24T09:00",
      endsAt: "2026-11-26T18:00",
    });
    expect(outcome).toEqual({
      createdIds: ["p-9-1"],
      firstError: {
        message: "Sprint 1 · Divizyon Günlüğü · Marketplace: Bu sprint ve ekip için zaten bir envanter dönemi var.",
        periodId: "old",
      },
    });
    // One period made: the screen locks (068).
    expect(locksAfterSave(outcome.createdIds.length)).toBe(true);

    const allFine = await saveStandaloneInventory(COMPLETE, target, async (input) => ({
      ok: true,
      data: { id: `p-${input.sprintId}-${input.teamId}` },
    }));
    expect(allFine).toEqual({ createdIds: ["p-9-1", "p-9-2", "p-10-2"], firstError: null });

    const fieldError = await saveStandaloneInventory(COMPLETE, target, async () => ({
      ok: false,
      message: "Formu kontrol et.",
      fieldErrors: { endsAt: ["Bitiş, açılıştan sonra olmalı."] },
    }));
    expect(fieldError.createdIds).toEqual([]);
    expect(fieldError.firstError?.message).toBe("Sprint 1 · Divizyon Günlüğü · Divizyon Günlüğü: Bitiş, açılıştan sonra olmalı.");
    expect(locksAfterSave(fieldError.createdIds.length)).toBe(false);
  });
});

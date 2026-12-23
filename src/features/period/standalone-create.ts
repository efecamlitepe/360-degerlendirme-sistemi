// "Sprintten bağımsız değerlendirme" create screen (045): /donemler/yeni?tur=bagimsiz.
// Pure rules only (form options, audience count, summary, suggested name, what can
// be saved). The database comes in through `deps` (standalone-create-data.ts).
//
// Saving is honest about the schema. Two combinations map onto existing period kinds:
// - "Ana Envanter + Kendisi": a baseline inventory period, created as a draft by
//   createPeriodAction (one sprint, one squad).
// - A custom form ("Yeni form hazırla", 053) with "Kendisi" or "Birbirleri": a system
//   period per sprint × squad, written exactly like the sprint wizard does
//   (saveSprintWizard: createPeriod → bank questions copied → assignments → start).
// - A ready form copied with "Düzenle" (054): its copy is saved like the custom form.
//   The ready form itself (bank, type) never changes.
// Every other combination is a preview only.

import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { countCharacters } from "@/lib/answer-rules";
import { RATER_TYPES, type AllRaterType, type RaterType } from "@/lib/rater-types";

import { parseIstanbulDateTime, toIstanbulDateTimeLocal } from "./date-time";
import type { QuestionType } from "./evaluation-form-types";
import { evaluationTypeOf, type EvaluationTypeKey } from "./evaluation-types";

import { pickSelectedIteration, type IterationRow } from "./load-period-list";
import type { PeriodAuthorization } from "./period-access";
import { periodListHref, type SearchParams } from "./period-list-filters";
import { DEFAULT_PEER_COUNT, type PeriodFormInput } from "./schemas";
import { sprintDisplayName, sprintOrdinals } from "./sprint-ordinal";
import type { WizardSprint, WizardSquad } from "./sprint-wizard";
import type { CreatePeriodResult } from "./create-period";
import { coversRaterTypes, MAX_SELECTED_QUESTIONS, pickerRelations } from "./sprint-wizard-forms";
import { roundsOf } from "./sprint-wizard-load";
import { saveSprintWizard, type SaveMode, type SaveOutcome, type SprintWizardSaveDeps } from "./sprint-wizard-save";

/**
 * True for `/donemler/yeni?tur=bagimsiz`. The older `?kaynak=…` links keep
 * opening the wizard with that source preselected.
 */
export function isStandaloneCreateRequest(params: SearchParams): boolean {
  const tur = Array.isArray(params.tur) ? params.tur[0] : params.tur;
  return tur === "bagimsiz";
}

// ---------------------------------------------------------------------------
// Data shapes

/** Rater types offered as ready forms, in screen order (prototype types included). */
export const STANDALONE_TYPE_FORMS = [
  { raterType: "progress_survey", name: "İlerleme anketi", description: "Sprint ilerlemesini sorar" },
  { raterType: "self", name: "Öz değerlendirme", description: "Kişi kendini değerlendirir" },
  { raterType: "teammate", name: "Akran değerlendirmesi", description: "Ekip arkadaşları birbirini değerlendirir" },
  { raterType: "lead", name: "Lead değerlendirmesi", description: "Lead üyeyi değerlendirir" },
  { raterType: "technical_lead", name: "Teknik değerlendirme", description: "Teknik liderlik üyeyi değerlendirir" },
  { raterType: "mentor", name: "Mentor değerlendirmesi", description: "Mentor üyeyi değerlendirir" },
] as const satisfies readonly { raterType: AllRaterType; name: string; description: string }[];

export const INVENTORY_FORM_ID = "inventory";
/**
 * The id of the single custom form of older drafts (053). Since 067 every custom form
 * has its own id, "custom:<n>" (customFormId); restoreStandaloneDraft maps this one.
 */
export const CUSTOM_FORM_ID = "custom";
const CUSTOM_FORM_ID_PREFIX = `${CUSTOM_FORM_ID}:`;

/** "custom:1", "custom:2"… (067). */
export function customFormId(n: number): string {
  return `${CUSTOM_FORM_ID_PREFIX}${n}`;
}

/** True for a custom form's id ("custom:<n>", or the older single "custom"). */
export function isCustomFormId(formId: string | null): formId is string {
  return formId !== null && (formId === CUSTOM_FORM_ID || formId.startsWith(CUSTOM_FORM_ID_PREFIX));
}
export const CUSTOM_FORM_DESCRIPTION = "Özel form";
export const CUSTOM_FORM_NAME_MAX_LENGTH = 120;

export const CUSTOM_FORM_MESSAGES = {
  nameRequired: "Form adını yaz.",
  nameTooLong: `Form adı en fazla ${CUSTOM_FORM_NAME_MAX_LENGTH} karakter olabilir.`,
  questionsRequired: "Soru havuzundan en az bir soru seç.",
  tooManyQuestions: `Bir forma en fazla ${MAX_SELECTED_QUESTIONS} soru eklenebilir.`,
  nameTaken: "Bu adda bir form zaten var.",
} as const;

/** "Formu ekle": a name and the picked bank questions (same schema in the panel and the draft). */
export const customFormSchema = z.object({
  name: z
    .string({ error: CUSTOM_FORM_MESSAGES.nameRequired })
    .trim()
    .min(1, { error: CUSTOM_FORM_MESSAGES.nameRequired })
    .max(CUSTOM_FORM_NAME_MAX_LENGTH, { error: CUSTOM_FORM_MESSAGES.nameTooLong }),
  questionIds: z
    .array(z.string().min(1).max(64), { error: CUSTOM_FORM_MESSAGES.questionsRequired })
    .min(1, { error: CUSTOM_FORM_MESSAGES.questionsRequired })
    .max(MAX_SELECTED_QUESTIONS, { error: CUSTOM_FORM_MESSAGES.tooManyQuestions })
    .transform((ids) => [...new Set(ids)]),
});

export type StandaloneCustomForm = z.output<typeof customFormSchema>;

/** A custom form of the list (067): its own id ("custom:<n>") and its name and questions. */
export type StandaloneCustomFormEntry = StandaloneCustomForm & { id: string };

/** A form name compared without case and extra spaces ("  Örnek  1" = "örnek 1"). */
export function formNameKey(name: string): string {
  return name.replace(/\s+/g, " ").trim().toLocaleLowerCase("tr");
}

/**
 * The panel's check: the form, or the first Turkish message of each field. A name
 * already used by another form of the list (`takenNames`) is refused (067).
 */
export function validateCustomForm(
  input: unknown,
  takenNames: readonly string[] = [],
):
  | { ok: true; data: StandaloneCustomForm }
  | { ok: false; fieldErrors: { name?: string; questionIds?: string } } {
  const parsed = customFormSchema.safeParse(input);
  const fieldErrors: { name?: string; questionIds?: string } = {};
  if (parsed.success) {
    const taken = new Set(takenNames.map(formNameKey));
    if (!taken.has(formNameKey(parsed.data.name))) return { ok: true, data: parsed.data };
    return { ok: false, fieldErrors: { name: CUSTOM_FORM_MESSAGES.nameTaken } };
  }
  for (const issue of parsed.error.issues) {
    const field = issue.path[0];
    if ((field === "name" || field === "questionIds") && fieldErrors[field] === undefined) {
      fieldErrors[field] = issue.message;
    }
  }
  return { ok: false, fieldErrors };
}

export type StandaloneForm = {
  /** "inventory" or the rater type of a type form. */
  id: string;
  name: string;
  description: string;
  questionCount: number;
  /**
   * Bank questions of a ready form (054): "Düzenle" opens the panel with them.
   * The bank questions its sprint questions came from, else the type's active bank
   * questions; none for Ana Envanter (its questions are not in the bank).
   */
  bankQuestionIds?: readonly string[];
  /**
   * The types of the form's questions (071), from the real rows: Ana Envanter's
   * question set; a type form's sprint questions, else its bank questions. Empty or
   * missing: not known (the form shows only under "Tüm sorular").
   */
  questionTypes?: readonly QuestionType[];
};

export type StandaloneSprint = {
  id: number;
  label: string;
  /** What the "Sprint" suggestion adds to the name (055): "Sprint 2 · 360°". */
  suggestion: string;
  startsOn: string | null;
  endsOn: string | null;
};
export type StandaloneSquad = { id: number; name: string; memberIds: string[] };
export type StandalonePerson = { id: string; name: string; squadName: string | null };

export type SquadRounds = Pick<WizardSquad, "existingCount" | "openCount" | "nextRound">;

/** An active bank question as the custom form's relation check reads it (068). */
export type StandaloneBankQuestion = {
  body: string;
  raterTypes: readonly string[];
  /** question_bank.question_type (071: the form filter); missing in older callers. */
  questionType?: QuestionType;
};

export type StandaloneCreateData = {
  iteration: { id: number; name: string } | null;
  forms: StandaloneForm[];
  sprints: StandaloneSprint[];
  squads: StandaloneSquad[];
  /**
   * Sprint id → the squads "Sprint seç" covers, by the sprint wizard's own squad rule
   * (068, ownSquads): the squad named like the sprint (even without a period yet), else
   * the squads with a period in that sprint, else those of the iteration's periods.
   */
  sprintSquadIds: Record<number, number[]>;
  /**
   * Sprint id → squad id → its sprint evaluations (058): how many, how many open, and
   * the next round, as the sprint wizard counts them (roundsOf). A pair missing here has
   * no sprint period yet: every system period of the iteration's sprints is loaded.
   */
  sprintSquadRounds: Record<number, Record<number, SquadRounds>>;
  /** Participants of the iteration's squads, by name. */
  people: StandalonePerson[];
  mentors: StandalonePerson[];
  /**
   * Active bank questions by id (068): what a custom form's questions are asked in.
   * A picked question missing here (added after the page loaded) counts as fitting.
   */
  bankQuestions: Record<string, StandaloneBankQuestion>;
};

// ---------------------------------------------------------------------------
// Form state

// "Bütün katılımcılar" was dropped (053): "Kişi seç" has "Hepsini seç" instead.
// Older drafts may still hold "all"; restoreStandaloneDraft turns it into
// "Kişi seç" with everyone selected.
export const AUDIENCE_MODES = ["sprint", "squad", "person", "mentors"] as const;
export type AudienceMode = (typeof AUDIENCE_MODES)[number];

export const AUDIENCE_MODE_LABELS: Record<AudienceMode, string> = {
  sprint: "Sprint seç",
  squad: "Ekip seç",
  person: "Kişi seç",
  mentors: "Mentorlar",
};

export const SUBJECTS = ["self", "each_other", "person", "program"] as const;
export type Subject = (typeof SUBJECTS)[number];

/** Titles are the relation card's (RELATION_OPTIONS, 080): the summary uses them too. */
export const SUBJECT_OPTIONS: Record<Subject, { title: string; description: string }> = {
  self: { title: "Öz değerlendirme", description: "Herkes kendini değerlendirir" },
  each_other: {
    title: "Akran değerlendirmesi",
    description: `Herkes aynı ekipten en fazla ${DEFAULT_PEER_COUNT} kişiyi değerlendirir`,
  },
  person: { title: "Belirli bir kişi", description: "Seçtiğin kişi hakkında yanıt toplanır" },
  program: { title: "Program ya da etkinlik", description: "Bir kişi değil, deneyim değerlendirilir" },
};

/** The relations in SUBJECTS order, each once (077: several can be chosen). */
export function orderedSubjects(subjects: readonly Subject[]): Subject[] {
  return SUBJECTS.filter((subject) => subjects.includes(subject));
}

/** Turns one relation on or off (077); taking "Belirli bir kişi" off clears its person. */
export function toggleSubject(
  state: Pick<StandaloneState, "subjects" | "subjectPersonId">,
  subject: Subject,
): Pick<StandaloneState, "subjects" | "subjectPersonId"> {
  const on = state.subjects.includes(subject);
  return {
    subjects: orderedSubjects(on ? state.subjects.filter((item) => item !== subject) : [...state.subjects, subject]),
    subjectPersonId: on && subject === "person" ? null : state.subjectPersonId,
  };
}

/** The first chosen relation (077): where the bank picker starts; null when none. */
export function firstSubject(state: Pick<StandaloneState, "subjects">): Subject | null {
  return state.subjects[0] ?? null;
}

/** "Açılış" and "Bitiş" times a new screen (and an older draft) starts with (055). */
export const DEFAULT_STARTS_TIME = "09:00";
export const DEFAULT_ENDS_TIME = "18:00";

export type StandaloneState = {
  /** The selected forms, in the order selected (075: more than one can be). */
  formIds: string[];
  audienceMode: AudienceMode;
  sprintIds: number[];
  squadIds: number[];
  personIds: string[];
  /** The chosen relations in SUBJECTS order (077: several; older drafts had one `subject`). */
  subjects: Subject[];
  subjectPersonId: string | null;
  name: string;
  /** False until the user edits the name; then the suggestion stops following the form. */
  nameEdited: boolean;
  /** "YYYY-MM-DD" or "". */
  startsOn: string;
  endsOn: string;
  /** "HH:mm" (Turkey time) or "" (055); older drafts open with the default times. */
  startsTime: string;
  endsTime: string;
  /**
   * The forms made on this screen ("Yeni form hazırla"), in the order made (067: as
   * many as needed; one leaves the list only with its own "Sil").
   */
  customForms: StandaloneCustomFormEntry[];
  /** Ready forms changed with "Düzenle" for this evaluation only (054): form id → its copy. */
  formEdits: Record<string, StandaloneCustomForm>;
  /** Ready forms taken off this page's list with "Sil" (054); the ready form stays as it is. */
  hiddenFormIds: string[];
};

export const INITIAL_STANDALONE_STATE: StandaloneState = {
  formIds: [],
  audienceMode: "sprint",
  sprintIds: [],
  squadIds: [],
  personIds: [],
  subjects: [],
  subjectPersonId: null,
  name: "",
  nameEdited: false,
  startsOn: "",
  endsOn: "",
  startsTime: DEFAULT_STARTS_TIME,
  endsTime: DEFAULT_ENDS_TIME,
  customForms: [],
  formEdits: {},
  hiddenFormIds: [],
};

// ---------------------------------------------------------------------------
// Rules

/** "Güz 2026 Dönemi" → "Güz 2026". */
export function iterationShortName(name: string): string {
  const trimmed = name.trim();
  const short = trimmed.replace(/\s+dönemi$/iu, "").trim();
  return short === "" ? trimmed : short;
}

/** "<Form adı> · <iterasyon kısa adı>", or "" until a form is chosen; at most 60 characters. */
export function suggestedEvaluationName(form: Pick<StandaloneForm, "name"> | null, iterationName: string | null): string {
  if (form === null) return "";
  const short = iterationName ? iterationShortName(iterationName) : "";
  return clampName(short === "" ? form.name : `${form.name}${NAME_SEPARATOR}${short}`);
}

// ---------------------------------------------------------------------------
// Name and dates card (055)

export const STANDALONE_NAME_MAX_LENGTH = 60;

export const STANDALONE_NAME_MESSAGES = {
  required: "Değerlendirme adını yaz.",
  tooLong: `Değerlendirme adı en fazla ${STANDALONE_NAME_MAX_LENGTH} karakter olabilir.`,
} as const;

/** The evaluation's name: written, at most 60 characters (counted like the database does). */
export const evaluationNameSchema = z
  .string({ error: STANDALONE_NAME_MESSAGES.required })
  .trim()
  .min(1, { error: STANDALONE_NAME_MESSAGES.required })
  .refine((value) => countCharacters(value) <= STANDALONE_NAME_MAX_LENGTH, {
    error: STANDALONE_NAME_MESSAGES.tooLong,
  });

/** The first Turkish message for the name, or null when it is fine. */
export function evaluationNameError(name: string): string | null {
  const parsed = evaluationNameSchema.safeParse(name);
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? STANDALONE_NAME_MESSAGES.required);
}

/** "23 / 60" next to the name's label. */
export function nameCounterLabel(name: string): string {
  return `${countCharacters(name)} / ${STANDALONE_NAME_MAX_LENGTH}`;
}

const NAME_SEPARATOR = " · ";

function clampName(name: string): string {
  return [...name].slice(0, STANDALONE_NAME_MAX_LENGTH).join("").trimEnd();
}

function nameParts(name: string): string[] {
  return name
    .split("·")
    .map((part) => part.trim())
    .filter((part) => part !== "");
}

function fitsName(name: string): boolean {
  return countCharacters(name) <= STANDALONE_NAME_MAX_LENGTH;
}

/** The "+ Başlangıç" and "+ Bitiş" suggestions under the name. */
export const NAME_SUGGESTIONS = ["Başlangıç", "Bitiş"] as const;
export type NameSuggestion = (typeof NAME_SUGGESTIONS)[number];

/**
 * "Ana Envanter · Güz 2026" + "Başlangıç" → "Ana Envanter · Güz 2026 · Başlangıç".
 * The name stays as it is when the word is in it already or the result would pass 60.
 */
export function appendNameSuggestion(name: string, word: string): string {
  const trimmed = name.trim();
  if (nameParts(trimmed).includes(word)) return name;
  const next = trimmed === "" ? word : `${trimmed}${NAME_SEPARATOR}${word}`;
  return fitsName(next) ? next : name;
}

/** True when "+ <word>" would change the name (not in it yet, fits in 60). */
export function canAppendNameSuggestion(name: string, word: string): boolean {
  return appendNameSuggestion(name, word) !== name;
}

/** "Divizyon Günlüğü" is "Günlük" in the suggestion; the rest drop "Divizyon " and " Değerlendirme". */
const SPRINT_SHORT_NAMES: Readonly<Record<string, string>> = { "divizyon günlüğü": "Günlük" };

/** "360° Değerlendirme" → "360°", "Divizyon Günlüğü" → "Günlük", "Marketplace" → "Marketplace". */
export function sprintShortName(name: string): string {
  const trimmed = name.trim();
  const known = SPRINT_SHORT_NAMES[trimmed.toLocaleLowerCase("tr")];
  if (known) return known;
  const short = trimmed
    .replace(/^divizyon\s+/iu, "")
    .replace(/\s+değerlendirme(si)?$/iu, "")
    .trim();
  return short === "" ? trimmed : short;
}

/** "Sprint 2 · 360°"; an old "Sprint 2" name is not repeated; without a number only the short name. */
export function sprintSuggestion(ordinal: number | null, name: string): string {
  const short = sprintShortName(name);
  if (ordinal === null) return short;
  const label = `Sprint ${ordinal}`;
  return short === "" || short.toLocaleLowerCase("tr") === label.toLocaleLowerCase("tr")
    ? label
    : `${label}${NAME_SEPARATOR}${short}`;
}

function findParts(parts: readonly string[], needle: readonly string[]): number {
  if (needle.length === 0) return -1;
  for (let start = 0; start + needle.length <= parts.length; start += 1) {
    if (needle.every((part, offset) => parts[start + offset] === part)) return start;
  }
  return -1;
}

/** The sprint whose suggestion is in the name (the last one when there are several), or null. */
export function nameSprint(name: string, sprints: readonly StandaloneSprint[]): StandaloneSprint | null {
  const parts = nameParts(name);
  let found: { sprint: StandaloneSprint; at: number } | null = null;
  for (const sprint of sprints) {
    const at = findParts(parts, nameParts(sprint.suggestion));
    if (at >= 0 && (found === null || at > found.at)) found = { sprint, at };
  }
  return found?.sprint ?? null;
}

/**
 * Picking a sprint in the "Sprint" suggestion: "… · Sprint 2 · 360°". An earlier sprint
 * suggestion is replaced; the name stays as it is when the result would pass 60.
 */
export function applySprintSuggestion(
  name: string,
  sprint: Pick<StandaloneSprint, "suggestion">,
  sprints: readonly Pick<StandaloneSprint, "suggestion">[],
): string {
  let parts = nameParts(name);
  const wanted = nameParts(sprint.suggestion);
  if (findParts(parts, wanted) >= 0) return name;
  for (const other of sprints) {
    const otherParts = nameParts(other.suggestion);
    let at = findParts(parts, otherParts);
    while (at >= 0) {
      parts = [...parts.slice(0, at), ...parts.slice(at + otherParts.length)];
      at = findParts(parts, otherParts);
    }
  }
  const next = [...parts, ...wanted].join(NAME_SEPARATOR);
  return fitsName(next) ? next : name;
}

/**
 * The sprint the "Sprint" suggestion shows: the one in the name, else the one holding
 * the opening date, else the first sprint; null without sprints.
 */
export function suggestionSprint(
  state: Pick<StandaloneState, "name" | "startsOn">,
  sprints: readonly StandaloneSprint[],
): StandaloneSprint | null {
  return (
    nameSprint(state.name, sprints) ??
    sprints.find(
      (sprint) =>
        state.startsOn !== "" &&
        sprint.startsOn !== null &&
        sprint.endsOn !== null &&
        sprint.startsOn <= state.startsOn &&
        state.startsOn <= sprint.endsOn,
    ) ??
    sprints[0] ??
    null
  );
}

/** "3 gün · 5 gün · 1 hafta · 2 hafta": the end this many days after the opening. */
export const QUICK_DURATIONS = [
  { label: "3 gün", days: 3 },
  { label: "5 gün", days: 5 },
  { label: "1 hafta", days: 7 },
  { label: "2 hafta", days: 14 },
] as const;

/** Today in Turkey time, "YYYY-MM-DD". */
export function istanbulToday(now: Date = new Date()): string {
  return toIstanbulDateTimeLocal(now).slice(0, 10);
}

/** "2026-12-30" + 3 → "2027-01-02"; null for a value that is not a date. */
export function addDays(day: string, days: number): string | null {
  if (shortDateLabel(day) === null) return null;
  const [year, month, date] = day.split("-").map(Number);
  const value = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, date ?? 1));
  if (value.toISOString().slice(0, 10) !== day) return null;
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/**
 * A quick duration button: from the opening date (today when it is empty, and the
 * opening becomes today), the end `days` later. Times stay as they are.
 */
export function applyQuickDuration(
  state: Pick<StandaloneState, "startsOn">,
  days: number,
  today: string,
): Pick<StandaloneState, "startsOn" | "endsOn"> {
  const startsOn = addDays(state.startsOn, 0) ?? today;
  return { startsOn, endsOn: addDays(startsOn, days) ?? "" };
}

const TIME_ONLY = /^([01]\d|2[0-3]):[0-5]\d$/;

/** "HH:mm" of <input type="time">. */
export function isTimeValue(value: string): boolean {
  return TIME_ONLY.test(value);
}

/** True when both dates and times are there and the end is not after the opening. */
export function endsBeforeStart(state: Pick<StandaloneState, "startsOn" | "endsOn" | "startsTime" | "endsTime">): boolean {
  if (shortDateLabel(state.startsOn) === null || shortDateLabel(state.endsOn) === null) return false;
  if (!isTimeValue(state.startsTime) || !isTimeValue(state.endsTime)) return false;
  return `${state.endsOn}T${state.endsTime}` <= `${state.startsOn}T${state.startsTime}`;
}

/** "53 soru" or "soru yok". */
export function questionCountLabel(count: number): string {
  return count > 0 ? `${count} soru` : "soru yok";
}

/** A custom form (or a ready form's copy) as a card of the form list: "Özel form · 3 soru". */
export function customFormEntry(form: StandaloneCustomForm, id: string): StandaloneForm {
  return {
    id,
    name: form.name,
    description: CUSTOM_FORM_DESCRIPTION,
    questionCount: form.questionIds.length,
  };
}

type FormListState = Partial<Pick<StandaloneState, "customForms" | "formEdits" | "hiddenFormIds">>;

/**
 * The ready forms (without the ones removed with "Sil", an edited one as its copy:
 * new name, "Özel form · N soru"), then the custom forms in the order made.
 */
export function standaloneForms(state: FormListState, data: Pick<StandaloneCreateData, "forms">): StandaloneForm[] {
  const hidden = state.hiddenFormIds ?? [];
  const ready = data.forms
    .filter((form) => !hidden.includes(form.id))
    .map((form) => {
      const edit = state.formEdits?.[form.id];
      return edit ? { ...form, ...customFormEntry(edit, form.id) } : form;
    });
  return [...ready, ...(state.customForms ?? []).map((form) => customFormEntry(form, form.id))];
}

/**
 * Names the panel may not give the form `exceptFormId` (067): every other form of the
 * list, the ready forms by their own names too (also hidden or edited ones).
 */
export function takenFormNames(
  state: FormListState,
  data: Pick<StandaloneCreateData, "forms">,
  exceptFormId: string | null,
): string[] {
  const names = [
    ...data.forms.filter((form) => form.id !== exceptFormId).map((form) => form.name),
    ...standaloneForms(state, data).filter((form) => form.id !== exceptFormId).map((form) => form.name),
  ];
  return [...new Set(names)];
}

// ---------------------------------------------------------------------------
// Question type filter of the Form card (071)

/** The filter buttons, "Tüm sorular" first (the default). True/false has none (not asked for). */
export const QUESTION_TYPE_FILTERS = [
  { key: "all", label: "Tüm sorular" },
  { key: "scale", label: "1–5 ölçeklendirme" },
  { key: "multiple_choice", label: "Çoktan seçmeli" },
  { key: "open_ended", label: "Açık uçlu" },
] as const satisfies readonly { key: "all" | QuestionType; label: string }[];

export type QuestionTypeFilter = (typeof QUESTION_TYPE_FILTERS)[number]["key"];

export const QUESTION_TYPE_FILTER_MESSAGES = {
  empty: "Bu tipte sorusu olan form yok.",
  group: "Formları soru tipine göre süz",
  showAll: "Tüm soruları göster",
} as const;

/**
 * The types of a form's questions (071): a copy (a custom form, or a ready form edited
 * with "Düzenle") has its picked bank questions' types; a ready form those it was
 * loaded with. A bank question missing from the page's data adds no type.
 */
export function formQuestionTypes(
  state: Pick<StandaloneState, "customForms" | "formEdits">,
  data: Pick<StandaloneCreateData, "forms" | "bankQuestions">,
  formId: string,
): QuestionType[] {
  const copy = formCopy(state, formId);
  if (copy) return unique(copy.questionIds.flatMap((id) => data.bankQuestions[id]?.questionType ?? []));
  return [...(data.forms.find((form) => form.id === formId)?.questionTypes ?? [])];
}

/** The forms the filter shows: all, or those with at least one question of the type. */
export function filterFormsByQuestionType(
  state: FormListState & Pick<StandaloneState, "customForms" | "formEdits">,
  data: Pick<StandaloneCreateData, "forms" | "bankQuestions">,
  filter: QuestionTypeFilter,
): StandaloneForm[] {
  const forms = standaloneForms(state, data);
  if (filter === "all") return forms;
  return forms.filter((form) => formQuestionTypes(state, data, form.id).includes(filter));
}

/** The copy behind a form: a custom form, or a ready form's edited copy (054); null otherwise. */
export function formCopy(
  state: Pick<StandaloneState, "customForms" | "formEdits">,
  formId: string | null,
): StandaloneCustomForm | null {
  if (formId === null) return null;
  if (isCustomFormId(formId)) {
    const entry = state.customForms.find((form) => form.id === formId);
    return entry ? { name: entry.name, questionIds: entry.questionIds } : null;
  }
  return Object.hasOwn(state.formEdits, formId) ? (state.formEdits[formId] ?? null) : null;
}

/**
 * What "Düzenle" opens the panel with (054): the form's copy if it has one, else the
 * ready form's name and its bank questions. Null for an unknown form.
 */
export function formEditStart(
  state: StandaloneState,
  data: Pick<StandaloneCreateData, "forms">,
  formId: string,
): { name: string; questionIds: string[] } | null {
  const copy = formCopy(state, formId);
  if (copy) return { name: copy.name, questionIds: [...copy.questionIds] };
  const form = data.forms.find((item) => item.id === formId);
  if (!form || (state.hiddenFormIds ?? []).includes(formId)) return null;
  return { name: form.name, questionIds: [...(form.bankQuestionIds ?? [])].slice(0, MAX_SELECTED_QUESTIONS) };
}

/**
 * "Formu güncelle" (054): a custom form is changed in its place (067: the others
 * stay); a ready form gets a copy for this evaluation only (its source is not
 * touched). The form stays selected.
 */
export function saveFormEdit(
  state: StandaloneState,
  data: StandaloneCreateData,
  formId: string,
  form: StandaloneCustomForm,
): StandaloneState {
  if (isCustomFormId(formId)) {
    if (!state.customForms.some((entry) => entry.id === formId)) return state;
    const customForms = state.customForms.map((entry) => (entry.id === formId ? { ...form, id: formId } : entry));
    return selectStandaloneForm({ ...state, customForms }, data, formId);
  }
  if (!data.forms.some((item) => item.id === formId)) return state;
  return selectStandaloneForm({ ...state, formEdits: { ...state.formEdits, [formId]: form } }, data, formId);
}

/**
 * "Sil" (054): the form leaves this page's list. The custom form is dropped; a ready
 * form is hidden (with its copy), never deleted. It leaves the selection too (075).
 */
export function removeStandaloneForm(state: StandaloneState, formId: string, data?: StandaloneCreateData): StandaloneState {
  if (isCustomFormId(formId)) return removeCustomForm(state, formId, data);
  const formEdits = { ...state.formEdits };
  delete formEdits[formId];
  return unselect(
    {
      ...state,
      formEdits,
      hiddenFormIds: state.hiddenFormIds.includes(formId) ? state.hiddenFormIds : [...state.hiddenFormIds, formId],
    },
    formId,
    data,
  );
}

/**
 * A form leaves the selection (075). If it was the first one and the user has not
 * written a name, the suggestion follows the next selected form (with the page's
 * data; without it, or with none left, the name is cleared as before).
 */
function unselect(state: StandaloneState, formId: string, data?: StandaloneCreateData): StandaloneState {
  if (!state.formIds.includes(formId)) return state;
  const next = { ...state, formIds: state.formIds.filter((id) => id !== formId) };
  if (state.nameEdited || state.formIds[0] !== formId) return next;
  return data ? withSuggestedName(next, data) : { ...next, name: "" };
}

/** Standalone form id → the sprint wizard's evaluation type (its preview and picker). */
const FORM_TYPE_KEYS: Readonly<Record<string, EvaluationTypeKey>> = {
  progress_survey: "progress_survey",
  self: "self",
  teammate: "teammate",
  lead: "lead",
  technical_lead: "technical",
  mentor: "mentor",
};

function subjectTypeKey(subject: Subject | null): EvaluationTypeKey | null {
  return customFormPickerRelation(subject);
}

/** Bank picker's starting relation in the panel: the ready form's type, else the subject. */
export function formPickerRelation(formId: string | null, subject: Subject | null): RaterType | null {
  const typeKey = formId === null ? undefined : FORM_TYPE_KEYS[formId];
  // The type's first relation a bank question can have (none for İlerleme anketi, Lead, Teknik).
  return typeKey ? (pickerRelations(typeKey)[0] ?? null) : customFormPickerRelation(subject);
}

/**
 * The relations given to the bank picker (QuestionBankPicker `relations`): every one,
 * so the whole bank is offered as before, the starting relation first (its filter
 * starts there). Without one the picker starts on the first relation; "Tüm ilişkiler"
 * shows them all.
 */
export function bankPickerRelations(start: RaterType | null): RaterType[] {
  return start === null ? [...RATER_TYPES] : [start, ...RATER_TYPES.filter((relation) => relation !== start)];
}

/** What "Önizle" shows: the form's name, its evaluation type and the bank questions in order. */
export type StandaloneFormPreviewTarget = {
  typeKey: EvaluationTypeKey;
  label: string;
  /** Null when there is nothing to show (NoCompactPreview). */
  questionIds: readonly string[] | null;
  /**
   * Picked questions (060): a custom form or an edited copy, read with every relation
   * and shown for the subject's relation (Kendisi → self, Birbirleri → teammate; null:
   * all). Null for a ready form: its type's relation, as the wizard shows it.
   */
  picked: { relation: "self" | "teammate" | null } | null;
};

/**
 * "Önizle" (054, 057) with the sprint wizard's preview loader, which reads bank
 * questions by id (#212: { typeKey, questionIds }). A copy shows its picked questions,
 * a ready form its bank questions (those its sprint questions came from, else its
 * relation's). Null questions when there is nothing to show: Ana Envanter (imported,
 * not a form in the app) or a form without bank questions.
 */
export function standaloneFormPreview(
  state: StandaloneState,
  data: Pick<StandaloneCreateData, "forms">,
  formId: string,
): StandaloneFormPreviewTarget | null {
  const form = standaloneForms(state, data).find((item) => item.id === formId);
  if (!form) return null;
  const typeKey = FORM_TYPE_KEYS[formId] ?? subjectTypeKey(firstSubject(state)) ?? "self";
  const copy = formCopy(state, formId);
  const ids = copy ? copy.questionIds : FORM_TYPE_KEYS[formId] ? (form.bankQuestionIds ?? []) : [];
  return {
    typeKey,
    label: form.name,
    questionIds: ids.length > 0 ? [...ids] : null,
    picked: copy ? { relation: customFormPickerRelation(firstSubject(state)) } : null,
  };
}

/**
 * Adds a form to the selection (075: the others stay; already selected: kept where it
 * is). Ana Envanter is selected alone (080): choosing it clears the others, choosing
 * another form takes it out. The suggested name follows the first selected form until
 * the user writes their own.
 */
export function selectStandaloneForm(
  state: StandaloneState,
  data: StandaloneCreateData,
  formId: string,
): StandaloneState {
  const formIds =
    formId === INVENTORY_FORM_ID
      ? [INVENTORY_FORM_ID]
      : state.formIds.includes(formId)
        ? state.formIds
        : [...state.formIds.filter((id) => id !== INVENTORY_FORM_ID), formId];
  return withSuggestedName({ ...state, formIds }, data);
}

/** The card note of Ana Envanter (080): it is never selected with another form. */
export const INVENTORY_ALONE_NOTE = "tek başına seçilir";

/**
 * An older selection (a draft from before 080) with Ana Envanter and other forms keeps
 * the others; Ana Envanter alone stays.
 */
export function withoutInventoryAmongOthers(formIds: readonly string[]): string[] {
  return formIds.length > 1 ? formIds.filter((id) => id !== INVENTORY_FORM_ID) : [...formIds];
}

/** A card click (075): selects the form, or takes it out of the selection. */
export function toggleStandaloneForm(
  state: StandaloneState,
  data: StandaloneCreateData,
  formId: string,
): StandaloneState {
  if (!state.formIds.includes(formId)) return selectStandaloneForm(state, data, formId);
  return withSuggestedName({ ...state, formIds: state.formIds.filter((id) => id !== formId) }, data);
}

function withSuggestedName(state: StandaloneState, data: StandaloneCreateData): StandaloneState {
  if (state.nameEdited) return state;
  const first = selectedForms(state, data)[0] ?? null;
  return { ...state, name: suggestedEvaluationName(first, data.iteration?.name ?? null) };
}

/** The selected forms still in the list, in the order selected (075). */
export function selectedForms(
  state: FormListState & Pick<StandaloneState, "formIds">,
  data: Pick<StandaloneCreateData, "forms">,
): StandaloneForm[] {
  const forms = standaloneForms(state, data);
  return unique(state.formIds).flatMap((id) => forms.find((form) => form.id === id) ?? []);
}

/** The id the next custom form gets: one more than the largest so far ("custom:<n>"). */
export function nextCustomFormId(customForms: readonly Pick<StandaloneCustomFormEntry, "id">[]): string {
  let largest = 0;
  for (const form of customForms) {
    const n = Number(form.id.slice(CUSTOM_FORM_ID_PREFIX.length));
    if (form.id.startsWith(CUSTOM_FORM_ID_PREFIX) && Number.isInteger(n) && n > largest) largest = n;
  }
  return customFormId(largest + 1);
}

/** "Formu ekle": the new form joins the end of the list (067: the others stay) and the selection (075). */
export function addCustomForm(
  state: StandaloneState,
  data: StandaloneCreateData,
  form: StandaloneCustomForm,
): StandaloneState {
  const id = nextCustomFormId(state.customForms);
  return selectStandaloneForm({ ...state, customForms: [...state.customForms, { ...form, id }] }, data, id);
}

/** "Sil" of a custom form: only that one leaves the list and the selection. */
export function removeCustomForm(state: StandaloneState, formId: string, data?: StandaloneCreateData): StandaloneState {
  return unselect({ ...state, customForms: state.customForms.filter((form) => form.id !== formId) }, formId, data);
}

/** "Hepsini seç" selects the shown people; when all of them are selected already, it clears them. */
export function allShownSelected(selected: readonly string[], shown: readonly Pick<StandalonePerson, "id">[]): boolean {
  return shown.length > 0 && shown.every((person) => selected.includes(person.id));
}

export function toggleShownPeople(
  selected: readonly string[],
  shown: readonly Pick<StandalonePerson, "id">[],
): string[] {
  const shownIds = shown.map((person) => person.id);
  if (allShownSelected(selected, shown)) return selected.filter((id) => !shownIds.includes(id));
  return unique([...selected, ...shownIds]);
}

export function selectAllPeopleLabel(allSelected: boolean): string {
  return allSelected ? "Seçimi kaldır" : "Hepsini seç";
}

// 076: "Squad seç" lists only the squads of the chosen sprints; a sprint is chosen first.
export const SPRINT_FIRST_MESSAGE = "Önce bir sprint seç.";
// 083: Ana Envanter is saved per sprint × squad too; only Kişi seç and Mentorlar stay a preview.
export const INVENTORY_SCOPE_NOTE = "Envanter dönemi sprint ya da ekip seçimiyle kaydedilir.";

/** The squads "Squad seç" offers: those of the chosen sprints (data.sprintSquadIds), in list order. */
export function squadsOfSprints(
  sprintIds: readonly number[],
  data: Pick<StandaloneCreateData, "squads" | "sprintSquadIds">,
): StandaloneSquad[] {
  const ids = new Set(sprintIds.flatMap((id) => data.sprintSquadIds[id] ?? []));
  return data.squads.filter((squad) => ids.has(squad.id));
}

/** The chosen squads that are in a chosen sprint (an older draft may hold others; they count for nothing). */
export function chosenSquadIds(
  state: Pick<StandaloneState, "sprintIds" | "squadIds">,
  data: Pick<StandaloneCreateData, "squads" | "sprintSquadIds">,
): number[] {
  const offered = new Set(squadsOfSprints(state.sprintIds, data).map((squad) => squad.id));
  return state.squadIds.filter((id) => offered.has(id));
}

/**
 * A new sprint choice, shared by "Sprint seç" and "Squad seç": squads that no chosen
 * sprint has any more leave the squad choice.
 */
export function chooseSprints(
  state: Pick<StandaloneState, "squadIds">,
  data: Pick<StandaloneCreateData, "squads" | "sprintSquadIds">,
  sprintIds: number[],
): Pick<StandaloneState, "sprintIds" | "squadIds"> {
  const offered = new Set(squadsOfSprints(sprintIds, data).map((squad) => squad.id));
  return { sprintIds, squadIds: state.squadIds.filter((id) => offered.has(id)) };
}

/** The people who would fill the form in, de-duplicated. */
export function audienceIds(state: StandaloneState, data: StandaloneCreateData): string[] {
  const squadsById = new Map(data.squads.map((squad) => [squad.id, squad]));
  const membersOf = (squadIds: readonly number[]) =>
    squadIds.flatMap((id) => squadsById.get(id)?.memberIds ?? []);

  switch (state.audienceMode) {
    case "sprint":
      return unique(membersOf(state.sprintIds.flatMap((id) => data.sprintSquadIds[id] ?? [])));
    case "squad":
      return unique(membersOf(chosenSquadIds(state, data)));
    case "person": {
      const known = new Set(data.people.map((person) => person.id));
      return unique(state.personIds.filter((id) => known.has(id)));
    }
    case "mentors":
      return unique(data.mentors.map((mentor) => mentor.id));
  }
}

export function audienceCount(state: StandaloneState, data: StandaloneCreateData): number {
  return audienceIds(state, data).length;
}

const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "2026-12-23" → "23 Ara"; anything else → null. */
export function shortDateLabel(value: string): string | null {
  const match = DATE_ONLY.exec(value);
  if (!match) return null;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${day} ${MONTHS[month - 1]}`;
}

/** "23 Ara – 25 Ara", or "Seçilmedi". */
export function durationLabel(startsOn: string, endsOn: string): string {
  const start = shortDateLabel(startsOn);
  const end = shortDateLabel(endsOn);
  if (start && end) return `${start} – ${end}`;
  if (start) return `${start} – ?`;
  return "Seçilmedi";
}

export const RESULT_VIEWERS_LABEL = "Yalnız program ekibi";

export type StandaloneSummary = {
  form: string;
  audience: string;
  subject: string;
  duration: string;
  viewers: string;
};

export function standaloneSummary(
  state: StandaloneState,
  data: StandaloneCreateData,
  now: Date = new Date(),
): StandaloneSummary {
  const forms = selectedForms(state, data);
  const subjectPerson =
    state.subjects.includes("person") && state.subjectPersonId
      ? findPerson(state.subjectPersonId, data)?.name ?? null
      : null;
  return {
    form: selectedFormsLabel(state, data, forms, now),
    audience: `${audienceCount(state, data)} kişi`,
    // 077: every chosen relation, comma separated; "Belirli bir kişi" with its person.
    subject:
      state.subjects.length === 0
        ? "Seçilmedi"
        : state.subjects
            .map((subject) =>
              subject === "person" && subjectPerson
                ? `${SUBJECT_OPTIONS.person.title}: ${subjectPerson}`
                : SUBJECT_OPTIONS[subject].title,
            )
            .join(", "),
    duration: durationLabel(state.startsOn, state.endsOn),
    viewers: RESULT_VIEWERS_LABEL,
  };
}

/**
 * The summary's "Form" (075, 079): the selected forms' names, comma separated, then
 * the question count ("Sunum, Akran · 7 soru"). A savable form counts the questions
 * saved (those its relation asks); otherwise the selected forms' questions together.
 */
function selectedFormsLabel(
  state: StandaloneState,
  data: StandaloneCreateData,
  forms: readonly StandaloneForm[],
  now: Date,
): string {
  if (forms.length === 0) return "Seçilmedi";
  const names = forms.map((form) => form.name).join(", ");
  const saveability = standaloneSaveability(state, data, now);
  const count = saveability.kind === "custom" ? saveability.questionIds.length : combinedQuestionCount(state, data);
  return `${names}${NAME_SEPARATOR}${questionCountLabel(count)}`;
}

/**
 * Questions of the selected forms together, a question in two of them once (075).
 * A form's questions are those it is saved with (formQuestions); Ana Envanter (its
 * questions are not in the bank) adds its own count.
 */
export function combinedQuestionCount(state: StandaloneState, data: Pick<StandaloneCreateData, "forms">): number {
  const ids = new Set<string>();
  let uncounted = 0;
  for (const form of selectedForms(state, data)) {
    const own = formQuestions(state, data, form.id);
    if (own === null) uncounted += form.questionCount;
    for (const id of own ?? []) ids.add(id);
  }
  return ids.size + uncounted;
}

/**
 * The bank questions a form is saved with (075): a custom form's or an edited copy's
 * own; a ready type form's bank questions (İlerleme, Öz, Akran, Lead, Teknik, Mentor).
 * Null for Ana Envanter without a copy: its questions are not in the bank (own path).
 */
export function formQuestions(
  state: Pick<StandaloneState, "customForms" | "formEdits">,
  data: Pick<StandaloneCreateData, "forms">,
  formId: string,
): readonly string[] | null {
  const copy = formCopy(state, formId);
  if (copy) return copy.questionIds;
  if (formId === INVENTORY_FORM_ID) return null;
  return data.forms.find((form) => form.id === formId)?.bankQuestionIds ?? [];
}

/**
 * The selected forms' questions in the order selected, each once (075: saved as one
 * form). Empty when nothing is selected or Ana Envanter is alone; null when Ana
 * Envanter is selected with another form (they are not saved together).
 */
export function combinedFormQuestionIds(
  state: StandaloneState,
  data: Pick<StandaloneCreateData, "forms">,
): string[] | null {
  const lists = selectedForms(state, data).map((form) => formQuestions(state, data, form.id));
  if (lists.includes(null)) return lists.length > 1 ? null : [];
  return unique(lists.flatMap((ids) => ids ?? []));
}

/** Ana Envanter is saved on its own path, never together with another form (075). */
export const MULTI_FORM_NOTE = "Ana envanter başka bir formla birlikte kaydedilemez: ana envanteri ayrı kaydet.";

/** The selected forms have no question to save (075: a ready form without bank questions). */
export const NO_FORM_QUESTIONS_MESSAGE = "Bu formda soru yok.";

export const END_AFTER_START_MESSAGE = "Bitiş, açılıştan sonra olmalı.";
export const END_IN_PAST_MESSAGE = "Bitiş geçmişte olamaz.";

/** True when the end date and time (Turkey time) are not after `now` (068; the server refuses them too). */
export function endsInPast(state: Pick<StandaloneState, "endsOn" | "endsTime">, now: Date): boolean {
  if (shortDateLabel(state.endsOn) === null || !isTimeValue(state.endsTime)) return false;
  const endsAt = parseIstanbulDateTime(`${state.endsOn}T${state.endsTime}`);
  return endsAt !== null && endsAt.getTime() <= now.getTime();
}

/** Required fields still empty or wrong, in screen order (Turkish, shown under the summary). */
export function missingFields(state: StandaloneState, data: StandaloneCreateData, now: Date = new Date()): string[] {
  // Screen order as before 072: form, people, relation, then name and dates.
  return [
    ...formMissing(state, data),
    ...audienceMissing(state, data),
    ...relationMissing(state, data),
    ...detailsMissing(state, now),
  ];
}

function formMissing(state: StandaloneState, data: StandaloneCreateData): string[] {
  const forms = selectedForms(state, data);
  if (forms.length === 0) return ["Form seç."];
  // 075: a ready form without bank questions (and no other form) has nothing to ask.
  const inventoryAlone = forms.length === 1 && formQuestions(state, data, forms[0]?.id ?? "") === null;
  const ids = combinedFormQuestionIds(state, data);
  // Ana Envanter with another form cannot be selected any more (080); saving still refuses it.
  return !inventoryAlone && ids !== null && ids.length === 0 ? [NO_FORM_QUESTIONS_MESSAGE] : [];
}

function audienceMissing(state: StandaloneState, data: StandaloneCreateData): string[] {
  if (state.audienceMode === "sprint" && state.sprintIds.length === 0) return ["En az bir sprint seç."];
  if (state.audienceMode === "squad" && state.sprintIds.length === 0) return [SPRINT_FIRST_MESSAGE];
  if (state.audienceMode === "squad" && chosenSquadIds(state, data).length === 0) return ["En az bir squad seç."];
  if (state.audienceMode === "person" && state.personIds.length === 0) return ["En az bir kişi seç."];
  if (audienceCount(state, data) === 0) return ["Dolduracak kimse yok."];
  return [];
}

function relationMissing(state: StandaloneState, data: StandaloneCreateData): string[] {
  if (state.subjects.length === 0) return ["Değerlendirme ilişkisini seç."];
  if (state.subjects.includes("person") && (state.subjectPersonId === null || !findPerson(state.subjectPersonId, data))) {
    return ["Değerlendirilecek kişiyi seç."];
  }
  // 079: no selected question is asked in the chosen relation: told on the İlişki step.
  const fit = relationFit(state, data);
  return fit !== null && fit.fitting.length === 0 ? [NO_FITTING_QUESTION_MESSAGE] : [];
}

/**
 * The selected forms' questions split by the chosen relation (068), when they are
 * saved like the custom form; null when there is nothing to check (no form questions,
 * Ana Envanter, or a relation the custom form does not save).
 */
function relationFit(state: StandaloneState, data: StandaloneCreateData): ReturnType<typeof customQuestionFit> | null {
  const types = customSubjectTypes(state.subjects);
  const ids = combinedFormQuestionIds(state, data);
  if (types === null || ids === null || ids.length === 0) return null;
  return customQuestionFit(ids, types, data.bankQuestions);
}

/**
 * "Mentor değerlendirmesi formunun soruları seçilen ilişkiye uymuyor; sorulmayacak."
 * for each selected form none of whose questions the chosen relation asks (079), while
 * other questions are still saved (with none at all, the İlişki step's missing line
 * says so). Shown on the İlişki step and in Kontrol, next to 068's per question warning.
 */
export function unfitFormWarnings(state: StandaloneState, data: StandaloneCreateData): string[] {
  const types = customSubjectTypes(state.subjects);
  const fit = relationFit(state, data);
  if (types === null || fit === null || fit.fitting.length === 0) return [];
  return selectedForms(state, data).flatMap((form) => {
    const ids = formQuestions(state, data, form.id) ?? [];
    if (ids.length === 0 || customQuestionFit(ids, types, data.bankQuestions).fitting.length > 0) return [];
    return [unfitFormWarning(form.name)];
  });
}

export function unfitFormWarning(formName: string): string {
  return `${formName} formunun soruları seçilen ilişkiye uymuyor; sorulmayacak.`;
}

function detailsMissing(state: StandaloneState, now: Date): string[] {
  const missing: string[] = [];
  const nameError = evaluationNameError(state.name);
  if (nameError) missing.push(nameError);

  if (!shortDateLabel(state.startsOn)) missing.push("Açılış tarihini seç.");
  else if (!isTimeValue(state.startsTime)) missing.push("Açılış saatini seç.");
  if (!shortDateLabel(state.endsOn)) missing.push("Bitiş tarihini seç.");
  else if (!isTimeValue(state.endsTime)) missing.push("Bitiş saatini seç.");
  // Date and time together (055): the same day can end later in the day.
  if (endsBeforeStart(state)) missing.push(END_AFTER_START_MESSAGE);
  if (endsInPast(state, now)) missing.push(END_IN_PAST_MESSAGE);
  return missing;
}

// ---------------------------------------------------------------------------
// Steps (072): the screen's cards one by one, like the sprint wizard. Contents,
// rules and saving are unchanged; only the layout is split.

export const STANDALONE_STEPS = [
  { id: "details", label: "Ad ve süre", title: "Ad ve süre" },
  { id: "form", label: "Form", title: "Form" },
  { id: "audience", label: "Kişiler", title: "Dolduracak kişiler" },
  { id: "relation", label: "İlişki", title: "Değerlendirme ilişkisi" },
  { id: "review", label: "Kontrol", title: "Özet" },
] as const;

export type StandaloneStepId = (typeof STANDALONE_STEPS)[number]["id"];

export const LAST_STANDALONE_STEP = STANDALONE_STEPS.length - 1;

/** Index of a step, clamped to the screen's steps. */
export function clampStandaloneStep(index: number): number {
  return Math.min(Math.max(Math.trunc(index) || 0, 0), LAST_STANDALONE_STEP);
}

/**
 * What is still missing on one step (the Eksikler lines of that card); the Kontrol
 * step lists them all (missingFields).
 */
export function standaloneStepMissing(
  stepId: StandaloneStepId,
  state: StandaloneState,
  data: StandaloneCreateData,
  now: Date = new Date(),
): string[] {
  switch (stepId) {
    case "details":
      return detailsMissing(state, now);
    case "form":
      return formMissing(state, data);
    case "audience":
      return audienceMissing(state, data);
    case "relation":
      return relationMissing(state, data);
    case "review":
      return missingFields(state, data, now);
  }
}

/** Heading of a step's missing lines, shown above "Devam et" while it is off (082). */
export const STEP_MISSING_TITLE = "Devam etmek için:";

/** The first step with something missing (before Kontrol); Kontrol when nothing is. */
export function firstIncompleteStep(state: StandaloneState, data: StandaloneCreateData, now: Date = new Date()): number {
  const index = STANDALONE_STEPS.findIndex(
    (step) => step.id !== "review" && standaloneStepMissing(step.id, state, data, now).length > 0,
  );
  return index === -1 ? LAST_STANDALONE_STEP : index;
}

/**
 * The step a draft opens on (as the sprint wizard does): its saved step, but not past
 * the first step that is incomplete now (a form or a person may no longer exist).
 */
export function restoredStandaloneStep(
  savedStep: number,
  state: StandaloneState,
  data: StandaloneCreateData,
  now: Date = new Date(),
): number {
  return Math.min(clampStandaloneStep(savedStep), firstIncompleteStep(state, data, now));
}

/** Ana Envanter is saved only for "Kendisi" (an inventory period is a self evaluation). */
export const INVENTORY_SUBJECT_NOTE = "Ana envanter yalnız “Öz değerlendirme” ilişkisiyle kaydedilir.";
export const PREVIEW_ONLY_HINT = "Yalnız önizleme";
export const SEND_UNAVAILABLE_NOTE =
  "Envanter dönemi taslak olarak kaydedilir; cevaplar aktarılınca dönem sayfasından başlatılır.";

export const CUSTOM_SUBJECT_NOTE = "Özel form yalnız Öz ve Akran ilişkileriyle kaydedilir.";
export const CUSTOM_AUDIENCE_NOTE =
  "Özel form ekiplerin sprint dönemine yazılır: “Sprint seç” ya da “Ekip seç” ile seç.";

/** "2 squad için envanter dönemi oluşturulur. …" under the buttons of a savable Ana Envanter (083). */
export function inventorySaveNote(pairCount: number): string {
  return `${pairCount} ekip için envanter dönemi oluşturulur. ${SEND_UNAVAILABLE_NOTE}`;
}

/** "2 squad için dönem oluşturulur. …" under the buttons of a savable custom form. */
export function customSaveNote(pairCount: number, questionCount: number): string {
  return (
    `${pairCount} ekip için dönem oluşturulur, özel formun ${questionCount} sorusu her birine eklenir. ` +
    "“Formu gönder” dönemleri başlatır, “Taslak kaydet” taslak bırakır."
  );
}

/**
 * Under the buttons once a save made a period (068): the screen does not save again,
 * since every new save would open the next round and send the form once more.
 */
export const SAVED_LOCK_NOTE =
  "Bu değerlendirme kaydedildi. Aynı form ikinci kez gönderilmesin diye bu ekrandan yeniden kaydedilemez; yeni bir değerlendirme için sayfayı yeniden aç.";

/**
 * True when a save made at least one period (068). The screen then locks: saving
 * again would make more periods (a system period never waits for an open one), also
 * after a partial save, where retrying would repeat the squads that were saved.
 */
export function locksAfterSave(createdCount: number): boolean {
  return createdCount > 0;
}

/** One inventory period to create: a sprint × squad (083). */
export type InventoryPair = { sprintId: number; squadId: number; sprintLabel: string; squadName: string };

export type Saveability =
  | { kind: "incomplete"; missing: string[] }
  | { kind: "preview"; reason: string }
  | { kind: "inventory"; pairs: InventoryPair[] }
  | {
      kind: "custom";
      /** One entry per sprint × squad, in the sprint wizard's shape (saveSprintWizard). */
      sprints: WizardSprint[];
      types: EvaluationTypeKey[];
      /** The questions asked in the chosen relation; the others are not copied (068). */
      questionIds: string[];
      /** Shown with the missing fields; saving still works (068: questions left out). */
      warnings: string[];
    };

/** The relation a custom form's period opens, by subject (null: not savable). */
const CUSTOM_SUBJECT_TYPES: Record<Subject, EvaluationTypeKey[] | null> = {
  self: ["self"],
  each_other: ["teammate"],
  person: null,
  program: null,
};

/**
 * The types a custom form's period opens for the chosen relations (077), in SUBJECTS
 * order: Öz → self, Akran → teammate. Null when none is chosen or one cannot be saved.
 */
export function customSubjectTypes(subjects: readonly Subject[]): EvaluationTypeKey[] | null {
  if (subjects.length === 0) return null;
  const types: EvaluationTypeKey[] = [];
  for (const subject of orderedSubjects(subjects)) {
    const subjectTypes = CUSTOM_SUBJECT_TYPES[subject];
    if (subjectTypes === null) return null;
    for (const type of subjectTypes) if (!types.includes(type)) types.push(type);
  }
  return types;
}

/** Bank picker's starting relation for the subject ("Birbirleri" → Akran). */
export function customFormPickerRelation(subject: Subject | null): "self" | "teammate" | null {
  if (subject === "self") return "self";
  if (subject === "each_other") return "teammate";
  return null;
}

/**
 * What "Taslak kaydet" can do. Ana Envanter + Öz alone maps onto the schema: an
 * inventory period belongs to one sprint and one squad, so one is made per sprint ×
 * squad pair, the same pairs as a custom form (083).
 */
export function standaloneSaveability(
  state: StandaloneState,
  data: StandaloneCreateData,
  now: Date = new Date(),
): Saveability {
  const missing = missingFields(state, data, now);
  if (missing.length > 0) return { kind: "incomplete", missing };

  // 075: every form but Ana Envanter is saved like the custom form, the selected forms'
  // questions together (one form per period). Ana Envanter keeps its own path, alone.
  const questionIds = combinedFormQuestionIds(state, data);
  if (questionIds === null) return { kind: "preview", reason: MULTI_FORM_NOTE };
  if (questionIds.length > 0) return customSaveability(state, data, questionIds);
  // Ana Envanter: only "Öz" alone, as before 077.
  if (state.subjects.length !== 1 || state.subjects[0] !== "self") return { kind: "preview", reason: INVENTORY_SUBJECT_NOTE };
  const pairs = sprintSquadPairs(state, data);
  if (pairs === null || pairs.length === 0) return { kind: "preview", reason: INVENTORY_SCOPE_NOTE };
  return {
    kind: "inventory",
    pairs: pairs.map(({ sprint, squad }) => ({
      sprintId: sprint.id,
      squadId: squad.id,
      sprintLabel: sprint.label,
      squadName: squad.name,
    })),
  };
}

/**
 * The sprint × squad pairs a save writes to: "Sprint seç", every squad of the chosen
 * sprints; "Squad seç" (076), each chosen sprint × the chosen squads of that sprint.
 * Null for Kişi seç and Mentorlar, which have no sprint period.
 */
function sprintSquadPairs(
  state: StandaloneState,
  data: StandaloneCreateData,
): { sprint: StandaloneSprint; squad: StandaloneSquad }[] | null {
  const sprints = data.sprints.filter((sprint) => state.sprintIds.includes(sprint.id));
  if (state.audienceMode === "sprint") {
    const squadsById = new Map(data.squads.map((squad) => [squad.id, squad]));
    return sprints.flatMap((sprint) =>
      (data.sprintSquadIds[sprint.id] ?? []).flatMap((id) => {
        const squad = squadsById.get(id);
        return squad ? [{ sprint, squad }] : [];
      }),
    );
  }
  if (state.audienceMode === "squad") {
    return sprints.flatMap((sprint) =>
      squadsOfSprints([sprint.id], data)
        .filter((squad) => state.squadIds.includes(squad.id))
        .map((squad) => ({ sprint, squad })),
    );
  }
  return null;
}

/** Evaluations of a sprint × squad pair; none loaded means the pair has no sprint period yet. */
export function squadRounds(
  data: Pick<StandaloneCreateData, "sprintSquadRounds">,
  sprintId: number,
  squadId: number,
): SquadRounds {
  return data.sprintSquadRounds[sprintId]?.[squadId] ?? roundsOf([]);
}

/**
 * A custom form is saved like the sprint wizard's "Seçilen sorular": a system period
 * per sprint × squad (sprintSquadPairs).
 */
function customSaveability(
  state: StandaloneState,
  data: StandaloneCreateData,
  questionIds: readonly string[],
): Saveability {
  // 077: one period asks every chosen relation's type; a relation that cannot be saved
  // (Belirli bir kişi, Program) keeps the whole choice a preview.
  const types = customSubjectTypes(state.subjects);
  if (types === null) return { kind: "preview", reason: CUSTOM_SUBJECT_NOTE };

  const pairs = sprintSquadPairs(state, data);
  if (pairs === null || pairs.length === 0) return { kind: "preview", reason: CUSTOM_AUDIENCE_NOTE };

  // 068: a question is asked only in the relations of its rater types; the rest are left out.
  const fit = customQuestionFit(questionIds, types, data.bankQuestions);
  if (fit.fitting.length === 0) return { kind: "incomplete", missing: [NO_FITTING_QUESTION_MESSAGE] };

  const title = state.name.trim();
  return {
    kind: "custom",
    // One squad per entry: the wizard's "own squad" rule (ownSquads) then keeps exactly it.
    sprints: pairs.map(({ sprint, squad }) => ({
      id: sprint.id,
      name: sprint.label,
      code: "",
      displayName: title,
      startsOn: sprint.startsOn,
      endsOn: sprint.endsOn,
      status: "none",
      squads: [
        {
          teamId: squad.id,
          teamName: squad.name,
          participantCount: squad.memberIds.length,
          leadCount: 0,
          mentorNames: [],
          // The new period is the pair's next evaluation; the database sets the final round.
          ...squadRounds(data, sprint.id, squad.id),
        },
      ],
    })),
    types,
    questionIds: fit.fitting,
    warnings: [...unfitFormWarnings(state, data), ...(fit.unfit.length > 0 ? [unfitQuestionsWarning(fit.unfit)] : [])],
  };
}

export const NO_FITTING_QUESTION_MESSAGE = "Seçilen ilişkiye uyan soru yok.";

/**
 * The custom form's questions split by the chosen relation (068), as the participant
 * form filters them (rater_types). A question not among the loaded bank questions
 * cannot be checked here and is kept.
 */
export function customQuestionFit(
  questionIds: readonly string[],
  types: readonly EvaluationTypeKey[],
  bank: Readonly<Record<string, StandaloneBankQuestion>>,
): { fitting: string[]; unfit: { id: string; body: string }[] } {
  const raterTypes = types.flatMap((type) => evaluationTypeOf(type).raterTypes as readonly string[]);
  const fitting: string[] = [];
  const unfit: { id: string; body: string }[] = [];
  for (const id of unique(questionIds)) {
    const question = Object.hasOwn(bank, id) ? bank[id] : undefined;
    if (!question || coversRaterTypes(question.raterTypes, raterTypes)) fitting.push(id);
    else unfit.push({ id, body: question.body });
  }
  return { fitting, unfit };
}

const UNFIT_LISTED = 3;
const UNFIT_TEXT_LENGTH = 60;

/** "2 soru seçilen ilişkiye uymuyor ve sorulmayacak: “…”, “…”." (at most 3 named). */
export function unfitQuestionsWarning(unfit: readonly { body: string }[]): string {
  const named = unfit.slice(0, UNFIT_LISTED).map((question) => {
    const text = question.body.trim().replace(/\s+/g, " ");
    const short = [...text].length > UNFIT_TEXT_LENGTH ? `${[...text].slice(0, UNFIT_TEXT_LENGTH - 1).join("").trimEnd()}…` : text;
    return `“${short}”`;
  });
  const rest = unfit.length - named.length;
  return (
    `${unfit.length} soru seçilen ilişkiye uymuyor ve sorulmayacak: ${named.join(", ")}` +
    (rest > 0 ? ` ve ${rest} soru daha.` : ".")
  );
}

/**
 * "Formu gönder" (send) / "Taslak kaydet" (draft) of a custom form: the sprint
 * wizard's save, so the picked bank questions are copied into every new period
 * (deg360.period_questions + question_options) through addBankQuestionsToPeriodAction.
 */
export function saveStandaloneCustomForm(
  state: Pick<StandaloneState, "startsOn" | "endsOn" | "startsTime" | "endsTime">,
  target: Extract<Saveability, { kind: "custom" }>,
  mode: SaveMode,
  deps: SprintWizardSaveDeps,
): Promise<SaveOutcome & { madeCount: number }> {
  // The period is named as the user wrote it (the wizard's title adds the squad's name).
  const title = target.sprints[0]?.displayName;
  // Every period that exists after the save, also one left behind when its questions
  // failed (not in `created`): the screen locks on it so a retry makes no second one.
  const made = new Set<string>();
  return saveSprintWizard(
    {
      sprints: target.sprints,
      types: target.types,
      peerCount: DEFAULT_PEER_COUNT,
      schedule: {
        startsOn: state.startsOn,
        endsOn: state.endsOn,
        startsTime: state.startsTime,
        endsTime: state.endsTime,
      },
      mode,
      questionIds: target.questionIds,
    },
    {
      ...deps,
      createPeriod: (input) => deps.createPeriod(title ? { ...input, title } : input),
      onCreated(pair, done) {
        made.add(pair.periodId);
        deps.onCreated?.(pair, done);
      },
    },
  ).then((outcome) => {
    for (const pair of outcome.created) made.add(pair.periodId);
    return { ...outcome, madeCount: made.size };
  });
}

/** Input for createPeriodAction for one pair: the chosen dates and times (Turkey time, 055). */
export function toCreatePeriodInput(
  state: Pick<StandaloneState, "startsOn" | "endsOn" | "startsTime" | "endsTime">,
  target: Pick<InventoryPair, "sprintId" | "squadId">,
): PeriodFormInput {
  return {
    source: "baseline_inventory",
    sprintId: String(target.sprintId),
    teamId: String(target.squadId),
    startsAt: `${state.startsOn}T${state.startsTime || DEFAULT_STARTS_TIME}`,
    endsAt: `${state.endsOn}T${state.endsTime || DEFAULT_ENDS_TIME}`,
  };
}

export type InventorySaveOutcome = {
  /** Ids of the periods made, in pair order. */
  createdIds: string[];
  /** The first refusal ("Sprint · Squad: message"), and the period it points to if any. */
  firstError: { message: string; periodId?: string } | null;
};

/** "3 envanter dönemi taslak olarak kaydedildi." (083). */
export function inventorySavedMessage(count: number): string {
  return `${count} envanter dönemi taslak olarak kaydedildi.`;
}

/**
 * "Taslak kaydet" of Ana Envanter (083): createPeriodAction for each pair, one after
 * the other. A refused pair does not stop the others; the first refusal is kept.
 */
export async function saveStandaloneInventory(
  state: Pick<StandaloneState, "startsOn" | "endsOn" | "startsTime" | "endsTime">,
  target: Extract<Saveability, { kind: "inventory" }>,
  createPeriod: (input: PeriodFormInput) => Promise<CreatePeriodResult>,
): Promise<InventorySaveOutcome> {
  const outcome: InventorySaveOutcome = { createdIds: [], firstError: null };
  for (const pair of target.pairs) {
    const result = await createPeriod(toCreatePeriodInput(state, pair));
    if (result.ok) {
      outcome.createdIds.push(result.data.id);
      continue;
    }
    if (outcome.firstError !== null) continue;
    const fieldMessage =
      "fieldErrors" in result && result.fieldErrors ? Object.values(result.fieldErrors).flat()[0] : undefined;
    outcome.firstError = {
      message: `${pair.sprintLabel} · ${pair.squadName}: ${fieldMessage ?? result.message}`,
      periodId: "existingPeriodId" in result ? result.existingPeriodId : undefined,
    };
  }
  return outcome;
}

/** Back link: "← Güz 2026 Dönemi" → its period list. */
export function standaloneBackLink(iteration: { id: number; name: string } | null): { href: string; label: string } {
  if (iteration === null) return { href: periodListHref({}), label: "Değerlendirme dönemleri" };
  return {
    href: periodListHref({ iterationId: iteration.id }),
    label: iteration.name.trim() || "Değerlendirme dönemleri",
  };
}

/** Case- and Turkish-insensitive name filter for the person list. */
export function filterPeople(people: readonly StandalonePerson[], query: string): StandalonePerson[] {
  const needle = query.trim().toLocaleLowerCase("tr");
  if (needle === "") return [...people];
  return people.filter(
    (person) =>
      person.name.toLocaleLowerCase("tr").includes(needle) ||
      (person.squadName?.toLocaleLowerCase("tr").includes(needle) ?? false),
  );
}

function findPerson(id: string, data: StandaloneCreateData): StandalonePerson | null {
  return data.people.find((person) => person.id === id) ?? data.mentors.find((mentor) => mentor.id === id) ?? null;
}

function unique<T>(values: readonly T[]): T[] {
  return [...new Set(values)];
}

// ---------------------------------------------------------------------------
// Loading

/** Raw rows the loader turns into StandaloneCreateData. */
export type StandaloneSprintRow = { id: number; name: string; startsOn: string | null; endsOn: string | null };
export type StandalonePeriodRow = {
  sprintId: number;
  teamId: number;
  status: string;
  /** 1., 2. değerlendirme… of the sprint and squad (058). */
  round: number;
};
export type StandaloneSquadRow = { id: number; name: string };
export type StandaloneMemberRow = { squadId: number; userId: string };
export type StandaloneUserRow = { id: string; name: string; surname: string };

/** Where the ready forms' questions come from (054: "Düzenle" and "Önizle"). */
export type StandaloneFormSourceRows = {
  /** Sprint questions (not inventory) of the iteration's sprint periods. */
  periodQuestions: readonly {
    periodId: string;
    raterTypes: readonly string[];
    bankQuestionId: string | null;
    /** period_questions.question_type (071). */
    questionType?: QuestionType;
  }[];
  /** Active (not archived) bank questions, oldest first. */
  bankQuestions: readonly { id: string; body: string; raterTypes: readonly string[]; questionType?: QuestionType }[];
};

export interface LoadStandaloneCreateDeps {
  /** Session, role and `periods:create` permission (program team). */
  authorize(): Promise<PeriodAuthorization>;
  listIterations(): Promise<IterationRow[]>;
  listSprints(iterationId: number): Promise<StandaloneSprintRow[]>;
  /** Sprint periods (source = system) of the given sprints. */
  listSprintPeriods(sprintIds: readonly number[]): Promise<StandalonePeriodRow[]>;
  /** Every squad (ortak.squads): the sprint's own squad is found by name (068, as the wizard). */
  listSquads(): Promise<StandaloneSquadRow[]>;
  /** Active `uye` members of the squads. */
  listSquadMembers(squadIds: readonly number[]): Promise<StandaloneMemberRow[]>;
  /** User ids with an active mentor role in this app. */
  listMentorIds(now: Date): Promise<string[]>;
  listUsers(ids: readonly string[]): Promise<StandaloneUserRow[]>;
  /** Questions in the iteration's inventory question set (0 without a set). */
  countInventoryQuestions(iterationId: number): Promise<number>;
  /** The types of the questions in the iteration's inventory question set (071; none without a set). */
  listInventoryQuestionTypes(iterationId: number): Promise<QuestionType[]>;
  /** Distinct question texts per rater type in the given sprint periods. */
  countSprintQuestionsByType(sprintIds: readonly number[]): Promise<Partial<Record<string, number>>>;
  /** The ready forms' bank questions and preview periods (054), for the given sprints. */
  readFormSources(sprintIds: readonly number[]): Promise<StandaloneFormSourceRows>;
  logError?(error: unknown): void;
}

export const STANDALONE_MESSAGES = {
  unexpected: "Değerlendirme bilgileri yüklenemedi. Lütfen sayfayı yenile.",
} as const;

export async function loadStandaloneCreate(
  deps: LoadStandaloneCreateDeps,
  requestedIterationId: number | undefined,
  now: Date = new Date(),
): Promise<ActionResult<StandaloneCreateData>> {
  try {
    // 1. Permission before any data.
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };

    // 2. The iteration: requested, else the one covering today, else the newest.
    const iterationRow = pickSelectedIteration(await deps.listIterations(), requestedIterationId, now);
    if (iterationRow === null) {
      return {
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
      };
    }

    // 3. Its sprints, their periods (→ squads), the squads' members, mentors.
    const sprintRows = await deps.listSprints(iterationRow.id);
    const sprintIds = sprintRows.map((row) => row.id);
    const [periodRows, mentorIds, inventoryCount, typeCounts, formSources, inventoryQuestionTypes] = await Promise.all([
      deps.listSprintPeriods(sprintIds),
      deps.listMentorIds(now),
      deps.countInventoryQuestions(iterationRow.id),
      deps.countSprintQuestionsByType(sprintIds),
      deps.readFormSources(sprintIds),
      deps.listInventoryQuestionTypes(iterationRow.id),
    ]);

    const sprintSquadRounds: Record<number, Record<number, SquadRounds>> = {};
    for (const row of periodRows) {
      const bySquad = (sprintSquadRounds[row.sprintId] ??= {});
      bySquad[row.teamId] ??= roundsOf(
        periodRows.filter((item) => item.sprintId === row.sprintId && item.teamId === row.teamId),
      );
    }
    // "Sprint seç" covers what the wizard covers (068): the sprint's own squad first.
    const allSquads = await deps.listSquads();
    const sprintSquadIds = sprintScopeSquadIds({ sprints: sprintRows, periods: periodRows, squads: allSquads });
    const squadIds = unique([...periodRows.map((row) => row.teamId), ...Object.values(sprintSquadIds).flat()]);
    const squadRows = allSquads.filter((squad) => squadIds.includes(squad.id));
    const memberRows = await deps.listSquadMembers(squadIds);
    const userRows = await deps.listUsers(unique([...memberRows.map((row) => row.userId), ...mentorIds]));

    return {
      ok: true,
      data: buildStandaloneCreateData({
        iteration: iterationRow,
        sprintRows,
        sprintSquadIds,
        sprintSquadRounds,
        squadRows,
        memberRows,
        mentorIds,
        userRows,
        inventoryCount,
        typeCounts,
        formSources,
        inventoryQuestionTypes,
      }),
    };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: STANDALONE_MESSAGES.unexpected };
  }
}

/**
 * Sprint id → the squads "Sprint seç" covers, with the sprint wizard's rule (068;
 * buildWizardSprints + ownSquads): the squad named like the sprint (even without a
 * period yet); else the squads with a period in the sprint; else those with a period
 * in any of the iteration's sprints. (The wizard's last fallback, squads with members
 * when the iteration has no period at all, is left out: there is nothing to save then.)
 */
export function sprintScopeSquadIds(input: {
  sprints: readonly Pick<StandaloneSprintRow, "id" | "name">[];
  periods: readonly Pick<StandalonePeriodRow, "sprintId" | "teamId">[];
  squads: readonly StandaloneSquadRow[];
}): Record<number, number[]> {
  const iterationTeamIds = unique(input.periods.map((period) => period.teamId));
  const scope: Record<number, number[]> = {};
  for (const sprint of input.sprints) {
    const key = sprint.name.trim().toLocaleLowerCase("tr");
    const own = input.squads.filter((squad) => squad.name.trim().toLocaleLowerCase("tr") === key).map((squad) => squad.id);
    const withPeriod = unique(input.periods.filter((period) => period.sprintId === sprint.id).map((period) => period.teamId));
    const ids = own.length > 0 ? own : withPeriod.length > 0 ? withPeriod : iterationTeamIds;
    if (ids.length > 0) scope[sprint.id] = [...ids].sort((a, b) => a - b);
  }
  return scope;
}

/**
 * A ready type form's bank questions (054; also what "Önizle" shows): those its sprint
 * questions were copied from (still active), else the active bank questions of its relation.
 */
export function readyFormSources(
  raterType: string,
  sources: StandaloneFormSourceRows | undefined,
): Pick<StandaloneForm, "bankQuestionIds"> {
  if (!sources) return { bankQuestionIds: [] };
  const active = new Set(sources.bankQuestions.map((question) => question.id));
  const fromPeriods = unique(
    sources.periodQuestions.flatMap((row) =>
      row.bankQuestionId !== null && active.has(row.bankQuestionId) && row.raterTypes.includes(raterType)
        ? [row.bankQuestionId]
        : [],
    ),
  );
  const ids =
    fromPeriods.length > 0
      ? fromPeriods
      : sources.bankQuestions.filter((question) => question.raterTypes.includes(raterType)).map((question) => question.id);
  return { bankQuestionIds: ids.slice(0, MAX_SELECTED_QUESTIONS) };
}

/**
 * The question types of a ready type form (071): those of the sprint questions it
 * counts (the card's "N soru"), else those of its bank questions (as "Önizle" shows).
 */
export function readyFormQuestionTypes(
  raterType: string,
  sources: StandaloneFormSourceRows | undefined,
  bankQuestionIds: readonly string[],
): QuestionType[] {
  if (!sources) return [];
  const fromPeriods = sources.periodQuestions.flatMap((row) =>
    row.raterTypes.includes(raterType) && row.questionType ? [row.questionType] : [],
  );
  if (fromPeriods.length > 0) return unique(fromPeriods);
  const bankTypes = new Map(sources.bankQuestions.map((question) => [question.id, question.questionType]));
  return unique(bankQuestionIds.flatMap((id) => bankTypes.get(id) ?? []));
}

export function buildStandaloneCreateData(input: {
  iteration: Pick<IterationRow, "id" | "name">;
  sprintRows: readonly StandaloneSprintRow[];
  sprintSquadIds: Record<number, number[]>;
  /** Missing (older callers): no pair has a sprint period yet. */
  sprintSquadRounds?: Record<number, Record<number, SquadRounds>>;
  squadRows: readonly StandaloneSquadRow[];
  memberRows: readonly StandaloneMemberRow[];
  mentorIds: readonly string[];
  userRows: readonly StandaloneUserRow[];
  inventoryCount: number;
  typeCounts: Partial<Record<string, number>>;
  formSources?: StandaloneFormSourceRows;
  /** Types of Ana Envanter's questions (071); missing: not known. */
  inventoryQuestionTypes?: readonly QuestionType[];
}): StandaloneCreateData {
  const userNames = new Map(
    input.userRows.map((row) => [row.id, `${row.name} ${row.surname}`.trim() || "—"]),
  );
  const squads: StandaloneSquad[] = [...input.squadRows]
    .sort((a, b) => a.name.localeCompare(b.name, "tr"))
    .map((row) => ({
      id: row.id,
      name: row.name,
      // Only active people (listUsers skips inactive ones) fill a form in.
      memberIds: unique(
        input.memberRows
          .filter((member) => member.squadId === row.id && userNames.has(member.userId))
          .map((member) => member.userId),
      ),
    }));
  const squadNameOf = new Map<string, string>();
  for (const squad of squads) for (const id of squad.memberIds) if (!squadNameOf.has(id)) squadNameOf.set(id, squad.name);

  const byName = (a: StandalonePerson, b: StandalonePerson) => a.name.localeCompare(b.name, "tr");
  const people = [...squadNameOf.keys()]
    .map((id) => ({ id, name: userNames.get(id) ?? "—", squadName: squadNameOf.get(id) ?? null }))
    .sort(byName);
  const mentors = unique(input.mentorIds)
    .filter((id) => userNames.has(id))
    .map((id) => ({ id, name: userNames.get(id) ?? "—", squadName: null }))
    .sort(byName);

  const ordinals = sprintOrdinals(input.sprintRows);
  const sprints = [...input.sprintRows]
    .sort((a, b) => (ordinals.get(a.id) ?? 0) - (ordinals.get(b.id) ?? 0))
    .map((row) => ({
      id: row.id,
      label: sprintDisplayName(ordinals.get(row.id) ?? null, row.name),
      suggestion: sprintSuggestion(ordinals.get(row.id) ?? null, row.name),
      startsOn: row.startsOn,
      endsOn: row.endsOn,
    }));

  const forms: StandaloneForm[] = [
    {
      id: INVENTORY_FORM_ID,
      name: "Ana envanter",
      description: "Dönemin envanter soru seti",
      questionCount: input.inventoryCount,
      questionTypes: unique(input.inventoryQuestionTypes ?? []),
    },
    ...STANDALONE_TYPE_FORMS.map((form) => {
      const sources = readyFormSources(form.raterType, input.formSources);
      return {
        id: form.raterType,
        name: form.name,
        description: form.description,
        // 079: the questions it is saved with (its bank questions), not the sprint periods' count.
        questionCount: sources.bankQuestionIds?.length ?? 0,
        ...sources,
        questionTypes: readyFormQuestionTypes(form.raterType, input.formSources, sources.bankQuestionIds ?? []),
      };
    }),
  ];

  return {
    iteration: { id: input.iteration.id, name: input.iteration.name },
    forms,
    sprints,
    squads,
    sprintSquadIds: input.sprintSquadIds,
    sprintSquadRounds: input.sprintSquadRounds ?? {},
    people,
    mentors,
    bankQuestions: Object.fromEntries(
      (input.formSources?.bankQuestions ?? []).map((question) => [
        question.id,
        {
          body: question.body,
          raterTypes: [...question.raterTypes],
          ...(question.questionType ? { questionType: question.questionType } : {}),
        },
      ]),
    ),
  };
}

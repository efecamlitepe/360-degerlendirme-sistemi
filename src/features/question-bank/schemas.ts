import { z } from "zod";

import { COMMENT_KINDS } from "@/lib/comment-kinds";

import {
  CANNOT_EVALUATE_LABEL,
  checkOptions,
  MIN_OPTIONS,
  normalizeLabel,
  QUESTION_TYPE_LABELS as FORM_QUESTION_TYPE_LABELS,
  QUESTION_TYPES,
  RELATION_LABELS,
  RELATIONS,
  type QuestionType,
  type Relation,
} from "@/features/period-question/schemas";

// Question bank management (US 1.2.4, T1.2.4-01).
// The same schemas run in the form and on the server (ADR-0007).
// User-facing messages are Turkish; code names are English (ADR-0011).
// Question types, relations and option rules come from US 1.2.1, so a bank
// question and a period question follow the same rules.

export { CANNOT_EVALUATE_LABEL, MIN_OPTIONS, normalizeLabel, RELATION_LABELS, RELATIONS };
export type { Relation };

/** Every value of deg360.question_type, as the bank may hold any of them. */
export const BANK_QUESTION_TYPES = [...QUESTION_TYPES, "true_false"] as const;

export type BankQuestionType = (typeof BANK_QUESTION_TYPES)[number];

export const QUESTION_TYPE_LABELS: Record<BankQuestionType, string> = {
  ...FORM_QUESTION_TYPE_LABELS,
  true_false: "Doğru / yanlış",
};

/** Types offered in the edit form: the same three as US 1.2.1 AC1. */
export const EDITABLE_QUESTION_TYPES = QUESTION_TYPES;

export type EditableQuestionType = QuestionType;

export function isEditableQuestionType(value: string): value is EditableQuestionType {
  return (EDITABLE_QUESTION_TYPES as readonly string[]).includes(value);
}

/**
 * Reads rater_types from the database. Values added to the enum later are
 * skipped, and the rest come in the fixed AC2 order.
 */
export function readRelations(values: readonly string[]): Relation[] {
  return RELATIONS.filter((relation) => values.includes(relation));
}

export const BANK_MESSAGES = {
  bodyRequired: "Soru metni zorunludur.",
  typeRequired: "Soru türü seçilmelidir.",
  competencyRequired: "Yetkinlik seçilmelidir.",
  competencyInvalid: "Geçerli bir yetkinlik seç.",
  relationRequired: "En az bir ilişki seçilmelidir.",
  relationInvalid: "Geçersiz ilişki.",
  questionInvalid: "Soru bulunamadı. Sayfayı yenileyip tekrar dene.",
} as const;

/** Address of the bank list page. */
export const QUESTION_BANK_PATH = "/soru-havuzu";

/** Address of the new question page ("+ Yeni soru"). */
export const NEW_BANK_QUESTION_PATH = `${QUESTION_BANK_PATH}/yeni`;

/** Address of the edit page of one bank question. */
export function bankQuestionEditPath(id: string): string {
  return `${QUESTION_BANK_PATH}/${id}/duzenle`;
}

// ---------------------------------------------------------------------------
// Filters (AC2). Read from the page URL, e.g. /soru-havuzu?yetkinlik=<id>&tur=scale&iliski=self
// The status (AC4) picks active or archived questions; it is not counted as a
// filter, so "Filtreyi temizle" keeps the user on the same view.

export const BANK_STATUSES = ["active", "archived"] as const;

export type BankStatus = (typeof BANK_STATUSES)[number];

export type BankFilter = {
  competencyId: string | null;
  questionType: BankQuestionType | null;
  relation: Relation | null;
  status: BankStatus;
};

export const EMPTY_BANK_FILTER: BankFilter = {
  competencyId: null,
  questionType: null,
  relation: null,
  status: "active",
};

/** The status in the URL: only the archive view is written (?durum=arsiv). */
export const ARCHIVED_STATUS_PARAM = "arsiv";

/** URL parameter names. The URL is visible to users, so the names are Turkish. */
export const FILTER_PARAMS = {
  competency: "yetkinlik",
  questionType: "tur",
  relation: "iliski",
  status: "durum",
} as const;

type SearchParams = Record<string, string | string[] | undefined>;

/**
 * Turns URL parameters into a filter. A value that is missing, repeated or
 * not valid is ignored, so a broken link shows the whole bank, not an error.
 */
export function parseBankFilter(params: SearchParams): BankFilter {
  const competency = z.guid().safeParse(params[FILTER_PARAMS.competency]);
  const questionType = z.enum(BANK_QUESTION_TYPES).safeParse(params[FILTER_PARAMS.questionType]);
  const relation = z.enum(RELATIONS).safeParse(params[FILTER_PARAMS.relation]);

  return {
    competencyId: competency.success ? competency.data : null,
    questionType: questionType.success ? questionType.data : null,
    relation: relation.success ? relation.data : null,
    status: params[FILTER_PARAMS.status] === ARCHIVED_STATUS_PARAM ? "archived" : "active",
  };
}

export function isFiltered(filter: BankFilter): boolean {
  return filter.competencyId !== null || filter.questionType !== null || filter.relation !== null;
}

/** Builds the URL query for a filter: the reverse of parseBankFilter. */
export function bankFilterQuery(filter: BankFilter): string {
  const params = new URLSearchParams();
  if (filter.competencyId) params.set(FILTER_PARAMS.competency, filter.competencyId);
  if (filter.questionType) params.set(FILTER_PARAMS.questionType, filter.questionType);
  if (filter.relation) params.set(FILTER_PARAMS.relation, filter.relation);
  if (filter.status === "archived") params.set(FILTER_PARAMS.status, ARCHIVED_STATUS_PARAM);
  const query = params.toString();
  return query ? `?${query}` : "";
}

// ---------------------------------------------------------------------------
// Editing a bank question (AC4, edit part).

// Options are objects so react-hook-form's useFieldArray can track them.
const optionField = z.object({ label: z.string() });

export const bankQuestionFormSchema = z
  .object({
    body: z
      .string({ error: BANK_MESSAGES.bodyRequired })
      .transform((value) => value.replace(/\s+/g, " ").trim())
      .pipe(z.string().min(1, { error: BANK_MESSAGES.bodyRequired })),

    // The form starts with "" when the saved type is not offered (true_false).
    questionType: z.enum(EDITABLE_QUESTION_TYPES, { error: BANK_MESSAGES.typeRequired }),

    competencyId: z
      .string({ error: BANK_MESSAGES.competencyRequired })
      .trim()
      .min(1, { error: BANK_MESSAGES.competencyRequired })
      .pipe(z.guid({ error: BANK_MESSAGES.competencyInvalid })),

    // rater_types: the database refuses an empty list.
    relations: z
      .array(z.enum(RELATIONS, { error: BANK_MESSAGES.relationInvalid }), {
        error: BANK_MESSAGES.relationRequired,
      })
      .min(1, { error: BANK_MESSAGES.relationRequired })
      .transform((values) => readRelations(values)),

    // Only read for multiple choice questions (rules of US 1.2.1 AC4).
    options: z.array(optionField).default([]),

    // UI 13: kind of an open-ended question (Güçlü yön / Gelişim önerisi / Belirtilmemiş).
    // null and a missing value mean "unspecified": the form sends this schema's own
    // output (null when no kind is stored), and the Server Action parses it again.
    commentKind: z.enum(COMMENT_KINDS).nullish().transform((value) => value ?? "unspecified"),
  })
  .superRefine((values, ctx) => {
    if (values.questionType === "multiple_choice") checkOptions(values.options, ctx);
  })
  .transform((values) => ({
    body: values.body,
    questionType: values.questionType,
    competencyId: values.competencyId,
    relations: values.relations,
    options:
      values.questionType === "multiple_choice"
        ? values.options.map((option) => option.label.replace(/\s+/g, " ").trim())
        : [],
    // The database allows a kind only on open-ended questions (23514); "unspecified" is stored as null.
    commentKind:
      values.questionType === "open_ended" && values.commentKind !== "unspecified" ? values.commentKind : null,
  }));

export type BankQuestionFormInput = z.input<typeof bankQuestionFormSchema>;
export type BankQuestionInput = z.output<typeof bankQuestionFormSchema>;

/** What the edit Server Action receives: the form values plus the question id. */
export const updateBankQuestionSchema = z
  .object({ id: z.guid({ error: BANK_MESSAGES.questionInvalid }) })
  .and(bankQuestionFormSchema);

// ---------------------------------------------------------------------------
// Archiving (AC4). An archived question stays in the bank (archived_at is set)
// but cannot be added to new periods. Past periods keep their own copy.

export const setArchivedSchema = z.object({
  id: z.guid({ error: BANK_MESSAGES.questionInvalid }),
  archived: z.boolean(),
});

export type SetArchivedInput = z.input<typeof setArchivedSchema>;

// ---------------------------------------------------------------------------
// Deleting (Efe, 21 Ara: archiving stays, deleting is added). The row leaves the
// bank; period copies keep their text (period_questions.bank_question_id is set null).

export const deleteBankQuestionSchema = z.object({
  id: z.guid({ error: BANK_MESSAGES.questionInvalid }),
});

export type DeleteBankQuestionInput = z.input<typeof deleteBankQuestionSchema>;

// ---------------------------------------------------------------------------
// question_bank.options (jsonb). Saved as [{ label, score }]; score is null
// until scoring rules exist for multiple choice (T1.2.3).

export type StoredOption = { label: string; score: number | null };

const storedOptionSchema = z.object({
  label: z.string(),
  score: z.number().nullable().optional(),
});

/**
 * Reads the options column. Entries in an unexpected shape are skipped. Older
 * rows (e.g. the test seed) hold plain strings (["Nadiren", "Bazen"]): each is an
 * option with that label (trimmed, empty ones skipped) and no score.
 */
export function parseStoredOptions(value: unknown): StoredOption[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (typeof entry === "string") {
      const label = entry.trim();
      return label === "" ? [] : [{ label, score: null }];
    }
    const parsed = storedOptionSchema.safeParse(entry);
    return parsed.success ? [{ label: parsed.data.label, score: parsed.data.score ?? null }] : [];
  });
}

/** The scores of a scale question (US 1.2.1): 1 to 5. */
const SCALE_SCORES = [1, 2, 3, 4, 5] as const;

export type BehaviorLevel = { label: string; score: number };

/**
 * Behavior definitions of a scale question (US 1.2.5 AC2): one stored option
 * for each score 1–5, its label telling the behavior expected at that level.
 * Returns null unless every level is there exactly once with a label, so a
 * half-filled set never replaces the plain 1–5 options.
 */
export function readBehaviorLevels(value: unknown): BehaviorLevel[] | null {
  const options = parseStoredOptions(value);
  if (options.length !== SCALE_SCORES.length) return null;

  const levels: BehaviorLevel[] = [];
  for (const score of SCALE_SCORES) {
    const matches = options.filter((option) => option.score === score);
    const label = matches[0]?.label.replace(/\s+/g, " ").trim() ?? "";
    if (matches.length !== 1 || label === "") return null;
    levels.push({ label, score });
  }
  return levels;
}

/**
 * Options to save after an edit. An option whose label is kept (ignoring case
 * and spaces) keeps its score; a new option has none yet.
 *
 * A scale question keeps its behavior definitions (US 1.2.5 AC2): the form
 * cannot show or edit them, so saving it must not erase them. Other types
 * save no options.
 */
export function buildStoredOptions(
  questionType: EditableQuestionType,
  labels: readonly string[],
  previous: readonly StoredOption[],
): StoredOption[] {
  if (questionType === "scale") return readBehaviorLevels(previous) ?? [];
  if (questionType !== "multiple_choice") return [];

  const scores = new Map(previous.map((option) => [normalizeLabel(option.label), option.score]));
  return labels.map((label) => ({ label, score: scores.get(normalizeLabel(label)) ?? null }));
}

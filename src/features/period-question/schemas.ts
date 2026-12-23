import { z } from "zod";

import { RATER_TYPE_LABELS, RATER_TYPES, type RaterType } from "@/lib/rater-types";

// Adding a question to a draft period (US 1.2.1).
// The same schemas run in the form and on the server (ADR-0007).
// User-facing messages are Turkish; code names are English (ADR-0011).

/** Question types offered in the form (AC1). Values are deg360.question_type. */
export const QUESTION_TYPES = ["scale", "multiple_choice", "open_ended"] as const;

export type QuestionType = (typeof QUESTION_TYPES)[number];

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  scale: "Ölçek (1–5)",
  multiple_choice: "Çoktan seçmeli",
  open_ended: "Açık uçlu",
};

/**
 * The six relations of AC2. Values are deg360.rater_type and are written to
 * period_questions.rater_types as they are. Defined once in @/lib/rater-types.
 */
export const RELATIONS = RATER_TYPES;
export type Relation = RaterType;
export const RELATION_LABELS = RATER_TYPE_LABELS;

/** Shown with every scale and multiple choice question; added by the system, never stored as an option (AC3, AC4). */
export const CANNOT_EVALUATE_LABEL = "Değerlendiremiyorum";

/**
 * An open ended answer is this many characters or fewer (AC5). Enforced when an
 * answer is saved (src/features/response); shown here so the program team knows.
 */
export { OPEN_ENDED_MAX_LENGTH } from "@/lib/answer-rules";

export const MIN_OPTIONS = 2;

/**
 * Options saved for every scale question. submit_response reads the score from
 * the chosen option row, so a scale question without these rows would never
 * be scored. Labels are the numbers until the PO decides on wording.
 */
export const SCALE_OPTIONS: readonly { label: string; score: number }[] = [1, 2, 3, 4, 5].map(
  (score) => ({ label: String(score), score }),
);

/** Lower case, single spaces: "Her  Zaman" and "her zaman" are the same option. */
export function normalizeLabel(value: string): string {
  return value.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim();
}

const MESSAGES = {
  bodyRequired: "Soru metni zorunludur.",
  typeRequired: "Soru türü seçilmelidir.",
  competencyRequired: "Yetkinlik seçilmelidir.",
  competencyInvalid: "Geçerli bir yetkinlik seç.",
  relationRequired: "En az bir ilişki seçilmelidir.",
  relationInvalid: "Geçersiz ilişki.",
  optionEmpty: "Seçenek boş olamaz.",
  optionDuplicate: "Bu seçenek zaten var.",
  optionReserved: `"${CANNOT_EVALUATE_LABEL}" seçeneği sistem tarafından eklenir.`,
  optionsTooFew: `En az ${MIN_OPTIONS} farklı seçenek olmalıdır.`,
  optionIdDuplicate: "Seçenekler değişmiş. Sayfayı yenileyip tekrar dene.",
} as const;

// Options are objects so react-hook-form's useFieldArray can track them.
// `optionId` is set for an option that is already saved; new options have none.
// (Not `id`: useFieldArray uses that key for itself.)
const optionField = z.object({
  optionId: z.guid().optional(),
  label: z.string({ error: MESSAGES.optionEmpty }),
});

type OptionValue = z.infer<typeof optionField>;

/**
 * AC4: at least two different, non-empty options. "Değerlendiremiyorum" may
 * not be typed in; the system shows it separately.
 */
export function checkOptions(options: OptionValue[], ctx: z.RefinementCtx) {
  const seen = new Set<string>();
  let validCount = 0;

  options.forEach((option, index) => {
    const key = normalizeLabel(option.label);
    const path = ["options", index, "label"];

    if (key === "") {
      ctx.addIssue({ code: "custom", path, message: MESSAGES.optionEmpty });
    } else if (key === normalizeLabel(CANNOT_EVALUATE_LABEL)) {
      ctx.addIssue({ code: "custom", path, message: MESSAGES.optionReserved });
    } else if (seen.has(key)) {
      ctx.addIssue({ code: "custom", path, message: MESSAGES.optionDuplicate });
    } else {
      seen.add(key);
      validCount += 1;
    }
  });

  if (validCount < MIN_OPTIONS) {
    ctx.addIssue({ code: "custom", path: ["options"], message: MESSAGES.optionsTooFew });
  }
}

/** Cleans a label the same way the checks read it. */
function cleanLabel(label: string): string {
  return label.replace(/\s+/g, " ").trim();
}

/** Fields shared by the add form (US 1.2.1) and the edit form (US 1.2.7 AC1). */
const questionFields = {
  // AC1: text, type and competency are required; empty or only spaces is not saved.
  body: z
    .string({ error: MESSAGES.bodyRequired })
    .transform((value) => value.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(1, { error: MESSAGES.bodyRequired })),

  // AC1. The form starts with "" (nothing selected).
  questionType: z.enum(QUESTION_TYPES, { error: MESSAGES.typeRequired }),

  // AC1.
  competencyId: z
    .string({ error: MESSAGES.competencyRequired })
    .trim()
    .min(1, { error: MESSAGES.competencyRequired })
    .pipe(z.guid({ error: MESSAGES.competencyInvalid })),

  // AC2.
  relations: z
    .array(z.enum(RELATIONS, { error: MESSAGES.relationInvalid }), {
      error: MESSAGES.relationRequired,
    })
    .min(1, { error: MESSAGES.relationRequired })
    .transform((values) => [...new Set(values)]),

  // AC4: only read for multiple choice questions.
  options: z.array(optionField).default([]),
};

/** The same saved option cannot appear twice. */
function checkOptionIds(options: OptionValue[], ctx: z.RefinementCtx) {
  const ids = options.flatMap((option) => (option.optionId ? [option.optionId] : []));
  if (new Set(ids).size !== ids.length) {
    ctx.addIssue({ code: "custom", path: ["options"], message: MESSAGES.optionIdDuplicate });
  }
}

export const questionFormSchema = z
  .object(questionFields)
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
        ? values.options.map((option) => cleanLabel(option.label))
        : [],
  }));

export type QuestionFormInput = z.input<typeof questionFormSchema>;
export type QuestionInput = z.output<typeof questionFormSchema>;

/** Editing the options of a saved multiple choice question (AC4). */
export const optionsFormSchema = z
  .object({ options: z.array(optionField) })
  .superRefine((values, ctx) => {
    checkOptions(values.options, ctx);
    checkOptionIds(values.options, ctx);
  })
  .transform((values) => ({
    options: values.options.map((option) => ({
      optionId: option.optionId,
      label: cleanLabel(option.label),
    })),
  }));

export type OptionsFormInput = z.input<typeof optionsFormSchema>;
export type OptionsInput = z.output<typeof optionsFormSchema>;

/**
 * Editing a saved question in a draft period (US 1.2.7 AC1). The rules are the
 * add form's rules; options also keep their `optionId` so a kept option keeps
 * its score (T1.2.3) and routing (T1.2.2).
 */
export const editQuestionFormSchema = z
  .object(questionFields)
  .superRefine((values, ctx) => {
    if (values.questionType === "multiple_choice") {
      checkOptions(values.options, ctx);
      checkOptionIds(values.options, ctx);
    }
  })
  .transform((values) => ({
    body: values.body,
    questionType: values.questionType,
    competencyId: values.competencyId,
    relations: values.relations,
    options:
      values.questionType === "multiple_choice"
        ? values.options.map((option) => ({
            optionId: option.optionId,
            label: cleanLabel(option.label),
          }))
        : [],
  }));

export type EditQuestionFormInput = z.input<typeof editQuestionFormSchema>;
export type EditQuestionInput = z.output<typeof editQuestionFormSchema>;

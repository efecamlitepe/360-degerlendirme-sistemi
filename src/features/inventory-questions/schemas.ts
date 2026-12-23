import { z } from "zod";

import {
  ambiguousHeaders,
  EMAIL_COLUMN,
  parseSelections,
} from "@/features/baseline-inventory-import/schemas";
import { CANNOT_EVALUATE_LABEL, normalizeLabel } from "@/features/period-question/schemas";

// The inventory question set of an iteration (CU-z8r3fece71 AC7–AC9). The baseline and the end
// inventory use the same set. The same schema runs in the form and on the server (ADR-0007);
// the database checks the same rules again in save_inventory_question_set.

/** How a question is answered. One choice, so combinations the database refuses cannot be picked. */
export const ANSWER_KINDS = ["single_scored", "single", "multiple", "open_ended"] as const;
export type AnswerKind = (typeof ANSWER_KINDS)[number];

export const ANSWER_KIND_LABELS: Record<AnswerKind, string> = {
  single_scored: "Tek seçim, puanlı",
  single: "Tek seçim, puansız",
  multiple: "Çok seçim, puansız",
  open_ended: "Açık uçlu",
};

const SCORE_MIN = 1;
const SCORE_MAX = 5;
const MIN_OPTIONS = 2;

export const FIELD_MESSAGES = {
  noQuestions: "En az bir soru ekle.",
  section: "Bölüm adı zorunludur.",
  body: "Soru metni zorunludur.",
  bodyDuplicate:
    "Bu metin başka bir soruda var ya da dosyadaki “E-posta” sütunuyla aynı. Aktarımda sütunlar soru metniyle eşleştiği için her metin farklı olmalıdır.",
  kind: "Cevap türünü seç.",
  option: "Seçenek boş olamaz.",
  optionDuplicate: "Bu seçenek zaten var.",
  optionReserved: `“${CANNOT_EVALUATE_LABEL}” seçeneği sistem tarafından eklenir.`,
  optionAmbiguous:
    "Bu seçenek, virgül yüzünden diğer seçeneklerin birlikte işaretlenmesiyle karışıyor. Virgülü kaldır.",
  optionsTooFew: `En az ${MIN_OPTIONS} seçenek gir.`,
  score: `Puan ${SCORE_MIN} ile ${SCORE_MAX} arasında olmalı, en fazla iki ondalık basamak içermelidir.`,
} as const;

export const iterationIdSchema = z.coerce.number().int().positive();

// `score` is the typed text ("4", "3,5"); it is read only for a scored question.
const optionSchema = z.object({ label: z.string().trim(), score: z.string().trim() });

const questionSchema = z.object({
  section: z.string().trim().min(1, FIELD_MESSAGES.section),
  body: z.string().trim().min(1, FIELD_MESSAGES.body),
  kind: z.enum(ANSWER_KINDS, { error: FIELD_MESSAGES.kind }),
  options: z.array(optionSchema),
});

/** A question as save_inventory_question_set takes it. */
export type QuestionPayload = {
  section: string;
  body: string;
  question_type: "multiple_choice" | "open_ended";
  allow_multiple: boolean;
  is_scored: boolean;
  options: { label: string; score: number | null }[];
};

export const questionSetSchema = z
  .object({ questions: z.array(questionSchema).min(1, FIELD_MESSAGES.noQuestions) })
  .superRefine(({ questions }, ctx) => {
    const issue = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: "custom", path: ["questions", ...path], message });

    questions.forEach((question, index) => {
      // Same comparison as the import, so a set that can be saved can also be imported.
      const earlier = questions.slice(0, index).map((item) => item.body);
      if (isSameHeader(question.body, [EMAIL_COLUMN.header, ...earlier])) {
        issue([index, "body"], FIELD_MESSAGES.bodyDuplicate);
      }
      if (question.kind === "open_ended") return;

      const labels = question.options.map((option) => option.label);
      if (labels.length < MIN_OPTIONS) issue([index, "options"], FIELD_MESSAGES.optionsTooFew);
      const seen = new Set<string>();
      question.options.forEach((option, optionIndex) => {
        const path = [index, "options", optionIndex];
        const label = normalizeLabel(option.label);
        if (label === "") {
          issue([...path, "label"], FIELD_MESSAGES.option);
        } else if (label === normalizeLabel(CANNOT_EVALUATE_LABEL)) {
          issue([...path, "label"], FIELD_MESSAGES.optionReserved);
        } else if (seen.has(label)) {
          issue([...path, "label"], FIELD_MESSAGES.optionDuplicate);
        } else if (question.kind === "multiple" && parseSelections(option.label, labels) === "ambiguous") {
          issue([...path, "label"], FIELD_MESSAGES.optionAmbiguous);
        }
        seen.add(label);
        if (question.kind === "single_scored" && parseScore(option.score) === null) {
          issue([...path, "score"], FIELD_MESSAGES.score);
        }
      });
    });
  })
  .transform(({ questions }): QuestionPayload[] =>
    questions.map(({ section, body, kind, options }) => ({
      section,
      body,
      question_type: kind === "open_ended" ? "open_ended" : "multiple_choice",
      allow_multiple: kind === "multiple",
      is_scored: kind === "single_scored",
      options:
        kind === "open_ended"
          ? []
          : options.map((option) => ({
              label: option.label,
              score: kind === "single_scored" ? parseScore(option.score) : null,
            })),
    })),
  );

export type QuestionSetInput = z.input<typeof questionSetSchema>;
export type QuestionInput = QuestionSetInput["questions"][number];

function isSameHeader(body: string, others: readonly string[]): boolean {
  if (body === "") return false;
  return ambiguousHeaders([{ code: body, competencyId: null, scored: false }], others).length > 0;
}

/** "4" or "3,5" → number; null when it is not a score. */
function parseScore(value: string): number | null {
  if (!/^\d([.,]\d{1,2})?$/.test(value)) return null;
  const score = Number(value.replace(",", "."));
  return score >= SCORE_MIN && score <= SCORE_MAX ? score : null;
}

/** An empty question; a new one continues the section of the one above it. */
export function emptyQuestion(section = ""): QuestionInput {
  return {
    section,
    body: "",
    kind: "single_scored",
    options: [
      { label: "", score: "" },
      { label: "", score: "" },
    ],
  };
}

/** Same section, answer kind and options with an empty text: scales repeat across questions. */
export function duplicateQuestion(question: QuestionInput): QuestionInput {
  return { ...question, body: "", options: question.options.map((option) => ({ ...option })) };
}

/** A saved question as form values. */
export function toQuestionInput(question: QuestionPayload): QuestionInput {
  if (question.question_type === "open_ended") {
    return { ...emptyQuestion(question.section), body: question.body, kind: "open_ended" };
  }
  return {
    section: question.section,
    body: question.body,
    kind: question.allow_multiple ? "multiple" : question.is_scored ? "single_scored" : "single",
    options: question.options.map((option) => ({
      label: option.label,
      score: option.score === null ? "" : String(option.score).replace(".", ","),
    })),
  };
}

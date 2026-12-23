// Rules of the compact form preview in the standalone screen's Form card (057). Pure: groups a
// form's loaded questions (the sprint wizard's preview loader) into category tabs
// and keeps the clicked answers. Nothing here is saved anywhere.
// 060: multiple choice questions too (their bank options, lettered A, B, C…), and a
// form's picked questions (custom form, edited copy) read without the type's relation filter.
// 062: every question of the form: open ended (a short text box) and true/false (two
// options, shown like multiple choice) too.

import type { ActionResult } from "@/lib/action-result";

import { CANNOT_EVALUATE_LABEL, SCALE_MAX, SCALE_MIN } from "./evaluation-form-types";
import {
  previewQuestionsFor,
  previewRelations,
  SPRINT_WIZARD_FORM_PREVIEW_MESSAGES,
  sprintWizardFormPreviewInputSchema,
  type SprintWizardFormPreviewInput,
  type SprintWizardPreviewQuestion,
} from "./sprint-wizard-forms";
import type { EvaluationTypeKey } from "./evaluation-types";

/** Tab name of questions without a competency. */
export const UNCATEGORIZED_LABEL = "Diğer";
/** The compact preview's "can't evaluate" answer: the participant's form label, from one source (070). */
export const UNKNOWN_ANSWER_LABEL = CANNOT_EVALUATE_LABEL;
export const FINISH_PREVIEW_LABEL = "Önizlemeyi bitir";
/** The scale points named in the footer. */
export const SCALE_LEGEND = [
  { score: 1, label: "Hiç katılmıyorum" },
  { score: 3, label: "Kararsızım" },
  { score: 5, label: "Tamamen katılıyorum" },
] as const;
export const SCALE_SCORES: readonly number[] = Array.from(
  { length: SCALE_MAX - SCALE_MIN + 1 },
  (_, index) => SCALE_MIN + index,
);

/** One option of a multiple choice question, in the bank's order. */
export type CompactPreviewOption = { id: string; label: string };

/**
 * A 1–5 scale question, a multiple choice question with its options (060), a true/false
 * question with its two options or an open ended question (062).
 */
export type CompactPreviewQuestion =
  | { id: string; body: string; kind: "scale" }
  | { id: string; body: string; kind: "choice"; options: CompactPreviewOption[] }
  | { id: string; body: string; kind: "true_false"; options: CompactPreviewOption[] }
  | { id: string; body: string; kind: "open" };

/**
 * Which loaded questions the preview shows. A ready form: its type's first relation
 * (the forward direction, e.g. Mentor → Üye). A form's picked questions (custom form or
 * an edited copy): those of the subject's relation (the only ones its period would ask),
 * or all of them while no saving subject is chosen.
 */
export type CompactPreviewScope =
  | { kind: "type"; typeKey: EvaluationTypeKey }
  | { kind: "picked"; relation: string | null };

export type CompactPreviewCategory = {
  name: string;
  questions: CompactPreviewQuestion[];
};

function scopedQuestions(
  scope: CompactPreviewScope,
  loaded: readonly SprintWizardPreviewQuestion[],
): readonly SprintWizardPreviewQuestion[] {
  if (scope.kind === "picked") {
    const relation = scope.relation;
    const shown = relation === null ? loaded : loaded.filter((question) => question.raterTypes.includes(relation));
    return shown.filter((question, index) => shown.findIndex((other) => other.id === question.id) === index);
  }
  const relation = previewRelations(scope.typeKey, loaded)[0];
  if (relation === undefined) return [];
  const ids = new Set(previewQuestionsFor(loaded, relation).map((question) => question.id));
  return loaded.filter((question) => ids.has(question.id));
}

/**
 * A true/false question's answers when it has no option rows: the participant's form
 * would show its rows, so these only stand in for them in the preview (062).
 */
export const TRUE_FALSE_FALLBACK_OPTIONS: readonly CompactPreviewOption[] = [
  { id: "true", label: "Doğru" },
  { id: "false", label: "Yanlış" },
];

function orderedOptions(question: SprintWizardPreviewQuestion): CompactPreviewOption[] {
  return [...question.options]
    .sort((a, b) => a.position - b.position)
    .map((option) => ({ id: option.id, label: option.label }));
}

/**
 * The compact row of a question (deg360.question_type: scale, multiple_choice,
 * true_false, open_ended). Null only for a multiple choice question without options.
 */
function compactQuestion(question: SprintWizardPreviewQuestion): CompactPreviewQuestion | null {
  const { id, body } = question;
  switch (question.question_type) {
    case "scale":
      return { id, body, kind: "scale" };
    case "multiple_choice":
      return question.options.length > 0 ? { id, body, kind: "choice", options: orderedOptions(question) } : null;
    case "true_false": {
      const options = orderedOptions(question);
      return { id, body, kind: "true_false", options: options.length > 0 ? options : [...TRUE_FALSE_FALLBACK_OPTIONS] };
    }
    case "open_ended":
      return { id, body, kind: "open" };
  }
}

/**
 * The form's questions by category (competency), in question order; the categories in
 * the order they first appear. Every type is shown (062); only a multiple choice
 * question without options is left out. An empty list means nothing to show here.
 */
export function compactPreviewCategories(
  scope: CompactPreviewScope,
  loaded: readonly SprintWizardPreviewQuestion[],
): CompactPreviewCategory[] {
  const categories: CompactPreviewCategory[] = [];
  for (const question of scopedQuestions(scope, loaded)) {
    const row = compactQuestion(question);
    if (row === null) continue;
    const name = question.competencyName?.trim() || UNCATEGORIZED_LABEL;
    let category = categories.find((item) => item.name === name);
    if (!category) categories.push((category = { name, questions: [] }));
    category.questions.push(row);
  }
  return categories;
}

/** "A", "B", … "Z" for an option's place; past Z its number. */
export function optionLetter(index: number): string {
  return index >= 0 && index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
}

/** The label under the question text of a multiple choice row. */
export const CHOICE_QUESTION_LABEL = "Çoktan seçmeli";
/** The label of a true/false row (062). */
export const TRUE_FALSE_QUESTION_LABEL = "Doğru / Yanlış";
/** The label of an open ended row (062). */
export const OPEN_QUESTION_LABEL = "Açık uçlu";
export const OPEN_ANSWER_PLACEHOLDER = "Yanıtını yaz";

/**
 * A clicked answer: a scale point, "Değerlendiremiyorum", a multiple choice or true/false option
 * (060) or the text of an open ended question (062).
 */
export type CompactAnswer = number | "unknown" | { optionId: string } | { text: string };
export type CompactAnswers = Readonly<Record<string, CompactAnswer | undefined>>;

/** Clicking the chosen answer again keeps it (a radio); another answer replaces it. */
export function answerQuestion(answers: CompactAnswers, questionId: string, answer: CompactAnswer): CompactAnswers {
  return { ...answers, [questionId]: answer };
}

/** True when `answer` is the given multiple choice or true/false option. */
export function isOptionAnswer(answer: CompactAnswer | undefined, optionId: string): boolean {
  return typeof answer === "object" && "optionId" in answer && answer.optionId === optionId;
}

/** The typed text of an open ended question ("" when none). */
export function textAnswer(answer: CompactAnswer | undefined): string {
  return typeof answer === "object" && "text" in answer ? answer.text : "";
}

/** Answered: any click, or an open ended text that is not only spaces (062). */
export function isAnswered(answer: CompactAnswer | undefined): boolean {
  if (answer === undefined) return false;
  if (typeof answer === "object" && "text" in answer) return answer.text.trim() !== "";
  return true;
}

/** "0 / 5": the category's answered questions ("Değerlendiremiyorum", options and text count) and its total. */
export function answeredLabel(category: CompactPreviewCategory, answers: CompactAnswers): string {
  const answered = category.questions.filter((question) => isAnswered(answers[question.id])).length;
  return `${answered} / ${category.questions.length}`;
}

/** Opens a collapsed category, collapses an open one. */
export function toggleCollapsed(collapsed: readonly string[], name: string): string[] {
  return collapsed.includes(name) ? collapsed.filter((item) => item !== name) : [...collapsed, name];
}

/** Arrow keys over a row of tabs or answer buttons: the next index, wrapping; null for other keys. */
export function arrowTarget(key: string, index: number, count: number): number | null {
  if (count === 0) return null;
  if (key === "ArrowRight" || key === "ArrowDown") return (index + 1) % count;
  if (key === "ArrowLeft" || key === "ArrowUp") return (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

export type LoadStandaloneFormPreviewDeps = {
  /** Session and permission (periods:create), before anything is read. */
  authorize: () => Promise<{ ok: true } | { ok: false; message: string }>;
  /** The active bank questions among the ids, in the ids' order (the wizard's reader). */
  readQuestions: (input: SprintWizardFormPreviewInput) => Promise<SprintWizardPreviewQuestion[]>;
  logError?: (error: unknown) => void;
};

/**
 * A form's picked bank questions for "Önizle" (060): the sprint wizard's input and
 * reader, but every relation is kept (the wizard keeps only its type's). Permission
 * first, then the input; an error is a Turkish message without details.
 */
/** Question ids without repeats (UUIDs compared without case), each kept where it first appears. */
export function uniqueQuestionIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  return ids.filter((id) => {
    const key = id.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function loadStandaloneFormPreview(
  input: unknown,
  deps: LoadStandaloneFormPreviewDeps,
): Promise<ActionResult<SprintWizardPreviewQuestion[]>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };
    const parsed = sprintWizardFormPreviewInputSchema.safeParse(input);
    if (!parsed.success) return { ok: false, message: SPRINT_WIZARD_FORM_PREVIEW_MESSAGES.invalid };
    // A repeated id would show its question twice (069): read each once, in first-seen order.
    const questionIds = uniqueQuestionIds(parsed.data.questionIds);
    return { ok: true, data: await deps.readQuestions({ ...parsed.data, questionIds }) };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: SPRINT_WIZARD_FORM_PREVIEW_MESSAGES.unexpected };
  }
}

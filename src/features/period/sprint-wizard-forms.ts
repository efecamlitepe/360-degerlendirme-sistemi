// Sprint wizard, step 4 "Formlar" (042 EK 2, task 044) and the questions each type asks.
// Pure: the bank rows come from sprint-wizard-forms-data.ts.
//
// Efe (21 Ara): no form select any more. A type asks
// 1. the bank questions picked for it ("Soru seç", or edited on the Kontrol step), or
// 2. without a pick, the active question bank questions of the type (oldest first,
//    the order the bank lists them). A type with none asks nothing.
// Only questions that carry one of the type's own relations count: a copied question keeps
// its bank relations, so any other pick would show up in another type's form.
// What the Kontrol preview shows is exactly what is copied into every new period
// (questionIdsToCopy), in that order: the copy appends, so the order is the position.

import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { isRaterType, type RaterType } from "@/lib/rater-types";

import type { EvaluationQuestion } from "./evaluation-form-types";
import { EVALUATION_TYPES, evaluationTypeOf, type EvaluationTypeKey } from "./evaluation-types";

/**
 * One question of a form for the in-wizard preview: the shape the participant's
 * form (EvaluationForm) renders, plus the relations that answer it.
 */
export type SprintWizardPreviewQuestion = EvaluationQuestion & {
  raterTypes: readonly string[];
};

/** An active bank question, as the wizard needs it to know which types ask it. */
export type SprintWizardBankQuestion = {
  id: string;
  raterTypes: readonly string[];
  /** For the scoring weights (Kontrol step): what counts and in which competency. */
  questionType?: string;
  competencyId?: string | null;
  competencyName?: string | null;
  body?: string;
};

/** Active bank questions in the bank's order (created_at, id); read with the page. */
export type SprintWizardQuestionPool = readonly SprintWizardBankQuestion[];

/**
 * Bank rows → the pool. A question whose competency is no longer used is left out (as in
 * the picker): the copy into a period refuses it, which would undo every new period.
 */
export function toQuestionPool(
  rows: readonly {
    id: string;
    rater_types: readonly string[];
    question_type: string;
    competency_id: string | null;
    body: string;
  }[],
  competencies: readonly { id: string; name: string; is_active: boolean }[],
): SprintWizardQuestionPool {
  const names = new Map(competencies.filter((row) => row.is_active).map((row) => [row.id, row.name]));
  return rows.flatMap((row) => {
    const competencyId = row.competency_id;
    const competencyName = competencyId === null ? undefined : names.get(competencyId);
    if (competencyName === undefined) return [];
    return [{ id: row.id, raterTypes: row.rater_types, questionType: row.question_type, competencyId, competencyName, body: row.body }];
  });
}

export const MAX_SELECTED_QUESTIONS = 500;

/**
 * Bank question ids a type asks when they differ from its default ("Soru seç" or
 * the Kontrol step's edits). An empty list is kept: every question was taken out.
 */
export type SprintWizardSelectedQuestions = Partial<Record<EvaluationTypeKey, readonly string[]>>;

export function coversRaterTypes(rowTypes: readonly string[], typeRaterTypes: readonly string[]): boolean {
  return rowTypes.some((value) => typeRaterTypes.includes(value));
}

/** The active bank questions of a type, in the bank's order: the type's default questions. */
export function defaultQuestionIds(pool: SprintWizardQuestionPool, key: EvaluationTypeKey): string[] {
  const raterTypes = evaluationTypeOf(key).raterTypes as readonly string[];
  return pool.filter((question) => coversRaterTypes(question.raterTypes, raterTypes)).map((question) => question.id);
}

/** True when the type's questions were picked or edited (not the bank default). */
export function hasOwnQuestions(selected: SprintWizardSelectedQuestions, key: EvaluationTypeKey): boolean {
  return selected[key] !== undefined;
}

/**
 * The questions a type asks: its own list, or the bank default. Picks that do not fit
 * the type (or are no longer in the active bank) are left out, so they are neither
 * counted, shown nor copied.
 */
export function typeQuestionIds(
  pool: SprintWizardQuestionPool,
  selected: SprintWizardSelectedQuestions,
  key: EvaluationTypeKey,
): string[] {
  const fitting = defaultQuestionIds(pool, key);
  const own = selected[key];
  if (own === undefined) return fitting;
  const allowed = new Set(fitting);
  return own.filter((id) => allowed.has(id));
}

/**
 * The type's relations a bank question can have. İlerleme anketi, Lead and Teknik have
 * none (their relations are not in the database), so nothing can be picked for them.
 */
export function pickerRelations(key: EvaluationTypeKey): RaterType[] {
  return (evaluationTypeOf(key).raterTypes as readonly string[]).filter(isRaterType);
}

/** Whether "Soru seç" is offered for a type. */
export function canPickQuestions(key: EvaluationTypeKey): boolean {
  return pickerRelations(key).length > 0;
}

/**
 * A period has one copy of a question, asked by every type it fits. So a question asked
 * in one selected type is asked in the other selected types it fits too: it is added to
 * the end of their own lists. (Without this the preview and the weights of a type would
 * miss a question its form really asks.) Returns the same object when nothing changes.
 */
export function shareQuestionsAcrossTypes(
  pool: SprintWizardQuestionPool,
  selected: SprintWizardSelectedQuestions,
  types: readonly EvaluationTypeKey[],
): SprintWizardSelectedQuestions {
  const asked = new Set(types.flatMap((key) => typeQuestionIds(pool, selected, key)));
  let next = selected;
  for (const key of types) {
    if (selected[key] === undefined) continue;
    const own = typeQuestionIds(pool, selected, key);
    const missing = defaultQuestionIds(pool, key).filter((id) => asked.has(id) && !own.includes(id));
    if (missing.length > 0) next = { ...next, [key]: [...own, ...missing] };
  }
  return next;
}

/**
 * "Ekle" in the picker: the full list becomes the type's own questions. A question that
 * was unticked leaves every type (same rule as "Çıkar": one copy per period).
 */
export function applyPickedQuestions(
  pool: SprintWizardQuestionPool,
  selected: SprintWizardSelectedQuestions,
  key: EvaluationTypeKey,
  ids: readonly string[],
): SprintWizardSelectedQuestions {
  if (!canPickQuestions(key)) return selected;
  const dropped = typeQuestionIds(pool, selected, key).filter((id) => !ids.includes(id));
  return dropped.reduce((next, id) => removeQuestionFromEvaluation(pool, next, id), { ...selected, [key]: [...ids] });
}

/** The pool plus picked questions added to the bank after the page was opened. */
export function extendQuestionPool(
  pool: SprintWizardQuestionPool,
  picked: readonly SprintWizardBankQuestion[],
): SprintWizardQuestionPool {
  const known = new Set(pool.map((question) => question.id));
  const added = picked.filter((question) => !known.has(question.id));
  return added.length === 0 ? pool : [...pool, ...added];
}

/** Selected types that would ask no question (K-7, PR #209 review): the save is blocked for them. */
export function typesWithoutQuestions(
  pool: SprintWizardQuestionPool,
  selected: SprintWizardSelectedQuestions,
  types: readonly EvaluationTypeKey[],
): EvaluationTypeKey[] {
  return types.filter((key) => typeQuestionIds(pool, selected, key).length === 0);
}

/** Kontrol blocker (K-7): "Soru havuzunda aktif sorusu olmayan tür: Teknik." */
export function noQuestionsBlocker(types: readonly EvaluationTypeKey[]): string | null {
  if (types.length === 0) return null;
  const names = types.map((key) => evaluationTypeOf(key).label).join(", ");
  const text = `Soru havuzunda aktif sorusu olmayan tür: ${names}. Bu türlerin sorusu olmadan değerlendirme oluşturulmaz.`;
  const unpickable = types.filter((key) => !canPickQuestions(key)).map((key) => evaluationTypeOf(key).label);
  return unpickable.length === 0
    ? text
    : `${text} ${unpickable.join(", ")} için soru seçilemez; Türler adımında seçimini kaldır.`;
}

/** "12 soru · Soru havuzu" / "3 soru · Seçilen sorular" / "Soru yok · Soru havuzu". */
export function typeQuestionsSummary(
  pool: SprintWizardQuestionPool,
  selected: SprintWizardSelectedQuestions,
  key: EvaluationTypeKey,
): string {
  const count = typeQuestionIds(pool, selected, key).length;
  const source = hasOwnQuestions(selected, key) ? "Seçilen sorular" : "Soru havuzu";
  return `${count > 0 ? `${count} soru` : "Soru yok"} · ${source}`;
}

/**
 * The bank questions to copy into every new period: each selected type's questions
 * in type order, once each (where it first appears). The copy appends, so this order
 * is the questions' position in the period.
 */
export function questionIdsToCopy(
  types: readonly EvaluationTypeKey[],
  pool: SprintWizardQuestionPool,
  selected: SprintWizardSelectedQuestions,
): string[] {
  const lists = EVALUATION_TYPES.filter((type) => types.includes(type.key)).map((type) =>
    typeQuestionIds(pool, selected, type.key),
  );
  return mergeOrders(lists);
}

/**
 * One order that keeps every list's own order where they agree (a period has one position
 * per question, shared by all types). Each list's neighbours give "comes before" rules;
 * among the questions free to go next, the one seen first (type order, then list order)
 * goes. Lists that disagree (a loop) are settled the same way: the first seen goes.
 */
export function mergeOrders(lists: readonly (readonly string[])[]): string[] {
  const rank = new Map<string, number>();
  for (const list of lists) for (const id of list) if (!rank.has(id)) rank.set(id, rank.size);
  const after = new Map<string, Set<string>>();
  const before = new Map<string, number>();
  for (const id of rank.keys()) {
    after.set(id, new Set());
    before.set(id, 0);
  }
  for (const list of lists) {
    for (let index = 1; index < list.length; index++) {
      const [from, to] = [list[index - 1], list[index]];
      if (from === to || after.get(from)?.has(to)) continue;
      after.get(from)?.add(to);
      before.set(to, (before.get(to) ?? 0) + 1);
    }
  }
  const left = new Set(rank.keys());
  const order: string[] = [];
  while (left.size > 0) {
    let next: string | undefined;
    for (const id of left) {
      if ((before.get(id) ?? 0) > 0) continue;
      if (next === undefined || (rank.get(id) ?? 0) < (rank.get(next) ?? 0)) next = id;
    }
    // A loop: the first seen goes anyway.
    if (next === undefined) next = [...left].sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0))[0];
    left.delete(next);
    order.push(next);
    for (const to of after.get(next) ?? []) before.set(to, (before.get(to) ?? 0) - 1);
  }
  return order;
}

// Kontrol step edits (Efe, 21 Ara): they turn the edited type's questions into its own list.

/**
 * Moves a question one place up (-1) or down (1) among the questions shown (one relation
 * of the type): it swaps places with its shown neighbour. A period has one position per
 * question, so the swap is made in every type that asks both (like "Çıkar", which takes
 * a question out of every type); other types' order is kept. At an end, or for a question
 * that is not shown, nothing changes.
 */
export function moveShownQuestion(
  pool: SprintWizardQuestionPool,
  selected: SprintWizardSelectedQuestions,
  key: EvaluationTypeKey,
  shownIds: readonly string[],
  id: string,
  direction: -1 | 1,
): SprintWizardSelectedQuestions {
  const shownIndex = shownIds.indexOf(id);
  const neighbour = shownIndex < 0 ? undefined : shownIds[shownIndex + direction];
  if (neighbour === undefined) return selected;
  const own = typeQuestionIds(pool, selected, key);
  if (!own.includes(id) || !own.includes(neighbour)) return selected;
  const next: Record<string, readonly string[]> = { ...selected };
  for (const type of EVALUATION_TYPES) {
    const ids = typeQuestionIds(pool, selected, type.key);
    const from = ids.indexOf(id);
    const to = ids.indexOf(neighbour);
    if (from < 0 || to < 0) continue;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    next[type.key] = ids;
  }
  return next as SprintWizardSelectedQuestions;
}

/**
 * Takes a question out of this evaluation: out of every type that asks it (a period
 * has one copy of a question, answered by all its relations). The bank keeps it.
 */
export function removeQuestionFromEvaluation(
  pool: SprintWizardQuestionPool,
  selected: SprintWizardSelectedQuestions,
  id: string,
): SprintWizardSelectedQuestions {
  const next: SprintWizardSelectedQuestions = { ...selected };
  for (const type of EVALUATION_TYPES) {
    const ids = typeQuestionIds(pool, selected, type.key);
    if (ids.includes(id)) next[type.key] = ids.filter((value) => value !== id);
  }
  return next;
}

export const SPRINT_WIZARD_FORMS_MESSAGES = {
  unexpected: "Soru havuzu yüklenemedi. Sayfayı yenileyip tekrar dene.",
} as const;

export type LoadSprintWizardQuestionPoolDeps = {
  /** Session and permission; same check as the wizard's other lists. */
  authorize: () => Promise<{ ok: true } | { ok: false; message: string }>;
  readPool: () => Promise<SprintWizardQuestionPool>;
  logError?: (error: unknown) => void;
};

/** Permission first, then the bank; a read error is a Turkish message, never details. */
export async function loadSprintWizardQuestionPool(
  deps: LoadSprintWizardQuestionPoolDeps,
): Promise<ActionResult<SprintWizardQuestionPool>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };
    return { ok: true, data: await deps.readPool() };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: SPRINT_WIZARD_FORMS_MESSAGES.unexpected };
  }
}

/**
 * Relations of a type the preview can show, in the type's order (forward first):
 * only those that have at least one question.
 */
export function previewRelations(
  key: EvaluationTypeKey,
  questions: readonly SprintWizardPreviewQuestion[],
): string[] {
  return (evaluationTypeOf(key).raterTypes as readonly string[]).filter((raterType) =>
    questions.some((question) => question.raterTypes.includes(raterType)),
  );
}

/** The questions one relation answers, as EvaluationForm takes them (numbered again in order). */
export function previewQuestionsFor(
  questions: readonly SprintWizardPreviewQuestion[],
  raterType: string,
): EvaluationQuestion[] {
  return questions
    .filter((question) => question.raterTypes.includes(raterType))
    .map((question, index) => ({
      id: question.id,
      body: question.body,
      question_type: question.question_type,
      competencyName: question.competencyName ?? null,
      options: question.options,
      position: index + 1,
    }));
}

const TYPE_KEYS = EVALUATION_TYPES.map((type) => type.key) as [EvaluationTypeKey, ...EvaluationTypeKey[]];

/** What the preview asks the server for: a type and the bank questions it asks, in order. */
export const sprintWizardFormPreviewInputSchema = z.object({
  typeKey: z.enum(TYPE_KEYS),
  questionIds: z.array(z.uuid()).min(1).max(MAX_SELECTED_QUESTIONS),
});

export type SprintWizardFormPreviewInput = z.infer<typeof sprintWizardFormPreviewInputSchema>;

export const SPRINT_WIZARD_FORM_PREVIEW_MESSAGES = {
  invalid: "Bu formun önizlemesi açılamadı.",
  unexpected: "Önizleme yüklenemedi. Lütfen tekrar dene.",
} as const;

export type LoadSprintWizardFormPreviewDeps = {
  /** Session and permission (periods:create), before anything is read. */
  authorize: () => Promise<{ ok: true } | { ok: false; message: string }>;
  /** The active bank questions among the ids, in the ids' order. */
  readQuestions: (input: SprintWizardFormPreviewInput) => Promise<SprintWizardPreviewQuestion[]>;
  logError?: (error: unknown) => void;
};

/** Permission first, then the input, then the questions the type answers. */
export async function loadSprintWizardFormPreview(
  input: unknown,
  deps: LoadSprintWizardFormPreviewDeps,
): Promise<ActionResult<SprintWizardPreviewQuestion[]>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };
    const parsed = sprintWizardFormPreviewInputSchema.safeParse(input);
    if (!parsed.success) return { ok: false, message: SPRINT_WIZARD_FORM_PREVIEW_MESSAGES.invalid };
    const raterTypes = evaluationTypeOf(parsed.data.typeKey).raterTypes as readonly string[];
    const questions = await deps.readQuestions(parsed.data);
    // Only what the type answers: a copied question keeps its bank relations, so a
    // picked question outside the type is not asked in it (the preview shows the same).
    return { ok: true, data: questions.filter((question) => coversRaterTypes(question.raterTypes, raterTypes)) };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: SPRINT_WIZARD_FORM_PREVIEW_MESSAGES.unexpected };
  }
}

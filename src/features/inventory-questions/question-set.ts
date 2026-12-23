// Loading and saving an iteration's inventory question set (CU-z8r3fece71 AC7–AC9).
// Rules only: the real `deps` are in data.ts and actions.ts.
import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";

import {
  iterationIdSchema,
  type QuestionInput,
  type QuestionPayload,
  questionSetSchema,
  toQuestionInput,
} from "./schemas";

export const QUESTION_SET_MESSAGES = {
  iterationNotFound: "İterasyon bulunamadı. Sayfayı yenileyip yeniden seç.",
  invalidForm: "Formdaki hataları düzelt.",
  loadFailed: "Envanter soruları yüklenemedi. Lütfen sayfayı yenile.",
  saveFailed: "Envanter soruları kaydedilemedi. Lütfen tekrar dene.",
  locked:
    "Bu iterasyonda envanter cevabı aktarılmış ya da bir envanter dönemi başlamış. Var olan sorular değiştirilemez; “Yeni soru” ile yenisi eklenebilir.",
} as const;

export const QUESTION_SET_PATH = "/envanter-sorulari";

/** Messages of the single "Yeni soru" flow. */
export const ADD_QUESTION_MESSAGES = {
  noIteration: "Sorunun ekleneceği dönemi seç.",
  added: "Soru eklendi.",
} as const;

const QUESTION_FIELDS = ["section", "body", "kind", "options"] as const;

/**
 * The page with the iteration open. `basePath` is the page that shows the set: this page by default,
 * or the question bank's inventory tab ("/soru-havuzu?bolum=envanter").
 */
export function questionSetHref(iterationId: number, basePath: string = QUESTION_SET_PATH): string {
  return `${basePath}${basePath.includes("?") ? "&" : "?"}iterasyon=${iterationId}`;
}

export type Iteration = { id: number; name: string; startsOn: string; endsOn: string };

export type QuestionSetPageData = {
  iterations: Iteration[];
  /**
   * The iteration of the address. Null when the address names none: the person chooses it,
   * so questions are not saved to an iteration nobody picked (B-22).
   */
  selected: Iteration | null;
  isLocked: boolean;
  /** Empty when the iteration has no set yet. */
  questions: QuestionInput[];
  /** Set question ids, in the same order as `questions`. */
  questionIds: string[];
};

type Authorization = { ok: true } | { ok: false; message: string };

export interface LoadQuestionSetDeps {
  authorize(): Promise<Authorization>;
  listIterations(): Promise<Iteration[]>;
  /** The set with its questions as a raw row; null when there is none. */
  getSet(iterationId: number): Promise<unknown>;
  logError(error: unknown): void;
}

// The tables are not in src/types/database.ts yet, so the row is checked here.
const setRowSchema = z.object({
  locked_at: z.string().nullable(),
  inventory_set_questions: z.array(
    z.object({
      id: z.string().optional(),
      position: z.number(),
      section: z.string(),
      body: z.string(),
      question_type: z.enum(["multiple_choice", "open_ended"]),
      allow_multiple: z.boolean(),
      is_scored: z.boolean(),
      // Options of unscored questions may have no `score` key at all (seed data); same as null (B-24).
      options: z.array(z.object({ label: z.string(), score: z.number().nullable().default(null) })),
    }),
  ),
});

/** A raw set row (or null: no set yet) as lock state and form values, in position order. */
export function parseSetRow(row: unknown): { isLocked: boolean; questions: QuestionInput[] } {
  const set = row === null ? null : setRowSchema.parse(row);
  return {
    isLocked: set !== null && set.locked_at !== null,
    questions: (set?.inventory_set_questions ?? []).toSorted((a, b) => a.position - b.position).map(toQuestionInput),
  };
}

export async function loadQuestionSet(
  requestedId: unknown,
  deps: LoadQuestionSetDeps,
): Promise<ActionResult<QuestionSetPageData>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };

    const iterations = (await deps.listIterations()).toSorted((a, b) =>
      b.startsOn.localeCompare(a.startsOn),
    );
    const requested = iterationIdSchema.safeParse(requestedId);
    const selected = iterations.find((item) => requested.success && item.id === requested.data) ?? null;
    const row = selected === null ? null : await deps.getSet(selected.id);
    const set = row === null ? null : setRowSchema.parse(row);
    const rows = (set?.inventory_set_questions ?? []).toSorted((a, b) => a.position - b.position);

    return {
      ok: true,
      data: {
        iterations,
        selected,
        isLocked: set !== null && set.locked_at !== null,
        questions: rows.map(toQuestionInput),
        questionIds: rows.map((question) => question.id ?? ""),
      },
    };
  } catch (error) {
    deps.logError(error);
    return { ok: false, message: QUESTION_SET_MESSAGES.loadFailed };
  }
}

export interface SaveQuestionSetDeps {
  authorize(): Promise<Authorization>;
  /** deg360.save_inventory_question_set: replaces the whole set and refreshes draft periods. */
  saveSet(iterationId: number, questions: QuestionPayload[]): Promise<void>;
  logError(error: unknown): void;
}

/** Raised by the save function with a Turkish message for the user (locked set, a manual question…). */
export const RAISE_EXCEPTION = "P0001";

export async function saveQuestionSet(
  iterationId: unknown,
  input: unknown,
  deps: SaveQuestionSetDeps,
): Promise<ActionResult> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };

    const id = iterationIdSchema.safeParse(iterationId);
    if (!id.success) return { ok: false, message: QUESTION_SET_MESSAGES.iterationNotFound };
    const parsed = questionSetSchema.safeParse(input);
    if (!parsed.success) return { ok: false, message: QUESTION_SET_MESSAGES.invalidForm };

    await deps.saveSet(id.data, parsed.data);
    return { ok: true, data: undefined };
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === RAISE_EXCEPTION) {
      return { ok: false, message: error.message };
    }
    deps.logError(error);
    return { ok: false, message: QUESTION_SET_MESSAGES.saveFailed };
  }
}

export interface AddQuestionDeps {
  authorize(): Promise<Authorization>;
  /** The set with its questions as a raw row; null when the iteration has none yet. */
  getSet(iterationId: number): Promise<unknown>;
  /** deg360.save_inventory_question_set: replaces the whole set (existing questions + the new one). */
  saveSet(iterationId: number, questions: QuestionPayload[]): Promise<void>;
  /** deg360.append_inventory_questions: for a locked set; the existing questions stay as they are. */
  appendQuestions(iterationId: number, questions: QuestionPayload[]): Promise<void>;
  logError(error: unknown): void;
}

/**
 * "Yeni soru" for inventory: adds one question to the end of the iteration's set. `input` has the
 * form's shape, `{ questions: [question] }`. The whole set is checked again, so a text that already
 * exists in the set comes back as a field error on the new question. A locked set takes new questions too: the next
 * sprint's baseline inventory can ask them.
 */
export async function addQuestionToSet(
  iterationId: unknown,
  input: unknown,
  deps: AddQuestionDeps,
): Promise<ActionResult> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return { ok: false, message: auth.message };

    const id = iterationIdSchema.safeParse(iterationId);
    if (!id.success) return { ok: false, message: ADD_QUESTION_MESSAGES.noIteration };

    const single = z.object({ questions: z.array(z.unknown()).length(1) }).safeParse(input);
    if (!single.success) return { ok: false, message: QUESTION_SET_MESSAGES.invalidForm };

    const { isLocked, questions: existing } = parseSetRow(await deps.getSet(id.data));
    const parsed = questionSetSchema.safeParse({ questions: [...existing, single.data.questions[0]] });
    if (!parsed.success) {
      return { ok: false, message: QUESTION_SET_MESSAGES.invalidForm, fieldErrors: newQuestionErrors(parsed.error, existing.length) };
    }

    if (isLocked) await deps.appendQuestions(id.data, parsed.data.slice(existing.length));
    else await deps.saveSet(id.data, parsed.data);
    return { ok: true, data: undefined };
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === RAISE_EXCEPTION) {
      return { ok: false, message: error.message };
    }
    deps.logError(error);
    return { ok: false, message: QUESTION_SET_MESSAGES.saveFailed };
  }
}

/** Errors of the new (last) question, keyed by field; option errors go under "options". */
function newQuestionErrors(error: z.ZodError, index: number): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const [root, at, field] = issue.path;
    if (root !== "questions" || at !== index) continue;
    const key = QUESTION_FIELDS.find((name) => name === field) ?? "body";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return fieldErrors;
}

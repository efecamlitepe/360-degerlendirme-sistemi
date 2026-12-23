// Adding bank questions to a draft period (US 1.2.4, T1.2.4-02: AC3, AC4).
// No database access here: Supabase comes in through `deps` (see data.ts).
//
// The period gets its own copy of each question (period_questions and
// question_options). bank_question_id only records where the copy came from,
// so editing the period question never changes the bank question (AC3).
// Archived bank questions cannot be added (AC4).
import { z } from "zod";

import { MESSAGES as PERIOD_MESSAGES } from "@/features/period-question/messages";
import { SCALE_OPTIONS } from "@/features/period-question/schemas";
import type { ActionResult } from "@/lib/action-result";

import {
  QUESTION_BANK_MESSAGES,
  toBankQuestionView,
  type Authorize,
  type BankCompetency,
  type BankQuestionRow,
  type BankQuestionView,
} from "./question-bank";
import {
  parseStoredOptions,
  readRelations,
  type BankQuestionType,
  type Relation,
} from "./schemas";

/** At most this many questions in one request, to keep a mistake small. */
export const MAX_QUESTIONS_PER_ADD = 50;

export const ADD_TO_PERIOD_MESSAGES = {
  selectRequired: "Eklemek için en az bir soru seç.",
  tooMany: `Tek seferde en fazla ${MAX_QUESTIONS_PER_ADD} soru eklenebilir.`,
  notFound: "Seçilen sorulardan biri havuzda bulunamadı. Sayfayı yenileyip tekrar dene.",
  archived: (body: string) => `Arşivlenen soru döneme eklenemez: “${body}”.`,
  competencyInactive: (body: string) =>
    `“${body}” sorusunun yetkinliği artık kullanılmıyor. Önce havuzda yetkinliğini değiştir.`,
  noRelations: (body: string) => `“${body}” sorusunun ilişkisi yok. Önce havuzda ilişki seç.`,
  alreadyInPeriod: (body: string) => `“${body}” bu döneme zaten eklenmiş.`,
  addFailed: "Sorular döneme eklenemedi. Lütfen tekrar dene.",
} as const;

export const addToPeriodSchema = z.object({
  periodId: z.guid({ error: PERIOD_MESSAGES.periodNotFound }),
  bankQuestionIds: z
    .array(z.guid({ error: ADD_TO_PERIOD_MESSAGES.notFound }), {
      error: ADD_TO_PERIOD_MESSAGES.selectRequired,
    })
    .min(1, { error: ADD_TO_PERIOD_MESSAGES.selectRequired })
    .max(MAX_QUESTIONS_PER_ADD, { error: ADD_TO_PERIOD_MESSAGES.tooMany })
    // A repeated id would add the same question twice.
    .transform((ids) => [...new Set(ids)]),
});

export type AddToPeriodInput = z.input<typeof addToPeriodSchema>;

/** Row sent to deg360.period_questions. */
export type CopiedQuestionRow = {
  id: string;
  period_id: string;
  bank_question_id: string;
  competency_id: string;
  body: string;
  question_type: BankQuestionType;
  position: number;
  rater_types: Relation[];
};

/** Row sent to deg360.question_options. */
export type CopiedOptionRow = {
  period_question_id: string;
  label: string;
  position: number;
  score: number | null;
};

export type PeriodStatus = "draft" | "active" | "closed";

export interface AddToPeriodDeps {
  /** Session and create permission on period_questions. */
  authorize: Authorize;
  /** Null when the period does not exist or the user cannot read it. */
  getPeriodStatus(periodId: string): Promise<PeriodStatus | null>;
  /** The bank questions with these ids that the user can read. */
  getBankQuestions(ids: string[]): Promise<BankQuestionRow[]>;
  listActiveCompetencyIds(): Promise<string[]>;
  /** bank_question_id of the questions already in the period. */
  listLinkedBankQuestionIds(periodId: string): Promise<string[]>;
  /** Highest position in the period, or null when it has no questions. */
  getMaxPosition(periodId: string): Promise<number | null>;
  /** Must throw an error carrying `code` (e.g. "23505") on failure. */
  insertQuestions(rows: CopiedQuestionRow[]): Promise<void>;
  insertOptions(rows: CopiedOptionRow[]): Promise<void>;
  /** Used to undo the questions when their options could not be saved. */
  deleteQuestions(ids: string[]): Promise<void>;
  newId(): string;
  logError?(error: unknown): void;
}

/** Postgres error code for a unique constraint violation (position clash). */
const UNIQUE_VIOLATION = "23505";

/** One retry is enough: a clash only happens when two people add at the same moment. */
const POSITION_ATTEMPTS = 2;

export async function addBankQuestionsToPeriod(
  input: unknown,
  deps: AddToPeriodDeps,
): Promise<ActionResult<{ addedCount: number }>> {
  try {
    // 1. Session and permission, before anything else.
    const auth = await deps.authorize();
    if (!auth.ok) return auth;

    // 2. Input.
    const parsed = addToPeriodSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, message: parsed.error.issues[0]?.message ?? ADD_TO_PERIOD_MESSAGES.addFailed };
    }
    const { periodId, bankQuestionIds } = parsed.data;

    // 3. Only a draft period takes new questions.
    const status = await deps.getPeriodStatus(periodId);
    if (!status) return { ok: false, message: PERIOD_MESSAGES.periodNotFound };
    if (status !== "draft") return { ok: false, message: PERIOD_MESSAGES.periodNotDraft };

    // 4. Every selected question must be addable. One bad question stops the
    // whole request, so the user is never left guessing which ones were added.
    const [rows, activeCompetencyIds, linkedIds] = await Promise.all([
      deps.getBankQuestions(bankQuestionIds),
      deps.listActiveCompetencyIds(),
      deps.listLinkedBankQuestionIds(periodId),
    ]);
    const byId = new Map(rows.map((row) => [row.id, row]));
    const active = new Set(activeCompetencyIds);
    const linked = new Set(linkedIds);

    const questions: BankQuestionRow[] = [];
    for (const id of bankQuestionIds) {
      const row = byId.get(id);
      if (!row) return { ok: false, message: ADD_TO_PERIOD_MESSAGES.notFound };
      const problem = addProblem(row, active, linked);
      if (problem) return { ok: false, message: problem };
      questions.push(row);
    }

    // 5. Copy the questions to the end of the period, in the order selected.
    const copies = questions.map((row) => ({ id: deps.newId(), row }));
    await insertAtEnd(periodId, copies, deps);

    // 6. Copy the options. "Değerlendiremiyorum" is never stored (US 1.2.1 AC3).
    const options = copies.flatMap(({ id, row }) => optionRows(id, row));
    if (options.length > 0) {
      try {
        await deps.insertOptions(options);
      } catch (error) {
        // A scored question without its options must not stay behind.
        await undo(
          copies.map((copy) => copy.id),
          deps,
        );
        throw error;
      }
    }

    return { ok: true, data: { addedCount: copies.length } };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: ADD_TO_PERIOD_MESSAGES.addFailed };
  }
}

/** Why a bank question cannot be added, or null when it can. */
function addProblem(row: BankQuestionRow, activeCompetencyIds: Set<string>, linkedIds: Set<string>) {
  if (row.archivedAt !== null) return ADD_TO_PERIOD_MESSAGES.archived(row.body);
  if (!activeCompetencyIds.has(row.competencyId)) {
    return ADD_TO_PERIOD_MESSAGES.competencyInactive(row.body);
  }
  if (readRelations(row.raterTypes).length === 0) return ADD_TO_PERIOD_MESSAGES.noRelations(row.body);
  if (linkedIds.has(row.id)) return ADD_TO_PERIOD_MESSAGES.alreadyInPeriod(row.body);
  return null;
}

function optionRows(questionId: string, row: BankQuestionRow): CopiedOptionRow[] {
  // Scale: the fixed 1–5 options with their scores, the same as US 1.2.1.
  // Behavior definitions never go into the label: they belong in
  // question_options.description, which is not in the database yet
  // (DB decision 7 Dec, karar bekliyor). Until then they are not copied.
  if (row.questionType === "scale") {
    return SCALE_OPTIONS.map((option, index) => ({
      period_question_id: questionId,
      label: option.label,
      position: index + 1,
      score: option.score,
    }));
  }
  // Multiple choice: the bank's options with their scores.
  if (row.questionType === "multiple_choice") {
    return parseStoredOptions(row.options).map((option, index) => ({
      period_question_id: questionId,
      label: option.label,
      position: index + 1,
      score: option.score,
    }));
  }
  return [];
}

async function insertAtEnd(
  periodId: string,
  copies: { id: string; row: BankQuestionRow }[],
  deps: AddToPeriodDeps,
) {
  for (let attempt = 1; ; attempt += 1) {
    const max = (await deps.getMaxPosition(periodId)) ?? 0;
    try {
      await deps.insertQuestions(
        copies.map(({ id, row }, index) => ({
          id,
          period_id: periodId,
          bank_question_id: row.id,
          competency_id: row.competencyId,
          body: row.body,
          question_type: row.questionType,
          position: max + index + 1,
          rater_types: readRelations(row.raterTypes),
        })),
      );
      return;
    } catch (error) {
      // Someone added a question at the same position in between.
      if (!hasErrorCode(error, UNIQUE_VIOLATION) || attempt >= POSITION_ATTEMPTS) throw error;
    }
  }
}

async function undo(ids: string[], deps: AddToPeriodDeps) {
  try {
    await deps.deleteQuestions(ids);
  } catch (error) {
    deps.logError?.(error);
  }
}

function hasErrorCode(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

// ---------------------------------------------------------------------------
// The picker on the period questions page

export type BankPickerQuestion = BankQuestionView & {
  competencyId: string;
  /** Already in this period. */
  isAdded: boolean;
  /** Its competency is no longer used, so it cannot be added. */
  hasInactiveCompetency: boolean;
};

export type BankPicker = {
  /** Active competencies that have at least one question, for the filter. */
  competencies: BankCompetency[];
  questions: BankPickerQuestion[];
};

export interface LoadBankPickerDeps {
  /** Session and read permission on the bank. */
  authorize: Authorize;
  /** Bank questions that are not archived, newest first. */
  listActiveBankQuestions(): Promise<BankQuestionRow[]>;
  listCompetencies(): Promise<BankCompetency[]>;
  listLinkedBankQuestionIds(periodId: string): Promise<string[]>;
  logError?(error: unknown): void;
}

export async function loadBankPicker(
  periodId: string,
  deps: LoadBankPickerDeps,
): Promise<ActionResult<BankPicker>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return auth;

    const [rows, competencies, linkedIds] = await Promise.all([
      deps.listActiveBankQuestions(),
      deps.listCompetencies(),
      deps.listLinkedBankQuestionIds(periodId),
    ]);
    const byId = new Map(competencies.map((competency) => [competency.id, competency]));
    const linked = new Set(linkedIds);

    // Archived rows are skipped here too, in case the query let one through.
    const questions = rows
      .filter((row) => row.archivedAt === null)
      .map((row) => ({
        ...toBankQuestionView(row, byId.get(row.competencyId)?.name ?? "—"),
        competencyId: row.competencyId,
        isAdded: linked.has(row.id),
        hasInactiveCompetency: byId.get(row.competencyId)?.isActive !== true,
      }));

    const used = new Set(rows.map((row) => row.competencyId));
    return {
      ok: true,
      data: {
        competencies: competencies
          .filter((competency) => competency.isActive && used.has(competency.id))
          .sort((a, b) => a.name.localeCompare(b.name, "tr")),
        questions,
      },
    };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: QUESTION_BANK_MESSAGES.loadFailed };
  }
}

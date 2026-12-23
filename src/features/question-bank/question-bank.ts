// Question bank rules (US 1.2.4, T1.2.4-01): saving a period question to the
// bank (AC1), listing with filters (AC2), editing and archiving (AC4).
// No database access here: Supabase comes in through `deps` (see data.ts),
// so the rules can be unit tested with fakes.
//
// A period keeps its own copy of a question (period_questions), so editing a
// bank question never changes past periods. Archiving only sets
// question_bank.archived_at. Deleting removes the bank row; period copies stay
// (period_questions.bank_question_id is set null by the database).
import { COMMENT_KIND_LABELS, type CommentKind, type StoredCommentKind } from "@/lib/comment-kinds";
import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";

import {
  bankQuestionFormSchema,
  buildStoredOptions,
  isEditableQuestionType,
  normalizeLabel,
  parseStoredOptions,
  QUESTION_TYPE_LABELS,
  readRelations,
  RELATION_LABELS,
  deleteBankQuestionSchema,
  setArchivedSchema,
  updateBankQuestionSchema,
  type BankFilter,
  type BankQuestionType,
  type EditableQuestionType,
  type Relation,
  type StoredOption,
} from "./schemas";

export type BankCompetency = { id: string; name: string; isActive: boolean };

/** A row of deg360.question_bank, as the data layer returns it. */
export type BankQuestionRow = {
  id: string;
  body: string;
  competencyId: string;
  questionType: BankQuestionType;
  /** rater_types as stored; unknown values are skipped when read. */
  raterTypes: string[];
  /** The raw jsonb value; read with parseStoredOptions. */
  options: unknown;
  /** When the question was archived; null while it is active. */
  archivedAt: string | null;
  /** UI 13: kind of an open-ended question; null = belirtilmemiş. */
  commentKind?: StoredCommentKind | null;
};

/** One line of the bank list. */
export type BankQuestionView = {
  id: string;
  body: string;
  competencyName: string;
  questionType: BankQuestionType;
  questionTypeLabel: string;
  relationLabels: string[];
  optionLabels: string[];
  isArchived: boolean;
  /** "Güçlü yön" / "Gelişim önerisi" for a typed open-ended question; null otherwise. */
  commentKindLabel?: string | null;
};

export type QuestionBankPage = {
  filter: BankFilter;
  /** Every competency, for the filter. Questions may use inactive ones. */
  competencies: BankCompetency[];
  questions: BankQuestionView[];
};

export type BankQuestionEdit = {
  question: {
    id: string;
    body: string;
    competencyId: string;
    /** "" when the saved type is not offered in the form (true_false). */
    questionType: EditableQuestionType | "";
    relations: Relation[];
    optionLabels: string[];
    commentKind?: CommentKind;
  };
  /** Active competencies, plus the question's own one if it is inactive. */
  competencies: BankCompetency[];
};

/** Session and permission check: the signed-in user's id, or the Turkish message to show. */
export type Authorize = () => Promise<{ ok: true; userId: string } | { ok: false; message: string }>;

export const QUESTION_BANK_MESSAGES = {
  loadFailed: "Soru havuzu yüklenemedi. Lütfen sayfayı yenile.",
  notFound: "Soru bulunamadı. Silinmiş ya da bağlantı hatalı olabilir.",
  competencyInactive: "Seçilen yetkinlik artık kullanılmıyor. Başka bir yetkinlik seç.",
  invalidForm: "Formda düzeltilmesi gereken alanlar var.",
  updateFailed: "Soru kaydedilemedi. Lütfen tekrar dene.",
  periodQuestionNotFound: "Dönem sorusu bulunamadı. Sayfayı yenileyip tekrar dene.",
  noRelations: "Sorunun ilişkisi olmadığı için havuza kaydedilemez.",
  alreadyInBank: "Bu soru zaten havuzda.",
  saveToBankFailed: "Soru havuza kaydedilemedi. Lütfen tekrar dene.",
  alreadyArchived: "Bu soru havuzda arşivlenmiş. Arşivden çıkararak tekrar kullanabilirsin.",
  archiveFailed: "Sorunun arşiv durumu değiştirilemedi. Lütfen tekrar dene.",
  deleteFailed: "Soru silinemedi. Lütfen tekrar dene.",
  createFailed: "Soru havuza eklenemedi. Lütfen tekrar dene.",
} as const;

// ---------------------------------------------------------------------------
// List (AC2)

export interface LoadQuestionBankDeps {
  /** Session and read permission. */
  authorize: Authorize;
  listCompetencies(): Promise<BankCompetency[]>;
  /** Bank questions matching the filter, newest first. */
  listBankQuestions(filter: BankFilter): Promise<BankQuestionRow[]>;
  logError?(error: unknown): void;
}

export async function loadQuestionBank(
  filter: BankFilter,
  deps: LoadQuestionBankDeps,
): Promise<ActionResult<QuestionBankPage>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return auth;

    // Competencies first (inceleme K-10): a ?yetkinlik= id that is not in the list
    // (deleted, or not readable) is ignored, so the select ("Tüm yetkinlikler") and
    // the list agree instead of a hidden filter staying active.
    const competencies = await deps.listCompetencies();
    const effective =
      filter.competencyId !== null && !competencies.some((competency) => competency.id === filter.competencyId)
        ? { ...filter, competencyId: null }
        : filter;
    const rows = await deps.listBankQuestions(effective);

    const names = new Map(competencies.map((competency) => [competency.id, competency.name]));

    return {
      ok: true,
      data: {
        filter: effective,
        competencies: [...competencies].sort(byName),
        questions: rows.map((row) => toBankQuestionView(row, names.get(row.competencyId) ?? "—")),
      },
    };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: QUESTION_BANK_MESSAGES.loadFailed };
  }
}

/** One bank row as a list line. Also used by the period picker (add-to-period.ts). */
export function toBankQuestionView(row: BankQuestionRow, competencyName: string): BankQuestionView {
  return {
    id: row.id,
    body: row.body,
    competencyName,
    questionType: row.questionType,
    questionTypeLabel: QUESTION_TYPE_LABELS[row.questionType],
    relationLabels: readRelations(row.raterTypes).map((relation) => RELATION_LABELS[relation]),
    optionLabels: optionLabels(row),
    isArchived: row.archivedAt !== null,
    commentKindLabel: row.commentKind ? COMMENT_KIND_LABELS[row.commentKind] : null,
  };
}

function optionLabels(row: BankQuestionRow): string[] {
  return row.questionType === "multiple_choice"
    ? parseStoredOptions(row.options).map((option) => option.label)
    : [];
}

function byName(a: BankCompetency, b: BankCompetency): number {
  return a.name.localeCompare(b.name, "tr");
}

// ---------------------------------------------------------------------------
// Edit (AC4, edit part)

export interface BankQuestionEditDeps {
  /** Session and update permission. */
  authorize: Authorize;
  getBankQuestion(id: string): Promise<BankQuestionRow | null>;
  listCompetencies(): Promise<BankCompetency[]>;
  logError?(error: unknown): void;
}

export async function loadBankQuestionForEdit(
  id: string,
  deps: BankQuestionEditDeps,
): Promise<ActionResult<BankQuestionEdit>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return auth;

    // A broken link is "not found", not a database error.
    if (!z.guid().safeParse(id).success) {
      return { ok: false, message: QUESTION_BANK_MESSAGES.notFound };
    }

    const [row, competencies] = await Promise.all([
      deps.getBankQuestion(id),
      deps.listCompetencies(),
    ]);
    if (!row) return { ok: false, message: QUESTION_BANK_MESSAGES.notFound };

    return {
      ok: true,
      data: {
        question: {
          id: row.id,
          body: row.body,
          competencyId: row.competencyId,
          questionType: isEditableQuestionType(row.questionType) ? row.questionType : "",
          relations: readRelations(row.raterTypes),
          optionLabels: optionLabels(row),
          commentKind: row.commentKind ?? "unspecified",
        },
        competencies: competencies
          .filter((competency) => competency.isActive || competency.id === row.competencyId)
          .sort(byName),
      },
    };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: QUESTION_BANK_MESSAGES.loadFailed };
  }
}

/** Columns written when a bank question is edited. */
export type BankQuestionUpdate = {
  body: string;
  competency_id: string;
  question_type: EditableQuestionType;
  rater_types: Relation[];
  options: StoredOption[];
  /** UI 13: null = belirtilmemiş (always null for non open-ended questions). */
  comment_kind: StoredCommentKind | null;
};

export interface UpdateBankQuestionDeps extends BankQuestionEditDeps {
  /** Returns false when no row was changed (deleted meanwhile, or RLS). */
  updateBankQuestion(id: string, values: BankQuestionUpdate): Promise<boolean>;
}

export async function updateBankQuestion(
  input: unknown,
  deps: UpdateBankQuestionDeps,
): Promise<ActionResult> {
  try {
    // 1. Session and permission, before anything else.
    const auth = await deps.authorize();
    if (!auth.ok) return auth;

    // 2. The same schema as the form.
    const parsed = updateBankQuestionSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message: QUESTION_BANK_MESSAGES.invalidForm,
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }
    const { id, ...values } = parsed.data;

    // 3. The question must exist; its old options give the scores to keep.
    const [row, competencies] = await Promise.all([
      deps.getBankQuestion(id),
      deps.listCompetencies(),
    ]);
    if (!row) return { ok: false, message: QUESTION_BANK_MESSAGES.notFound };

    // 4. A question may keep an inactive competency, but not move to one.
    const competency = competencies.find((item) => item.id === values.competencyId);
    if (!competency || (!competency.isActive && competency.id !== row.competencyId)) {
      return {
        ok: false,
        message: QUESTION_BANK_MESSAGES.competencyInactive,
        fieldErrors: { competencyId: [QUESTION_BANK_MESSAGES.competencyInactive] },
      };
    }

    // 5. Save.
    const changed = await deps.updateBankQuestion(id, {
      body: values.body,
      competency_id: values.competencyId,
      question_type: values.questionType,
      rater_types: values.relations,
      options: buildStoredOptions(
        values.questionType,
        values.options,
        parseStoredOptions(row.options),
      ),
      comment_kind: values.commentKind,
    });
    if (!changed) return { ok: false, message: QUESTION_BANK_MESSAGES.notFound };

    return { ok: true, data: undefined };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: QUESTION_BANK_MESSAGES.updateFailed };
  }
}

// ---------------------------------------------------------------------------
// Save a period question to the bank (AC1)

/** A row of deg360.period_questions with its options, as the data layer returns it. */
export type PeriodQuestionSource = {
  body: string;
  competencyId: string;
  questionType: BankQuestionType;
  raterTypes: string[];
  /** Options in position order. */
  options: { label: string; score: number | null }[];
};

/** Columns written when a question is saved to the bank. */
export type BankQuestionInsert = {
  id: string;
  body: string;
  competency_id: string;
  question_type: BankQuestionType;
  rater_types: Relation[];
  options: StoredOption[];
  created_by: string;
  /** UI 13: left out when saving a period question to the bank (stays empty). */
  comment_kind?: StoredCommentKind | null;
};

export interface SaveToBankDeps {
  /** Session and create permission on the bank. */
  authorize: Authorize;
  getPeriodQuestion(id: string): Promise<PeriodQuestionSource | null>;
  /** Bank questions with the same competency and type (archived too), to find a duplicate. */
  listSimilarBankQuestions(
    competencyId: string,
    questionType: BankQuestionType,
  ): Promise<{ body: string; archivedAt: string | null }[]>;
  insertBankQuestion(values: BankQuestionInsert): Promise<void>;
  newId(): string;
  logError?(error: unknown): void;
}

/**
 * Copies a period question into the bank: text, type, competency, relations
 * and (multiple choice only) options with their scores. "Değerlendiremiyorum"
 * and the fixed 1–5 scale options are not stored; they come with the type.
 * The period question itself is not changed.
 */
export async function saveQuestionToBank(
  periodQuestionId: unknown,
  deps: SaveToBankDeps,
): Promise<ActionResult<{ bankQuestionId: string }>> {
  try {
    // 1. Session and permission, before anything else.
    const auth = await deps.authorize();
    if (!auth.ok) return auth;

    // 2. The question must exist.
    const id = z.guid().safeParse(periodQuestionId);
    if (!id.success) return { ok: false, message: QUESTION_BANK_MESSAGES.periodQuestionNotFound };

    const source = await deps.getPeriodQuestion(id.data);
    if (!source) return { ok: false, message: QUESTION_BANK_MESSAGES.periodQuestionNotFound };

    // 3. rater_types cannot be empty in the bank either.
    const relations = readRelations(source.raterTypes);
    if (relations.length === 0) return { ok: false, message: QUESTION_BANK_MESSAGES.noRelations };

    // 4. The same text with the same competency and type is already in the bank
    // (case and spaces ignored). Assumption, recorded in the PR. An archived
    // copy also counts: the user is told to take it out of the archive.
    const similar = await deps.listSimilarBankQuestions(source.competencyId, source.questionType);
    const key = normalizeLabel(source.body);
    const duplicates = similar.filter((question) => normalizeLabel(question.body) === key);
    if (duplicates.length > 0) {
      const isActive = duplicates.some((question) => question.archivedAt === null);
      return {
        ok: false,
        message: isActive ? QUESTION_BANK_MESSAGES.alreadyInBank : QUESTION_BANK_MESSAGES.alreadyArchived,
      };
    }

    // 5. Save. The id is made here, so the insert needs no returning select.
    const bankQuestionId = deps.newId();
    await deps.insertBankQuestion({
      id: bankQuestionId,
      body: source.body,
      competency_id: source.competencyId,
      question_type: source.questionType,
      rater_types: relations,
      options:
        source.questionType === "multiple_choice"
          ? source.options.map((option) => ({ label: option.label, score: option.score }))
          : [],
      created_by: auth.userId,
    });

    return { ok: true, data: { bankQuestionId } };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: QUESTION_BANK_MESSAGES.saveToBankFailed };
  }
}

// ---------------------------------------------------------------------------
// New question ("+ Yeni soru" on the bank list). Writes the same table and
// needs the same permission (question_bank create) as "Havuza kaydet" (AC1),
// and checks the form with the same schema as the edit form.

/** Data for the new question page: active competencies only. */
export type NewBankQuestion = { competencies: BankCompetency[] };

export interface NewBankQuestionDeps {
  /** Session and create permission on the bank. */
  authorize: Authorize;
  listCompetencies(): Promise<BankCompetency[]>;
  logError?(error: unknown): void;
}

export async function loadNewBankQuestion(
  deps: NewBankQuestionDeps,
): Promise<ActionResult<NewBankQuestion>> {
  try {
    const auth = await deps.authorize();
    if (!auth.ok) return auth;

    const competencies = await deps.listCompetencies();
    return {
      ok: true,
      data: { competencies: competencies.filter((competency) => competency.isActive).sort(byName) },
    };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: QUESTION_BANK_MESSAGES.loadFailed };
  }
}

export interface CreateBankQuestionDeps
  extends NewBankQuestionDeps,
    Pick<SaveToBankDeps, "listSimilarBankQuestions" | "insertBankQuestion" | "newId"> {}

export async function createBankQuestion(
  input: unknown,
  deps: CreateBankQuestionDeps,
): Promise<ActionResult<{ bankQuestionId: string }>> {
  try {
    // 1. Session and permission, before anything else.
    const auth = await deps.authorize();
    if (!auth.ok) return auth;

    // 2. The same schema as the form (and the edit form).
    const parsed = bankQuestionFormSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        message: QUESTION_BANK_MESSAGES.invalidForm,
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      };
    }
    const values = parsed.data;

    // 3. A new question may only use an active competency.
    const competencies = await deps.listCompetencies();
    const competency = competencies.find((item) => item.id === values.competencyId);
    if (!competency || !competency.isActive) {
      return {
        ok: false,
        message: QUESTION_BANK_MESSAGES.competencyInactive,
        fieldErrors: { competencyId: [QUESTION_BANK_MESSAGES.competencyInactive] },
      };
    }

    // 4. Same duplicate rule as "Havuza kaydet": same text (case and spaces
    // ignored) with the same competency and type, archived copies included.
    const similar = await deps.listSimilarBankQuestions(values.competencyId, values.questionType);
    const key = normalizeLabel(values.body);
    const duplicates = similar.filter((question) => normalizeLabel(question.body) === key);
    if (duplicates.length > 0) {
      const isActive = duplicates.some((question) => question.archivedAt === null);
      const message = isActive ? QUESTION_BANK_MESSAGES.alreadyInBank : QUESTION_BANK_MESSAGES.alreadyArchived;
      return { ok: false, message, fieldErrors: { body: [message] } };
    }

    // 5. Save. A new multiple choice option has no score yet (T1.2.3).
    const bankQuestionId = deps.newId();
    await deps.insertBankQuestion({
      id: bankQuestionId,
      body: values.body,
      competency_id: values.competencyId,
      question_type: values.questionType,
      rater_types: values.relations,
      options: buildStoredOptions(values.questionType, values.options, []),
      created_by: auth.userId,
      comment_kind: values.commentKind,
    });

    return { ok: true, data: { bankQuestionId } };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: QUESTION_BANK_MESSAGES.createFailed };
  }
}

// ---------------------------------------------------------------------------
// Archive and unarchive (AC4, archive part)

export interface SetArchivedDeps {
  /** Session and update permission on the bank. */
  authorize: Authorize;
  /**
   * Writes archived_at (a time, or null to unarchive). Returns false when no
   * row was changed (deleted meanwhile, or RLS).
   */
  setArchivedAt(id: string, archivedAt: string | null): Promise<boolean>;
  /** The current time as an ISO string. */
  now(): string;
  logError?(error: unknown): void;
}

/**
 * Archives a bank question, or takes it out of the archive. Past periods are
 * not touched: they hold their own copy of the question.
 */
export async function setBankQuestionArchived(
  input: unknown,
  deps: SetArchivedDeps,
): Promise<ActionResult> {
  try {
    // 1. Session and permission, before anything else.
    const auth = await deps.authorize();
    if (!auth.ok) return auth;

    // 2. A broken id is "not found".
    const parsed = setArchivedSchema.safeParse(input);
    if (!parsed.success) return { ok: false, message: QUESTION_BANK_MESSAGES.notFound };

    // 3. Save.
    const { id, archived } = parsed.data;
    const changed = await deps.setArchivedAt(id, archived ? deps.now() : null);
    if (!changed) return { ok: false, message: QUESTION_BANK_MESSAGES.notFound };

    return { ok: true, data: undefined };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: QUESTION_BANK_MESSAGES.archiveFailed };
  }
}

// ---------------------------------------------------------------------------
// Delete (Efe, 21 Ara: "eleme var silme yok"; archiving stays)

export interface DeleteBankQuestionDeps {
  /** Session and delete permission on the bank. */
  authorize: Authorize;
  /**
   * Deletes the bank row. Returns false when no row was deleted (already gone,
   * or RLS). Period questions copied from it keep their text: the database
   * sets their bank_question_id to null.
   */
  deleteQuestion(id: string): Promise<boolean>;
  logError?(error: unknown): void;
}

/** Deletes a bank question for good. Past and current periods are not touched. */
export async function deleteBankQuestion(input: unknown, deps: DeleteBankQuestionDeps): Promise<ActionResult> {
  try {
    // 1. Session and permission, before anything else.
    const auth = await deps.authorize();
    if (!auth.ok) return auth;

    // 2. A broken id is "not found".
    const parsed = deleteBankQuestionSchema.safeParse(input);
    if (!parsed.success) return { ok: false, message: QUESTION_BANK_MESSAGES.notFound };

    // 3. Delete.
    const deleted = await deps.deleteQuestion(parsed.data.id);
    if (!deleted) return { ok: false, message: QUESTION_BANK_MESSAGES.notFound };

    return { ok: true, data: undefined };
  } catch (error) {
    deps.logError?.(error);
    return { ok: false, message: QUESTION_BANK_MESSAGES.deleteFailed };
  }
}

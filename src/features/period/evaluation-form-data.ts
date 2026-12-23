// US 1.5.1 – reading one evaluation form for the signed-in rater, and the
// checks that reading, saving and sending share (assignment, period, questions).
// Pure business logic: no database or Next.js imports. Everything that needs
// Supabase comes in through `deps`, so the rules can be unit tested with fakes.
// The real `deps` are built in get-evaluation-form.ts.

import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { AUTH_MESSAGES, type Role } from "@/lib/auth/roles";
import { isRaterType, type RaterType } from "@/lib/rater-types";
import type { Database } from "@/types/database";

import {
  isScoredQuestion,
  SCALE_MAX,
  SCALE_MIN,
  type EvaluationQuestion,
  type FormAnswer,
  type FormAnswers,
} from "./evaluation-form-types";

type Enums = Database["deg360"]["Enums"];
type Tables = Database["deg360"]["Tables"];

export type EvaluationTaskStatus = "assigned" | "draft" | "submitted" | "notCompleted";

export type EvaluationReadOnlyReason = "submitted" | "notCompleted" | "periodClosed";

export type EvaluationFormView = {
  assignmentId: string;
  rateeName: string; // boşsa "Bilinmeyen katılımcı"
  raterType: RaterType;
  periodTitle: string; // boşsa "Değerlendirme dönemi"
  periodEndsAt: string; // ISO
  taskStatus: EvaluationTaskStatus;
  readOnly: boolean; // gönderilmiş, tamamlanmamış ya da dönem açık değilse true
  readOnlyReason: EvaluationReadOnlyReason | null;
  questions: EvaluationQuestion[]; // position sırasıyla, seçenekler de position sırasıyla
  initialAnswers: FormAnswers;
};

/**
 * Same shape as ActionResult, plus one failure that the page can tell apart:
 * `notFound: true` (show notFound()). Missing, someone else's and removed
 * assignments and a draft period all give this same result, so the answer
 * never tells whose assignment an id belongs to.
 */
export type EvaluationFormNotFound = { ok: false; message: string; notFound: true };

export type EvaluationFormResult = ActionResult<EvaluationFormView> | EvaluationFormNotFound;

export const EVALUATION_FORM_MESSAGES = {
  notFound: "Değerlendirme bulunamadı.",
  unexpected: "Değerlendirme formu yüklenemedi. Lütfen tekrar dene.",
} as const;

export const UNKNOWN_RATEE_NAME = "Bilinmeyen katılımcı";
export const DEFAULT_PERIOD_TITLE = "Değerlendirme dönemi";

// Rows as the adapter reads them. Field names are the database column names.
export type FormAssignmentRow = Pick<
  Tables["assignments"]["Row"],
  "id" | "rater_id" | "ratee_id" | "rater_type" | "status" | "period_id" | "removed_at"
>;
export type FormPeriodRow = Pick<Tables["periods"]["Row"], "title" | "status" | "ends_at">;
export type FormQuestionRow = Pick<
  Tables["period_questions"]["Row"],
  "id" | "body" | "position" | "question_type" | "rater_types"
> & {
  /** competencies.name via competency_id (form tag only); absent when the reader does not join it. */
  competency_name?: string | null;
};
export type FormOptionRow = Pick<
  Tables["question_options"]["Row"],
  "id" | "period_question_id" | "label" | "position" | "score" | "next_question_id" | "ends_form"
>;
/** A row of deg360.get_my_responses (the rater's own saved answers). */
export type FormResponseRow = {
  period_question_id: string;
  option_id: string | null;
  text_answer: string | null;
  /** "Değerlendiremiyorum": option and text are null when this is true. */
  cannot_evaluate: boolean;
};

/** A row as deg360.get_my_responses returns it (generated types). */
export type MyResponseRow = Database["deg360"]["Functions"]["get_my_responses"]["Returns"][number];

/**
 * Maps a get_my_responses row to a FormResponseRow. The generated types show
 * option_id and text_answer as string, but a saved answer has only one of
 * them, so the other is null. cannot_evaluate defaults to false.
 */
export function toFormResponseRow(row: MyResponseRow): FormResponseRow {
  return {
    period_question_id: row.period_question_id,
    option_id: row.option_id ?? null,
    text_answer: row.text_answer ?? null,
    cannot_evaluate: row.cannot_evaluate ?? false,
  };
}

export type CurrentUserResult =
  | { status: "signed-out" }
  | { status: "no-role"; id: string }
  | { status: "ok"; user: { id: string; role: Role } };

/** Reads shared by loading, saving and sending. */
export type EvaluationReadDeps = {
  authorize: () => Promise<{ ok: true; userId: string } | { ok: false; message: string }>;
  fetchAssignment: (assignmentId: string) => Promise<FormAssignmentRow | null>;
  fetchPeriod: (periodId: string) => Promise<FormPeriodRow | null>;
  fetchQuestions: (periodId: string) => Promise<FormQuestionRow[]>;
  fetchOptions: (questionIds: string[]) => Promise<FormOptionRow[]>;
  /** deg360.get_my_responses: the signed-in rater's saved answers. */
  fetchResponses: (assignmentId: string) => Promise<FormResponseRow[]>;
};

export type LoadEvaluationFormDeps = EvaluationReadDeps & {
  /** Full name of the person being evaluated, or null if it cannot be read. */
  fetchRateeName: (rateeId: string) => Promise<string | null>;
  /** deg360.open_assignment: records the first opening and sets the task to draft. */
  openAssignment: (assignmentId: string) => Promise<void>;
};

const NOT_FOUND: EvaluationFormNotFound = {
  ok: false,
  message: EVALUATION_FORM_MESSAGES.notFound,
  notFound: true,
};

const assignmentIdSchema = z.uuid();

// ---------------------------------------------------------------------------
// Shared checks (loading, saving, sending)
// ---------------------------------------------------------------------------

/** The session check every entry point starts with: user id, or the message to show. */
export function readSignedInUser(
  current: CurrentUserResult,
): { ok: true; userId: string } | { ok: false; message: string } {
  if (current.status === "signed-out") return { ok: false, message: AUTH_MESSAGES.notSignedIn };
  if (current.status === "no-role") return { ok: false, message: AUTH_MESSAGES.noRole };
  return { ok: true, userId: current.user.id };
}

export type RaterAssignment = {
  /** Always one of the six relations: prototype relations have no form. */
  assignment: FormAssignmentRow & { rater_type: RaterType };
  period: FormPeriodRow;
};

/**
 * The assignment and its period, if the signed-in user may see them: the
 * assignment exists, is theirs, is not removed, and its period is not a draft.
 * Prototype relations (progress survey, lead, technical lead; local database
 * only) have no questions or form, so they count as not found too.
 * Otherwise null. Every "no" looks the same, so nothing leaks about whose
 * assignment an id is. A malformed id is not sent to the database.
 */
export async function findRaterAssignment(
  assignmentId: string,
  userId: string,
  deps: Pick<EvaluationReadDeps, "fetchAssignment" | "fetchPeriod">,
): Promise<RaterAssignment | null> {
  if (!assignmentIdSchema.safeParse(assignmentId).success) return null;

  const assignment = await deps.fetchAssignment(assignmentId);
  if (!assignment || assignment.rater_id !== userId || assignment.removed_at !== null) return null;
  if (!isRaterType(assignment.rater_type)) return null;

  const period = await deps.fetchPeriod(assignment.period_id);
  if (!period || period.status === "draft") return null;

  return { assignment: { ...assignment, rater_type: assignment.rater_type }, period };
}

/** Task status for the rater, straight from the database status. */
export function deriveTaskStatus(status: Enums["assignment_status"]): EvaluationTaskStatus {
  switch (status) {
    case "pending":
      return "assigned";
    case "draft":
      return "draft";
    case "completed":
      return "submitted";
    case "not_completed":
      return "notCompleted";
  }
}

/**
 * Why the form can only be read, in this order: already sent, closed without
 * being sent, or the period is not open (not active, or past its end time).
 * null means the rater can still answer.
 */
export function deriveReadOnlyReason(
  taskStatus: EvaluationTaskStatus,
  period: Pick<FormPeriodRow, "status" | "ends_at">,
  now: Date,
): EvaluationReadOnlyReason | null {
  if (taskStatus === "submitted") return "submitted";
  if (taskStatus === "notCompleted") return "notCompleted";
  if (period.status !== "active") return "periodClosed";
  const endsAt = Date.parse(period.ends_at);
  if (Number.isNaN(endsAt) || now.getTime() > endsAt) return "periodClosed";
  return null;
}

/** Only the questions asked in this relation (AC1). */
export function filterQuestionsForRater(
  questions: readonly FormQuestionRow[],
  raterType: Enums["rater_type"],
): FormQuestionRow[] {
  return questions.filter((question) => question.rater_types.includes(raterType));
}

/** Questions in `position` order, each with its options in `position` order. */
export function buildQuestions(
  questions: readonly FormQuestionRow[],
  options: readonly FormOptionRow[],
): EvaluationQuestion[] {
  const optionsByQuestion = new Map<string, FormOptionRow[]>();
  for (const option of options) {
    const list = optionsByQuestion.get(option.period_question_id) ?? [];
    list.push(option);
    optionsByQuestion.set(option.period_question_id, list);
  }

  return [...questions]
    .sort((a, b) => a.position - b.position)
    .map((question) => ({
      id: question.id,
      body: question.body,
      position: question.position,
      question_type: question.question_type,
      ...(question.competency_name !== undefined ? { competencyName: question.competency_name } : {}),
      options: (optionsByQuestion.get(question.id) ?? [])
        .sort((a, b) => a.position - b.position)
        .map(({ id, label, position, score, next_question_id, ends_form }) => ({
          id,
          label,
          position,
          score,
          next_question_id,
          ends_form,
        })),
    }));
}

/** The questions of the assignment's period that its relation answers, with options. */
export async function loadRaterQuestions(
  assignment: FormAssignmentRow,
  deps: Pick<EvaluationReadDeps, "fetchQuestions" | "fetchOptions">,
): Promise<EvaluationQuestion[]> {
  const questionRows = filterQuestionsForRater(
    await deps.fetchQuestions(assignment.period_id),
    assignment.rater_type,
  );
  const optionRows =
    questionRows.length > 0 ? await deps.fetchOptions(questionRows.map((row) => row.id)) : [];
  return buildQuestions(questionRows, optionRows);
}

/**
 * Turns saved responses into form answers. A row is used only if it fits its
 * question: an option of that question for a multiple choice or true/false
 * question, an option of that question with a 1–5 score for a scale question,
 * a text for an open ended question, and "Değerlendiremiyorum" for a scored
 * question. Other rows are skipped.
 */
export function buildInitialAnswers(
  questions: readonly EvaluationQuestion[],
  responses: readonly FormResponseRow[],
): FormAnswers {
  const questionsById = new Map(questions.map((question) => [question.id, question]));
  const answers: FormAnswers = {};

  for (const response of responses) {
    const question = questionsById.get(response.period_question_id);
    if (!question) continue;

    const answer = toFormAnswer(question, response);
    if (answer) answers[question.id] = answer;
  }

  return answers;
}

function toFormAnswer(
  question: EvaluationQuestion,
  response: FormResponseRow,
): FormAnswer | undefined {
  const type = question.question_type;

  // "Değerlendiremiyorum" comes first: it is only valid on a scored question.
  if (response.cannot_evaluate) {
    return isScoredQuestion(type) ? { kind: "cannotEvaluate" } : undefined;
  }
  if (response.option_id !== null) {
    const option = question.options.find((item) => item.id === response.option_id);
    if (!option) return undefined;
    if (type === "multiple_choice" || type === "true_false") {
      return { kind: "option", optionId: option.id };
    }
    // A scale score is saved as the option with that score (1–5).
    if (type === "scale") {
      const score = option.score;
      return score !== null && Number.isInteger(score) && score >= SCALE_MIN && score <= SCALE_MAX
        ? { kind: "score", value: score }
        : undefined;
    }
    return undefined;
  }
  if (response.text_answer !== null) {
    return type === "open_ended" ? { kind: "text", text: response.text_answer } : undefined;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Loading the form
// ---------------------------------------------------------------------------

/**
 * Loads the evaluation form of one assignment for the signed-in rater. If the
 * rater can still answer, the assignment is opened (open_assignment) and the
 * task becomes a draft.
 */
export async function loadEvaluationForm(
  assignmentId: string,
  deps: LoadEvaluationFormDeps,
  now: Date = new Date(),
): Promise<EvaluationFormResult> {
  try {
    const signedIn = await deps.authorize();
    if (!signedIn.ok) return signedIn;

    const found = await findRaterAssignment(assignmentId, signedIn.userId, deps);
    if (!found) return NOT_FOUND;
    const { assignment, period } = found;

    const [rateeName, questions, responses] = await Promise.all([
      deps.fetchRateeName(assignment.ratee_id),
      loadRaterQuestions(assignment, deps),
      deps.fetchResponses(assignment.id),
    ]);

    let taskStatus = deriveTaskStatus(assignment.status);
    const readOnlyReason = deriveReadOnlyReason(taskStatus, period, now);
    if (readOnlyReason === null) {
      await deps.openAssignment(assignment.id);
      taskStatus = "draft";
    }

    return {
      ok: true,
      data: {
        assignmentId: assignment.id,
        rateeName: rateeName?.trim() || UNKNOWN_RATEE_NAME,
        raterType: assignment.rater_type,
        periodTitle: period.title?.trim() || DEFAULT_PERIOD_TITLE,
        periodEndsAt: period.ends_at,
        taskStatus,
        readOnly: readOnlyReason !== null,
        readOnlyReason,
        questions,
        initialAnswers: buildInitialAnswers(questions, responses),
      },
    };
  } catch (error) {
    console.error("Failed to load evaluation form", error);
    return { ok: false, message: EVALUATION_FORM_MESSAGES.unexpected };
  }
}

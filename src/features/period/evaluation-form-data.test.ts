import { describe, expect, it, vi } from "vitest";

import { AUTH_MESSAGES } from "@/lib/auth/roles";

import {
  buildInitialAnswers,
  buildQuestions,
  deriveReadOnlyReason,
  deriveTaskStatus,
  EVALUATION_FORM_MESSAGES,
  loadRaterQuestions,
  loadEvaluationForm,
  toFormResponseRow,
  type FormAssignmentRow,
  type FormOptionRow,
  type FormPeriodRow,
  type FormQuestionRow,
  type FormResponseRow,
  type LoadEvaluationFormDeps,
  type MyResponseRow,
} from "./evaluation-form-data";
import type { EvaluationQuestion } from "./evaluation-form-types";

const assignmentId = "00000000-0000-4000-8000-000000000001";
const periodId = "00000000-0000-4000-8000-000000000002";
const userId = "00000000-0000-4000-8000-000000000003";
const rateeId = "00000000-0000-4000-8000-000000000004";
const now = new Date("2026-12-06T12:00:00.000Z");

const adapterRow: MyResponseRow = {
  period_question_id: "00000000-0000-4000-8000-000000000020",
  option_id: "00000000-0000-4000-8000-000000000021",
  text_answer: "Kaydedilmiş cevap",
  cannot_evaluate: false,
  duration_ms: 4321,
};

describe("toFormResponseRow", () => {
  it("copies response fields to the form row", () => {
    expect(toFormResponseRow(adapterRow)).toEqual({
      period_question_id: adapterRow.period_question_id,
      option_id: adapterRow.option_id,
      text_answer: adapterRow.text_answer,
      cannot_evaluate: false,
    });
  });

  it("defaults undefined option and text fields to null and cannot_evaluate to false", () => {
    const legacyRow = {
      ...adapterRow,
      option_id: undefined,
      text_answer: undefined,
      cannot_evaluate: undefined,
    } as unknown as MyResponseRow;

    expect(toFormResponseRow(legacyRow)).toEqual({
      period_question_id: adapterRow.period_question_id,
      option_id: null,
      text_answer: null,
      cannot_evaluate: false,
    });
  });

  it("preserves cannot_evaluate true", () => {
    expect(toFormResponseRow({ ...adapterRow, cannot_evaluate: true })).toEqual({
      period_question_id: adapterRow.period_question_id,
      option_id: adapterRow.option_id,
      text_answer: adapterRow.text_answer,
      cannot_evaluate: true,
    });
  });
});

const assignment: FormAssignmentRow = {
  id: assignmentId,
  rater_id: userId,
  ratee_id: rateeId,
  rater_type: "teammate",
  status: "pending",
  period_id: periodId,
  removed_at: null,
};

const period: FormPeriodRow = {
  title: "Sprint 12",
  status: "active",
  ends_at: "2026-12-20T15:00:00.000Z",
};

const questions: FormQuestionRow[] = [
  {
    id: "q-scale",
    body: "İletişimi açıktır.",
    position: 2,
    question_type: "scale",
    rater_types: ["teammate"],
  },
  {
    id: "q-choice",
    body: "Görevlerini zamanında tamamlar.",
    position: 1,
    question_type: "multiple_choice",
    rater_types: ["teammate"],
  },
  {
    id: "q-text",
    body: "Eklemek istediğin görüşler nelerdir?",
    position: 3,
    question_type: "open_ended",
    rater_types: ["teammate"],
  },
];

const options: FormOptionRow[] = [
  {
    id: "opt-late",
    period_question_id: "q-choice",
    label: "Bazen",
    position: 2,
    score: 3,
    next_question_id: null,
    ends_form: false,
  },
  {
    id: "opt-early",
    period_question_id: "q-choice",
    label: "Her zaman",
    position: 1,
    score: 5,
    next_question_id: null,
    ends_form: false,
  },
];

function makeDeps(overrides: Partial<LoadEvaluationFormDeps> = {}): LoadEvaluationFormDeps {
  return {
    authorize: async () => ({ ok: true, userId }),
    fetchAssignment: async () => assignment,
    fetchPeriod: async () => period,
    fetchRateeName: async () => "Ayşe Yılmaz",
    fetchQuestions: async () => questions,
    fetchOptions: async () => options,
    fetchResponses: async () => [],
    openAssignment: async () => {},
    ...overrides,
  };
}

describe("deriveTaskStatus", () => {
  it("maps each database status to the task status", () => {
    expect(deriveTaskStatus("completed")).toBe("submitted");
    expect(deriveTaskStatus("not_completed")).toBe("notCompleted");
  });

  it("maps draft to draft and pending to assigned", () => {
    expect(deriveTaskStatus("draft")).toBe("draft");
    expect(deriveTaskStatus("pending")).toBe("assigned");
  });

  it("maps completed and not_completed to their final statuses", () => {
    expect(deriveTaskStatus("completed")).toBe("submitted");
    expect(deriveTaskStatus("not_completed")).toBe("notCompleted");
  });
});

describe("deriveReadOnlyReason", () => {
  it("makes a submitted task read-only even when the period is active", () => {
    expect(deriveReadOnlyReason("submitted", period, now)).toBe("submitted");
  });

  it("uses the priority submitted, notCompleted, then periodClosed", () => {
    expect(deriveReadOnlyReason("submitted", { ...period, status: "closed" }, now)).toBe("submitted");
    expect(deriveReadOnlyReason("notCompleted", { ...period, status: "closed" }, now)).toBe("notCompleted");
    expect(deriveReadOnlyReason("assigned", { ...period, status: "closed" }, now)).toBe("periodClosed");
  });

  it.each(["draft", "closed"] as const)("closes a %s period", (status) => {
    expect(
      deriveReadOnlyReason("assigned", { ...period, status }, now),
    ).toBe("periodClosed");
  });

  it("makes an active period read-only after its deadline", () => {
    expect(
      deriveReadOnlyReason(
        "draft",
        { ...period, ends_at: "2026-12-06T11:59:59.999Z" },
        now,
      ),
    ).toBe("periodClosed");
  });

  it("keeps an active period editable through its exact deadline", () => {
    expect(
      deriveReadOnlyReason(
        "assigned",
        { ...period, ends_at: now.toISOString() },
        now,
      ),
    ).toBeNull();
  });
});

describe("buildQuestions", () => {
  it("sorts questions and each question's options by position", () => {
    const result = buildQuestions(questions, options);

    expect(result.map(({ id }) => id)).toEqual(["q-choice", "q-scale", "q-text"]);
    expect(result[0]?.options.map(({ id }) => id)).toEqual(["opt-early", "opt-late"]);
    expect(result[1]?.options).toEqual([]);
  });

  it("filters questions by relation and excludes an empty relation list", async () => {
    const relationQuestions: FormQuestionRow[] = [
      ...questions,
      { ...questions[0]!, id: "q-mentor-only", rater_types: ["mentor"] },
      { ...questions[0]!, id: "q-no-raters", rater_types: [] },
    ];
    const fetchOptions = vi.fn(async () => options);
    const result = await loadRaterQuestions(assignment, makeDeps({
      fetchQuestions: async () => relationQuestions,
      fetchOptions,
    }));

    expect(result.map(({ id }) => id)).toEqual(["q-choice", "q-scale", "q-text"]);
    expect(fetchOptions).toHaveBeenCalledWith(["q-scale", "q-choice", "q-text"]);
  });

  it("does not fetch options when no question matches the relation", async () => {
    const fetchOptions = vi.fn(async () => options);
    const result = await loadRaterQuestions(assignment, makeDeps({
      fetchQuestions: async () => [
        { ...questions[0]!, rater_types: [] },
        { ...questions[1]!, rater_types: ["mentor"] },
      ],
      fetchOptions,
    }));

    expect(result).toEqual([]);
    expect(fetchOptions).not.toHaveBeenCalled();
  });
});

describe("buildInitialAnswers", () => {
  const questionSet: EvaluationQuestion[] = [
    {
      id: "q-choice",
      body: "Seçim",
      position: 1,
      question_type: "multiple_choice",
      options: [{ id: "opt-1", label: "Evet", position: 1, score: 5, next_question_id: null, ends_form: false }],
    },
    {
      id: "q-text",
      body: "Metin",
      position: 2,
      question_type: "open_ended",
      options: [],
    },
    {
      id: "q-scale",
      body: "Ölçek",
      position: 3,
      question_type: "scale",
      options: [
        { id: "scale-4", label: "4", position: 4, score: 4, next_question_id: null, ends_form: false },
        { id: "scale-null", label: "Bilinmiyor", position: 5, score: null, next_question_id: null, ends_form: false },
        { id: "scale-zero", label: "0", position: 6, score: 0, next_question_id: null, ends_form: false },
        { id: "scale-high", label: "6", position: 7, score: 6, next_question_id: null, ends_form: false },
        { id: "scale-fractional", label: "2.5", position: 8, score: 2.5, next_question_id: null, ends_form: false },
      ],
    },
    {
      id: "q-true-false",
      body: "Doğru mu?",
      position: 4,
      question_type: "true_false",
      options: [{ id: "tf-yes", label: "Evet", position: 1, score: 5, next_question_id: null, ends_form: false }],
    },
  ];

  it("maps choice, text, and a scale option response to form answers", () => {
    const responses: FormResponseRow[] = [
      { period_question_id: "q-choice", option_id: "opt-1", text_answer: null, cannot_evaluate: false },
      { period_question_id: "q-text", option_id: null, text_answer: "İyi çalışır.", cannot_evaluate: false },
      { period_question_id: "q-scale", option_id: "scale-4", text_answer: null, cannot_evaluate: false },
    ];

    expect(buildInitialAnswers(questionSet, responses)).toEqual({
      "q-choice": { kind: "option", optionId: "opt-1" },
      "q-text": { kind: "text", text: "İyi çalışır." },
      "q-scale": { kind: "score", value: 4 },
    });
  });

  it("ignores unknown questions and mismatched answer kinds", () => {
    const responses: FormResponseRow[] = [
      { period_question_id: "missing", option_id: "opt-1", text_answer: null, cannot_evaluate: false },
      { period_question_id: "q-choice", option_id: "other-option", text_answer: null, cannot_evaluate: false },
      { period_question_id: "q-text", option_id: "opt-1", text_answer: null, cannot_evaluate: false },
      { period_question_id: "q-scale", option_id: null, text_answer: "Metin", cannot_evaluate: false },
      { period_question_id: "q-scale", option_id: "opt-1", text_answer: null, cannot_evaluate: false },
    ];

    expect(buildInitialAnswers(questionSet, responses)).toEqual({});
  });

  it.each([
    { questionId: "q-scale", optionId: "scale-4" },
    { questionId: "q-choice", optionId: "opt-1" },
    { questionId: "q-true-false", optionId: "tf-yes" },
  ])("restores cannotEvaluate before an existing option for $questionId", ({ questionId, optionId }) => {
    expect(
      buildInitialAnswers(questionSet, [
        {
          period_question_id: questionId,
          option_id: optionId,
          text_answer: null,
          cannot_evaluate: true,
        },
      ]),
    ).toEqual({ [questionId]: { kind: "cannotEvaluate" } });
  });

  it("does not restore cannotEvaluate for an open-ended question", () => {
    expect(
      buildInitialAnswers(questionSet, [
        {
          period_question_id: "q-text",
          option_id: null,
          text_answer: "Bu metin işaret nedeniyle kullanılmamalı.",
          cannot_evaluate: true,
        },
      ]),
    ).toEqual({});
  });

  it.each([
    "scale-null",
    "scale-zero",
    "scale-high",
    "scale-fractional",
  ])("ignores a scale option with invalid score: %s", (optionId) => {
    expect(
      buildInitialAnswers(questionSet, [
        { period_question_id: "q-scale", option_id: optionId, text_answer: null, cannot_evaluate: false },
      ]),
    ).toEqual({});
  });
});

describe("loadEvaluationForm", () => {
  it("returns the shared signed-out message without fetching the assignment", async () => {
    const fetchAssignment = vi.fn(async () => assignment);
    const result = await loadEvaluationForm(
      assignmentId,
      makeDeps({ authorize: async () => ({ ok: false, message: AUTH_MESSAGES.notSignedIn }), fetchAssignment }),
      now,
    );

    expect(result).toEqual({ ok: false, message: AUTH_MESSAGES.notSignedIn });
    expect(fetchAssignment).not.toHaveBeenCalled();
  });

  it("returns the shared no-role message without fetching the assignment", async () => {
    const fetchAssignment = vi.fn(async () => assignment);
    const result = await loadEvaluationForm(
      assignmentId,
      makeDeps({ authorize: async () => ({ ok: false, message: AUTH_MESSAGES.noRole }), fetchAssignment }),
      now,
    );

    expect(result).toEqual({ ok: false, message: AUTH_MESSAGES.noRole });
    expect(fetchAssignment).not.toHaveBeenCalled();
  });

  it("does not query assignments for a malformed id", async () => {
    const fetchAssignment = vi.fn(async () => assignment);
    const result = await loadEvaluationForm("not-a-uuid", makeDeps({ fetchAssignment }), now);

    expect(result).toEqual({
      ok: false,
      message: EVALUATION_FORM_MESSAGES.notFound,
      notFound: true,
    });
    expect(fetchAssignment).not.toHaveBeenCalled();
  });

  it("uses the same not-found result for a missing, someone else's, and draft-period assignment", async () => {
    const missing = await loadEvaluationForm(
      assignmentId,
      makeDeps({ fetchAssignment: async () => null }),
      now,
    );
    const someoneElses = await loadEvaluationForm(
      assignmentId,
      makeDeps({ fetchAssignment: async () => ({ ...assignment, rater_id: "another-user" }) }),
      now,
    );
    const draftPeriod = await loadEvaluationForm(
      assignmentId,
      makeDeps({ fetchPeriod: async () => ({ ...period, status: "draft" }) }),
      now,
    );
    const removedAssignment = await loadEvaluationForm(
      assignmentId,
      makeDeps({
        fetchAssignment: async () => ({ ...assignment, removed_at: "2026-12-01T00:00:00.000Z" }),
      }),
      now,
    );

    expect(missing).toEqual({
      ok: false,
      message: EVALUATION_FORM_MESSAGES.notFound,
      notFound: true,
    });
    expect(someoneElses).toEqual(missing);
    expect(draftPeriod).toEqual(missing);
    expect(removedAssignment).toEqual(missing);
  });

  it("treats a prototype relation (no form) as not found and does not open it", async () => {
    for (const raterType of ["progress_survey", "lead", "member_to_technical_lead"] as const) {
      const openAssignment = vi.fn(async () => {});
      const result = await loadEvaluationForm(
        assignmentId,
        makeDeps({
          fetchAssignment: async () => ({ ...assignment, rater_type: raterType }),
          openAssignment,
        }),
        now,
      );
      expect(result).toEqual({
        ok: false,
        message: EVALUATION_FORM_MESSAGES.notFound,
        notFound: true,
      });
      expect(openAssignment).not.toHaveBeenCalled();
    }
  });

  it("returns sorted form data, initial answers, and editable state for an open task", async () => {
    const fetchOptions = vi.fn(async () => options);
    const fetchResponses = vi.fn(async () => [
      { period_question_id: "q-choice", option_id: "opt-early", text_answer: null, cannot_evaluate: false },
    ] satisfies FormResponseRow[]);
    const result = await loadEvaluationForm(
      assignmentId,
      makeDeps({ fetchOptions, fetchResponses }),
      now,
    );

    expect(fetchOptions).toHaveBeenCalledWith(["q-scale", "q-choice", "q-text"]);
    expect(fetchResponses).toHaveBeenCalledWith(assignmentId);
    expect(result).toMatchObject({
      ok: true,
      data: {
        assignmentId,
        rateeName: "Ayşe Yılmaz",
        periodTitle: "Sprint 12",
        periodEndsAt: period.ends_at,
        taskStatus: "draft",
        readOnly: false,
        readOnlyReason: null,
        questions: [
          { id: "q-choice", options: [{ id: "opt-early" }, { id: "opt-late" }] },
          { id: "q-scale", options: [] },
          { id: "q-text", options: [] },
        ],
        initialAnswers: { "q-choice": { kind: "option", optionId: "opt-early" } },
      },
    });
  });

  it.each([
    { status: "completed" as const, periodStatus: "active" as const, expected: "submitted" },
    { status: "not_completed" as const, periodStatus: "active" as const, expected: "notCompleted" },
    { status: "pending" as const, periodStatus: "closed" as const, expected: "periodClosed" },
    { status: "pending" as const, periodStatus: "active" as const, expected: null },
  ])("sets read-only reason for $status / $periodStatus", async ({ status, periodStatus, expected }) => {
    const openAssignment = vi.fn(async () => {});
    const result = await loadEvaluationForm(
      assignmentId,
      makeDeps({
        fetchAssignment: async () => ({ ...assignment, status }),
        fetchPeriod: async () => ({ ...period, status: periodStatus }),
        openAssignment,
      }),
      now,
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.readOnlyReason).toBe(expected);
      expect(result.data.readOnly).toBe(expected !== null);
      // An editable form is opened (open_assignment), so its task becomes a draft.
      const openedStatus = expected === null ? "draft" : "assigned";
      const expectedTaskStatus =
        status === "completed" ? "submitted" : status === "not_completed" ? "notCompleted" : openedStatus;
      expect(result.data.taskStatus).toBe(expectedTaskStatus);
    }
    expect(openAssignment).toHaveBeenCalledTimes(expected === null ? 1 : 0);
  });

  it("opens a draft task and keeps it draft", async () => {
    const openAssignment = vi.fn(async () => {});
    const result = await loadEvaluationForm(
      assignmentId,
      makeDeps({ fetchAssignment: async () => ({ ...assignment, status: "draft" }), openAssignment }),
      now,
    );

    expect(result).toMatchObject({ ok: true, data: { taskStatus: "draft", readOnly: false } });
    expect(openAssignment).toHaveBeenCalledWith(assignmentId);
  });

  it("does not open an assignment after its period deadline", async () => {
    const openAssignment = vi.fn(async () => {});
    const result = await loadEvaluationForm(
      assignmentId,
      makeDeps({
        fetchPeriod: async () => ({ ...period, ends_at: "2026-12-06T11:59:59.999Z" }),
        openAssignment,
      }),
      now,
    );

    expect(result).toMatchObject({ ok: true, data: { readOnly: true, readOnlyReason: "periodClosed" } });
    expect(openAssignment).not.toHaveBeenCalled();
  });

  it("returns unexpected without exposing an open_assignment error", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await loadEvaluationForm(
      assignmentId,
      makeDeps({ openAssignment: async () => { throw new Error("private RPC details"); } }),
      now,
    );

    expect(result).toEqual({ ok: false, message: EVALUATION_FORM_MESSAGES.unexpected });
    expect(JSON.stringify(result)).not.toContain("private RPC details");
    consoleSpy.mockRestore();
  });

  it("uses safe fallback names and returns a generic error without technical details", async () => {
    const fallbackResult = await loadEvaluationForm(
      assignmentId,
      makeDeps({ fetchRateeName: async () => "  ", fetchPeriod: async () => ({ ...period, title: "  " }) }),
      now,
    );
    expect(fallbackResult).toMatchObject({
      ok: true,
      data: { rateeName: "Bilinmeyen katılımcı", periodTitle: "Değerlendirme dönemi" },
    });

    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const failedResult = await loadEvaluationForm(
      assignmentId,
      makeDeps({ fetchQuestions: async () => { throw new Error("secret database details"); } }),
      now,
    );

    expect(failedResult).toEqual({
      ok: false,
      message: EVALUATION_FORM_MESSAGES.unexpected,
    });
    expect(JSON.stringify(failedResult)).not.toContain("secret database details");
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});

describe("buildQuestions competency tag", () => {
  it("passes the competency name through only when the reader joined it", () => {
    const withName = buildQuestions([{ ...questions[0]!, competency_name: "İletişim" }], []);
    expect(withName[0]?.competencyName).toBe("İletişim");

    const withNull = buildQuestions([{ ...questions[0]!, competency_name: null }], []);
    expect(withNull[0]?.competencyName).toBeNull();

    const without = buildQuestions([questions[0]!], []);
    expect(without[0]).not.toHaveProperty("competencyName");
  });
});

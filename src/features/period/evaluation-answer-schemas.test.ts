import { describe, expect, it } from "vitest";

import {
  buildAnswersSchema,
  OPTION_MESSAGE,
  REQUIRED_MESSAGE,
  SCALE_MESSAGE,
  TEXT_MAX_LENGTH,
  TEXT_MAX_MESSAGE,
} from "./evaluation-answer-schemas";
import type { EvaluationQuestion } from "./evaluation-form-types";

const scaleQuestion: EvaluationQuestion = {
  id: "q-scale",
  position: 1,
  question_type: "scale",
  body: "İletişimi açıktır.",
  options: [],
};

const multipleChoiceQuestion: EvaluationQuestion = {
  id: "q-mc",
  position: 2,
  question_type: "multiple_choice",
  body: "Görevlerini zamanında tamamlar.",
  options: [
    { id: "opt-1", label: "Her zaman", position: 1, score: 5, next_question_id: null, ends_form: false },
    { id: "opt-2", label: "Bazen", position: 2, score: 3, next_question_id: null, ends_form: false },
  ],
};

const trueFalseQuestion: EvaluationQuestion = {
  id: "q-tf",
  position: 3,
  question_type: "true_false",
  body: "Toplantılara hazırlıklı katılır.",
  options: [
    { id: "opt-true", label: "Doğru", position: 1, score: 5, next_question_id: null, ends_form: false },
    { id: "opt-false", label: "Yanlış", position: 2, score: 1, next_question_id: null, ends_form: false },
  ],
};

const openEndedQuestion: EvaluationQuestion = {
  id: "q-open",
  position: 4,
  question_type: "open_ended",
  body: "Eklemek istediğin görüşler nelerdir?",
  options: [],
};

const allQuestions: EvaluationQuestion[] = [
  scaleQuestion,
  multipleChoiceQuestion,
  trueFalseQuestion,
  openEndedQuestion,
];

describe("buildAnswersSchema", () => {
  it("fails with Turkish required message when scored questions are empty", () => {
    const schema = buildAnswersSchema([
      scaleQuestion,
      multipleChoiceQuestion,
      trueFalseQuestion,
    ]);

    const result = schema.safeParse({});

    expect(result.success).toBe(false);
    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors;
      expect(fieldErrors[scaleQuestion.id]).toEqual([REQUIRED_MESSAGE]);
      expect(fieldErrors[multipleChoiceQuestion.id]).toEqual([REQUIRED_MESSAGE]);
      expect(fieldErrors[trueFalseQuestion.id]).toEqual([REQUIRED_MESSAGE]);
    }
  });

  it.each([1, 3, 5])("accepts valid integer scale score: %s", (value) => {
    const schema = buildAnswersSchema([scaleQuestion]);

    const result = schema.safeParse({
      [scaleQuestion.id]: { kind: "score", value },
    });

    expect(result.success).toBe(true);
  });

  it.each([0, 6, 2.5])(
    "fails with Turkish message for invalid scale score: %s",
    (value) => {
      const schema = buildAnswersSchema([scaleQuestion]);

      const result = schema.safeParse({
        [scaleQuestion.id]: { kind: "score", value },
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const fieldErrors = result.error.flatten().fieldErrors;
        expect(fieldErrors[scaleQuestion.id]).toEqual([SCALE_MESSAGE]);
      }
    },
  );

  it("accepts cannotEvaluate for all scored question types", () => {
    const schema = buildAnswersSchema([
      scaleQuestion,
      multipleChoiceQuestion,
      trueFalseQuestion,
    ]);

    const result = schema.safeParse({
      [scaleQuestion.id]: { kind: "cannotEvaluate" },
      [multipleChoiceQuestion.id]: { kind: "cannotEvaluate" },
      [trueFalseQuestion.id]: { kind: "cannotEvaluate" },
    });

    expect(result.success).toBe(true);
  });

  it("fails when multiple_choice selects an option not belonging to the question", () => {
    const schema = buildAnswersSchema([multipleChoiceQuestion]);

    const result = schema.safeParse({
      [multipleChoiceQuestion.id]: { kind: "option", optionId: "opt-unknown" },
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors;
      expect(fieldErrors[multipleChoiceQuestion.id]).toEqual([OPTION_MESSAGE]);
    }
  });

  it("fails when true_false selects an option from another question", () => {
    const schema = buildAnswersSchema([trueFalseQuestion]);

    const result = schema.safeParse({
      [trueFalseQuestion.id]: { kind: "option", optionId: "opt-1" },
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors;
      expect(fieldErrors[trueFalseQuestion.id]).toEqual([OPTION_MESSAGE]);
    }
  });

  it("passes when open_ended question is omitted or empty", () => {
    const schema = buildAnswersSchema([openEndedQuestion]);

    expect(schema.safeParse({}).success).toBe(true);
    expect(
      schema.safeParse({
        [openEndedQuestion.id]: { kind: "text", text: "" },
      }).success,
    ).toBe(true);
    expect(
      schema.safeParse({
        [openEndedQuestion.id]: { kind: "text", text: "   " },
      }).success,
    ).toBe(true);
  });

  it("fails when open_ended text exceeds maximum length", () => {
    const schema = buildAnswersSchema([openEndedQuestion]);

    const result = schema.safeParse({
      [openEndedQuestion.id]: {
        kind: "text",
        text: "a".repeat(TEXT_MAX_LENGTH + 1),
      },
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors;
      expect(fieldErrors[openEndedQuestion.id]).toEqual([TEXT_MAX_MESSAGE]);
    }
  });

  it("sets the open_ended maximum length to exactly 600 characters", () => {
    expect(TEXT_MAX_LENGTH).toBe(600);
  });

  it("accepts exactly 600 open_ended characters", () => {
    const text = "a".repeat(600);
    const result = buildAnswersSchema([openEndedQuestion]).safeParse({
      [openEndedQuestion.id]: { kind: "text", text },
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data[openEndedQuestion.id]).toEqual({ kind: "text", text });
    }
  });

  it("rejects 601 open_ended characters with the shared maximum message", () => {
    const result = buildAnswersSchema([openEndedQuestion]).safeParse({
      [openEndedQuestion.id]: { kind: "text", text: "a".repeat(601) },
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.flatten().fieldErrors[openEndedQuestion.id]).toEqual([
        TEXT_MAX_MESSAGE,
      ]);
    }
  });

  it("trims whitespace before checking the 600-character limit", () => {
    const text = `  ${"a".repeat(600)}  `;
    const result = buildAnswersSchema([openEndedQuestion]).safeParse({
      [openEndedQuestion.id]: { kind: "text", text },
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data[openEndedQuestion.id]).toEqual({
        kind: "text",
        text: "a".repeat(600),
      });
    }
  });

  it("accepts 600 emoji as 600 code points", () => {
    const text = "😀".repeat(600);
    const result = buildAnswersSchema([openEndedQuestion]).safeParse({
      [openEndedQuestion.id]: { kind: "text", text },
    });

    expect(result.success).toBe(true);
  });

  it("rejects 601 emoji as more than 600 code points", () => {
    const result = buildAnswersSchema([openEndedQuestion]).safeParse({
      [openEndedQuestion.id]: { kind: "text", text: "😀".repeat(601) },
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.flatten().fieldErrors[openEndedQuestion.id]).toEqual([
        TEXT_MAX_MESSAGE,
      ]);
    }
  });

  it("passes and trims open_ended text when all questions are validly answered", () => {
    const schema = buildAnswersSchema(allQuestions);

    const result = schema.safeParse({
      [scaleQuestion.id]: { kind: "score", value: 4 },
      [multipleChoiceQuestion.id]: { kind: "option", optionId: "opt-2" },
      [trueFalseQuestion.id]: { kind: "option", optionId: "opt-true" },
      [openEndedQuestion.id]: { kind: "text", text: "  Güçlü iletişim.  " },
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        [scaleQuestion.id]: { kind: "score", value: 4 },
        [multipleChoiceQuestion.id]: { kind: "option", optionId: "opt-2" },
        [trueFalseQuestion.id]: { kind: "option", optionId: "opt-true" },
        [openEndedQuestion.id]: { kind: "text", text: "Güçlü iletişim." },
      });
    }
  });
});

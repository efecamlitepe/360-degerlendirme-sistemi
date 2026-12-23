import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  CANNOT_EVALUATE_LABEL,
  editQuestionFormSchema,
  optionsFormSchema,
  questionFormSchema,
  type QuestionFormInput,
} from "./schemas";

const COMPETENCY_ID = "5eed3000-0000-4000-8000-000000000001";

function valid(overrides: Partial<QuestionFormInput> = {}): QuestionFormInput {
  return {
    body: "Ekip içinde fikirlerini açıkça paylaşır.",
    questionType: "scale",
    competencyId: COMPETENCY_ID,
    relations: ["self", "teammate"],
    options: [],
    ...overrides,
  };
}

function errorsOf(input: unknown) {
  const result = questionFormSchema.safeParse(input);
  if (result.success) return {};
  return z.flattenError(result.error).fieldErrors as Record<string, string[] | undefined>;
}

function issuePaths(schema: z.ZodType, input: unknown): string[] {
  const result = schema.safeParse(input);
  if (result.success) return [];
  return result.error.issues.map((issue) => issue.path.join("."));
}

describe("questionFormSchema", () => {
  it("accepts a valid scale question", () => {
    const result = questionFormSchema.parse(valid());
    expect(result).toEqual({
      body: "Ekip içinde fikirlerini açıkça paylaşır.",
      questionType: "scale",
      competencyId: COMPETENCY_ID,
      relations: ["self", "teammate"],
      options: [],
    });
  });

  // AC1: text
  it.each(["", "   ", "\n\t "])("rejects an empty or blank body (%j)", (body) => {
    expect(errorsOf(valid({ body })).body).toEqual(["Soru metni zorunludur."]);
  });

  it("collapses spaces in the body", () => {
    expect(questionFormSchema.parse(valid({ body: "  Açık   iletişim  kurar " })).body).toBe(
      "Açık iletişim kurar",
    );
  });

  // AC1: type
  it.each(["", "true_false", "unknown"])("rejects question type %j", (questionType) => {
    expect(errorsOf(valid({ questionType: questionType as never })).questionType).toEqual([
      "Soru türü seçilmelidir.",
    ]);
  });

  it.each(["scale", "multiple_choice", "open_ended"] as const)("accepts type %s", (questionType) => {
    const options = questionType === "multiple_choice" ? [{ label: "A" }, { label: "B" }] : [];
    expect(questionFormSchema.safeParse(valid({ questionType, options })).success).toBe(true);
  });

  // AC1: competency
  it("requires a competency", () => {
    expect(errorsOf(valid({ competencyId: "" })).competencyId).toEqual(["Yetkinlik seçilmelidir."]);
  });

  it("rejects a competency id that is not a uuid", () => {
    expect(errorsOf(valid({ competencyId: "abc" })).competencyId).toEqual([
      "Geçerli bir yetkinlik seç.",
    ]);
  });

  // AC2
  it("requires at least one relation", () => {
    expect(errorsOf(valid({ relations: [] })).relations).toEqual(["En az bir ilişki seçilmelidir."]);
  });

  it("accepts all six relations and drops duplicates", () => {
    const relations = [
      "self",
      "teammate",
      "mentor",
      "member_to_mentor",
      "program_team",
      "member_to_program_team",
      "self",
    ] as const;
    expect(questionFormSchema.parse(valid({ relations: [...relations] })).relations).toHaveLength(6);
  });

  it("rejects an unknown relation", () => {
    expect(issuePaths(questionFormSchema, valid({ relations: ["peer" as never] }))).toEqual([
      "relations.0",
    ]);
  });

  // AC4
  it("keeps cleaned options for multiple choice", () => {
    const result = questionFormSchema.parse(
      valid({
        questionType: "multiple_choice",
        options: [{ label: " Her  zaman " }, { label: "Bazen" }],
      }),
    );
    expect(result.options).toEqual(["Her zaman", "Bazen"]);
  });

  it("does not take a comment setting (no comment box in the revised AC)", () => {
    const result = questionFormSchema.parse({ ...valid(), allowComment: true });
    expect(result).not.toHaveProperty("allowComment");
  });

  it("drops options for other types", () => {
    const result = questionFormSchema.parse(valid({ options: [{ label: "A" }, { label: "B" }] }));
    expect(result.options).toEqual([]);
  });

  it("needs two options for multiple choice", () => {
    const input = valid({ questionType: "multiple_choice", options: [{ label: "Tek" }] });
    expect(issuePaths(questionFormSchema, input)).toEqual(["options"]);
  });
});

describe("optionsFormSchema (AC4)", () => {
  it("accepts two different options and keeps saved ids", () => {
    const id = "5eed3000-0000-4000-8000-0000000000c1";
    expect(
      optionsFormSchema.parse({ options: [{ optionId: id, label: " Evet " }, { label: "Hayır" }] }),
    ).toEqual({
      options: [
        { optionId: id, label: "Evet" },
        { optionId: undefined, label: "Hayır" },
      ],
    });
  });

  it("rejects an option id that is not a uuid", () => {
    expect(
      issuePaths(optionsFormSchema, { options: [{ optionId: "x", label: "Evet" }, { label: "Hayır" }] }),
    ).toEqual(["options.0.optionId"]);
  });

  it("marks an empty option and counts it out", () => {
    expect(issuePaths(optionsFormSchema, { options: [{ label: "Evet" }, { label: "  " }] })).toEqual([
      "options.1.label",
      "options",
    ]);
  });

  it("treats options that differ only in case or spaces as the same", () => {
    expect(
      issuePaths(optionsFormSchema, { options: [{ label: "Her zaman" }, { label: "HER  ZAMAN" }] }),
    ).toEqual(["options.1.label", "options"]);
  });

  it("rejects the system option typed by hand", () => {
    const options = [{ label: "Evet" }, { label: "Hayır" }, { label: CANNOT_EVALUATE_LABEL.toLocaleUpperCase("tr-TR") }];
    expect(issuePaths(optionsFormSchema, { options })).toEqual(["options.2.label"]);
  });

  it("rejects an empty list", () => {
    expect(issuePaths(optionsFormSchema, { options: [] })).toEqual(["options"]);
  });
});

describe("editQuestionFormSchema (US 1.2.7 AC1)", () => {
  const OPTION_A = "5eed3000-0000-4000-8000-0000000000c1";

  it("applies the add rules", () => {
    expect(
      issuePaths(editQuestionFormSchema, valid({ body: "  ", relations: [], competencyId: "" })),
    ).toEqual(expect.arrayContaining(["body", "relations", "competencyId"]));
    expect(
      issuePaths(
        editQuestionFormSchema,
        valid({ questionType: "multiple_choice", options: [{ label: CANNOT_EVALUATE_LABEL }] }),
      ),
    ).toEqual(expect.arrayContaining(["options", "options.0.label"]));
  });

  it("keeps the id of saved options and cleans labels", () => {
    const parsed = editQuestionFormSchema.parse(
      valid({
        questionType: "multiple_choice",
        options: [{ optionId: OPTION_A, label: "  Evet  " }, { label: "Hayır" }],
      }),
    );
    expect(parsed.options).toEqual([
      { optionId: OPTION_A, label: "Evet" },
      { optionId: undefined, label: "Hayır" },
    ]);
  });

  it("rejects the same saved option twice", () => {
    expect(
      issuePaths(
        editQuestionFormSchema,
        valid({
          questionType: "multiple_choice",
          options: [
            { optionId: OPTION_A, label: "Evet" },
            { optionId: OPTION_A, label: "Hayır" },
          ],
        }),
      ),
    ).toEqual(["options"]);
  });

  it("drops options for other question types", () => {
    const parsed = editQuestionFormSchema.parse(
      valid({ questionType: "open_ended", options: [{ optionId: OPTION_A, label: "Evet" }] }),
    );
    expect(parsed.options).toEqual([]);
  });
});

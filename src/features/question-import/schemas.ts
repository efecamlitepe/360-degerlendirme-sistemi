// US 1.2.6 – Bulk question upload: template columns and row rules.
// User-facing messages are Turkish (ADR-0007); code names are English (ADR-0011).
import { z } from "zod";

import { type CompetencyRef, competencyName } from "@/lib/import/rules";
import type { ImportLimits } from "@/lib/import/types";
import type { ImportColumns } from "@/lib/import/validate-rows";
import { RATER_TYPE_LABELS, RATER_TYPES, type RaterType } from "@/lib/rater-types";

/** Limits set by the Tech Lead for every import. */
export const QUESTION_IMPORT_LIMITS: ImportLimits = {
  maxFileSizeBytes: 5 * 1024 * 1024,
  maxRows: 5000,
};

export const QUESTION_IMPORT_COLUMNS = {
  body: { header: "Soru metni", required: true },
  questionType: { header: "Soru türü", required: true },
  competency: { header: "Yetkinlik", required: true },
  raterTypes: { header: "İlişkiler", required: true },
  options: { header: "Seçenekler", required: false },
} satisfies ImportColumns<string>;

/** Template label → database value (deg360.question_type). */
export const QUESTION_TYPES = {
  Ölçek: "scale",
  "Çoktan seçmeli": "multiple_choice",
  "Açık uçlu": "open_ended",
} as const;

export type ImportQuestionType = (typeof QUESTION_TYPES)[keyof typeof QUESTION_TYPES];

/**
 * The six relations come from the shared list (src/lib/rater-types.ts):
 * label in the file → deg360.rater_type. "->" may be typed instead of "→".
 */
export const RATER_TYPE_BY_LABEL: Record<string, RaterType> = Object.fromEntries(
  RATER_TYPES.map((type) => [RATER_TYPE_LABELS[type], type]),
);

export type { RaterType };

export type ImportOption = { label: string; score: number };

export type QuestionRow = {
  body: string;
  questionType: ImportQuestionType;
  competencyId: string;
  raterTypes: RaterType[];
  options: ImportOption[];
};

export type { CompetencyRef };

const CANNOT_EVALUATE = "değerlendiremiyorum";
const MIN_OPTIONS = 2;

/** Lower case, no spaces, "→" and "->" are the same. */
function normalize(value: string): string {
  return value.toLocaleLowerCase("tr-TR").replace(/→/g, "->").replace(/\s+/g, "");
}

function lookup<T extends string>(table: Record<string, T>): Map<string, T> {
  return new Map(Object.entries(table).map(([label, value]) => [normalize(label), value]));
}

const questionTypeByLabel = lookup<ImportQuestionType>(QUESTION_TYPES);
/** Older files used the AC wording "Program yürütücüsü"; still accepted, not listed in messages (Efe rev28). */
const LEGACY_RATER_TYPE_LABELS: Record<string, RaterType> = {
  "Program yürütücüsü → Üye": "program_team",
  "Üye → Program yürütücüsü": "member_to_program_team",
};
const relationByLabel = lookup<RaterType>({ ...RATER_TYPE_BY_LABEL, ...LEGACY_RATER_TYPE_LABELS });

const listOf = (labels: Record<string, string>) =>
  Object.keys(labels)
    .map((label) => `"${label}"`)
    .join(", ");

/** Splits "a; b ;c" into ["a", "b", "c"], dropping empty parts. */
function splitList(value: string): string[] {
  return value
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part !== "");
}

/**
 * Builds the row schema. Competencies come from the database
 * (deg360.competencies), so the schema is created per import.
 */
export function createQuestionRowSchema(competencies: CompetencyRef[]) {
  return z
    .object({
      body: z
        .string({ error: "Soru metni zorunludur." })
        .transform((value) => value.replace(/\s+/g, " ").trim()),

      questionType: z
        .string({ error: "Soru türü zorunludur." })
        .transform((value, ctx) => {
          const type = questionTypeByLabel.get(normalize(value));
          if (type) return type;
          ctx.addIssue({
            code: "custom",
            message: `Soru türü şunlardan biri olmalıdır: ${listOf(QUESTION_TYPES)}.`,
          });
          return z.NEVER;
        }),

      // Shared rule (src/lib/import/rules.ts): an unknown name is an "unmatched" problem.
      competency: competencyName(competencies),

      raterTypes: z
        .string({ error: "En az bir ilişki seçilmelidir." })
        .transform((value, ctx) => {
          const raterTypes = new Set<RaterType>();
          const unknown: string[] = [];
          for (const part of splitList(value)) {
            const relation = relationByLabel.get(normalize(part));
            if (relation) raterTypes.add(relation);
            else unknown.push(part);
          }
          if (unknown.length > 0) {
            ctx.addIssue({
              code: "custom",
              message: `Tanınmayan ilişki: ${unknown.map((part) => `"${part}"`).join(", ")}. Geçerli ilişkiler: ${listOf(RATER_TYPE_BY_LABEL)} ("→" yerine "->" yazılabilir).`,
            });
            return z.NEVER;
          }
          if (raterTypes.size === 0) {
            ctx.addIssue({ code: "custom", message: "En az bir ilişki seçilmelidir." });
            return z.NEVER;
          }
          return [...raterTypes];
        }),

      options: z
        .string()
        .optional()
        .transform((value, ctx) => {
          if (value === undefined) return [];
          const result = parseOptions(value);
          if (typeof result === "string") {
            ctx.addIssue({ code: "custom", message: result });
            return z.NEVER;
          }
          return result;
        }),
    })
    .superRefine((row, ctx) => {
      const hasOptions = row.options.length > 0;
      if (row.questionType === "multiple_choice" && row.options.length < MIN_OPTIONS) {
        ctx.addIssue({
          code: "custom",
          path: ["options"],
          message: `Çoktan seçmeli soruda en az ${MIN_OPTIONS} seçenek olmalıdır.`,
        });
      }
      if (row.questionType === "scale" && hasOptions) {
        ctx.addIssue({
          code: "custom",
          path: ["options"],
          message: "Ölçek sorusunda seçenek yazılmaz; puanlar her zaman 1–5'tir.",
        });
      }
      if (row.questionType === "open_ended" && hasOptions) {
        ctx.addIssue({
          code: "custom",
          path: ["options"],
          message: "Açık uçlu soruda seçenek yazılmaz.",
        });
      }
    })
    .transform(
      (row): QuestionRow => ({
        body: row.body,
        questionType: row.questionType,
        competencyId: row.competency,
        raterTypes: row.raterTypes,
        options: row.options,
      }),
    );
}

/**
 * Parses "Her zaman=5; Bazen=3" (US 1.2.3 AC2: every option has a 1–5 score).
 * Returns the options, or a Turkish error message.
 */
export function parseOptions(value: string): ImportOption[] | string {
  const options: ImportOption[] = [];
  const labels = new Set<string>();

  for (const part of splitList(value)) {
    const separator = part.lastIndexOf("=");
    const label = separator === -1 ? part : part.slice(0, separator).trim();
    const scoreText = separator === -1 ? "" : part.slice(separator + 1).trim();

    if (label === "") {
      return `"${part}" seçeneğinin adı boş. Biçim: Seçenek=Puan.`;
    }
    if (normalize(label) === CANNOT_EVALUATE) {
      return '"Değerlendiremiyorum" seçeneği otomatik eklenir, dosyaya yazma.';
    }
    if (!/^[1-5]$/.test(scoreText)) {
      return `"${label}" seçeneğinin puanı 1 ile 5 arasında bir tam sayı olmalıdır. Biçim: Seçenek=Puan.`;
    }
    const key = normalize(label);
    if (labels.has(key)) {
      return `"${label}" seçeneği birden fazla kez yazılmış.`;
    }
    labels.add(key);
    options.push({ label, score: Number(scoreText) });
  }

  return options;
}

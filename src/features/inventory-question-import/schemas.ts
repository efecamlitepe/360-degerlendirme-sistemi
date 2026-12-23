// Bulk upload of inventory questions: template columns and row rules. Same flow as the sprint question
// upload (US 1.2.6), but a row is an inventory question: section, text, answer kind and options; no
// competency and no relations. A valid row becomes the inventory form's value (QuestionInput), so the
// set is checked with the same schema as the inventory form before it is saved.
import { z } from "zod";

import {
  ANSWER_KIND_LABELS,
  type AnswerKind,
  type QuestionInput,
  questionSetSchema,
} from "@/features/inventory-questions/schemas";
import type { ImportLimits } from "@/lib/import/types";
import type { ImportColumns } from "@/lib/import/validate-rows";

export const INVENTORY_IMPORT_LIMITS: ImportLimits = {
  maxFileSizeBytes: 5 * 1024 * 1024,
  // An inventory set is a few dozen questions; the whole set is rechecked on every save.
  maxRows: 500,
};

export const INVENTORY_IMPORT_COLUMNS = {
  section: { header: "Bölüm", required: true },
  body: { header: "Soru metni", required: true },
  kind: { header: "Cevap türü", required: true },
  options: { header: "Seçenekler", required: false },
} satisfies ImportColumns<string>;

/** Short names accepted next to the full labels ("Tek seçim, puanlı" …). */
const KIND_ALIASES: Record<string, AnswerKind> = {
  Puanlı: "single_scored",
  Puansız: "single",
  "Çok seçim": "multiple",
  "Çoktan seçmeli": "multiple",
};

/** Lower case, without spaces and commas: "Tek seçim, puanlı" = "tek seçim puanlı". */
function normalize(value: string): string {
  return value.toLocaleLowerCase("tr-TR").replace(/[\s,]+/g, "");
}

const kindByLabel = new Map<string, AnswerKind>(
  [...Object.entries(ANSWER_KIND_LABELS).map(([kind, label]) => [label, kind] as const), ...Object.entries(KIND_ALIASES)].map(
    ([label, kind]) => [normalize(label), kind as AnswerKind],
  ),
);

const KIND_LIST = Object.values(ANSWER_KIND_LABELS)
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
 * Options of one row as form values. Scored: "Hiç=1; Bazen=3; Her zaman=5" (score 1–5, "3,5" allowed).
 * Unscored: "Evet; Hayır". Returns a Turkish message when the text does not fit the answer kind.
 */
export function parseInventoryOptions(value: string, kind: AnswerKind): QuestionInput["options"] | string {
  const parts = splitList(value);
  if (kind === "open_ended") return parts.length > 0 ? "Açık uçlu soruda seçenek yazılmaz." : [];
  if (parts.length < 2) {
    return kind === "single_scored"
      ? "En az 2 seçenek yaz. Biçim: Seçenek=Puan; Seçenek=Puan."
      : "En az 2 seçenek yaz. Biçim: Seçenek; Seçenek.";
  }
  const options: QuestionInput["options"] = [];
  for (const part of parts) {
    const separator = part.lastIndexOf("=");
    if (kind !== "single_scored") {
      if (separator !== -1) return `"${part}": puansız soruda seçeneğe puan yazılmaz.`;
      options.push({ label: part, score: "" });
      continue;
    }
    if (separator === -1) return `"${part}" seçeneğinin puanı yok. Biçim: Seçenek=Puan.`;
    options.push({ label: part.slice(0, separator).trim(), score: part.slice(separator + 1).trim() });
  }
  return options;
}

/** One file row → one inventory question (form values), checked with the inventory form's rules. */
export const inventoryQuestionRowSchema = z
  .object({
    section: z.string({ error: "Bölüm zorunludur." }).transform((value) => value.replace(/\s+/g, " ").trim()),
    body: z.string({ error: "Soru metni zorunludur." }).transform((value) => value.replace(/\s+/g, " ").trim()),
    kind: z.string({ error: "Cevap türü zorunludur." }).transform((value, ctx) => {
      const kind = kindByLabel.get(normalize(value));
      if (kind) return kind;
      ctx.addIssue({ code: "custom", message: `Cevap türü şunlardan biri olmalıdır: ${KIND_LIST}.` });
      return z.NEVER;
    }),
    options: z.string().optional(),
  })
  .transform((row, ctx): QuestionInput => {
    const options = parseInventoryOptions(row.options ?? "", row.kind);
    if (typeof options === "string") {
      ctx.addIssue({ code: "custom", path: ["options"], message: options });
      return z.NEVER;
    }
    const question: QuestionInput = { section: row.section, body: row.body, kind: row.kind, options };
    // The inventory form's own rules (score range, duplicate options, reserved "Değerlendiremiyorum"…).
    const checked = questionSetSchema.safeParse({ questions: [question] });
    if (!checked.success) {
      for (const issue of checked.error.issues) {
        const field = issue.path[2];
        ctx.addIssue({
          code: "custom",
          path: [field === "section" || field === "body" ? field : "options"],
          message: issue.message,
        });
      }
      return z.NEVER;
    }
    return question;
  });

/** Same text, ignoring case and extra spaces: a question that is already in the set or the file. */
export function duplicateKey(body: string): string {
  return body.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim();
}

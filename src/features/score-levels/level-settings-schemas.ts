// Dönem puan seviyelerinin form ve sunucu doğrulama şeması (US 5.2.2, CU-z8r3feb5yk).
// Aynı şema hem istemci formunda hem Server Action'da çalışır (ADR-0007).
import { z } from "zod";

import { SCORE_MAX, SCORE_MIN } from "@/features/question-scores/schemas";

export const LEVEL_RATER_TYPES = ["self", "teammate", "mentor"] as const;

export type LevelRaterType = (typeof LEVEL_RATER_TYPES)[number] | null;

export type LevelSectionMeta = {
  key: "general" | (typeof LEVEL_RATER_TYPES)[number];
  raterType: LevelRaterType;
  title: string;
  description: string;
};

export const LEVEL_SECTIONS: readonly LevelSectionMeta[] = [
  {
    key: "general",
    raterType: null,
    title: "Genel",
    description: "Birleşik ve ekip sonuçları ile kendi listesi olmayan değerlendirme türleri için kullanılır.",
  },
  {
    key: "self",
    raterType: "self",
    title: "Öz",
    description: "Öz değerlendirme sonuçları için tür bazlı seviye aralıkları.",
  },
  {
    key: "teammate",
    raterType: "teammate",
    title: "Akran",
    description: "Akran değerlendirmesi sonuçları için tür bazlı seviye aralıkları.",
  },
  {
    key: "mentor",
    raterType: "mentor",
    title: "Mentor",
    description: "Mentor değerlendirmesi sonuçları için tür bazlı seviye aralıkları.",
  },
] as const;

export const LEVEL_LABEL_MAX_LENGTH = 100;

export const LEVEL_SETTINGS_MESSAGES = {
  invalidId: "Geçersiz seviye kimliği.",
  duplicateId: "Aynı seviye satırı birden fazla kez gönderilemez.",
  invalidRaterType: "Geçersiz değerlendirme türü.",
  labelRequired: "Seviye adı boş olamaz.",
  labelTooLong: `Seviye adı en fazla ${LEVEL_LABEL_MAX_LENGTH} karakter olabilir.`,
  scoreInvalid: "Geçerli bir puan gir.",
  scorePrecision: "Puan en fazla iki ondalık basamak içerebilir.",
  scoreRange: `Puan ${SCORE_MIN} ile ${SCORE_MAX} arasında olmalıdır.`,
  minGreaterThanMax: "En düşük puan, en yüksek puandan büyük olamaz.",
  duplicateLabel: (label: string) => `Bu listede '${label}' seviyesi zaten var.`,
  overlappingRange: (otherLabel: string) => `Bu aralık '${otherLabel}' seviyesiyle çakışıyor.`,
} as const;

const DECIMAL_PATTERN = /^-?\d+(?:\.\d{1,2})?$/;

/**
 * Türkçe virgüllü ("2,5") ya da noktalı ("2.5") sayı girdisini çözer.
 * En fazla iki ondalık basamak (DB: numeric(4,2)) ve SCORE_MIN–SCORE_MAX aralığını zorunlu kılar.
 */
export function parseLevelScore(value: unknown): { ok: true; value: number } | { ok: false; message: string } {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return { ok: false, message: LEVEL_SETTINGS_MESSAGES.scoreInvalid };
    if (Math.round(value * 100) !== Math.round(value * 10000) / 100) {
      return { ok: false, message: LEVEL_SETTINGS_MESSAGES.scorePrecision };
    }
    if (value < SCORE_MIN || value > SCORE_MAX) {
      return { ok: false, message: LEVEL_SETTINGS_MESSAGES.scoreRange };
    }
    return { ok: true, value };
  }

  if (typeof value !== "string") return { ok: false, message: LEVEL_SETTINGS_MESSAGES.scoreInvalid };
  const cleaned = value.trim().replace(",", ".");
  if (cleaned === "") return { ok: false, message: LEVEL_SETTINGS_MESSAGES.scoreInvalid };

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return { ok: false, message: LEVEL_SETTINGS_MESSAGES.scoreInvalid };
  if (!DECIMAL_PATTERN.test(cleaned)) return { ok: false, message: LEVEL_SETTINGS_MESSAGES.scorePrecision };
  if (parsed < SCORE_MIN || parsed > SCORE_MAX) return { ok: false, message: LEVEL_SETTINGS_MESSAGES.scoreRange };

  return { ok: true, value: parsed };
}

/** Form input'u için sayıyı Türkçe virgül biçimine çevirir. */
export function formatLevelScoreInput(value: number): string {
  return String(value).replace(".", ",");
}

const scoreFieldSchema = z
  .union([z.string(), z.number()], { error: LEVEL_SETTINGS_MESSAGES.scoreInvalid })
  .transform((value, ctx) => {
    const parsed = parseLevelScore(value);
    if (!parsed.ok) {
      ctx.addIssue({ code: "custom", message: parsed.message });
      return z.NEVER;
    }
    return parsed.value;
  });

const optionalGuidSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .optional()
  .transform((value, ctx): string | undefined => {
    if (value === null || value === undefined) return undefined;
    const trimmed = value.trim();
    if (trimmed === "") return undefined;
    const parsed = z.guid().safeParse(trimmed);
    if (!parsed.success) {
      ctx.addIssue({ code: "custom", message: LEVEL_SETTINGS_MESSAGES.invalidId });
      return z.NEVER;
    }
    return parsed.data;
  });

const levelRaterTypeSchema = z
  .union([z.enum(LEVEL_RATER_TYPES), z.null()], {
    error: LEVEL_SETTINGS_MESSAGES.invalidRaterType,
  });

export const levelSettingsRowSchema = z
  .object({
    id: optionalGuidSchema,
    raterType: levelRaterTypeSchema,
    label: z
      .string({ error: LEVEL_SETTINGS_MESSAGES.labelRequired })
      .trim()
      .min(1, { error: LEVEL_SETTINGS_MESSAGES.labelRequired })
      .max(LEVEL_LABEL_MAX_LENGTH, { error: LEVEL_SETTINGS_MESSAGES.labelTooLong }),
    minScore: scoreFieldSchema,
    maxScore: scoreFieldSchema,
  })
  .superRefine((row, ctx) => {
    if (row.minScore > row.maxScore) {
      ctx.addIssue({
        code: "custom",
        path: ["minScore"],
        message: LEVEL_SETTINGS_MESSAGES.minGreaterThanMax,
      });
    }
  });

export const levelSettingsSchema = z
  .object({
    loadedIds: z.array(z.guid({ error: LEVEL_SETTINGS_MESSAGES.invalidId })),
    levels: z.array(levelSettingsRowSchema),
  })
  .superRefine((data, ctx) => {
    const seenIds = new Set<string>();
    const bySection = new Map<string, number[]>();

    data.levels.forEach((row, index) => {
      if (row.id !== undefined) {
        if (seenIds.has(row.id)) {
          ctx.addIssue({
            code: "custom",
            path: ["levels", index, "id"],
            message: LEVEL_SETTINGS_MESSAGES.duplicateId,
          });
        }
        seenIds.add(row.id);
      }

      const sectionKey = row.raterType ?? "general";
      const indices = bySection.get(sectionKey) ?? [];
      indices.push(index);
      bySection.set(sectionKey, indices);
    });

    for (const indices of bySection.values()) {
      const labelOwners = new Map<string, string>();
      for (const index of indices) {
        const row = data.levels[index];
        const key = row.label.toLocaleLowerCase("tr-TR");
        const existingLabel = labelOwners.get(key);
        if (existingLabel !== undefined) {
          ctx.addIssue({
            code: "custom",
            path: ["levels", index, "label"],
            message: LEVEL_SETTINGS_MESSAGES.duplicateLabel(existingLabel),
          });
        } else {
          labelOwners.set(key, row.label);
        }
      }

      for (let i = 0; i < indices.length; i++) {
        const firstIndex = indices[i];
        const first = data.levels[firstIndex];
        for (let j = i + 1; j < indices.length; j++) {
          const secondIndex = indices[j];
          const second = data.levels[secondIndex];
          if (first.minScore <= second.maxScore && second.minScore <= first.maxScore) {
            ctx.addIssue({
              code: "custom",
              path: ["levels", secondIndex, "minScore"],
              message: LEVEL_SETTINGS_MESSAGES.overlappingRange(first.label),
            });
          }
        }
      }
    }
  });

export type LevelSettingsRowInput = z.input<typeof levelSettingsRowSchema>;
export type LevelSettingsRow = z.output<typeof levelSettingsRowSchema>;
export type LevelSettingsInput = z.input<typeof levelSettingsSchema>;
export type LevelSettingsData = z.output<typeof levelSettingsSchema>;

/** Seviyeleri DB görünümleriyle (pizle_360_seviye_v1) aynı sırayla sıralar: alt sınır, üst sınır, ad. */
export function sortLevelRows<T extends { minScore: number; maxScore: number; label: string }>(rows: readonly T[]): T[] {
  return rows.toSorted(
    (a, b) => a.minScore - b.minScore || a.maxScore - b.maxScore || a.label.localeCompare(b.label, "tr"),
  );
}

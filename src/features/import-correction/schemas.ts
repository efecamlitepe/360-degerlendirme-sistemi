import { z } from "zod";

// Aktarılmış cevabı düzeltme formu (US 2.4.5, T2.4.5-1). Aynı şema formda ve sunucuda
// kullanılır (ADR-0007). Yalnızca cevap değeri (seçenek ya da metin) ve gerekçe gelir;
// katılımcı ve değerlendirici eşleşmesi formda yoktur, değiştirilemez (AC7).
// Kurallar veritabanında da denetlenir: deg360.correct_imported_response.

/** deg360.responses.text_answer sınırı. */
export const MAX_TEXT_LENGTH = 600;
/** Gerekçe için makul bir üst sınır; denetim kaydında okunabilir kalsın. */
export const MAX_REASON_LENGTH = 500;

export const CORRECTION_MESSAGES = {
  reasonRequired: "Düzeltme gerekçesi zorunludur.",
  reasonTooLong: `Gerekçe en fazla ${MAX_REASON_LENGTH} karakter olabilir.`,
  textTooLong: `Cevap en fazla ${MAX_TEXT_LENGTH} karakter olabilir.`,
  invalidResponse: "Düzeltilecek cevap bulunamadı.",
  invalidOption: "Geçerli bir seçenek seç.",
} as const;

/** Boş ya da yalnız boşluk olan metin "cevap yok" (null) sayılır. */
const optionalText = z
  .string()
  .nullable()
  .transform((value) => {
    const trimmed = value?.trim() ?? "";
    return trimmed === "" ? null : trimmed;
  })
  .refine((value) => value === null || value.length <= MAX_TEXT_LENGTH, { error: CORRECTION_MESSAGES.textTooLong });

export const correctionSchema = z.object({
  responseId: z.guid({ error: CORRECTION_MESSAGES.invalidResponse }),
  optionId: z.guid({ error: CORRECTION_MESSAGES.invalidOption }).nullable(),
  /** Yalnızca çok seçimli soruda gelir (optionId yerine); boş dizi cevap yok demektir. */
  optionIds: z.array(z.guid({ error: CORRECTION_MESSAGES.invalidOption })).max(100, { error: CORRECTION_MESSAGES.invalidOption }).optional(),
  text: optionalText,
  reason: z
    .string({ error: CORRECTION_MESSAGES.reasonRequired })
    .trim()
    .min(1, { error: CORRECTION_MESSAGES.reasonRequired })
    .max(MAX_REASON_LENGTH, { error: CORRECTION_MESSAGES.reasonTooLong }),
});

export type CorrectionInput = z.input<typeof correctionSchema>;
export type Correction = z.output<typeof correctionSchema>;

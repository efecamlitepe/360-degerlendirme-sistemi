// US 2.2.1 – Akran değerlendirmesi aktarımı: şablon sütunları ve satır kuralları.
//
// Şablon (Büşra, 8 Aralık; "Akran değerlendirmesi aktarım şablonu" belgesi):
// her satır bir değerlendirme, yani bir kişinin bir ekip arkadaşını değerlendirmesi.
// - "Değerlendirilen (e-posta)": zorunlu; katılımcıyla e-postadan eşleşir.
// - "Değerlendiren (e-posta)": isteğe bağlı; boşsa cevap anonim kaydedilir (AC3).
// - "Zaman damgası": isteğe bağlı; import_rows.raw'da saklanır. Anonim satırın
//   daha önce aktarılıp aktarılmadığını anlamak için de kullanılır (process.ts).
// - Her soru bir sütun; başlık, sorunun dönemdeki metnidir.
// Dosya hangi döneme aitse yükleme ekranında seçilir; dosyada yazmaz.
//
// Puan, seçenek ve metin kuralları başlangıç envanteriyle aynıdır (itemShape).
// Şablon değişirse yalnızca bu dosya değişir.
import { z } from "zod";

import {
  ambiguousHeaders,
  duplicateModeSchema,
  type InventoryItem,
  type ItemAnswers,
  itemKey,
  itemShape,
  pickAnswers,
} from "@/features/baseline-inventory-import/schemas";
import { type ParticipantRef, participantEmail } from "@/lib/import/rules";
import type { ImportLimits } from "@/lib/import/types";
import type { ImportColumns } from "@/lib/import/validate-rows";

export type { ParticipantRef };
export { ambiguousHeadersMessage as ambiguousQuestionsMessage } from "@/features/baseline-inventory-import/schemas";
export { duplicateModeSchema, type DuplicateMode } from "@/features/baseline-inventory-import/schemas";

export const PEER_IMPORT_LIMITS: ImportLimits = {
  maxFileSizeBytes: 5 * 1024 * 1024,
  maxRows: 5000,
};

export const TIMESTAMP_COLUMN = { key: "timestamp", header: "Zaman damgası" } as const;
export const RATEE_COLUMN = { key: "ratee", header: "Değerlendirilen (e-posta)" } as const;
export const RATER_COLUMN = { key: "rater", header: "Değerlendiren (e-posta)" } as const;

const FIXED_HEADERS = [TIMESTAMP_COLUMN.header, RATEE_COLUMN.header, RATER_COLUMN.header];

/** Sorunun sütun adı: dönemdeki metni (baştaki ve sondaki boşluk olmadan). */
export function questionCode(question: { body?: string }): string {
  return (question.body ?? "").trim();
}

/** Sütunu ayırt edilemeyen sorular (kural envanter aktarımıyla ortak: ambiguousHeaders). */
export function ambiguousQuestions(items: readonly InventoryItem[]): string[] {
  return ambiguousHeaders(items, FIXED_HEADERS);
}

export function buildPeerColumns(items: readonly InventoryItem[]): ImportColumns<string> {
  const columns: ImportColumns<string> = {
    [TIMESTAMP_COLUMN.key]: { header: TIMESTAMP_COLUMN.header, required: false },
    [RATEE_COLUMN.key]: { header: RATEE_COLUMN.header, required: true },
    [RATER_COLUMN.key]: { header: RATER_COLUMN.header, required: false },
  };
  for (const item of items) {
    columns[itemKey(item.code)] = { header: item.code, required: true };
  }
  return columns;
}

/** Bir satırın doğrulanmış hâli. */
export type PeerRow = ItemAnswers & {
  rateeId: string;
  /** Boş = anonim; kimlik uydurulmaz (AC3). */
  raterId: string | null;
  /** Dosyadaki "Zaman damgası", olduğu gibi (baştaki/sondaki boşluk olmadan); boşsa null. */
  submittedAt: string | null;
};

export const SELF_RATING_MESSAGE =
  "Değerlendiren ile değerlendirilen aynı kişi olamaz; öz değerlendirme bu aktarımla yüklenmez.";

export function createPeerRowSchema(
  participants: ParticipantRef[],
  items: readonly InventoryItem[],
): z.ZodType<PeerRow> {
  const shape: Record<string, z.ZodType> = {
    [TIMESTAMP_COLUMN.key]: z.string().optional(),
    [RATEE_COLUMN.key]: participantEmail(participants, RATEE_COLUMN.header),
    [RATER_COLUMN.key]: participantEmail(participants, RATER_COLUMN.header).optional(),
    ...itemShape(items),
  };

  return z
    .object(shape)
    .superRefine((parsed, ctx) => {
      if (parsed[RATER_COLUMN.key] !== undefined && parsed[RATER_COLUMN.key] === parsed[RATEE_COLUMN.key]) {
        ctx.addIssue({ code: "custom", path: [RATER_COLUMN.key], message: SELF_RATING_MESSAGE });
      }
    })
    .transform(
      (parsed): PeerRow => ({
        rateeId: parsed[RATEE_COLUMN.key] as string,
        raterId: (parsed[RATER_COLUMN.key] as string | undefined) ?? null,
        submittedAt: (parsed[TIMESTAMP_COLUMN.key] as string | undefined)?.trim() || null,
        ...pickAnswers(parsed, items),
      }),
    );
}

const NO_FILE = "Yüklenecek CSV ya da XLSX dosyasını seç.";
const NO_PERIOD = "Dosyanın ait olduğu dönemi seç.";

/**
 * Önizleme isteği: dönem, Storage'daki dosyanın yolu ve zaten kayıtlı
 * değerlendirmeler için seçim. Dosya önce tarayıcıdan Storage'a yüklenir (ADR-0012).
 */
export const peerPreviewSchema = z.object({
  periodId: z.guid({ error: NO_PERIOD }),
  path: z.string({ error: NO_FILE }).trim().min(1, { error: NO_FILE }),
  mode: duplicateModeSchema,
});

/** Kaydetme isteği: önizlenen dosya, özgün adı (imports.file_name) ve aynı seçimler. */
export const peerSaveSchema = peerPreviewSchema.extend({
  fileName: z.string({ error: NO_FILE }).trim().min(1, { error: NO_FILE }).max(255, { error: "Dosya adı çok uzun." }),
});

// US 1.2.6 – the upload step: request schema, Storage path and content type.
// The file goes to Storage first, then the server reads it (ADR-0012).
// Shared by the form (browser) and the Server Actions, so no server-only code here.
import { z } from "zod";

import { QUESTION_IMPORT_LIMITS } from "./schemas";

/** Private bucket for every import (divizyon-veri PR #43). */
export const IMPORT_BUCKET = "deg360-imports";

/** imports.kind for this flow; also the first folder of the Storage path. */
export const QUESTION_IMPORT_KIND = "questions";

/**
 * The bucket accepts only these two types. The browser's own type is not
 * used: Windows can report a CSV as "application/vnd.ms-excel".
 */
const CONTENT_TYPES = {
  ".csv": "text/csv",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;

type Extension = keyof typeof CONTENT_TYPES;

function extensionOf(fileName: string): Extension | null {
  const dot = fileName.lastIndexOf(".");
  const extension = dot === -1 ? "" : fileName.slice(dot).toLowerCase();
  return extension in CONTENT_TYPES ? (extension as Extension) : null;
}

const maxMegabytes = QUESTION_IMPORT_LIMITS.maxFileSizeBytes / (1024 * 1024);

const fileName = z
  .string({ error: "Bir dosya seç." })
  .trim()
  .min(1, "Bir dosya seç.")
  .refine((name) => extensionOf(name) !== null, "Yalnızca .csv ve .xlsx dosyaları yüklenebilir.");

/** "" in the form means "no period, question bank only". */
const periodId = z
  .union([z.literal(""), z.null(), z.uuid({ error: "Geçerli bir dönem seç." })])
  .transform((value) => (value === "" ? null : value));

/** Checked in the form before uploading and again in the Server Action. */
export const questionUploadSchema = z.object({
  periodId,
  fileName,
  fileSize: z
    .number({ error: "Bir dosya seç." })
    .int()
    .positive("Dosya boş.")
    .max(QUESTION_IMPORT_LIMITS.maxFileSizeBytes, `Dosya en fazla ${maxMegabytes} MB olabilir.`),
});

export type QuestionUploadInput = z.input<typeof questionUploadSchema>;

/** After the upload: which file to check. The path is rebuilt on the server. */
export const questionPreviewSchema = z.object({
  importId: z.uuid({ error: "Yüklenen dosya bulunamadı. Dosyayı yeniden yükle." }),
  periodId,
  fileName,
});

export type QuestionPreviewInput = z.input<typeof questionPreviewSchema>;

/**
 * Storage path agreed with the Tech Lead: `<kind>/<import_id>.<ext>`.
 * No period and no original file name in it; the id is new for every
 * upload, so a file is never overwritten.
 */
export function questionImportPath(importId: string, name: string): string {
  const extension = extensionOf(name);
  if (!extension) throw new Error(`Unsupported import file: ${name}`);
  return `${QUESTION_IMPORT_KIND}/${importId}${extension}`;
}

export function importContentType(name: string): string {
  const extension = extensionOf(name);
  if (!extension) throw new Error(`Unsupported import file: ${name}`);
  return CONTENT_TYPES[extension];
}
